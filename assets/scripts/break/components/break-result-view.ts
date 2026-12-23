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
import { realmBadgeName, realmSubIndex, realmTierIndex } from '../../shared/constants/realms';
import { realmUnlockGroups, RealmUnlockGroup } from '../../shared/constants/realm-unlocks';
import { BreakResult } from '../../shared/services/player-state';
import { addLabel } from '../utils/label-factory';
import { loadBundleFrame, loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { fs } from '../../shared/constants/game-config';

export class BreakResultView {
    /** 小星星（缓存资源帧） */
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

        // ---------------- 第三层：属性 + 赏赐 + 本境界解锁内容
        const BLOCK_H = 384;
        const block = new Node('statBlock');
        block.layer = Layers.Enum.UI_2D;
        block.addComponent(UITransform).setContentSize(520, BLOCK_H);
        card.addChild(block);
        block.setPosition(0, -2, 0);
        const bg = block.addComponent(Graphics);
        // 浅灰绿半透明，和米黄主卡片区分开
        bg.fillColor = withAlpha(colorOf('statBg'), 215);
        bg.roundRect(-260, -BLOCK_H / 2, 520, BLOCK_H, 20);
        bg.fill();

        // 第 1~4 行：修为上限 / 打坐修为每秒 / 灵力上限 / 灵力恢复每秒
        this.addStatRow(block, '修为上限', res.expNeed, res.expNeed - res.needFrom, 140);
        this.addStatRow(block, '打坐修为/秒', res.speedTo, res.speedTo - res.speedFrom, 106);
        this.addStatRow(block, '灵力上限', res.staminaTo, res.staminaTo - res.staminaFrom, 72);
        this.addStatRow(block, '灵力恢复/秒', res.recoveryTo, res.recoveryTo - res.recoveryFrom, 38);

        // 分隔线
        bg.lineWidth = 1;
        bg.strokeColor = withAlpha(colorOf('pillText'), 35);
        bg.moveTo(-230, 16);
        bg.lineTo(230, 16);
        bg.stroke();

        // 突破赏赐：数值直接取本次实际入账的 rewardWood / rewardStone
        const ROW_STEP = 30;
        this.addRewardRow(block, '突破赏赐', res.rewardWood, res.rewardStone, -4);

        // 赏赐里的种子：与本次实际加到 player.seeds 的数据同源
        const hasSeeds = !!res.rewardSeeds && res.rewardSeeds.length > 0;
        if (hasSeeds) this.addSeedRewardRow(block, res.rewardSeeds, -4 - ROW_STEP);
        const lastRewardY = hasSeeds ? -4 - ROW_STEP : -4;

        // 第 5 行：按突破后大境界取本档解锁内容（种植 / 砍伐 / 钓鱼 / 丹方）
        const targetTier = realmTierIndex(res.levelTo - 1);
        const groups = realmUnlockGroups(targetTier);
        const groupsY = lastRewardY - ROW_STEP;

        const bottomLineY = (lastRewardY + groupsY) / 2;
        bg.strokeColor = withAlpha(colorOf('pillText'), 35);
        bg.moveTo(-230, bottomLineY);
        bg.lineTo(230, bottomLineY);
        bg.stroke();

        for (let i = 0; i < groups.length; i += 1) {
            this.addUnlockRow(block, groups[i], groupsY - i * ROW_STEP);
        }

        // 修为溢出转结：仅本次突破带出多余修为时显示
        if (res.carryExp > 0) {
            const pct = Math.round(res.carryRate * 100);
            const carryY = groupsY - groups.length * ROW_STEP;
            addLabel(
                block,
                `当前多余 ${res.carryExp} 修为，已按 ${pct}% 自动转结到【${res.carryRealm}】：+${res.carryGained}`,
                12,
                colorOf('inkCyan'),
                0,
                carryY,
            );
        }

        // ---------------- 第四层：广告翻倍（暂无事件）
        const ad = new Node('adBtn');
        ad.layer = Layers.Enum.UI_2D;
        ad.addComponent(UITransform).setContentSize(360, 64);
        card.addChild(ad);
        ad.setPosition(0, -276, 0);
        const ag = ad.addComponent(Graphics);
        ag.fillColor = withAlpha(colorOf('inkCyan'), 235);
        ag.roundRect(-180, -32, 360, 64, 32);
        ag.fill();
        // 播放三角，暗示这是激励视频
        const play = new Node('play');
        play.layer = Layers.Enum.UI_2D;
        play.addComponent(UITransform).setContentSize(24, 24);
        ad.addChild(play);
        play.setPosition(-112, 0, 0);
        const pg = play.addComponent(Graphics);
        pg.fillColor = colorOf('onAccent');
        pg.moveTo(-6, 10);
        pg.lineTo(10, 0);
        pg.lineTo(-6, -10);
        pg.close();
        pg.fill();

        const adText = addLabel(ad, '观看视频，双倍赏赐', 17, colorOf('onAccent'), -92, 0, true);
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

        // 按所属大境界取徽章（bundles/icons）；仙界 / 圣境暂无图，只显示境界名与星星
        const badgeName = realmBadgeName(level - 1);
        if (badgeName) {
            const n = new Node('badge');
            n.layer = Layers.Enum.UI_2D;
            n.addComponent(UITransform).setContentSize(80, 80);
            parent.addChild(n);
            n.setPosition(x, y, 0);

            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = false;
            loadBundleFrame(`icons/${badgeName}`, (f) => {
                if (!f) {
                    console.warn('[BreakPanel] 境界徽章加载失败', badgeName);
                    return;
                }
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

    /** 赏赐种子一行：图标 + 「种子名 xN」 */
    private addSeedRewardRow(
        block: Node,
        seeds: Array<{ seedId: string; name: string; art: string; count: number }>,
        y: number,
    ) {
        const label = addLabel(block, '解锁种子：', 15, withAlpha(colorOf('pillText'), 225), -228, y);
        label.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        let x = -145;
        for (const seed of seeds) {
            const icon = new Node('rewardSeedIcon');
            icon.layer = Layers.Enum.UI_2D;
            icon.addComponent(UITransform).setContentSize(30, 30);
            block.addChild(icon);
            icon.setPosition(x + 15, y, 0);

            const sp = icon.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadPlantFrameByName(seed.art, (frame) => {
                if (!frame || !sp.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width <= 0 || r.height <= 0) return;
                const k = Math.min(30 / r.width, 30 / r.height);
                icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            });

            const text = `${seed.name} x${seed.count}`;
            const name = addLabel(block, text, 17, colorOf('ink'), x + 36, y, true);
            name.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
            x += 30 + 6 + this.textW(text, fs(17)) + 16;
        }
    }

    /** 本境界解锁的一行：分类名 + 若干「图标 + 名称」 */
    private addUnlockRow(block: Node, group: RealmUnlockGroup, y: number) {
        const label = addLabel(block, `${group.label}：`, 15, withAlpha(colorOf('pillText'), 225), -228, y);
        label.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        let x = -145;
        for (const entry of group.entries) {
            const icon = new Node('unlockIcon');
            icon.layer = Layers.Enum.UI_2D;
            icon.addComponent(UITransform).setContentSize(30, 30);
            block.addChild(icon);
            icon.setPosition(x + 15, y, 0);

            if (entry.plantArt) {
                const sp = icon.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = true;
                loadPlantFrameByName(entry.plantArt, (frame) => {
                    if (!frame || !sp.isValid) return;
                    sp.spriteFrame = frame;
                    const r = frame.rect;
                    if (r.width <= 0 || r.height <= 0) return;
                    const k = Math.min(30 / r.width, 30 / r.height);
                    icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                });
            } else if (entry.bundleIcon) {
                const sp = icon.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = true;
                loadBundleFrame(`icons/${entry.bundleIcon}`, (frame) => {
                    if (!frame || !sp.isValid) return;
                    sp.spriteFrame = frame;
                    const r = frame.rect;
                    if (r.width <= 0 || r.height <= 0) return;
                    const k = Math.min(30 / r.width, 30 / r.height);
                    icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                });
            } else {
                // 还没有丹药美术的普通丹方：画一个占位色点
                const g = icon.addComponent(Graphics);
                g.fillColor = colorOf(entry.colorKey || 'ink');
                g.circle(0, 0, 10);
                g.fill();
            }

            const name = addLabel(block, entry.name, 17, colorOf('ink'), x + 36, y, true);
            name.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
            x += 30 + 6 + this.textW(entry.name, fs(17)) + 16;
        }
    }

    /** 粗估文字宽度：中文按一个字宽，数字按 0.56 字宽 */
    private textW(text: string, size: number): number {
        let w = 0;
        for (let i = 0; i < text.length; i += 1) {
            const c = text.charCodeAt(i);
            w += (c >= 48 && c <= 57) ? size * 0.56 : size;
        }
        return w;
    }

    /** 属性一行：左标签，右侧「新数值」+ 绿色 (+提升百分比) */
    private addStatRow(block: Node, label: string, value: number, delta: number, y: number) {
        const l = addLabel(block, label, 15, withAlpha(colorOf('pillText'), 225), -228, y);
        l.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        const v = addLabel(block, `${this.numText(value)}`, 19, colorOf('ink'), 40, y, true);
        v.node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);

        const prev = value - delta;
        const pct = prev > 0 ? delta / prev * 100 : 0;
        const d = addLabel(block, `(+${this.numText(pct)}%)`, 16, colorOf('upGreen'), 52, y, true);
        d.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    }

    /** 数值文本：最多保留三位小数，去掉多余的 0（适配 0.5 修为/秒、0.112 灵力恢复/秒这类小数） */
    private numText(n: number): string {
        if (!isFinite(n)) return '0';
        return String(Math.round(n * 1000) / 1000);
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
                if (!frame || !sp.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width <= 0 || r.height <= 0) return;
                const k = Math.min(30 / r.width, 30 / r.height);
                icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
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
