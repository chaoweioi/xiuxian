/**
 * 灵域页：种子背包弹窗
 *
 * 4 列网格、视口内约两行半；全部种子都会展示，未解锁的调灰，超出视口的靠垂直滚动。
 * 只负责弹窗本身：解锁种子 / 快捷购买 / 选种子 → 点「播种」；种到哪块田由调用方通过 onPick 回调决定。
 */
import {
    Node, UITransform, Graphics, Layers, Color, EventTouch, Sprite, SpriteFrame,
    ScrollView, Mask, view, resources, EditBox, Label,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import { SEEDS, SeedDef } from '../../shared/constants/seeds';
import { cropOfSeed } from '../../shared/constants/crops';
import { realmTierLabel } from '../../shared/constants/realms';
import { AddLabelFn, LoadPlantFrameFn, ToastFn } from '../types/lingyu-types';
import { attachOverlay } from './overlay';

export interface SeedBagHost {
    page: Node;
    addLabel: AddLabelFn;
    loadPlantFrame: LoadPlantFrameFn;
    toast: ToastFn;
}

const COLS = 4;          // 四列
/** 视口内能看到两行半，超出靠垂直滚动 */
const VISIBLE_ROWS = 2.5;
const TILE = 78;         // 格子边长（原 64，适当放大）
/** 与改版前保持一致：网格宽度 / 可视区高度，父容器尺寸不变 */
const GRID_W = 424;
const VIEW_INNER_H = 276;
const GAP_X = (GRID_W - COLS * TILE) / (COLS - 1);
const PITCH_X = TILE + GAP_X;
const PITCH_Y = VIEW_INNER_H / VISIBLE_ROWS;
const HEAD_H = 132;      // 标题区
const BTN_H = 122;       // 底部按钮区
const V_PAD = 10;        // 网格与可视区边界之间的间隙

/** 秒 → 「30秒 / 5分钟 / 1小时 / 24小时」 */
function formatDuration(sec: number): string {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s}秒`;
    if (s < 3600) {
        const m = Math.floor(s / 60);
        const r = s % 60;
        return r > 0 ? `${m}分${r}秒` : `${m}分钟`;
    }
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m > 0 ? `${h}小时${m}分` : `${h}小时`;
}

/** 种子背包：列出全部种子；选中后点「播种」才种下 */
export function showSeedPanel(
    host: SeedBagHost, index: number, onPick: (index: number, seedId: string) => void,
) {
    const rows = Math.max(Math.ceil(SEEDS.length / COLS), Math.ceil(VISIBLE_ROWS));
    const viewH = VIEW_INNER_H;
    const cardW = 560;
    const cardH = HEAD_H + (viewH + V_PAD * 2) + BTN_H;
    const contentH = rows * PITCH_Y;

    const vis = view.getVisibleSize();
    const root = new Node('SeedBag');
    root.layer = Layers.Enum.UI_2D;
    root.addComponent(UITransform).setContentSize(vis.width, vis.height);
    // 挂在页面外层再置顶，否则会被底部导航栏压住
    attachOverlay(host.page, root);
    const mask = new Node('mask');
    mask.layer = Layers.Enum.UI_2D;
    mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
    root.addChild(mask);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = new Color(0, 0, 0, 150);
    mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
    mg.fill();
    // 点遮罩空白处关闭
    mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (root.isValid) root.destroy();
    });

    const card = new Node('card');
    card.layer = Layers.Enum.UI_2D;
    card.addComponent(UITransform).setContentSize(cardW, cardH);
    root.addChild(card);
    const cg = card.addComponent(Graphics);
    cg.fillColor = withAlpha(colorOf('cardBg'), 252);
    cg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
    cg.fill();
    cg.lineWidth = 1.5;
    cg.strokeColor = colorOf('ink', 22);
    cg.roundRect(-cardW / 2 + 1, -cardH / 2 + 1, cardW - 2, cardH - 2, 25);
    cg.stroke();

    host.addLabel(card, '选择种子', 24, colorOf('ink'), 0, cardH / 2 - 52, 0.5, 0.5, true);
    host.addLabel(card, `田地 ${index + 1}`, 14, withAlpha(colorOf('ink'), 150), 0, cardH / 2 - 86);

    // ---------------- 可视区 + 垂直滚动
    const viewW = GRID_W + V_PAD * 2;
    const viewOuterH = viewH + V_PAD * 2;

    const viewport = new Node('gridView');
    viewport.layer = Layers.Enum.UI_2D;
    viewport.addComponent(UITransform).setContentSize(viewW, viewOuterH);
    card.addChild(viewport);
    viewport.setPosition(0, cardH / 2 - HEAD_H - viewOuterH / 2, 0);
    const vmask = viewport.addComponent(Mask);
    vmask.type = Mask.Type.GRAPHICS_RECT;

    const content = new Node('gridContent');
    content.layer = Layers.Enum.UI_2D;
    content.addComponent(UITransform).setContentSize(GRID_W, contentH);
    content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
    viewport.addChild(content);
    content.setPosition(0, viewH / 2, 0);

    const sv = viewport.addComponent(ScrollView);
    sv.content = content;
    sv.vertical = true;
    sv.horizontal = false;
    sv.bounceDuration = 0.2;

    // ---------------- 格子
    const cellPos = (i: number) => {
        const r = Math.floor(i / COLS);
        const c = i % COLS;
        return {
            x: -GRID_W / 2 + TILE / 2 + c * PITCH_X,
            y: -r * PITCH_Y - TILE / 2,
            nameY: -r * PITCH_Y - TILE - 8,
            timeY: -r * PITCH_Y - TILE - 23,
        };
    };

    const cells: Array<{
        seed: SeedDef;
        iconSp: Sprite;
        countLabel: Label;
        nameLabel: Label;
        timeLabel: Label;
        ring: Node;
        paint: () => void;
    }> = [];
    let selectedId: string | null = null;

    for (let i = 0; i < SEEDS.length; i++) {
        const seed = SEEDS[i];
        const p = cellPos(i);
        const cell = new Node('seed_' + seed.id);
        cell.layer = Layers.Enum.UI_2D;
        cell.addComponent(UITransform).setContentSize(TILE, TILE);
        content.addChild(cell);
        cell.setPosition(p.x, p.y, 0);

        // 底槽
        const bg = cell.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('statBg'), 200);
        bg.roundRect(-TILE / 2, -TILE / 2, TILE, TILE, 14);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 28);
        bg.roundRect(-TILE / 2, -TILE / 2, TILE, TILE, 14);
        bg.stroke();

        // 作物图（未解锁时调灰）
        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(TILE - 10, TILE - 10);
        cell.addChild(icon);
        const iconSp = icon.addComponent(Sprite);
        iconSp.sizeMode = Sprite.SizeMode.CUSTOM;
        iconSp.trim = true;
        host.loadPlantFrame(seed.crop, (frame) => {
            if (!frame || !icon.isValid) return;
            iconSp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            const k = Math.min((TILE - 10) / r.width, (TILE - 10) / r.height);
            icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });

        // 数量：图标内右下角
        const countLabel = host.addLabel(cell, '', 11, colorOf('onAccent'),
            TILE / 2 - 6, -TILE / 2 + 6, 1, 0, true);
        countLabel.enableOutline = true;
        countLabel.outlineColor = withAlpha(colorOf('ink'), 170);
        countLabel.outlineWidth = 2;

        // 种子角标：图标内右上角（样式与右下角数量一致）
        const seedTag = host.addLabel(cell, '种子', 11, colorOf('onAccent'),
            TILE / 2 - 6, TILE / 2 - 6, 1, 1, true);
        seedTag.enableOutline = true;
        seedTag.outlineColor = withAlpha(colorOf('ink'), 170);
        seedTag.outlineWidth = 2;

        // 名称（去掉「种子」后缀）+ 成熟时间
        const shortName = seed.name.replace(/种子$/, '');
        const nameLabel = host.addLabel(content, shortName, 10, withAlpha(colorOf('ink'), 200), p.x, p.nameY);
        const crop = cropOfSeed(seed.id);
        const mature = crop ? formatDuration(crop.totalSeconds) : '';
        const timeLabel = host.addLabel(content, mature, 9, withAlpha(colorOf('ink'), 140), p.x, p.timeY);

        // 选中金圈（画在格子内侧，不会被视口裁剪或邻居盖住）
        const RING = TILE - 6;
        const ring = new Node('selRing');
        ring.layer = Layers.Enum.UI_2D;
        ring.addComponent(UITransform).setContentSize(RING, RING);
        content.addChild(ring);
        ring.setPosition(p.x, p.y, 0);
        const rg = ring.addComponent(Graphics);
        rg.lineWidth = 3;
        rg.strokeColor = colorOf('breakGold');
        rg.roundRect(-RING / 2, -RING / 2, RING, RING, 12);
        rg.stroke();
        ring.active = false;

        const paint = () => {
            const unlocked = player.isSeedUnlocked(seed.id);
            countLabel.string = `x${player.seeds[seed.id] || 0}`;
            iconSp.color = unlocked ? colorOf('onAccent') : colorOf('seedLocked');
            nameLabel.color = unlocked ? withAlpha(colorOf('ink'), 200) : withAlpha(colorOf('seedLocked'), 220);
            timeLabel.color = unlocked ? withAlpha(colorOf('ink'), 140) : withAlpha(colorOf('seedLocked'), 190);
        };
        cell.on(Node.EventType.TOUCH_END, () => handleSeedTap(seed));
        cells.push({ seed, iconSp, countLabel, nameLabel, timeLabel, ring, paint });
    }

    // 种子不满一整屏时补空格子
    for (let i = SEEDS.length; i < rows * COLS; i++) {
        const p = cellPos(i);
        addSeedSlot(content, p.x, p.y, TILE);
    }

    // ---------------- 底部按钮：播种 / 快捷购买（左） + 关闭（右）
    const bw = 200;
    const bh = 64;
    const gap = 24;
    const btnY = -cardH / 2 + 62;

    const plant = new Node('plantBtn');
    plant.layer = Layers.Enum.UI_2D;
    plant.addComponent(UITransform).setContentSize(bw, bh);
    card.addChild(plant);
    plant.setPosition(-(bw + gap) / 2, btnY, 0);
    const pbg = plant.addComponent(Graphics);
    const plantLabel = host.addLabel(plant, '播种', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);

    const selectedSeed = (): SeedDef | null => SEEDS.find((s) => s.id === selectedId) || null;

    const refreshSelection = () => {
        for (const c of cells) c.ring.active = c.seed.id === selectedId && player.isSeedUnlocked(c.seed.id);
    };

    const paintPlantBtn = () => {
        const seed = selectedSeed();
        const unlocked = !!seed && player.isSeedUnlocked(seed.id);
        const count = seed ? (player.seeds[seed.id] || 0) : 0;
        const buyMode = unlocked && count <= 0;
        const enabled = unlocked;
        plantLabel.string = buyMode ? '快捷购买' : '播种';
        pbg.clear();
        pbg.fillColor = enabled ? withAlpha(colorOf('breakGold'), 255) : withAlpha(colorOf('ink'), 30);
        pbg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        pbg.fill();
        pbg.lineWidth = 1.5;
        pbg.strokeColor = withAlpha(colorOf('ink'), enabled ? 35 : 20);
        pbg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        pbg.stroke();
        plantLabel.color = enabled ? colorOf('ink') : withAlpha(colorOf('ink'), 110);
    };

    const refreshAll = () => {
        for (const c of cells) c.paint();
        refreshSelection();
        paintPlantBtn();
    };

    const selectSeed = (seedId: string) => {
        selectedId = seedId;
        refreshSelection();
        paintPlantBtn();
    };

    function handleSeedTap(seed: SeedDef) {
        if (!player.isSeedUnlocked(seed.id)) {
            const crop = cropOfSeed(seed.id);
            if (!crop) return;
            if (!player.canUnlockSeed(seed.id)) {
                host.toast(`境界不足，需达到${realmTierLabel(crop.unlockRealmTier)}才能解锁`);
                return;
            }
            openUnlockDialog(seed, () => {
                selectSeed(seed.id);
                refreshAll();
                if ((player.seeds[seed.id] || 0) <= 0) host.toast('种子不足，请购买');
            });
            return;
        }
        selectSeed(seed.id);
        if ((player.seeds[seed.id] || 0) <= 0) host.toast('种子不足，请购买');
    }

    refreshAll();

    plant.on(Node.EventType.TOUCH_END, () => {
        const seed = selectedSeed();
        if (!seed || !player.isSeedUnlocked(seed.id)) return;      // 没选 / 未解锁时按钮是灰的
        if ((player.seeds[seed.id] || 0) <= 0) {
            openQuickBuy(seed.id, () => {
                refreshAll();
            });
            return;
        }
        onPick(index, seed.id);
        if (root.isValid) root.destroy();
    });

    const close = new Node('close');
    close.layer = Layers.Enum.UI_2D;
    close.addComponent(UITransform).setContentSize(bw, bh);
    card.addChild(close);
    close.setPosition((bw + gap) / 2, btnY, 0);
    const bg = close.addComponent(Graphics);
    bg.fillColor = withAlpha(colorOf('navBg'), 255);
    bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
    bg.fill();
    bg.lineWidth = 1.5;
    bg.strokeColor = colorOf('ink', 30);
    bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
    bg.stroke();
    host.addLabel(close, '关闭', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
    close.on(Node.EventType.TOUCH_END, () => {
        if (root.isValid) root.destroy();
    });

    // ---------------- 解锁确认弹框
    function openUnlockDialog(seed: SeedDef, onUnlocked: () => void) {
        const dlg = new Node('UnlockSeedDialog');
        dlg.layer = Layers.Enum.UI_2D;
        dlg.addComponent(UITransform).setContentSize(vis.width, vis.height);
        attachOverlay(host.page, dlg);

        const dmask = new Node('mask');
        dmask.layer = Layers.Enum.UI_2D;
        dmask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        dlg.addChild(dmask);
        const dg = dmask.addComponent(Graphics);
        dg.fillColor = new Color(0, 0, 0, 150);
        dg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        dg.fill();
        dmask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

        const w = 460;
        const h = 260;
        const dcard = new Node('card');
        dcard.layer = Layers.Enum.UI_2D;
        dcard.addComponent(UITransform).setContentSize(w, h);
        dlg.addChild(dcard);
        const cg2 = dcard.addComponent(Graphics);
        cg2.fillColor = withAlpha(colorOf('cardBg'), 252);
        cg2.roundRect(-w / 2, -h / 2, w, h, 24);
        cg2.fill();
        cg2.lineWidth = 1.5;
        cg2.strokeColor = colorOf('ink', 22);
        cg2.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 23);
        cg2.stroke();

        host.addLabel(dcard, '解锁种子', 22, colorOf('ink'), 0, h / 2 - 44, 0.5, 0.5, true);

        // 是否花费 [灵石] xN
        const cost = player.seedPrice(seed.id);
        host.addLabel(dcard, '是否花费', 15, colorOf('ink'), -58, 18, 0.5, 0.5);
        const stoneIcon = new Node('stoneIcon');
        stoneIcon.layer = Layers.Enum.UI_2D;
        stoneIcon.addComponent(UITransform).setContentSize(30, 30);
        dcard.addChild(stoneIcon);
        stoneIcon.setPosition(18, 18, 0);
        const sis = stoneIcon.addComponent(Sprite);
        sis.sizeMode = Sprite.SizeMode.CUSTOM;
        sis.trim = false;
        resources.load('icon/灵石/spriteFrame', SpriteFrame, (err, f) => {
            if (!err && f && stoneIcon.isValid) sis.spriteFrame = f;
        });
        host.addLabel(dcard, `x${cost}`, 16, colorOf('inkCyan'), 40, 18, 0, 0.5, true);
        host.addLabel(dcard, `解锁 ${seed.name}`, 14, withAlpha(colorOf('ink'), 180), 0, -26);

        const bw2 = 160;
        const bh2 = 56;
        const gap2 = 24;
        const by = -h / 2 + 52;
        const mkBtn = (text: string, x: number, primary: boolean, cb: () => void) => {
            const bn = new Node('btn');
            bn.layer = Layers.Enum.UI_2D;
            bn.addComponent(UITransform).setContentSize(bw2, bh2);
            dcard.addChild(bn);
            bn.setPosition(x, by, 0);
            const g = bn.addComponent(Graphics);
            g.fillColor = primary ? withAlpha(colorOf('breakGold'), 255) : withAlpha(colorOf('navBg'), 255);
            g.roundRect(-bw2 / 2, -bh2 / 2, bw2, bh2, 16);
            g.fill();
            g.lineWidth = 1.5;
            g.strokeColor = colorOf('ink', 30);
            g.roundRect(-bw2 / 2, -bh2 / 2, bw2, bh2, 16);
            g.stroke();
            host.addLabel(bn, text, 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);
            bn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                cb();
            });
        };

        mkBtn('取消', -(bw2 + gap2) / 2, false, () => {
            if (dlg.isValid) dlg.destroy();
        });
        mkBtn('确认', (bw2 + gap2) / 2, true, () => {
            const res = player.unlockSeed(seed.id);
            if (res === 'ok' || res === 'owned') {
                if (dlg.isValid) dlg.destroy();
                onUnlocked();
                return;
            }
            if (res === 'stone') host.toast('灵石不足');
            else if (res === 'realm') {
                const crop = cropOfSeed(seed.id);
                if (crop) host.toast(`境界不足，需达到${realmTierLabel(crop.unlockRealmTier)}才能解锁`);
            }
        });
    }

    // ---------------- 快捷购买弹框
    function openQuickBuy(seedId: string, onBought: () => void) {
        const dlg = new Node('QuickBuyDialog');
        dlg.layer = Layers.Enum.UI_2D;
        dlg.addComponent(UITransform).setContentSize(vis.width, vis.height);
        attachOverlay(host.page, dlg);

        const dmask = new Node('mask');
        dmask.layer = Layers.Enum.UI_2D;
        dmask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        dlg.addChild(dmask);
        const dg = dmask.addComponent(Graphics);
        dg.fillColor = new Color(0, 0, 0, 150);
        dg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        dg.fill();
        dmask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

        const w = 500;
        const h = 400;
        const dcard = new Node('card');
        dcard.layer = Layers.Enum.UI_2D;
        dcard.addComponent(UITransform).setContentSize(w, h);
        dlg.addChild(dcard);
        const cg2 = dcard.addComponent(Graphics);
        cg2.fillColor = withAlpha(colorOf('cardBg'), 252);
        cg2.roundRect(-w / 2, -h / 2, w, h, 24);
        cg2.fill();
        cg2.lineWidth = 1.5;
        cg2.strokeColor = colorOf('ink', 22);
        cg2.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 23);
        cg2.stroke();

        host.addLabel(dcard, '快捷购买', 24, colorOf('ink'), 0, h / 2 - 48, 0.5, 0.5, true);

        const max = player.maxSeedsAffordable(seedId);
        const upper = Math.max(1, max);

        // 中间一行：− [输入框] +
        const rowY = 42;
        const step = 62;
        const boxW = 130;
        const boxH = 56;

        const minus = new Node('minus');
        minus.layer = Layers.Enum.UI_2D;
        minus.addComponent(UITransform).setContentSize(step, step);
        dcard.addChild(minus);
        minus.setPosition(-(boxW / 2 + step / 2 + 12), rowY, 0);
        const mg2 = minus.addComponent(Graphics);
        const minusLabel = host.addLabel(minus, '−', 28, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        const plus = new Node('plus');
        plus.layer = Layers.Enum.UI_2D;
        plus.addComponent(UITransform).setContentSize(step, step);
        dcard.addChild(plus);
        plus.setPosition(boxW / 2 + step / 2 + 12, rowY, 0);
        const pg = plus.addComponent(Graphics);
        const plusLabel = host.addLabel(plus, '+', 28, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        // 背景单独一个节点：EditBox 会在自己节点上挂背景 Sprite，和 Graphics 同节点会报可渲染组件冲突
        const boxBg = new Node('countBg');
        boxBg.layer = Layers.Enum.UI_2D;
        boxBg.addComponent(UITransform).setContentSize(boxW, boxH);
        dcard.addChild(boxBg);
        boxBg.setPosition(0, rowY, 0);
        const bg2 = boxBg.addComponent(Graphics);
        bg2.fillColor = withAlpha(colorOf('statBg'), 220);
        bg2.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 12);
        bg2.fill();
        bg2.lineWidth = 1.5;
        bg2.strokeColor = withAlpha(colorOf('ink'), 45);
        bg2.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 12);
        bg2.stroke();

        const box = new Node('countBox');
        box.layer = Layers.Enum.UI_2D;
        box.addComponent(UITransform).setContentSize(boxW, boxH);
        dcard.addChild(box);
        box.setPosition(0, rowY, 0);

        const textLabel = host.addLabel(box, '1', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        textLabel.node.name = 'TEXT_LABEL';
        const placeholder = host.addLabel(box, '', 18, withAlpha(colorOf('ink'), 80), 0, 0, 0.5, 0.5);
        placeholder.node.name = 'PLACEHOLDER_LABEL';
        const eb = box.addComponent(EditBox);
        eb.inputMode = EditBox.InputMode.NUMERIC;
        eb.maxLength = 6;
        eb.textLabel = textLabel;
        eb.placeholderLabel = placeholder;
        eb.string = '1';
        // EditBox 默认把标签按左上角摆放；这里拉回背景正中
        for (const lb of [textLabel, placeholder]) {
            const ut = lb.node.getComponent(UITransform)!;
            ut.setAnchorPoint(0.5, 0.5);
            lb.node.setPosition(0, 0, 0);
            lb.horizontalAlign = Label.HorizontalAlign.CENTER;
            lb.verticalAlign = Label.VerticalAlign.CENTER;
        }

        host.addLabel(dcard, `当前灵石最多可购买 ${max} 个`, 12, withAlpha(colorOf('ink'), 150), 0, -16);

        const parseValue = (): number => {
            const n = parseInt(eb.string, 10);
            if (!Number.isFinite(n) || n < 1) return 1;
            return Math.floor(n);
        };

        const paintSteps = () => {
            const v = parseValue();
            const minusOn = v >= 2;
            mg2.clear();
            mg2.fillColor = withAlpha(colorOf('navBg'), 255);
            mg2.roundRect(-step / 2, -step / 2, step, step, 16);
            mg2.fill();
            mg2.lineWidth = 1.5;
            mg2.strokeColor = withAlpha(colorOf('ink'), minusOn ? 40 : 18);
            mg2.roundRect(-step / 2, -step / 2, step, step, 16);
            mg2.stroke();
            minusLabel.color = minusOn ? colorOf('ink') : withAlpha(colorOf('ink'), 80);

            const plusOn = v < upper;
            pg.clear();
            pg.fillColor = withAlpha(colorOf('navBg'), 255);
            pg.roundRect(-step / 2, -step / 2, step, step, 16);
            pg.fill();
            pg.lineWidth = 1.5;
            pg.strokeColor = withAlpha(colorOf('ink'), plusOn ? 40 : 18);
            pg.roundRect(-step / 2, -step / 2, step, step, 16);
            pg.stroke();
            plusLabel.color = plusOn ? colorOf('ink') : withAlpha(colorOf('ink'), 80);
        };

        const setValue = (v: number) => {
            eb.string = String(Math.max(1, Math.min(upper, Math.floor(v))));
            paintSteps();
        };

        eb.node.on(EditBox.EventType.TEXT_CHANGED, () => {
            const cleaned = eb.string.replace(/[^\d]/g, '');
            if (cleaned !== eb.string) eb.string = cleaned;
            paintSteps();
        });
        eb.node.on(EditBox.EventType.EDITING_DID_ENDED, () => {
            setValue(parseValue());
        });

        minus.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            const v = parseValue();
            if (v >= 2) setValue(v - 1);
        });
        plus.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            const v = parseValue();
            if (v < upper) setValue(v + 1);
        });

        const bw2 = 170;
        const bh2 = 56;
        const gap2 = 24;
        const by = -h / 2 + 54;
        const mkBtn = (text: string, x: number, primary: boolean, cb: () => void) => {
            const bn = new Node('btn');
            bn.layer = Layers.Enum.UI_2D;
            bn.addComponent(UITransform).setContentSize(bw2, bh2);
            dcard.addChild(bn);
            bn.setPosition(x, by, 0);
            const g = bn.addComponent(Graphics);
            g.fillColor = primary ? withAlpha(colorOf('breakGold'), 255) : withAlpha(colorOf('navBg'), 255);
            g.roundRect(-bw2 / 2, -bh2 / 2, bw2, bh2, 16);
            g.fill();
            g.lineWidth = 1.5;
            g.strokeColor = colorOf('ink', 30);
            g.roundRect(-bw2 / 2, -bh2 / 2, bw2, bh2, 16);
            g.stroke();
            host.addLabel(bn, text, 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);
            bn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                cb();
            });
        };

        mkBtn('取消', -(bw2 + gap2) / 2, false, () => {
            if (dlg.isValid) dlg.destroy();
        });
        mkBtn('购买', (bw2 + gap2) / 2, true, () => {
            const n = Math.max(1, Math.min(upper, parseValue()));
            const res = player.buySeed(seedId, n);
            if (res === 'ok') {
                if (dlg.isValid) dlg.destroy();
                onBought();
                return;
            }
            if (res === 'no-stone' || res === 'locked' || res === 'invalid') {
                host.toast(res === 'no-stone' ? '灵石不足' : '购买失败');
            }
        });

        paintSteps();
    }
}

/** 背包空格子 */
function addSeedSlot(parent: Node, x: number, y: number, size: number) {
    const slot = new Node('slot');
    slot.layer = Layers.Enum.UI_2D;
    slot.addComponent(UITransform).setContentSize(size, size);
    parent.addChild(slot);
    slot.setPosition(x, y, 0);

    const g = slot.addComponent(Graphics);
    g.fillColor = withAlpha(colorOf('statBg'), 200);
    g.roundRect(-size / 2, -size / 2, size, size, 14);
    g.fill();
    g.lineWidth = 1.5;
    g.strokeColor = withAlpha(colorOf('ink'), 28);
    g.roundRect(-size / 2, -size / 2, size, size, 14);
    g.stroke();
}
