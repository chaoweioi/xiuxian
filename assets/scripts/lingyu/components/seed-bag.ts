/**
 * 灵域页：种子背包弹窗
 *
 * 5 列 × 3 行格子；种子种类超出格子数时内容区垂直滚动。
 * 只负责弹窗本身：选种子 → 点「播种」；种到哪块田由调用方通过 onPick 回调决定。
 */
import {
    Node, UITransform, Graphics, Layers, Color, EventTouch, Sprite, ScrollView, Mask, view,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import { SEEDS } from '../../shared/constants/seeds';
import { AddLabelFn, LoadPlantFrameFn } from '../types/lingyu-types';
import { attachOverlay } from './overlay';

export interface SeedBagHost {
    page: Node;
    addLabel: AddLabelFn;
    loadPlantFrame: LoadPlantFrameFn;
}

const COLS = 5;          // 五纵
const ROWS = 3;          // 三横（可视区固定 3 行，超出的靠滚动）
const TILE = 64;
const GAP_X = 26;
const NAME_H = 18;
const GAP_Y = 10;
const PITCH_X = TILE + GAP_X;
const PITCH_Y = TILE + NAME_H + GAP_Y;
const HEAD_H = 132;      // 标题区
const BTN_H = 122;       // 底部按钮区

/** 种子背包：只列出当前拥有的种子；选中后点「播种」才种下 */
export function showSeedPanel(
    host: SeedBagHost, index: number, onPick: (index: number, seedId: string) => void,
) {
    const owned = SEEDS.filter((s) => (player.seeds[s.id] || 0) > 0);

    const gridW = COLS * TILE + (COLS - 1) * GAP_X;
    const viewH = ROWS * PITCH_Y;
    const cardW = 560;
    const cardH = HEAD_H + viewH + BTN_H;
    const rows = Math.max(ROWS, Math.ceil(owned.length / COLS));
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
    cg.fillColor = withAlpha(Color.WHITE, 252);
    cg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 26);
    cg.fill();
    cg.lineWidth = 1.5;
    cg.strokeColor = colorOf('ink', 22);
    cg.roundRect(-cardW / 2 + 1, -cardH / 2 + 1, cardW - 2, cardH - 2, 25);
    cg.stroke();

    host.addLabel(card, '选择种子', 24, colorOf('ink'), 0, cardH / 2 - 52, 0.5, 0.5, true);
    host.addLabel(card, `田地 ${index + 1}`, 14, withAlpha(colorOf('ink'), 150), 0, cardH / 2 - 86);

    // ---------------- 可视区 + 滚动
    const V_PAD = 10;                       // 网格与可视区边界之间的间隙
    const viewW = gridW + V_PAD * 2;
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
    content.addComponent(UITransform).setContentSize(gridW, contentH);
    content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
    viewport.addChild(content);
    content.setPosition(0, viewH / 2, 0);

    const sv = viewport.addComponent(ScrollView);
    sv.content = content;
    sv.vertical = true;
    sv.horizontal = false;
    sv.bounceDuration = 0.2;

    // ---------------- 空格子 + 种子
    const rings: { id: string; node: Node }[] = [];
    let selectedId: string | null = null;

    const cellPos = (i: number) => {
        const r = Math.floor(i / COLS);
        const c = i % COLS;
        return {
            x: -gridW / 2 + TILE / 2 + c * PITCH_X,
            y: -r * PITCH_Y - TILE / 2,
            nameY: -r * PITCH_Y - TILE - 13,
        };
    };

    for (let i = 0; i < rows * COLS; i++) {
        const p = cellPos(i);
        addSeedSlot(content, p.x, p.y, TILE);
    }

    for (let i = 0; i < owned.length; i++) {
        const seed = owned[i];
        const p = cellPos(i);
        const item = addSeedItem(host, content, seed, player.seeds[seed.id] || 0, p.x, p.y, TILE);
        host.addLabel(content, seed.name, 12, withAlpha(colorOf('ink'), 200), p.x, p.nameY);

        // 选中金圈
        // 选中框画在格子内侧 3px，任何情况下都不会被视口裁剪或邻居盖住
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
        rings.push({ id: seed.id, node: ring });

        item.on(Node.EventType.TOUCH_END, () => {
            selectedId = seed.id;
            for (const r of rings) r.node.active = r.id === selectedId;
            paintPlantBtn();
        });
    }

    // ---------------- 底部按钮：播种（左） + 关闭（右）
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

    const paintPlantBtn = () => {
        const enabled = selectedId !== null;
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
    paintPlantBtn();

    plant.on(Node.EventType.TOUCH_END, () => {
        if (!selectedId) return;      // 没选种子时按钮是灰的，点了不做事
        onPick(index, selectedId);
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

/** 背包里的一颗种子：成熟期作物图 + 右下角数量 */
function addSeedItem(
    host: SeedBagHost, parent: Node, seed: { id: string; name: string; crop: string },
    count: number, x: number, y: number, size: number,
): Node {
    const item = new Node('seed_' + seed.id);
    item.layer = Layers.Enum.UI_2D;
    item.addComponent(UITransform).setContentSize(size, size);
    parent.addChild(item);
    item.setPosition(x, y, 0);

    // 用成熟期的作物图（当前都是灵谷），缩到格子内
    host.loadPlantFrame(seed.crop, (frame) => {
        if (!frame || !item.isValid) return;
        const sp = item.getComponent(Sprite) || item.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;
        sp.spriteFrame = frame;
        const r = frame.rect;
        if (r.width <= 0 || r.height <= 0) return;
        const k = Math.min((size - 10) / r.width, (size - 10) / r.height);
        item.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
    });

    const cnt = host.addLabel(item, `x${count}`, 11, Color.WHITE,
        size / 2 - 6, -size / 2 + 6, 1, 0, true);
    cnt.enableOutline = true;
    cnt.outlineColor = withAlpha(colorOf('ink'), 170);
    cnt.outlineWidth = 2;

    return item;
}
