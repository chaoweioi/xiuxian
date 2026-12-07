/**
 * 突破页：结算面板（标题 + 双徽章 + 属性/赏赐 + 广告翻倍 + 继续）
 *
 * 只是个普通类：宿主节点、toast、关闭回调由 BreakPanel 构造时传入，
 * 通过 show(res) 展示，内部不持有组件状态。
 */
import {
    Node, UITransform, Sprite, SpriteFrame, Graphics,
    Layers, resources, view, Color, Vec2, Vec3, tween, UIOpacity, EventTouch,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { realmSubIndex } from '../../shared/constants/realms';
import { BreakResult } from '../../shared/services/player-state';
import { addLabel } from '../utils/label-factory';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';

export class BreakResultView {
    /** 炼气徽章 / 小星星（缓存资源帧） */
    private badgeFrame: SpriteFrame | null = null;
    private starFrame: SpriteFrame | null = null;

    constructor(
        /** 宿主节点：结算面板挂到它下面（原 BreakPanel 的 this.node） */
        private readonly host: Node,
        /** 宿主 toast（广告未开放提示） */
        private readonly toast: (text: string) => void,
        /** 面板关闭动画结束：宿主复位 busy 并刷新 */
        private readonly onClosed: () => void,
    ) {}

    /** 结算面板：标题 + 双徽章 + 属性/赏赐 + 广告翻倍 + 继续 */
    show(res: BreakResult) {
        const vis = view.getVisibleSize();

        const root = new Node('breakResult');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(vis.width, vis.height);
        this.host.addChild(root);
        root.setSiblingIndex(this.host.children.length - 1);
        // 面板期间吞掉点击，避免穿透到下面的按钮
        root.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });

        const mask = new Node('mask');
        mask.layer = Layers.Enum.UI_2D;
        mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        root.addChild(mask);
        const mg = mask.addComponent(Graphics);
        mg.fillColor = withAlpha(colorOf('ink'), 150);
        mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        mg.fill();

        const card = new Node('card');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(600, 1000);
        root.addChild(card);
        card.setPosition(0, 20, 0);

        const cg = card.addComponent(Graphics);
        cg.fillColor = colorOf('pillBg', 252);
        cg.roundRect(-300, -500, 600, 1000, 32);
        cg.fill();
        cg.lineWidth = 2;
        cg.strokeColor = withAlpha(colorOf('breakGold'), 150);
        cg.roundRect(-300, -500, 600, 1000, 32);
        cg.stroke();

        // ---------------- 第一层：标题 + 两侧星光
        const title = addLabel(card, '突破成功', 40, colorOf('breakGold'), 0, 418, true);
        // 极淡金色描边 + 阴影光晕，让字从米黄底里跳出来
        title.enableOutline = true;
        title.outlineColor = withAlpha(colorOf('breakGold'), 120);
        title.outlineWidth = 3;
        title.enableShadow = true;
        title.shadowColor = withAlpha(colorOf('breakGold'), 150);
        title.shadowOffset = new Vec2(0, 0);
        title.shadowBlur = 10;

        const sparkles = [
            { x: -198, y: 440, size: 30, a: 245 },
            { x: -248, y: 412, size: 20, a: 205 },
            { x: -172, y: 388, size: 15, a: 175 },
            { x: -228, y: 468, size: 14, a: 185 },
            { x: 198, y: 440, size: 30, a: 245 },
            { x: 248, y: 412, size: 20, a: 205 },
            { x: 172, y: 388, size: 15, a: 175 },
            { x: 228, y: 468, size: 14, a: 185 },
        ];
        for (const sp of sparkles) this.addStar(card, sp.x, sp.y, sp.size, sp.a);

        // ---------------- 第二层：前徽章 → 箭头 → 后徽章
        this.addBadge(card, -170, 272, res.levelFrom, res.realmFrom);
        this.addBadge(card, 170, 272, res.levelTo, res.realmTo);
        this.addArrow(card, 0, 272);

        // ---------------- 第三层：属性与赏赐块
        const block = new Node('statBlock');
        block.layer = Layers.Enum.UI_2D;
        block.addComponent(UITransform).setContentSize(520, 330);
        card.addChild(block);
        block.setPosition(0, -30, 0);
        const bg = block.addComponent(Graphics);
        // 浅灰绿半透明，和米黄主卡片区分开
        bg.fillColor = withAlpha(colorOf('statBg'), 215);
        bg.roundRect(-260, -165, 520, 330, 20);
        bg.fill();

        this.addStatRow(block, '灵力上限', res.staminaTo, res.staminaTo - res.staminaFrom, 104);
        this.addStatRow(block, '挂机收益 / 时', res.idleTo, res.idleTo - res.idleFrom, 40);
        this.addRewardRow(block, '突破赏赐', res.rewardWood, res.rewardStone, -52);

        // ---------------- 第四层：广告翻倍（暂无事件）
        const ad = new Node('adBtn');
        ad.layer = Layers.Enum.UI_2D;
        ad.addComponent(UITransform).setContentSize(460, 84);
        card.addChild(ad);
        ad.setPosition(0, -276, 0);
        const ag = ad.addComponent(Graphics);
        ag.fillColor = withAlpha(colorOf('inkCyan'), 235);
        ag.roundRect(-230, -42, 460, 84, 42);
        ag.fill();
        // 播放三角，暗示这是激励视频
        const play = new Node('play');
        play.layer = Layers.Enum.UI_2D;
        play.addComponent(UITransform).setContentSize(30, 30);
        ad.addChild(play);
        play.setPosition(-128, 0, 0);
        const pg = play.addComponent(Graphics);
        pg.fillColor = Color.WHITE;
        pg.moveTo(-8, 12);
        pg.lineTo(13, 0);
        pg.lineTo(-8, -12);
        pg.close();
        pg.fill();

        const adText = addLabel(ad, '观看视频，双倍赏赐', 19, Color.WHITE, -108, 0, true);
        adText.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        ad.on(Node.EventType.TOUCH_END, () => this.toast('广告功能暂未开放'));

        // ---------------- 第五层：继续
        const ok = new Node('ok');
        ok.layer = Layers.Enum.UI_2D;
        ok.addComponent(UITransform).setContentSize(540, 96);
        card.addChild(ok);
        ok.setPosition(0, -420, 0);
        const og = ok.addComponent(Graphics);
        og.fillColor = withAlpha(colorOf('breakGold'), 255);
        og.roundRect(-270, -48, 540, 96, 48);
        og.fill();
        addLabel(ok, '收下赏赐，继续修行', 20, colorOf('ink'), 0, 0, true);
        ok.on(Node.EventType.TOUCH_END, () => this.closeResult(root));

        // 弹出：0.82 → 1.04 → 1
        card.setScale(0.82, 0.82, 1);
        tween(card)
            .to(0.22, { scale: new Vec3(1.04, 1.04, 1) }, { easing: 'backOut' })
            .to(0.1, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    /** 徽章 + 底部一排小星星（1~10 颗，居中排布） */
    private addBadge(parent: Node, x: number, y: number, level: number, realmName: string) {
        // 徽章上方：境界名
        const name = addLabel(parent, realmName, 16, colorOf('inkCyan'), x, y + 66, true);
        name.node.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);

        const n = new Node('badge');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(80, 80);
        parent.addChild(n);
        n.setPosition(x, y, 0);

        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        if (this.badgeFrame) {
            sp.spriteFrame = this.badgeFrame;
        } else {
            resources.load('icon/炼气期徽章/spriteFrame', SpriteFrame, (err, f) => {
                if (err || !f) {
                    console.warn('[BreakPanel] 炼气期徽章加载失败', err);
                    return;
                }
                this.badgeFrame = f;
                if (sp.isValid) sp.spriteFrame = f;
            });
        }

        // 星星 = 本大境界内的第几小级（最多 10 颗，宽度自适应居中）
        const count = Math.max(1, Math.min(10, realmSubIndex(level - 1)));
        const star = 12;
        const gap = 3;
        const total = count * star + (count - 1) * gap;
        for (let i = 0; i < count; i += 1) {
            const sx = x - total / 2 + star / 2 + i * (star + gap);
            this.addStar(parent, sx, y - 56, star, 255);
        }
    }

    /** 加了发光的大箭头 */
    private addArrow(parent: Node, x: number, y: number) {
        const n = new Node('arrow');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(120, 80);
        parent.addChild(n);
        n.setPosition(x, y, 0);

        const g = n.addComponent(Graphics);
        // 外圈微光
        for (const r of [{ s: 1.0, a: 46, w: 10 }, { s: 1.0, a: 90, w: 4 }]) {
            g.lineWidth = r.w;
            g.strokeColor = withAlpha(colorOf('breakGold'), r.a);
            g.moveTo(-34, 0);
            g.lineTo(18, 0);
            g.stroke();
            g.moveTo(8, 22);
            g.lineTo(42, 0);
            g.lineTo(8, -22);
            g.stroke();
        }
        // 箭头本体
        g.lineWidth = 9;
        g.strokeColor = colorOf('breakGold');
        g.moveTo(-40, 0);
        g.lineTo(18, 0);
        g.stroke();
        g.fillColor = colorOf('breakGold');
        g.moveTo(6, 26);
        g.lineTo(48, 0);
        g.lineTo(6, -26);
        g.close();
        g.fill();

        // 轻微呼吸，暗示方向
        tween(n)
            .to(0.7, { position: new Vec3(x + 8, y, 0) }, { easing: 'sineInOut' })
            .to(0.7, { position: new Vec3(x, y, 0) }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();
    }

    /** 一颗小星星（复用上方资源帧） */
    private addStar(parent: Node, x: number, y: number, size: number, alpha: number) {
        const n = new Node('star');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(size, size);
        parent.addChild(n);
        n.setPosition(x, y, 0);

        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        if (this.starFrame) {
            sp.spriteFrame = this.starFrame;
        } else {
            resources.load('icon/小星星/spriteFrame', SpriteFrame, (err, f) => {
                if (err || !f) {
                    console.warn('[BreakPanel] 小星星加载失败', err);
                    return;
                }
                this.starFrame = f;
                if (sp.isValid) sp.spriteFrame = f;
            });
        }
        const op = n.addComponent(UIOpacity);
        op.opacity = alpha;
    }

    /** 属性一行：左标签，右侧「新数值」+ 绿色 (+增量) */
    private addStatRow(block: Node, label: string, value: number, delta: number, y: number) {
        const l = addLabel(block, label, 15, withAlpha(colorOf('pillText'), 225), -228, y);
        l.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        const v = addLabel(block, `${value}`, 19, colorOf('ink'), 40, y, true);
        v.node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);

        const d = addLabel(block, `(+${delta})`, 16, colorOf('upGreen'), 52, y, true);
        d.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    }

    /** 突破赏赐一行：图标 + x数量 */
    private addRewardRow(block: Node, label: string, wood: number, stone: number, y: number) {
        const l = addLabel(block, `${label}：`, 15, withAlpha(colorOf('pillText'), 225), -228, y);
        l.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        this.addIconAmount(block, 'wood', wood, -70, y);
        this.addIconAmount(block, 'icon/灵石/spriteFrame', stone, 70, y);
    }

    /** 小图标 + 「x数量」（图标左、数字右，整体以 x 为中心）；wood 走 bundles/plants 的青木图 */
    private addIconAmount(parent: Node, path: string, amount: number, x: number, y: number) {
        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(30, 30);
        parent.addChild(icon);
        icon.setPosition(x - 22, y, 0);
        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        if (path === 'wood') {
            sp.trim = true;
            loadPlantFrameByName('青木', (frame) => {
                if (frame && sp.isValid) sp.spriteFrame = frame;
            });
        } else {
            resources.load(path, SpriteFrame, (err, f) => {
                if (!err && f && sp.isValid) sp.spriteFrame = f;
            });
        }

        const t = addLabel(parent, `x${amount}`, 17, colorOf('ink'), x, y, true);
        t.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    }

    private closeResult(root: Node) {
        const op = root.getComponent(UIOpacity) || root.addComponent(UIOpacity);
        tween(op)
            .to(0.16, { opacity: 0 })
            .call(() => {
                if (root.isValid) root.destroy();
                this.onClosed();
            })
            .start();
    }
}
