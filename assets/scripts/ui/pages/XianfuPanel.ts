import {
    _decorator, Component, Node, UITransform, Label, Graphics, Mask, Sprite, SpriteFrame,
    Layers, resources, view, Color, Vec3, tween, Tween, UIOpacity, EventTouch,
} from 'cc';
import { colorOf, withAlpha } from '../../config/GameColors';
import { GAME_CONFIG } from '../../config/GameConfig';
import { NEWS, NewsItem } from '../../config/NewsData';
import { buffs } from '../../core/Buffs';
import { player } from '../../core/GameState';

const { ccclass } = _decorator;

// 布局（设计分辨率 720 宽）
const VIEW_INSET = 20;     // 滚动区左右留白
const TOP_GAP = 240;       // 顶部 HUD 之下
const NAV_H = 120;         // 底部栏高度
const NAV_GAP = 24;        // 底部栏距底
const CARD_W = 660;
const CARD_H = 400;
const CARD2_H = 190;
const CARD3_H = 372;      // 任务卡
const CARD4_H = 444;      // 九州逸闻
const NEWS_ROWS = 4;
const NEWS_ROW_H = 92;
const NEWS_ICON = 44;
const TASK_ROW_H = 86;
const TASK_ICON = 54;
const TASK_PAD = 14;
const CARD_GAP = 20;
const BAR_W = 520;
const BAR_H_BIG = 26;  // 灵力条（粗条，文字在条内）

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

    // 挂机面板
    private expGroup: { node: Node; icon: Node; label: Label } | null = null;
    private stoneGroup: { node: Node; icon: Node; label: Label } | null = null;
    private tip: Node | null = null;

    // 任务行
    private taskRows: { bg: Graphics; label: Label; text: Label; kind: 'sign' | 'wood' | 'plant' | 'meditate' }[] = [];
    private refreshTimer = 0;

    // 灵力
    private stamValue: Label = null!;
    private stamRate: Label = null!;
    private stamTime: Label = null!;
    private stamBarG: Graphics = null!;

    // 序列帧
    private avatarSprite: Sprite | null = null;
    private frames: SpriteFrame[] = [];
    private frameIdx = 0;
    private frameTimer = 0;

    onLoad() {
        this.build();
        this.refresh();

        // 点弹框以外的任何地方都关闭
        this.node.on(Node.EventType.TOUCH_START, this.closeTip, this);
    }

    onDestroy() {
        this.node.off(Node.EventType.TOUCH_START, this.closeTip, this);
    }

    private closeTip() {
        if (this.tip && this.tip.active) this.tip.active = false;
    }

    update(dt: number) {
        // 序列帧
        const fps = GAME_CONFIG.avatarFps;
        if (this.avatarSprite && this.frames.length > 1 && fps > 0) {
            const step = 1 / fps;
            this.frameTimer += dt;
            if (this.frameTimer >= step) {
                this.frameTimer -= step;
                this.frameIdx = (this.frameIdx + 1) % this.frames.length;
                this.avatarSprite.spriteFrame = this.frames[this.frameIdx];
            }
        }

        this.refreshTimer += dt;
        if (this.refreshTimer >= 0.25) {
            this.refreshTimer = 0;
            this.refresh();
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

        this.buildIdleSection(content, viewW);
        this.buildStaminaSection(content);
        this.buildTaskSection(content);
        this.buildNewsSection(content);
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

    // ---------------------------------------------------------------- 挂机打坐

    private buildIdleSection(parent: Node, viewW: number) {
        const card = new Node('IdleCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, 0, 0);

        // 打坐背景图（660×400，正好铺满卡片）
        const bg = new Node('idleBg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform).setContentSize(CARD_W, CARD_H);
        card.addChild(bg);
        bg.setPosition(0, -CARD_H / 2, 0);

        const bgSp = bg.addComponent(Sprite);
        bgSp.sizeMode = Sprite.SizeMode.CUSTOM;
        bgSp.trim = false;
        resources.load('打坐背景/spriteFrame', SpriteFrame, (err, frame) => {
            if (err || !frame) {
                console.warn('[XianfuPanel] 打坐背景加载失败', err);
                return;
            }
            bgSp.spriteFrame = frame;
        });

        // 薄白遮罩 + 描边，保证文字可读
        const veil = new Node('idleVeil');
        veil.layer = Layers.Enum.UI_2D;
        veil.addComponent(UITransform).setContentSize(CARD_W, CARD_H);
        card.addChild(veil);
        veil.setPosition(0, -CARD_H / 2, 0);
        const cg = veil.addComponent(Graphics);
        cg.fillColor = withAlpha(Color.WHITE, 66);
        cg.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26);
        cg.stroke();

        // 标题
        this.addLabel(card, '挂机打坐', 26, colorOf('ink'), -CARD_W / 2 + 28, -38, 0, 0.5, true);
        this.addLabel(card, '仙府灵气', 14, withAlpha(colorOf('ink'), 140), CARD_W / 2 - 58, -38, 1, 0.5);

        // 序列帧角色
        const holder = new Node('idleAvatar');
        holder.layer = Layers.Enum.UI_2D;
        holder.addComponent(UITransform).setContentSize(178, 201);
        card.addChild(holder);
        holder.setPosition(0, -230, 0);

        const sp = holder.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        this.avatarSprite = sp;

        resources.loadDir('frames_avatar', SpriteFrame, (err, frames) => {
            if (err || !frames || frames.length === 0) {
                console.warn('[XianfuPanel] 序列帧加载失败', err);
                return;
            }
            frames.sort((a, b) => (a.name < b.name ? -1 : 1));
            this.frames = frames;
            sp.spriteFrame = frames[0];
            const s = frames[0].originalSize;
            const k = Math.max(178 / s.width, 201 / s.height);
            holder.getComponent(UITransform)!.setContentSize(s.width * k, s.height * k);
        });

        // 头顶左右两个计数：点任意一个即收取
        this.expGroup = this.makeResCounter(card, '修为', -95, -110);
        this.stoneGroup = this.makeResCounter(card, '灵石', 95, -110);

        // 右下角说明按钮
        const help = new Node('help');
        help.layer = Layers.Enum.UI_2D;
        help.addComponent(UITransform).setContentSize(28, 28);
        card.addChild(help);
        help.setPosition(CARD_W / 2 - 28, -28, 0);

        const hg = help.addComponent(Graphics);
        hg.fillColor = withAlpha(Color.WHITE, 215);
        hg.circle(0, 0, 14);
        hg.fill();
        hg.lineWidth = 1.5;
        hg.strokeColor = colorOf('ink', 90);
        hg.circle(0, 0, 14);
        hg.stroke();

        const hq = new Node('q');
        hq.layer = Layers.Enum.UI_2D;
        hq.addComponent(UITransform);
        help.addChild(hq);
        const hl = hq.addComponent(Label);
        hl.string = '?';
        hl.fontSize = 17;
        hl.lineHeight = 20;
        hl.isBold = true;
        hl.color = colorOf('ink');

        // 说明浮层
        const tip = new Node('tip');
        tip.layer = Layers.Enum.UI_2D;
        tip.addComponent(UITransform).setContentSize(470, 150);
        card.addChild(tip);
        tip.setPosition(0, -190, 0);
        tip.active = false;
        this.tip = tip;

        const tipBg = new Node('tipBg');
        tipBg.layer = Layers.Enum.UI_2D;
        tipBg.addComponent(UITransform).setContentSize(470, 150);
        tip.addChild(tipBg);
        const tg2 = tipBg.addComponent(Graphics);
        tg2.fillColor = withAlpha(Color.WHITE, 246);
        tg2.roundRect(-235, -75, 470, 150, 16);
        tg2.fill();
        tg2.lineWidth = 1.5;
        tg2.strokeColor = colorOf('ink', 40);
        tg2.roundRect(-235, -75, 470, 150, 16);
        tg2.stroke();

        const tipLines = [
            `挂机产出　修为 +${GAME_CONFIG.idleExpPerHour} / 时　灵石 +${GAME_CONFIG.idleStonePerHour} / 时`,
            `最多累积 ${GAME_CONFIG.idleCapHours} 小时，满了停止增长`,
            '回来点「收取」入账，别浪费',
        ];
        // 点浮层本身不触发“外部关闭”，但点它也会收起
        tip.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        tipLines.forEach((t, i) => {
            this.addLabel(tip, t, 14, colorOf('ink'), 0, 46 - i * 32, 0.5, 0.5);
        });

        // 问号自身的点击不冒泡到 Canvas，否则会先被外部关闭再被这里重新打开（闪一下）
        help.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        help.on(Node.EventType.TOUCH_END, () => { tip.active = !tip.active; });
        tip.on(Node.EventType.TOUCH_END, () => { tip.active = false; });

    }

    private onCollect(origin?: Node) {
        const got = player.collect();
        if (got.exp > 0 || got.stone > 0) {
            this.refresh();
            if (origin) this.shrink(origin);
        }

        // 修为已到当前境界上限：提醒去突破
        if (player.exp >= player.need) {
            this.showReminder('修为已满，请前往「突破」进行突破');
            this.node.emit('need-breakthrough');
        }
    }

    /** 收取时被点的那组先缩一下再弹回 */
    private shrink(node: Node) {
        Tween.stopAllByTarget(node);
        node.setScale(1, 1, 1);
        tween(node)
            .to(0.07, { scale: new Vec3(0.78, 0.78, 1) })
            .to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
    }

    /** 头顶资源计数：图标 + 数字，点它就收取 */
    private makeResCounter(parent: Node, iconName: string, x: number, y: number): { node: Node; icon: Node; label: Label } {
        const g = new Node('counter_' + iconName);
        g.layer = Layers.Enum.UI_2D;
        g.addComponent(UITransform).setContentSize(170, 56);
        parent.addChild(g);
        g.setPosition(x, y, 0);

        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(40, 40);
        g.addChild(icon);

        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        resources.load(`icon/${iconName}/spriteFrame`, SpriteFrame, (err, frame) => {
            if (!err && frame) sp.spriteFrame = frame;
            else console.warn(`[XianfuPanel] ${iconName}图标加载失败`, err);
        });

        const lab = this.addLabel(g, '0', 28, colorOf('ink'), 0, 0, 0, 0.5, true);

        const c = { node: g, icon, label: lab };
        this.layoutCounter(c, '0');

        // 默认动效：图标轻微呼吸缩放
        tween(icon)
            .to(0.9, { scale: new Vec3(1.09, 1.09, 1) }, { easing: 'sineInOut' })
            .to(0.9, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();

        g.on(Node.EventType.TOUCH_END, () => {
            if (this.dragMoved > 10) return;
            this.onCollect(g);
        });

        return c;
    }

    /** 图标 + 数字整体居中 */
    private layoutCounter(c: { icon: Node; label: Label }, text: string) {
        const iconW = 40;
        const gap = 10;
        const textW = Math.max(18, text.length * 17);
        const total = iconW + gap + textW;

        c.icon.setPosition(-total / 2 + iconW / 2, 0, 0);
        const lt = c.label.node.getComponent(UITransform);
        if (lt) lt.setAnchorPoint(0, 0.5);
        c.label.node.setPosition(-total / 2 + iconW + gap, 0, 0);
    }

    /** 数字变化时放大回弹 */
    private pulse(node: Node) {
        Tween.stopAllByTarget(node);
        node.setScale(1, 1, 1);
        tween(node)
            .to(0.1, { scale: new Vec3(1.18, 1.18, 1) })
            .to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
            .start();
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
        g.fillColor = withAlpha(Color.WHITE, 246);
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
        lb.fontSize = 17;
        lb.lineHeight = 22;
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
        l.fontSize = 22;
        l.lineHeight = 26;
        l.isBold = true;
        l.color = colorOf('navActive');

        const op = n.addComponent(UIOpacity);
        tween(n).by(0.8, { position: new Vec3(0, 56, 0) }, { easing: 'quadOut' }).start();
        tween(op).delay(0.3).to(0.6, { opacity: 0 }).call(() => n.destroy()).start();
    }

    // ---------------------------------------------------------------- 灵力

    private buildStaminaSection(parent: Node) {
        const card = new Node('StaminaCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD2_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP), 0);

        // 灵力背景图（660×190，正好铺满卡片，四角已切圆角）
        const bg = new Node('stamBg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform).setContentSize(CARD_W, CARD2_H);
        card.addChild(bg);
        bg.setPosition(0, -CARD2_H / 2, 0);

        const bgSp = bg.addComponent(Sprite);
        bgSp.sizeMode = Sprite.SizeMode.CUSTOM;
        bgSp.trim = false;
        resources.load('灵力背景/spriteFrame', SpriteFrame, (err, frame) => {
            if (err || !frame) {
                console.warn('[XianfuPanel] 灵力背景加载失败', err);
                return;
            }
            bgSp.spriteFrame = frame;
        });

        // 薄白遮罩 + 圆角描边
        const veil = new Node('stamVeil');
        veil.layer = Layers.Enum.UI_2D;
        veil.addComponent(UITransform).setContentSize(CARD_W, CARD2_H);
        card.addChild(veil);
        veil.setPosition(0, -CARD2_H / 2, 0);
        const cg = veil.addComponent(Graphics);
        cg.fillColor = withAlpha(Color.WHITE, 66);
        cg.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
        cg.stroke();

        this.addLabel(card, '灵力', 26, colorOf('ink'), -CARD_W / 2 + 28, -34, 0, 0.5, true);
        this.stamRate = this.addLabel(card, '', 14, withAlpha(colorOf('ink'), 140), CARD_W / 2 - 28, -34, 1, 0.5);

        this.stamValue = this.addLabel(card, '', 30, colorOf('ink'), 0, -74, 0.5, 0.5, true);
        this.addLabel(card,
            `每 5 分钟 +1`,
            13, withAlpha(colorOf('ink'), 150), 0, -104);

        const track = new Node('stamTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(BAR_W, BAR_H_BIG);
        card.addChild(track);
        track.setPosition(0, -132, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('ink', 26);
        tg.roundRect(-BAR_W / 2, -BAR_H_BIG / 2, BAR_W, BAR_H_BIG, BAR_H_BIG / 2);
        tg.fill();

        const fill = new Node('stamFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(BAR_W, BAR_H_BIG);
        ft.setAnchorPoint(0, 0.5);
        card.addChild(fill);
        fill.setPosition(-BAR_W / 2, -132, 0);
        this.stamBarG = fill.addComponent(Graphics);

        this.stamTime = this.addLabel(card, '', 13, colorOf('ink'), 0, -132);
        this.stamTime.enableOutline = true;
        this.stamTime.outlineColor = withAlpha(Color.WHITE, 120);
        this.stamTime.outlineWidth = 2;
        this.addLabel(card,
            `砍树 -${GAME_CONFIG.chopCost}　种田 -${GAME_CONFIG.plantCost}`,
            13, withAlpha(colorOf('ink'), 120), 0, -168);
    }

    // ---------------------------------------------------------------- 任务

    private buildTaskSection(parent: Node) {
        const card = new Node('TaskCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD3_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP + CARD2_H + CARD_GAP), 0);

        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(Color.WHITE, 215);
        cg.roundRect(-CARD_W / 2, -CARD3_H, CARD_W, CARD3_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 18);
        cg.roundRect(-CARD_W / 2 + 1, -CARD3_H + 1, CARD_W - 2, CARD3_H - 2, 25);
        cg.stroke();

        const defs = [
            { icon: '签到', kind: 'sign' as const },
            { icon: '伐木斧头', kind: 'wood' as const },
            { icon: '种植', kind: 'plant' as const },
            { icon: '打坐', kind: 'meditate' as const },
        ];

        for (let i = 0; i < defs.length; i++) {
            const def = defs[i];
            const rowY = -(TASK_PAD + TASK_ROW_H / 2 + i * TASK_ROW_H);

            const icon = new Node('taskIcon');
            icon.layer = Layers.Enum.UI_2D;
            icon.addComponent(UITransform).setContentSize(TASK_ICON, TASK_ICON);
            card.addChild(icon);
            icon.setPosition(-CARD_W / 2 + 20 + TASK_ICON / 2, rowY, 0);

            const sp = icon.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = false;
            resources.load(`icon/${def.icon}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (err || !frame) {
                    console.warn(`[XianfuPanel] 任务图标加载失败：${def.icon}`, err);
                    return;
                }
                sp.spriteFrame = frame;
            });

            const text = this.addLabel(card, '', 16, colorOf('ink'),
                -CARD_W / 2 + 20 + TASK_ICON + 16, rowY, 0, 0.5);

            const btn = new Node('taskBtn');
            btn.layer = Layers.Enum.UI_2D;
            btn.addComponent(UITransform).setContentSize(116, 52);
            card.addChild(btn);
            btn.setPosition(CARD_W / 2 - 20 - 58, rowY, 0);

            const bg = btn.addComponent(Graphics);
            const lab = this.addLabel(btn, '领取', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);

            btn.on(Node.EventType.TOUCH_END, () => this.onTaskBtn(def.kind));

            this.taskRows.push({ bg, label: lab, text, kind: def.kind });
        }
    }

    private onTaskBtn(kind: 'sign' | 'wood' | 'plant' | 'meditate') {
        if (kind === 'sign') {
            const got = player.signToday();
            if (got) {
                this.refresh();
                const parts: string[] = [];
                if (got.exp > 0) parts.push(`+${got.exp} 修为`);
                if (got.stone > 0) parts.push(`+${got.stone} 灵石`);
                if (got.wood > 0) parts.push(`+${got.wood} 灵木`);
                this.popText(parts.join('　'), -650);
            }
            return;
        }

        // 达标 → 领取；没达标 → 前往对应功能
        if (player.canClaim(kind)) {
            player.claim(kind);
            this.refresh();
            return;
        }
        // 发到 Canvas 上，由 PageManager 负责跳页
        const canvas = this.node.parent;
        if (canvas) canvas.emit('task-goto', kind);
        else this.node.emit('task-goto', kind);
    }

    // ---------------------------------------------------------------- 九州逸闻

    private buildNewsSection(parent: Node) {
        const card = new Node('NewsCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD4_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP + CARD2_H + CARD_GAP + CARD3_H + CARD_GAP), 0);

        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(Color.WHITE, 215);
        cg.roundRect(-CARD_W / 2, -CARD4_H, CARD_W, CARD4_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 18);
        cg.roundRect(-CARD_W / 2 + 1, -CARD4_H + 1, CARD_W - 2, CARD4_H - 2, 25);
        cg.stroke();

        this.addLabel(card, '九州逸闻', 26, colorOf('ink'), -CARD_W / 2 + 28, -38, 0, 0.5, true);
        this.addLabel(card, '修仙界日报', 13, withAlpha(colorOf('ink'), 140), CARD_W / 2 - 28, -38, 1, 0.5);

        // 今日世界事件置顶，其余随机
        const daily = buffs.dailyEvent();
        const rest = this.pickNews(daily ? NEWS_ROWS - 1 : NEWS_ROWS, daily ? [daily.id] : []);
        const picks = daily ? [daily, ...rest] : rest;

        for (let i = 0; i < picks.length; i++) {
            this.buildNewsRow(card, picks[i], -(64 + NEWS_ROW_H / 2 + i * NEWS_ROW_H));
        }
    }

    private buildNewsRow(card: Node, item: NewsItem, y: number) {
        const row = new Node('news_' + item.id);
        row.layer = Layers.Enum.UI_2D;
        row.addComponent(UITransform).setContentSize(CARD_W - 24, NEWS_ROW_H);
        card.addChild(row);
        row.setPosition(0, y, 0);

        const hit = row.addComponent(Graphics);
        hit.fillColor = new Color(0, 0, 0, 2);
        hit.rect(-(CARD_W - 24) / 2, -NEWS_ROW_H / 2, CARD_W - 24, NEWS_ROW_H);
        hit.fill();

        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(NEWS_ICON, NEWS_ICON);
        row.addChild(icon);
        icon.setPosition(-CARD_W / 2 + 22 + NEWS_ICON / 2, 0, 0);

        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        resources.load(`icon/${item.icon}/spriteFrame`, SpriteFrame, (err, frame) => {
            if (!err && frame) sp.spriteFrame = frame;
        });

        const textX = -CARD_W / 2 + 90;
        this.addLabel(row, item.time, 11, withAlpha(colorOf('ink'), 130), textX, 26, 0, 0.5);
        if (item.buff) {
            this.addLabel(row, '今日活动', 10, colorOf('navActive'), textX + 90, 26, 0, 0.5, true);
        }
        this.addLabel(row, item.title, 15, colorOf('ink'), textX, 4, 0, 0.5, true);

        const content = item.buff
            ? item.content.replace(/\{buffPct\}/g, String(Math.round(item.buff.value * 100)))
            : item.content;
        this.addWrapped(row, content, 12, withAlpha(colorOf('ink'), 190), textX, -14, 520);

        row.on(Node.EventType.TOUCH_END, () => {
            if (this.dragMoved > 10) return;
            if (!item.link) return;
            const canvas = this.node.parent;
            if (canvas) canvas.emit('news-goto', item.link.page);
        });
    }

    /** 随机取 n 条不重复新闻 */
    private pickNews(n: number, excludeIds: string[] = []): NewsItem[] {
        const pool = NEWS.filter((x) => !excludeIds.includes(x.id));
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return pool.slice(0, Math.min(n, pool.length));
    }

    /** 自动换行的文本（宽度固定，高度自适应） */
    private addWrapped(
        parent: Node, text: string, size: number, color: Color, x: number, y: number, width: number,
    ): Label {
        const n = new Node('text');
        n.layer = Layers.Enum.UI_2D;
        const t = n.addComponent(UITransform);
        t.setContentSize(width, 0);
        t.setAnchorPoint(0, 1);
        parent.addChild(n);
        n.setPosition(x, y, 0);

        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = size;
        l.lineHeight = Math.round(size * 1.35);
        l.color = color;
        l.overflow = Label.Overflow.RESIZE_HEIGHT;
        l.enableWrapText = true;
        l.horizontalAlign = Label.HorizontalAlign.LEFT;
        return l;
    }

    // ---------------------------------------------------------------- 刷新

    private refresh() {
        if (!this.expGroup) return;

        const pe = player.pendingExp();
        const ps = player.pendingStone();
        const full = player.isFull();

        // 头顶计数：数值变了就放大回弹
        const expText = String(pe);
        if (this.expGroup.label.string !== expText) {
            this.expGroup.label.string = expText;
            this.expGroup.label.color = full ? colorOf('navActive') : colorOf('ink');
            this.layoutCounter(this.expGroup, expText);
            this.pulse(this.expGroup.node);
        }
        const stoneText = String(ps);
        if (this.stoneGroup && this.stoneGroup.label.string !== stoneText) {
            this.stoneGroup.label.string = stoneText;
            this.stoneGroup.label.color = full ? colorOf('navActive') : colorOf('ink');
            this.layoutCounter(this.stoneGroup, stoneText);
            this.pulse(this.stoneGroup.node);
        }

        // 灵力
        const st = player.staminaNow();
        const stMax = player.staminaMax;
        this.stamValue.string = `${st} / ${stMax}`;
        this.stamRate.string = `+${player.regenPerHour()} / 时`;
        const left = player.secondsToFull();
        if (left <= 0) {
            this.stamTime.string = '灵力已满';
        } else {
            const lh = Math.floor(left / 3600);
            const lm = Math.ceil((left % 3600) / 60);
            this.stamTime.string = `约 ${lh > 0 ? lh + ' 时 ' : ''}${lm} 分回满`;
        }
        const stRatio = stMax > 0 ? Math.min(1, st / stMax) : 0;
        const sg = this.stamBarG;
        sg.clear();
        if (stRatio > 0.005) {
            sg.fillColor = colorOf(stRatio >= 0.999 ? 'barFillFull' : 'barFill');
            sg.roundRect(0, -BAR_H_BIG / 2, BAR_W * stRatio, BAR_H_BIG, BAR_H_BIG / 2);
            sg.fill();
        }

        // 任务行
        for (const r of this.taskRows) {
            let text = '';
            let btnText = '领取';
            let enabled = false;

            let grayText = false;

            if (r.kind === 'sign') {
                text = '今日签到';
                const signed = player.hasSignedToday();
                btnText = signed ? '已签到' : '签到';
                enabled = !signed;
                grayText = signed;
            } else {
                if (r.kind === 'wood') text = `伐木　${player.woodTimes} / ${GAME_CONFIG.woodNeed} 次`;
                else if (r.kind === 'plant') text = `种植　${player.plantTimes} / ${GAME_CONFIG.plantNeed} 次`;
                else text = `打坐修为　${player.meditateExp} / ${GAME_CONFIG.meditateNeed}`;

                enabled = player.canClaim(r.kind);
                btnText = enabled ? '领取' : '前往';
            }

            r.text.string = text;
            r.label.string = btnText;
            r.label.color = grayText ? withAlpha(colorOf('ink'), 110)
                : (enabled ? colorOf('ink') : withAlpha(colorOf('ink'), 200));

            r.bg.clear();
            r.bg.fillColor = enabled ? colorOf('navActive') : withAlpha(colorOf('ink'), 22);
            r.bg.roundRect(-58, -26, 116, 52, 16);
            r.bg.fill();
        }

    }

    // ---------------------------------------------------------------- 工具

    private addLabel(
        parent: Node, text: string, size: number, color: Color,
        x: number, y: number, ax = 0.5, ay = 0.5, bold = false,
    ): Label {
        const n = new Node('label');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform);
        parent.addChild(n);
        n.setPosition(x, y, 0);
        n.getComponent(UITransform)!.setAnchorPoint(ax, ay);
        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = size;
        l.lineHeight = Math.round(size * 1.25);
        l.color = color;
        l.isBold = bold;
        l.horizontalAlign = ax === 0 ? Label.HorizontalAlign.LEFT
            : (ax === 1 ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER);
        return l;
    }
}
