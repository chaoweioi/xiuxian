import {
    _decorator, Component, Node, Graphics, UITransform, Layers, director, view, game, Game,
} from 'cc';
import { colorOf } from '../constants/game-colors';
import { player } from '../services/player-state';
import { buffs } from '../services/buffs';

const { ccclass } = _decorator;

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
    }

    onDestroy() {
        view.off('canvas-resize', this.resizeBg, this);
        game.off(Game.EVENT_HIDE, this.onHide, this);
    }

    /** 切后台：保存进度 */
    private onHide() {
        player.save();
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
