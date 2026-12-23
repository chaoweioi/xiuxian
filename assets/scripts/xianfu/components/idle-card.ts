import {
    Node, UITransform, Label, Graphics, Sprite, SpriteFrame, Mask,
    Layers, resources, Color, Vec3, tween, Tween, EventTouch,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { GAME_CONFIG, fs } from '../../shared/constants/game-config';
import { player } from '../../shared/services/player-state';
import { CARD_W, CARD_H } from '../constants/xianfu-layout';
import { addLabel } from './ui-kit';

/** 挂机卡与页面之间的依赖，用回调显式传入 */
export interface IdleCardHost {
    /** 当前拖拽位移（点计数时用于过滤误触） */
    dragMoved(): number;
    /** 点资源计数即收取 */
    onCollect(origin: Node): void;
}

/**
 * 挂机打坐卡：背景、序列帧小人、法阵氛围、修为/灵石计数、说明浮层
 */
export class IdleCard {
    private expGroup: { node: Node; icon: Node; label: Label } | null = null;
    private stoneGroup: { node: Node; icon: Node; label: Label } | null = null;
    private tip: Node | null = null;
    /** 说明浮层第一行（挂机产出数值会随境界 / 灵脉升级变化） */
    private tipValueLabel: Label | null = null;

    // 序列帧
    private avatarSprite: Sprite | null = null;
    private frames: SpriteFrame[] = [];
    private frameIdx = 0;
    private frameTimer = 0;

    constructor(private host: IdleCardHost) {}

    build(parent: Node) {
        const card = new Node('IdleCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, 0, 0);

        // 圆角裁剪：先建 Graphics 再挂 Mask，Mask 复用这个 Graphics 当 stencil
        const clip = new Node('idleClip');
        clip.layer = Layers.Enum.UI_2D;
        clip.addComponent(UITransform).setContentSize(CARD_W, CARD_H);
        card.addChild(clip);
        clip.setPosition(0, -CARD_H / 2, 0);
        const stencil = clip.addComponent(Graphics);
        const clipMask = clip.addComponent(Mask);
        clipMask.type = Mask.Type.GRAPHICS_STENCIL;
        const drawStencil = () => {
            if (!clip.isValid || !stencil.isValid) return;
            stencil.clear();
            stencil.fillColor = colorOf('onAccent');
            stencil.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26);
            stencil.fill();
        };
        drawStencil();
        setTimeout(drawStencil, 0);

        // 打坐背景图（660×400，正好铺满卡片）
        const bg = new Node('idleBg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform).setContentSize(CARD_W, CARD_H);
        clip.addChild(bg);
        bg.setPosition(0, 0, 0);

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
        // 薄白遮罩 + 描边，保证文字可读
        cg.fillColor = withAlpha(colorOf('veil'), 66);
        cg.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26);
        cg.stroke();

        // 标题
        addLabel(card, '挂机打坐', 26, colorOf('ink'), -CARD_W / 2 + 28, -38, 0, 0.5, true);
        addLabel(card, '仙府灵气', 14, withAlpha(colorOf('ink'), 140), CARD_W / 2 - 58, -38, 1, 0.5);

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
        hg.fillColor = withAlpha(colorOf('cardBg'), 215);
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
        hl.fontSize = fs(17);
        hl.lineHeight = fs(20);
        hl.isBold = true;
        hl.color = colorOf('ink');

        // 说明浮层：高度按内容行数收（上下内边距 18 + 每行 32）
        const TIP_W = 470;
        const TIP_LINE_H = 32;
        const TIP_PAD_Y = 18;
        const TIP_LINE_COUNT = 2;
        const TIP_H = TIP_PAD_Y * 2 + TIP_LINE_COUNT * TIP_LINE_H;
        const tip = new Node('tip');
        tip.layer = Layers.Enum.UI_2D;
        tip.addComponent(UITransform).setContentSize(TIP_W, TIP_H);
        card.addChild(tip);
        tip.setPosition(0, -190, 0);
        tip.active = false;
        this.tip = tip;

        const tipBg = new Node('tipBg');
        tipBg.layer = Layers.Enum.UI_2D;
        tipBg.addComponent(UITransform).setContentSize(TIP_W, TIP_H);
        tip.addChild(tipBg);
        const tg2 = tipBg.addComponent(Graphics);
        tg2.fillColor = withAlpha(colorOf('cardBg'), 246);
        tg2.roundRect(-TIP_W / 2, -TIP_H / 2, TIP_W, TIP_H, 16);
        tg2.fill();
        tg2.lineWidth = 1.5;
        tg2.strokeColor = colorOf('ink', 40);
        tg2.roundRect(-TIP_W / 2, -TIP_H / 2, TIP_W, TIP_H, 16);
        tg2.stroke();

        const lineY0 = TIP_H / 2 - TIP_PAD_Y - TIP_LINE_H / 2;
        this.tipValueLabel = addLabel(tip, '', 14, colorOf('ink'), 0, lineY0, 0.5, 0.5);
        addLabel(tip, `最多累积 ${GAME_CONFIG.idleCapHours} 小时，满了停止增长`, 14, colorOf('ink'), 0, lineY0 - TIP_LINE_H, 0.5, 0.5);
        this.refreshTip();
        // 点浮层本身不触发“外部关闭”，但点它也会收起
        tip.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });

        // 问号自身的点击不冒泡到 Canvas，否则会先被外部关闭再被这里重新打开（闪一下）
        help.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        help.on(Node.EventType.TOUCH_END, () => {
            this.refreshTip();
            tip.active = !tip.active;
        });
        tip.on(Node.EventType.TOUCH_END, () => { tip.active = false; });
    }

    /** 刷新说明浮层里的挂机产出数值（境界突破 / 灵脉升级后都要跟着变） */
    refreshTip() {
        if (!this.tipValueLabel || !this.tipValueLabel.isValid) return;
        this.tipValueLabel.string =
            `挂机产出　修为 +${(player.cultivateSpeed() * 3600).toFixed(4)} / 时　灵石 +${player.idleStonePerHour()} / 时`;
    }

    /** 序列帧播放 */
    update(dt: number) {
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
    }

    closeTip() {
        if (this.tip && this.tip.active) this.tip.active = false;
    }

    /** 收取时被点的那组先缩一下再弹回 */
    shrink(node: Node) {
        Tween.stopAllByTarget(node);
        node.setScale(1, 1, 1);
        tween(node)
            .to(0.07, { scale: new Vec3(0.78, 0.78, 1) })
            .to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();
    }

    /** 头顶资源计数：数值变了就放大回弹 */
    refresh(pe: number, ps: number, full: boolean) {
        if (!this.expGroup) return;
        this.refreshTip();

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

        const lab = addLabel(g, '0', 28, colorOf('ink'), 0, 0, 0, 0.5, true);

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
            if (this.host.dragMoved() > 10) return;
            this.host.onCollect(g);
        });

        return c;
    }

    /** 图标 + 数字整体居中 */
    private layoutCounter(c: { icon: Node; label: Label }, text: string) {
        const iconW = 40;
        const gap = 10;
        const textW = Math.max(22, text.length * 21);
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
}
