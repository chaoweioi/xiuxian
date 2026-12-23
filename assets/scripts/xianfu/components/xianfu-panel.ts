import {
    _decorator, Component, Node, UITransform, Label, Graphics, Mask, Layers, view, Color, Vec3, tween, UIOpacity, EventTouch,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import { player } from '../../shared/services/player-state';
import {
    VIEW_INSET, TOP_GAP, NAV_H, NAV_GAP, CARD_H, CARD2_H, CARD3_H, CARD4_H, CARD_GAP,
} from '../constants/xianfu-layout';
import { IdleCard } from './idle-card';
import { SpiritCard } from './spirit-card';
import { TaskCard } from './task-card';
import type { TaskKind } from './task-card';
import { NewsList } from './news-list';

const { ccclass } = _decorator;

/** 打坐卡头顶修为/灵石数字的刷新间隔（秒）：挂机速度快，跟着 0.25s 刷会一直跳 */
const IDLE_NUM_REFRESH_SEC = 10;

/**
 * 仙府页：挂机打坐 / 灵力 / 任务
 * 自带上下滚动容器
 */
@ccclass('XianfuPanel')
export class XianfuPanel extends Component {
    private root: Node | null = null;
    private content: Node | null = null;
    private viewH = 0;
    private contentH = 0;
    private baseTopY = 0;

    // 拖拽滚动
    private dragging = false;
    private dragStartY = 0;
    private dragBaseY = 0;
    private dragMoved = 0;

    // 挂机卡（含序列帧与说明浮层）
    private idle: IdleCard | null = null;
    // 灵力卡
    private spirit: SpiritCard | null = null;
    // 任务卡
    private tasks: TaskCard | null = null;

    private refreshTimer = 0;
    /** 打坐卡头顶计数（修为/灵石）的节流计时 */
    private idleNumTimer = 0;
    /** player.onStaminaChange 的取消函数 */
    private offStamina: (() => void) | null = null;

    onLoad() {
        this.build();
        this.refresh();
        this.refreshIdleNumbers();

        // 灵力一扣（种植/砍伐/垂钓/炼丹）立刻刷新灵力卡，不等 0.25 秒轮询
        this.offStamina = player.onStaminaChange(() => {
            if (this.spirit) this.spirit.refresh();
        });

        // 点弹框以外的任何地方都关闭
        this.node.on(Node.EventType.TOUCH_START, this.closeTip, this);
    }

    /** 每次切回仙府页：头顶数字 / 灵力卡立刻是最新的，别停在离开前的值 */
    onEnable() {
        this.refreshIdleNumbers();
        if (this.spirit) this.spirit.refresh();
    }

    onDestroy() {
        this.node.off(Node.EventType.TOUCH_START, this.closeTip, this);
        if (this.offStamina) this.offStamina();
    }

    private closeTip() {
        if (this.idle) this.idle.closeTip();
    }

    update(dt: number) {
        // 序列帧
        if (this.idle) this.idle.update(dt);

        // 0.25 秒档：灵力卡 + 任务行
        this.refreshTimer += dt;
        if (this.refreshTimer >= 0.25) {
            this.refreshTimer = 0;
            this.refresh();
        }

        // 打坐卡头顶的修为/灵石数字：10 秒跳一次（挂机速度高，跟着 0.25s 抖太频繁）
        this.idleNumTimer += dt;
        if (this.idleNumTimer >= IDLE_NUM_REFRESH_SEC) {
            this.refreshIdleNumbers();
        }
    }

    // ---------------------------------------------------------------- 滚动容器

    private build() {
        const vis = view.getVisibleSize();
        const W = vis.width;
        const H = vis.height;
        const viewW = W - VIEW_INSET * 2;
        const topY = H / 2 - TOP_GAP;
        const bottomY = -H / 2 + NAV_GAP + NAV_H + 16;
        const viewH = topY - bottomY;
        this.viewH = viewH;

        const root = new Node('CenterPanel');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(viewW, viewH);
        this.node.addChild(root);
        root.setPosition(0, (topY + bottomY) / 2, 0);
        this.root = root;

        // 超出内容裁剪
        const mask = root.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;

        const content = new Node('Content');
        content.layer = Layers.Enum.UI_2D;
        const ct = content.addComponent(UITransform);
        ct.setContentSize(viewW, 0);
        ct.setAnchorPoint(0.5, 1);
        root.addChild(content);
        content.setPosition(0, viewH / 2, 0);
        this.content = content;

        this.idle = new IdleCard({
            dragMoved: () => this.dragMoved,
            onCollect: (origin) => this.onCollect(origin),
        });
        this.idle.build(content);
        this.spirit = new SpiritCard();
        this.spirit.build(content);
        this.tasks = new TaskCard();
        this.tasks.build(content, { onTask: (kind) => this.onTask(kind) });
        const news = new NewsList();
        news.build(content);
        this.contentH = CARD_H + CARD_GAP + CARD2_H + CARD_GAP + CARD3_H + CARD_GAP + CARD4_H + 24;

        // 顶部对齐：内容从可视区上方开始往下排
        this.baseTopY = viewH / 2;
        content.setPosition(0, this.baseTopY, 0);

        // 拖拽
        root.on(Node.EventType.TOUCH_START, this.onDragStart, this);
        root.on(Node.EventType.TOUCH_MOVE, this.onDragMove, this);
        root.on(Node.EventType.TOUCH_END, this.onDragEnd, this);
        root.on(Node.EventType.TOUCH_CANCEL, this.onDragEnd, this);
    }

    private onDragStart(e: EventTouch) {
        this.dragging = true;
        this.dragMoved = 0;
        this.dragStartY = e.getUILocation().y;
        this.dragBaseY = this.content ? this.content.position.y : 0;
    }

    private onDragMove(e: EventTouch) {
        if (!this.dragging || !this.content) return;
        const dy = e.getUILocation().y - this.dragStartY;
        this.dragMoved = Math.max(this.dragMoved, Math.abs(dy));
        // 往上拖（dy 增大）= 内容整体上移 = y 增大
        const maxUp = Math.max(0, this.contentH - this.viewH);
        const y = Math.max(this.baseTopY, Math.min(this.baseTopY + maxUp, this.dragBaseY + dy));
        this.content.setPosition(0, y, 0);
    }

    private onDragEnd() {
        this.dragging = false;
    }

    // ---------------------------------------------------------------- 交互

    private onCollect(origin?: Node) {
        const got = player.collect();
        if (got.exp > 0 || got.stone > 0) {
            this.refresh();
            // 收完账立刻把头顶数字刷新（不等 10 秒节流）
            this.refreshIdleNumbers();
            if (origin) this.idle!.shrink(origin);
        }

        // 修为已到当前境界上限：提醒去突破
        if (player.exp >= player.need) {
            this.showReminder('修为已满，请前往「突破」进行突破');
            this.node.emit('need-breakthrough');
        }
    }

    private onTask(kind: TaskKind) {
        if (kind === 'sign') {
            const got = player.signToday();
            if (got) {
                this.refresh();
                const parts: string[] = [];
                if (got.exp > 0) parts.push(`+${got.exp} 修为`);
                if (got.stone > 0) parts.push(`+${got.stone} 灵石`);
                if (got.wood > 0) parts.push(`+${got.wood} 青木`);
                this.popText(parts.join('　'), -650);
            }
            return;
        }

        // 今日已领过的任务不再响应点击
        if (player.isTaskDone(kind)) return;

        // 达标 → 领取；没达标 → 前往对应功能
        if (player.canClaim(kind)) {
            if (player.claim(kind)) {
                const items = player.taskReward(kind);
                this.popText(items.map((it) => `${it.name} +${it.count}`).join('　'), -650);
            }
            this.refresh();
            return;
        }
        // 发到 Canvas 上，由 PageManager 负责跳页
        const canvas = this.node.parent;
        if (canvas) canvas.emit('task-goto', kind);
        else this.node.emit('task-goto', kind);
    }

    /** 屏幕中上方的一条提醒，2 秒后自动消失 */
    private showReminder(text: string) {
        const vis = view.getVisibleSize();
        const n = new Node('reminder');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(520, 70);
        this.node.addChild(n);
        n.setPosition(0, vis.height * 0.16, 0);

        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 246);
        g.roundRect(-260, -35, 520, 70, 18);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = colorOf('navActive');
        g.roundRect(-260, -35, 520, 70, 18);
        g.stroke();

        const ln = new Node('text');
        ln.layer = Layers.Enum.UI_2D;
        ln.addComponent(UITransform);
        n.addChild(ln);
        const lb = ln.addComponent(Label);
        lb.string = text;
        lb.fontSize = fs(17);
        lb.lineHeight = fs(22);
        lb.isBold = true;
        lb.color = colorOf('ink');

        const op = n.addComponent(UIOpacity);
        op.opacity = 0;
        tween(op)
            .to(0.2, { opacity: 255 })
            .delay(1.8)
            .to(0.4, { opacity: 0 })
            .call(() => { if (n.isValid) n.destroy(); })
            .start();
    }

    private popText(text: string, y: number) {
        if (!this.content) return;
        const n = new Node('pop');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform);
        this.content.addChild(n);
        n.setPosition(0, y, 0);

        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = fs(22);
        l.lineHeight = fs(26);
        l.isBold = true;
        l.color = colorOf('navActive');

        const op = n.addComponent(UIOpacity);
        tween(n).by(0.8, { position: new Vec3(0, 56, 0) }, { easing: 'quadOut' }).start();
        tween(op).delay(0.3).to(0.6, { opacity: 0 }).call(() => n.destroy()).start();
    }

    // ---------------------------------------------------------------- 刷新

    private refresh() {
        if (!this.idle) return;

        // 灵力
        if (this.spirit) this.spirit.refresh();

        // 任务行
        if (this.tasks) this.tasks.refresh();
    }

    /**
     * 打坐卡头顶的修为/灵石数字：10 秒刷一次（数字一变会放大回弹，0.25s 一刷会一直抖）。
     * 收取 / 切回页面时会立即调一次。
     */
    private refreshIdleNumbers() {
        this.idleNumTimer = 0;
        if (!this.idle) return;
        this.idle.refresh(player.pendingExp() + player.overflowExp(), player.pendingStone(), player.isFull());
    }
}
