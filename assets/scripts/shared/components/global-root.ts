import {
    _decorator, Component, Node, Graphics, UITransform, Layers, director, view, game, Game,
} from 'cc';
import { colorOf } from '../constants/game-colors';
import { player } from '../services/player-state';
import { buffs } from '../services/buffs';
import { cloudSave } from '../services/cloud-save';

const { ccclass } = _decorator;

/** 落盘合并间隔（秒）：settle 只标脏，这里 1 秒最多真正写一次 */
const FLUSH_INTERVAL = 1;

/**
 * 常驻根节点脚本
 * - 把自己设为常驻节点（切场景不销毁）
 * - 用配置里的底色铺一张全屏底，放在最底层
 */
@ccclass('GlobalRoot')
export class GlobalRoot extends Component {
    private bg: Node | null = null;
    /** 青木林结算的节流计时 */
    private forestTimer = 0;
    /** 落盘合并计时（秒） */
    private flushTimer = 0;
    /** player.onSaved 的取消函数 */
    private offSaved: (() => void) | null = null;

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

        // 切后台/退出前保存一次，防止本次挂机时间丢失
        game.on(Game.EVENT_HIDE, this.onHide, this);
        game.on(Game.EVENT_SHOW, this.onShow, this);

        // 云存档：init + 启动拉取（异步，不挡启动）；本地落盘后进合并窗口上传
        cloudSave.init();
        void cloudSave.pull().then((r) => {
            if (r.reason === 'applied') {
                console.log('[GlobalRoot] 已采用云端存档，重新进入页面生效');
            } else if (r.reason === 'cloud-newer') {
                console.log('[GlobalRoot] 云端存档比本地新，下次冷启动会采用');
            }
        });
        this.offSaved = player.onSaved(() => cloudSave.markDirty('save'));
    }

    onDestroy() {
        view.off('canvas-resize', this.resizeBg, this);
        game.off(Game.EVENT_HIDE, this.onHide, this);
        game.off(Game.EVENT_SHOW, this.onShow, this);
        if (this.offSaved) this.offSaved();
        // 销毁前把没落盘的脏数据写掉
        player.flush();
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

        // settle 只标脏（产出可以由时间戳重算），这里合并落盘：
        // 1 秒最多写一次，避免「每份产出一次全量写盘」和回前台时的连写尖峰
        this.flushTimer += 0.25;
        if (this.flushTimer >= FLUSH_INTERVAL) {
            this.flushTimer = 0;
            player.flush();
        }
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
