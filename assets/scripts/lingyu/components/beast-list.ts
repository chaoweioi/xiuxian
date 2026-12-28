/**
 * 灵域页：万兽栏列表
 *
 * 每个栏位一张 660×230 卡片：左 90×90 灵兽头像（未解锁半透明+小锁）、中间名称/品质/等级/
 * 定位/属性/成长条/境界上限提示、右侧喂食（或出战/休息）与查看按钮。
 */
import {
    Node, UITransform, Graphics, Layers, Color, Sprite, SpriteFrame, resources, view, EventTouch,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import { player, BeastOwnedState } from '../../shared/services/player-state';
import {
    BEASTS, BEAST_SLOTS, BEAST_MAX_LEVEL, QUALITY_COLOR_KEY, beastById, beastCapOfTier,
    BeastDef, BeastSlotDef, BEAST_SATIETY_DRAIN_MS, BEAST_SATIETY_DRAIN_AMOUNT,
} from '../../shared/constants/beasts';
import { realmTierIndex, realmTierLabel } from '../../shared/constants/realms';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { attachOverlay } from './overlay';
import { showBeastFeedDialog } from './beast-feed-dialog';

export interface BeastListHost {
    page: Node;
    viewW: number;
    addLabel: AddLabelFn;
    toast: ToastFn;
    /** 可见栏位数量随境界变化时，把新高度同步给页面 */
    onHeight?: (h: number) => void;
}

const CARD_W = 660;
const CARD_H = 230;
const CARD_R = 22;
const CARD_GAP = 16;
const TOP_PAD = 20;
const BOTTOM_PAD = 20;

const ICON = 90;
const ICON_X = -CARD_W / 2 + 60;         // 左侧头像区宽 120
const ICON_Y = -CARD_H / 2;

const MID_X = -CARD_W / 2 + 120 + 14;    // 中间信息区左边

const TITLE_Y = -36;
const LV_Y = -68;
const ATTR_Y = -98;
const GROW_Y = -128;
const HINT_Y = -166;

const GROW_BAR_W = 60;
const GROW_BAR_H = 10;

const BTN_X = CARD_W / 2 - 70;
const BTN_W = 120;
const BTN_H = 50;
const BTN_MAIN_Y = -96;
const BTN_SUB_Y = -154;

const TAG_W = 56;
const TAG_H = 24;
const ROLE_W = 48;
const ROLE_H = 24;

interface CardRefs {
    card: Node;
}

export class BeastList {
    private panel: Node | null = null;
    private cards: CardRefs[] = [];
    private sig = '';
    private height = 0;
    private built = false;

    constructor(private host: BeastListHost) {}

    private heightOf(count: number): number {
        return TOP_PAD + count * CARD_H + Math.max(0, count - 1) * CARD_GAP + BOTTOM_PAD;
    }

    build(panel: Node): number {
        this.panel = panel;
        this.cards = [];
        this.sig = '';
        this.built = false;
        this.refresh(true);
        return this.height;
    }

    /** 每 0.25s / 切回该 Tab 时检查：数据没变不重建 */
    refresh(force = false) {
        if (!this.panel) return;
        const tier = realmTierIndex(player.realmIndex);
        // 只展示当前大境界已开放的栏位（炼气 1 个、筑基 2 个、金丹 3 个）
        const visible: number[] = [];
        for (let i = 0; i < BEAST_SLOTS.length; i += 1) {
            if (player.beastSlotUnlocked(i)) visible.push(i);
        }
        const sig = JSON.stringify({
            tier,
            visible,
            slots: visible.map((i) => player.beastSlots[i] || ''),
            beasts: player.beasts,
        });
        if (!force && sig === this.sig) return;
        this.sig = sig;

        for (const c of this.panel.children.slice()) c.destroy();
        this.cards = [];
        for (let order = 0; order < visible.length; order += 1) {
            this.cards.push(this.buildCard(visible[order], order));
        }
        const h = this.heightOf(visible.length);
        if (h !== this.height) {
            this.height = h;
            if (this.built) this.host.onHeight?.(h);
        }
        this.built = true;
    }

    private buildCard(slotIndex: number, orderIndex: number): CardRefs {
        const parent = this.panel!;
        const slot: BeastSlotDef = BEAST_SLOTS[slotIndex];
        const unlocked = player.beastSlotUnlocked(slotIndex);
        const beastId = player.beastSlots[slotIndex] || '';
        const def = beastId ? beastById(beastId) : null;
        const state: BeastOwnedState | null = def ? player.beasts[def.id] || null : null;
        const preview = def || BEASTS[0];

        const card = new Node('beast_' + slotIndex);
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setAnchorPoint(0.5, 1);
        ct.setContentSize(CARD_W, CARD_H);
        parent.addChild(card);
        card.setPosition(0, -(TOP_PAD + orderIndex * (CARD_H + CARD_GAP)), 0);

        const g = card.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 255);
        g.roundRect(-CARD_W / 2, -CARD_H, CARD_W, CARD_H, CARD_R);
        g.fill();
        g.lineWidth = 1.2;
        g.strokeColor = withAlpha(colorOf('ink'), 14);
        g.roundRect(-CARD_W / 2 + 1, -CARD_H + 1, CARD_W - 2, CARD_H - 2, CARD_R - 1);
        g.stroke();

        // 右上角品质三角：按灵兽品质上色（浅灰/浅绿/浅蓝/浅金）；空栏位不画
        if (def || (!unlocked && preview)) {
            const TR = 64;
            const inset = 10;
            g.fillColor = colorOf(QUALITY_COLOR_KEY[preview.quality]);
            g.moveTo(CARD_W / 2 - inset, -inset);
            g.lineTo(CARD_W / 2 - inset - TR, -inset);
            g.lineTo(CARD_W / 2 - inset, -inset - TR);
            g.close();
            g.fill();
            // 三角内只显示品质首字：凡品 → 凡、灵品 → 灵、珍品 → 珍、仙品 → 仙
            this.host.addLabel(card, preview.quality.substring(0, 1), 15, withAlpha(colorOf('ink'), 220),
                CARD_W / 2 - inset - 21, -inset - 21, 0.5, 0.5, true);
        }

        if (!unlocked) {
            this.buildLockedCard(card, preview, slot);
            return { card };
        }
        if (!def || !state) {
            this.buildEmptyCard(card, slotIndex);
            return { card };
        }
        this.buildOccupiedCard(card, slotIndex, def, state);
        return { card };
    }

    /** 未解锁栏位：半透明头像 + 小锁，右侧灰字「XX期解锁」 */
    private buildLockedCard(card: Node, preview: BeastDef | null, slot: BeastSlotDef) {
        this.addBeastIcon(card, preview, 110);
        this.addLockIcon(card);
        this.host.addLabel(card, '待解锁栏位', 20, withAlpha(colorOf('ink'), 160), MID_X, TITLE_Y, 0, 0.5, true);
        this.host.addLabel(card, `达到${realmTierLabel(slot.unlockTier)}后开放`, 13,
            withAlpha(colorOf('ink'), 140), MID_X, LV_Y, 0, 0.5);
        this.host.addLabel(card, `${realmTierLabel(slot.unlockTier)}解锁`, 14,
            colorOf('navLabel'), BTN_X, BTN_MAIN_Y, 0.5, 0.5, true);
    }

    /** 已解锁但空闲的栏位：占位圆 + 「放入灵兽」按钮 */
    private buildEmptyCard(card: Node, slotIndex: number) {
        const ph = new Node('emptyIcon');
        ph.layer = Layers.Enum.UI_2D;
        ph.addComponent(UITransform).setContentSize(ICON, ICON);
        card.addChild(ph);
        ph.setPosition(ICON_X, ICON_Y, 0);
        const pg = ph.addComponent(Graphics);
        pg.fillColor = withAlpha(colorOf('barFill'), 40);
        pg.circle(0, 0, ICON / 2);
        pg.fill();
        pg.lineWidth = 2;
        pg.strokeColor = withAlpha(colorOf('barFill'), 120);
        pg.circle(0, 0, ICON / 2);
        pg.stroke();
        this.host.addLabel(ph, '空', 26, withAlpha(colorOf('barFill'), 220), 0, 0, 0.5, 0.5, true);

        this.host.addLabel(card, `空闲栏位 ${slotIndex + 1}`, 20,
            withAlpha(colorOf('ink'), 160), MID_X, TITLE_Y, 0, 0.5, true);
        this.host.addLabel(card, '点击右侧按钮放入灵兽', 13,
            withAlpha(colorOf('ink'), 140), MID_X, LV_Y, 0, 0.5);

        this.addButton(card, '放入灵兽', BTN_X, BTN_MAIN_Y,
            colorOf('chopStart'), colorOf('onAccent'), () => this.openBeastPicker(slotIndex));
    }

    /** 放入灵兽：弹出灵兽列表，点一只后再放进本栏位 */
    private openBeastPicker(slotIndex: number) {
        const vis = view.getVisibleSize();
        const root = new Node('BeastPicker');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(vis.width, vis.height);
        attachOverlay(this.host.page, root);

        const mask = new Node('mask');
        mask.layer = Layers.Enum.UI_2D;
        mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        root.addChild(mask);
        const mg = mask.addComponent(Graphics);
        mg.fillColor = new Color(0, 0, 0, 150);
        mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        mg.fill();
        mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

        const available = BEASTS.filter((b) => player.beastSlots.indexOf(b.id) < 0);
        const rowH = 88;
        const rowGap = 12;
        const cardW = Math.min(520, vis.width - 60);
        const listH = available.length > 0
            ? available.length * rowH + (available.length - 1) * rowGap
            : 64;
        const cardH = 118 + listH + 92;

        const card = new Node('card');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(cardW, cardH);
        root.addChild(card);
        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 252);
        cg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 22);
        cg.roundRect(-cardW / 2 + 1, -cardH / 2 + 1, cardW - 2, cardH - 2, 23);
        cg.stroke();
        this.host.addLabel(card, '选择灵兽', 22, colorOf('ink'), 0, cardH / 2 - 44, 0.5, 0.5, true);

        let top = cardH / 2 - 88;
        if (available.length === 0) {
            this.host.addLabel(card, '暂无可放入的灵兽', 15, colorOf('navLabel'),
                0, top - 24, 0.5, 0.5);
        } else {
            for (const b of available) {
                const row = new Node('beastOption_' + b.id);
                row.layer = Layers.Enum.UI_2D;
                row.addComponent(UITransform).setContentSize(cardW - 48, rowH);
                card.addChild(row);
                row.setPosition(0, top - rowH / 2, 0);
                const rg = row.addComponent(Graphics);
                rg.fillColor = withAlpha(colorOf('statBg'), 230);
                rg.roundRect(-(cardW - 48) / 2, -rowH / 2, cardW - 48, rowH, 14);
                rg.fill();
                rg.lineWidth = 1.2;
                rg.strokeColor = withAlpha(colorOf('ink'), 24);
                rg.roundRect(-(cardW - 48) / 2, -rowH / 2, cardW - 48, rowH, 14);
                rg.stroke();

                const left = -(cardW - 48) / 2 + 54;
                this.addBeastIconAt(row, b, left, 0, 60, 255);
                this.host.addLabel(row, b.name, 18, colorOf('ink'), left + 46, 14, 0, 0.5, true);
                const qgW = 48;
                const qNode = new Node('quality');
                qNode.layer = Layers.Enum.UI_2D;
                qNode.addComponent(UITransform).setContentSize(qgW, 22);
                row.addChild(qNode);
                qNode.setPosition(left + 46 + b.name.length * fs(18) + 8 + qgW / 2, 14, 0);
                const qg = qNode.addComponent(Graphics);
                qg.fillColor = colorOf(QUALITY_COLOR_KEY[b.quality]);
                qg.roundRect(-qgW / 2, -11, qgW, 22, 8);
                qg.fill();
                this.host.addLabel(qNode, b.quality, 12, colorOf('ink'), 0, 0, 0.5, 0.5, true);
                const sub = b.specialty
                    ? `${b.role} · ${b.specialty.name} ×${b.specialty.perHour}/小时`
                    : b.role;
                this.host.addLabel(row, sub, 13, withAlpha(colorOf('ink'), 165), left + 46, -16, 0, 0.5);

                row.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                    e.propagationStopped = true;
                    if (player.placeBeast(slotIndex, b.id)) {
                        if (root.isValid) root.destroy();
                        this.refresh(true);
                    } else {
                        this.host.toast('放入失败');
                    }
                });
                top -= rowH + rowGap;
            }
        }

        const bw = 200;
        const bh = 56;
        const close = new Node('close');
        close.layer = Layers.Enum.UI_2D;
        close.addComponent(UITransform).setContentSize(bw, bh);
        card.addChild(close);
        close.setPosition(0, -cardH / 2 + 50, 0);
        const bg = close.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('navBg'), 255);
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 30);
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        bg.stroke();
        this.host.addLabel(close, '取消', 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        close.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            if (root.isValid) root.destroy();
        });
    }

    private addBeastIconAt(parent: Node, def: BeastDef, x: number, y: number, size: number, alpha: number) {
        const node = new Node('beastIcon');
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform).setContentSize(size, size);
        parent.addChild(node);
        node.setPosition(x, y, 0);
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;
        sp.color = withAlpha(colorOf('onAccent'), alpha);
        loadPlantFrameByName(def.icon, (frame) => {
            if (!frame || !sp.isValid) return;
            sp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            const k = Math.min(size / r.width, size / r.height);
            node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });
    }

    /** 已放入灵兽：信息区 + 成长条 + 主副按钮 */
    private buildOccupiedCard(card: Node, slotIndex: number, def: BeastDef, state: BeastOwnedState) {
        this.addBeastIcon(card, def, 255);
        if (state.deployed) {
            this.host.addLabel(card, '正在助战', 13, colorOf('chopStart'),
                ICON_X, ICON_Y - ICON / 2 - 16, 0.5, 0.5, true);
        }

        // 第一行：名称 + 品质胶囊
        const title = this.host.addLabel(card, def.name, 20, colorOf('ink'), MID_X, TITLE_Y, 0, 0.5, true);
        title.updateRenderData(true);
        const tw = title.node.getComponent(UITransform)?.width || 0;
        const qNode = new Node('quality');
        qNode.layer = Layers.Enum.UI_2D;
        qNode.addComponent(UITransform).setContentSize(TAG_W, TAG_H);
        card.addChild(qNode);
        qNode.setPosition(MID_X + tw + 8 + TAG_W / 2, TITLE_Y, 0);
        const qg = qNode.addComponent(Graphics);
        qg.fillColor = colorOf(QUALITY_COLOR_KEY[def.quality]);
        qg.roundRect(-TAG_W / 2, -TAG_H / 2, TAG_W, TAG_H, 8);
        qg.fill();
        this.host.addLabel(qNode, def.quality, 14, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        // 第二行：等级 + 定位标签
        const lvLabel = this.host.addLabel(card, `Lv.${state.level}`, 15, colorOf('ink'), MID_X, LV_Y, 0, 0.5, true);
        lvLabel.updateRenderData(true);
        const lw = lvLabel.node.getComponent(UITransform)?.width || 0;
        const rNode = new Node('role');
        rNode.layer = Layers.Enum.UI_2D;
        rNode.addComponent(UITransform).setContentSize(ROLE_W, ROLE_H);
        card.addChild(rNode);
        rNode.setPosition(MID_X + lw + 8 + ROLE_W / 2, LV_Y, 0);
        const rg = rNode.addComponent(Graphics);
        rg.fillColor = withAlpha(colorOf('pillBg'), 255);
        rg.roundRect(-ROLE_W / 2, -ROLE_H / 2, ROLE_W, ROLE_H, 8);
        rg.fill();
        this.host.addLabel(rNode, def.role, 12, colorOf('pillText'), 0, 0, 0.5, 0.5, true);

        // 第三行：核心属性 / 特产（特产名称前带图标）
        const attrColor = withAlpha(colorOf('ink'), 200);
        const atk = `攻击：${def.attack}${def.role === '助战' ? `（助战伤害 +${def.attack}/次）` : ''}`;
        const atkLabel = this.host.addLabel(card, atk, 13, attrColor, MID_X, ATTR_Y, 0, 0.5);
        if (def.specialty) {
            atkLabel.updateRenderData(true);
            const aw = atkLabel.node.getComponent(UITransform)?.width || 0;
            const sx = MID_X + aw + 14;
            const prefix = this.host.addLabel(card, '灵兽特产：', 13, attrColor, sx, ATTR_Y, 0, 0.5);
            prefix.updateRenderData(true);
            const pw = prefix.node.getComponent(UITransform)?.width || 0;
            const iconSize = 22;
            const iconX = sx + pw + 6;
            this.addSpecialtyIcon(card, def.specialty.icon || def.specialty.name, iconX + iconSize / 2, ATTR_Y, iconSize);
            this.host.addLabel(card,
                `${def.specialty.name} ×${def.specialty.perHour}/小时`, 13, attrColor,
                iconX + iconSize + 4, ATTR_Y, 0, 0.5);
        }

        // 第四行：亲密度 / 饱食度成长条
        this.addGrowthRow(card, state);

        // 第五行：境界上限提示
        const tier = realmTierIndex(player.realmIndex);
        const cap = beastCapOfTier(tier);
        let hint = `当前境界上限 Lv.${cap}`;
        if (cap < BEAST_MAX_LEVEL) {
            hint = `${realmTierLabel(tier)}上限 Lv.${cap}，突破${realmTierLabel(tier + 1)}可升至 Lv.${beastCapOfTier(tier + 1)}`;
        }
        this.host.addLabel(card, hint, 12, colorOf('navLabel'), MID_X, HINT_Y, 0, 0.5);

        // 右侧按钮：主（喂食 / 出战-休息）+ 副（查看）
        if (def.role === '助战') {
            const deployed = state.deployed;
            this.addButton(card, deployed ? '休息' : '出战', BTN_X, BTN_MAIN_Y,
                deployed ? colorOf('chopStop') : colorOf('chopStart'), colorOf('onAccent'), () => {
                    player.toggleBeastDeployed(def.id);
                    this.refresh(true);
                });
        } else {
            this.addButton(card, '喂食', BTN_X, BTN_MAIN_Y,
                colorOf('chopStart'), colorOf('onAccent'), () => this.openFeedDialog(def, state));
        }
        this.addButton(card, '查看', BTN_X, BTN_SUB_Y,
            withAlpha(colorOf('navBg'), 255), colorOf('ink'), () => this.openDetail(def, state), true);
    }

    /** 灵兽特产小图标：bundles/plants 下的图，等比缩进 size×size */
    private addSpecialtyIcon(parent: Node, art: string, x: number, y: number, size: number) {
        const node = new Node('specialtyIcon');
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform).setContentSize(size, size);
        parent.addChild(node);
        node.setPosition(x, y, 0);
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;
        loadPlantFrameByName(art, (frame) => {
            if (!frame || !sp.isValid) return;
            sp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            const k = Math.min(size / r.width, size / r.height);
            node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });
    }

    private addBeastIcon(card: Node, def: BeastDef | null, alpha: number) {
        if (!def) return;
        const node = new Node('beastIcon');
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform).setContentSize(ICON, ICON);
        card.addChild(node);
        node.setPosition(ICON_X, ICON_Y, 0);
        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;
        sp.color = withAlpha(colorOf('onAccent'), alpha);
        loadPlantFrameByName(def.icon, (frame) => {
            if (!frame || !sp.isValid) return;
            sp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            const k = Math.min(ICON / r.width, ICON / r.height);
            node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });
    }

    private addLockIcon(card: Node) {
        const lock = new Node('lock');
        lock.layer = Layers.Enum.UI_2D;
        lock.addComponent(UITransform).setContentSize(42, 42);
        card.addChild(lock);
        lock.setPosition(ICON_X, ICON_Y, 0);
        const sp = lock.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        resources.load('icon/锁/spriteFrame', SpriteFrame, (err, frame) => {
            if (!err && frame && sp.isValid) sp.spriteFrame = frame;
        });
    }

    private addGrowthRow(card: Node, state: BeastOwnedState) {
        const addGroup = (label: string, value: number, offset: number) => {
            this.host.addLabel(card, label, 12, withAlpha(colorOf('ink'), 180), MID_X + offset, GROW_Y, 0, 0.5);
            const bar = this.makeGrowthBar(card, MID_X + offset + 48, GROW_Y, value);
            bar.name = 'growBar';
            this.host.addLabel(card, `${value}/100`, 12, withAlpha(colorOf('ink'), 200),
                MID_X + offset + 114, GROW_Y, 0, 0.5);
        };
        addGroup('亲密度', Math.round(state.intimacy), 0);
        addGroup('饱食度', Math.round(state.satiety), 176);
    }

    private makeGrowthBar(card: Node, x: number, y: number, value: number) {
        const bar = new Node('growBar');
        bar.layer = Layers.Enum.UI_2D;
        const bt = bar.addComponent(UITransform);
        bt.setAnchorPoint(0, 0.5);
        bt.setContentSize(GROW_BAR_W, GROW_BAR_H);
        card.addChild(bar);
        bar.setPosition(x, y, 0);
        const bg = bar.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('ink'), 22);
        bg.roundRect(0, -GROW_BAR_H / 2, GROW_BAR_W, GROW_BAR_H, GROW_BAR_H / 2);
        bg.fill();
        const ratio = Math.max(0, Math.min(1, value / 100));
        const w = GROW_BAR_W * ratio;
        if (w > 0) {
            bg.fillColor = colorOf('barFillCyan');
            bg.roundRect(0, -GROW_BAR_H / 2, w, GROW_BAR_H, Math.min(GROW_BAR_H / 2, w / 2));
            bg.fill();
        }
        return bar;
    }

    private addButton(
        card: Node, text: string, x: number, y: number,
        fill: Color, textColor: Color, cb: () => void, lightOutline = false,
    ) {
        const btn = new Node('beastBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
        card.addChild(btn);
        btn.setPosition(x, y, 0);
        const g = btn.addComponent(Graphics);
        g.fillColor = fill;
        g.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, 16);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf('ink'), lightOutline ? 30 : 40);
        g.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, 16);
        g.stroke();
        this.host.addLabel(btn, text, 15, textColor, 0, 0, 0.5, 0.5, true);
        btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            cb();
        });
    }

    private openFeedDialog(def: BeastDef, state: BeastOwnedState) {
        showBeastFeedDialog({
            page: this.host.page,
            addLabel: this.host.addLabel,
            toast: this.host.toast,
            onFed: () => this.refresh(true),
        }, def, state);
    }

    /** 查看详情面板 */
    private openDetail(def: BeastDef, state: BeastOwnedState) {
        const vis = view.getVisibleSize();
        const root = new Node('BeastDetail');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(vis.width, vis.height);
        attachOverlay(this.host.page, root);

        const mask = new Node('mask');
        mask.layer = Layers.Enum.UI_2D;
        mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        root.addChild(mask);
        const mg = mask.addComponent(Graphics);
        mg.fillColor = new Color(0, 0, 0, 150);
        mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        mg.fill();
        mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

        const cardW = 520;
        const rows: Array<string | null> = [
            `品质：${def.quality}`,
            `定位：${def.role}${def.role === '助战' ? (state.deployed ? '（出战中）' : '（休息中）') : ''}`,
            `等级：Lv.${state.level}`,
            `出战状态：${state.deployed ? '出战中' : '休息中'}`,
            `攻击：${def.attack}${def.role === '助战' ? `（助战伤害 +${def.attack}/次）` : ''}`,
            def.specialty ? null : '灵兽特产：无',
            `亲密度：${Math.round(state.intimacy)}/100`,
            `饱食度：${Math.round(state.satiety)}/100`,
            `饱食度消耗：-${Math.round(3600000 / BEAST_SATIETY_DRAIN_MS * BEAST_SATIETY_DRAIN_AMOUNT * 100) / 100}/时`,
        ];
        const cardH = 120 + rows.length * 32 + 80;
        const card = new Node('card');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(cardW, cardH);
        root.addChild(card);
        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 252);
        cg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 22);
        cg.roundRect(-cardW / 2 + 1, -cardH / 2 + 1, cardW - 2, cardH - 2, 23);
        cg.stroke();

        this.host.addLabel(card, def.name, 22, colorOf('ink'), 0, cardH / 2 - 44, 0.5, 0.5, true);
        const leftX = -cardW / 2 + 40;
        let y = cardH / 2 - 84;
        const rowColor = withAlpha(colorOf('ink'), 200);
        for (const row of rows) {
            if (row === null && def.specialty) {
                const prefix = this.host.addLabel(card, '灵兽特产：', 15, rowColor, leftX, y, 0, 0.5);
                prefix.updateRenderData(true);
                const pw = prefix.node.getComponent(UITransform)?.width || 0;
                const iconSize = 24;
                const iconX = leftX + pw + 6;
                this.addSpecialtyIcon(card, def.specialty.icon || def.specialty.name,
                    iconX + iconSize / 2, y, iconSize);
                this.host.addLabel(card,
                    `${def.specialty.name} ×${def.specialty.perHour}/小时`, 15, rowColor,
                    iconX + iconSize + 4, y, 0, 0.5);
            } else if (row !== null) {
                this.host.addLabel(card, row, 15, rowColor, leftX, y, 0, 0.5);
            }
            y -= 32;
        }

        const bw = 180;
        const bh = 56;
        const toggle = new Node('toggleDeploy');
        toggle.layer = Layers.Enum.UI_2D;
        toggle.addComponent(UITransform).setContentSize(bw, bh);
        card.addChild(toggle);
        toggle.setPosition(-104, -cardH / 2 + 48, 0);
        const tg = toggle.addComponent(Graphics);
        tg.fillColor = withAlpha(colorOf(state.deployed ? 'chopStop' : 'chopStart'), 255);
        tg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        tg.fill();
        tg.lineWidth = 1.5;
        tg.strokeColor = withAlpha(colorOf('ink'), 40);
        tg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        tg.stroke();
        this.host.addLabel(toggle, state.deployed ? '休息' : '出战', 17, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);
        toggle.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            player.toggleBeastDeployed(def.id);
            if (root.isValid) root.destroy();
            this.refresh(true);
        });

        const close = new Node('close');
        close.layer = Layers.Enum.UI_2D;
        close.addComponent(UITransform).setContentSize(bw, bh);
        card.addChild(close);
        close.setPosition(104, -cardH / 2 + 48, 0);
        const bg = close.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('breakGold'), 255);
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 40);
        bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        bg.stroke();
        this.host.addLabel(close, '关闭', 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        close.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            if (root.isValid) root.destroy();
        });
    }
}
