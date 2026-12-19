import {
    _decorator, Component, Node, Graphics, UITransform, Layers, director, view, game, Game,
    Label, Color, UIOpacity, tween,
} from 'cc';
import { colorOf, withAlpha, hexToColor } from '../constants/game-colors';
import { fs } from '../constants/game-config';
import { player } from '../services/player-state';
import { buffs } from '../services/buffs';
import { cloudSave } from '../services/cloud-save';
import { theme } from '../services/theme';

const { ccclass } = _decorator;

/** 落盘合并间隔（秒）：settle 只标脏，这里 1 秒最多真正写一次 */
const FLUSH_INTERVAL = 1;
/** 云存档提示延迟（秒）：等首屏 loading 收尾再弹，避免压在进度条上 */
const CLOUD_TIP_DELAY = 1.5;
/** 夜景遮罩：深蓝 + 60% 不透明度（你说的 50%~70% 之间） */
const NIGHT_COLOR = '#0A1428';
const NIGHT_ALPHA = 50;
/** 常驻 UI：遮罩要插在它们下面 */
const CHROME_NODES = ['BottomBar', 'TopHud', 'SideBar', 'SideBarToggle'];

/**
 * 常驻根节点脚本
 * - 把自己设为常驻节点（切场景不销毁）
 * - 用配置里的底色铺一张全屏底，放在最底层
 * - 深色外观 = 在 Canvas 上盖一层全屏夜景遮罩（页面之上、常驻 UI 之下）
 */
@ccclass('GlobalRoot')
export class GlobalRoot extends Component {
    private bg: Node | null = null;
    /** 深色外观的全屏遮罩 */
    private nightVeil: Node | null = null;
    /** 青木林结算的节流计时 */
    private forestTimer = 0;
    /** 落盘合并计时（秒） */
    private flushTimer = 0;
    /** player.onSaved 的取消函数 */
    private offSaved: (() => void) | null = null;
    /** theme.onChange 的取消函数 */
    private offTheme: (() => void) | null = null;
    /** 待弹出的云存档提示文案 */
    private pendingTip = '';

    onLoad() {
        const scene = director.getScene();
        if (scene && this.node.parent === scene) {
            director.addPersistRootNode(this.node);
        } else {
            console.warn('[GlobalRoot] 节点需要放在场景根下（与 Canvas 平级）才能常驻');
        }

        // 换日就刷新今日世界事件（逸闻里的增益）
        buffs.ensureDaily();

        this.buildBackground();
        view.on('canvas-resize', this.resizeBg, this);

        // 深色外观：等页面建完再插遮罩（PageManager 在 onLoad 里建页面并抬升常驻 UI）
        this.offTheme = theme.onChange((dark) => this.setNight(dark));
        this.scheduleOnce(() => {
            this.ensureNightVeil();
            this.setNight(theme.resolved === 'dark');
        }, 0.3);
        theme.watchSystem();

        // 切后台/退出前保存一次，防止本次挂机时间丢失
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);

        // 云存档：init + 启动拉取（异步，不挡启动）；本地落盘后进合并窗口上传
        cloudSave.init();
        void cloudSave.pull().then((r) => {
            if (r.reason === 'applied') {
                console.log('[GlobalRoot] 已采用云端存档');
                this.queueCloudTip('已同步云端存档');
            } else if (r.reason === 'cloud-newer') {
                console.log('[GlobalRoot] 云端存档比本地新，下次冷启动会采用');
                this.queueCloudTip('云端有更新的存档，重开后自动采用');
            }
        });
        this.offSaved = player.onSaved(() => cloudSave.markDirty('save'));
    }

    onDestroy() {
        view.off('canvas-resize', this.resizeBg, this);
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        if (this.offSaved) this.offSaved();
        if (this.offTheme) this.offTheme();
        // 销毁前把没落盘的脏数据写掉
        player.flush();
    }

    // ---------------------------------------------------------------- 深色外观

    /** 建全屏夜景遮罩：盖住页面内容，但在常驻 UI 之下 */
    private ensureNightVeil() {
        if (this.nightVeil && this.nightVeil.isValid) return;
        const scene = director.getScene();
        const canvas = scene ? scene.getChildByName('Canvas') : null;
        if (!canvas) return;

        const vis = view.getVisibleSize();
        const veil = new Node('NightVeil');
        veil.layer = Layers.Enum.UI_2D;
        veil.addComponent(UITransform).setContentSize(vis.width, vis.height);
        canvas.addChild(veil);

        const g = veil.addComponent(Graphics);
        // 调色板里没有这个夜蓝，直接按 hex 填
        g.fillColor = hexToColor(NIGHT_COLOR, NIGHT_ALPHA);
        g.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        g.fill();

        // 插到「页面之上、BottomBar/TopHud/SideBar 之下」
        let minIdx = canvas.children.length;
        for (const name of CHROME_NODES) {
            const c = canvas.getChildByName(name);
            if (c) minIdx = Math.min(minIdx, c.getSiblingIndex());
        }
        veil.setSiblingIndex(Math.max(1, minIdx));
        veil.active = false;
        this.nightVeil = veil;
    }

    /** 开关夜景遮罩（跟随系统时也会由 theme 的通知触发） */
    private setNight(dark: boolean) {
        this.ensureNightVeil();
        if (this.nightVeil && this.nightVeil.isValid) this.nightVeil.active = dark;
    }

    /** 切后台：立即落盘（这是最不能丢的一刻），并强制上传一次 */
    private onHide() {
        player.saveNow();
        cloudSave.push('hide', true);
    }

    /** 回到前台：补传上次没发出去的存档 */
    private onShow() {
        cloudSave.flushPending();
    }

    /**
     * 青木林产出与当前在哪个页面无关：切到仙府等页面时灵域页不再 update，
     * 所以把结算放到这个常驻节点上（0.25 秒一次，和任务卡的刷新节奏对齐）。
     */
    update(dt: number) {
        this.forestTimer += dt;
        if (this.forestTimer < 0.25) return;
        this.forestTimer = 0;
        player.settleForests();
        player.settleWaters();
        player.settleBeasts();

        // settle 只标脏（产出可以由时间戳重算），这里合并落盘：
        // 1 秒最多写一次，避免「每份产出一次全量写盘」和回前台时的连写尖峰
        this.flushTimer += 0.25;
        if (this.flushTimer >= FLUSH_INTERVAL) {
            this.flushTimer = 0;
            player.flush();
        }
    }

    // ---------------------------------------------------------------- 云存档提示

    /**
     * 云存档提示：等首屏加载收尾后再弹（pull 是异步的，可能比 loading 更早返回）
     */
    private queueCloudTip(text: string) {
        this.pendingTip = text;
        this.scheduleOnce(() => {
            const t = this.pendingTip;
            this.pendingTip = '';
            if (t) this.showCloudTip(t);
        }, CLOUD_TIP_DELAY);
    }

    /** 一条居中的浅白胶囊，2.8 秒后淡出；点一下可提前关掉 */
    private showCloudTip(text: string) {
        const scene = director.getScene();
        const canvas = scene ? scene.getChildByName('Canvas') : null;
        const parent = canvas || this.node;
        const vis = view.getVisibleSize();

        const size = fs(15);
        const padX = 24;
        const h = 52;
        const width = Math.min(vis.width - 80, this.textWidth(text, size) + padX * 2);

        const n = new Node('cloudTip');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(width, h);
        parent.addChild(n);
        n.setPosition(0, vis.height * 0.12, 0);

        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 245);
        g.roundRect(-width / 2, -h / 2, width, h, h / 2);
        g.fill();
        g.lineWidth = 1;
        g.strokeColor = withAlpha(colorOf('ink'), 30);
        g.roundRect(-width / 2, -h / 2, width, h, h / 2);
        g.stroke();

        const tn = new Node('text');
        tn.layer = Layers.Enum.UI_2D;
        tn.addComponent(UITransform);
        n.addChild(tn);
        const l = tn.addComponent(Label);
        l.string = text;
        l.fontSize = size;
        l.lineHeight = Math.round(size * 1.2);
        l.isBold = true;
        l.color = colorOf('ink');

        const op = n.addComponent(UIOpacity);
        op.opacity = 0;
        let closed = false;
        const close = () => {
            if (closed || !n.isValid) return;
            closed = true;
            tween(op).to(0.2, { opacity: 0 })
                .call(() => { if (n.isValid) n.destroy(); })
                .start();
        };
        n.on(Node.EventType.TOUCH_END, close);
        tween(op).to(0.18, { opacity: 255 }).delay(2.6).call(close).start();
    }

    /** 粗算一行文字宽度：中文按字号，ASCII 按 0.56 字号 */
    private textWidth(s: string, size: number): number {
        let w = 0;
        for (let i = 0; i < s.length; i += 1) {
            const c = s.charCodeAt(i);
            w += c < 128 ? size * 0.56 : size;
        }
        return w;
    }

    private buildBackground() {
        const scene = director.getScene();
        const canvas = scene ? scene.getChildByName('Canvas') : null;
        const parent = canvas || this.node;

        const bg = new Node('GlobalBg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform);
        parent.addChild(bg);
        bg.setSiblingIndex(0);
        bg.addComponent(Graphics);

        this.bg = bg;
        this.resizeBg();
    }

    /** 铺满可见区域 */
    private resizeBg() {
        const bg = this.bg;
        if (!bg || !bg.isValid) return;

        const vis = view.getVisibleSize();
        const t = bg.getComponent(UITransform);
        if (t) t.setContentSize(vis.width, vis.height);

        const g = bg.getComponent(Graphics);
        if (!g) return;
        g.clear();
        g.fillColor = colorOf('bg');
        g.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        g.fill();
    }
}
