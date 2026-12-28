/**
 * 冷启动离线报告弹框：展示离线时长 + 离线期间的自动收获 / 砍伐 / 垂钓 / 炼制产出。
 * 进度：player 构造时结算并缓存，PageManager 等加载页收尾后调用本函数弹一次。
 */
import {
    Node, UITransform, Graphics, Layers, Color, Label, Sprite, SpriteFrame,
    view, resources, EventTouch,
} from 'cc';
import { colorOf, withAlpha, COLOR_HEX } from '../constants/game-colors';
import { fs } from '../constants/game-config';
import { itemById } from '../constants/items';
import { loadBundleFrame, loadPlantFrameByName } from '../services/bundle-frames';
import { OfflineReport, OfflineWoodEntry, OfflineFishEntry, HarvestGain } from '../services/player-state';

/** 毫秒 → 「N时N分」；不足一分钟按 0时1分 显示 */
function durationText(ms: number): string {
    const totalMin = Math.max(1, Math.floor(Math.max(0, ms) / 60000));
    return `${Math.floor(totalMin / 60)}时${totalMin % 60}分`;
}

/** 估算单行文字宽度（中文按字号宽，半角按 0.6 倍） */
function textWidth(s: string, sizePx: number): number {
    let w = 0;
    for (const ch of s) w += ch.charCodeAt(0) > 255 ? sizePx : sizePx * 0.6;
    return Math.ceil(w);
}

function addLabel(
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
    l.fontSize = fs(size);
    l.lineHeight = Math.round(fs(size) * 1.25);
    l.color = color;
    l.isBold = bold;
    l.horizontalAlign = ax === 0 ? Label.HorizontalAlign.LEFT
        : (ax === 1 ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER);
    return l;
}

const ICON = 24;
const ICON_GAP = 4;
const CHIP_GAP = 12;
const ROW_H = 30;

interface IconSpec {
    itemId?: string;
    plantArt?: string;
    /** resources/icon 下的图标名（如 修为 / 灵石） */
    resource?: string;
    fallbackName?: string;
}

interface Chip {
    text: string;
    icon?: IconSpec;
}

interface FlowCell {
    x: number;
    chip: Chip;
}

type DialogLine =
    | { kind: 'heading'; h: number; text: string }
    | { kind: 'note'; h: number; text: string }
    | { kind: 'text'; h: number; text: string }
    | { kind: 'flow'; h: number; rows: FlowCell[][] }
    | { kind: 'gap'; h: number };

/** 物品图标（按物品 id 取：丹药 bundle 图 / 作物木材鱼图 / resources 图标 / 占位圆） */
function addItemIcon(parent: Node, itemId: string, x: number, y: number) {
    const def = itemById(itemId) || (itemId === 'grain' ? itemById('linggu') : null);
    if (def && (def.bundleIcon || def.plant || def.icon)) {
        addSpriteIcon(parent, x, y,
            def.bundleIcon ? { bundle: `icons/${def.bundleIcon}` }
                : def.plant ? { plantArt: def.plant }
                    : { resource: def.icon });
        return;
    }
    addDotIcon(parent, x, y, def ? def.name : itemId, def?.colorKey || 'navLabel');
}

/** 通用图标：bundle 路径 / plants 图名 / resources 图标 / 占位圆 */
function addIcon(parent: Node, icon: IconSpec, x: number, y: number) {
    if (icon.itemId) {
        addItemIcon(parent, icon.itemId, x, y);
        return;
    }
    if (icon.plantArt) {
        addSpriteIcon(parent, x, y, { plantArt: icon.plantArt });
        return;
    }
    if (icon.resource) {
        addSpriteIcon(parent, x, y, { resource: icon.resource });
        return;
    }
    addDotIcon(parent, x, y, icon.fallbackName || '', 'navLabel');
}

function makeIconNode(parent: Node, x: number, y: number): Node {
    const node = new Node('icon');
    node.layer = Layers.Enum.UI_2D;
    node.addComponent(UITransform).setContentSize(ICON, ICON);
    parent.addChild(node);
    node.setPosition(x + ICON / 2, y, 0);
    return node;
}

function addSpriteIcon(
    parent: Node, x: number, y: number,
    src: { bundle?: string; plantArt?: string; resource?: string },
) {
    const node = makeIconNode(parent, x, y);
    const sp = node.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.trim = !!src.plantArt || !!src.bundle;
    const fit = (frame: SpriteFrame) => {
        sp.spriteFrame = frame;
        const r = frame.rect;
        if (r.width <= 0 || r.height <= 0) return;
        const k = Math.min(ICON / r.width, ICON / r.height);
        node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
    };
    if (src.bundle) loadBundleFrame(src.bundle, (f) => { if (f && sp.isValid) fit(f); });
    else if (src.plantArt) loadPlantFrameByName(src.plantArt, (f) => { if (f && sp.isValid) fit(f); });
    else if (src.resource) resources.load(`icon/${src.resource}/spriteFrame`, SpriteFrame, (err, f) => {
        if (!err && f && sp.isValid) fit(f);
    });
}

function addDotIcon(parent: Node, x: number, y: number, name: string, colorKey: keyof typeof COLOR_HEX) {
    const node = makeIconNode(parent, x, y);
    const g = node.addComponent(Graphics);
    g.fillColor = colorOf(colorKey);
    g.circle(0, 0, ICON / 2 - 2);
    g.fill();
    addLabel(node, name.substring(0, 1), 11, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);
}

/** 一组「[图标] 文字」小片按宽度流式排成多行 */
function layoutChips(chips: Chip[], maxW: number, fontPx: number): FlowCell[][] {
    const rows: FlowCell[][] = [];
    let row: FlowCell[] = [];
    let curX = 0;
    for (const chip of chips) {
        const w = (chip.icon ? ICON + ICON_GAP : 0) + textWidth(chip.text, fontPx);
        if (row.length > 0 && curX + w > maxW) {
            rows.push(row);
            row = [];
            curX = 0;
        }
        row.push({ x: curX, chip });
        curX += w + CHIP_GAP;
    }
    if (row.length > 0) rows.push(row);
    return rows;
}

function flowLine(chips: Chip[], maxW: number, fontPx: number): DialogLine {
    const rows = layoutChips(chips, maxW, fontPx);
    return { kind: 'flow', h: rows.length * ROW_H, rows };
}

function gainChips(items: HarvestGain[]): Chip[] {
    return items.map((g) => ({ icon: { itemId: g.id }, text: `${g.name} ×${g.count}` }));
}

function woodLines(e: OfflineWoodEntry, maxW: number, fontPx: number): DialogLine[] {
    const out: DialogLine[] = [];
    out.push({ kind: 'heading', h: 28, text: '青木林' });
    out.push(flowLine([
        { text: '累计砍伐：' },
        { icon: { plantArt: e.treeArt, fallbackName: e.treeName }, text: `${e.treeName} ×${e.chops}棵` },
    ], maxW, fontPx));
    out.push(flowLine([
        { text: '累计收获：' },
        { icon: { itemId: e.dropId }, text: `${e.dropName} ×${e.dropCount}` },
    ], maxW, fontPx));
    if (e.rares.length > 0) {
        out.push(flowLine([{ text: '稀有掉落：' }, ...gainChips(e.rares)], maxW, fontPx));
    }
    out.push({ kind: 'text', h: 24, text: `当前砍伐进度：${e.round}次/${e.cap}次` });
    out.push({ kind: 'gap', h: 12 });
    return out;
}

function fishLines(e: OfflineFishEntry, maxW: number, fontPx: number): DialogLine[] {
    const out: DialogLine[] = [];
    out.push({ kind: 'heading', h: 28, text: '碧水潭' });
    out.push(flowLine([{ text: `累计抛竿：${e.casts}次` }], maxW, fontPx));
    out.push(flowLine([
        { text: '累计钓获：' },
        { icon: { plantArt: e.fishArt, fallbackName: e.fishName }, text: `${e.fishName} ×${e.fishCount}` },
    ], maxW, fontPx));
    if (e.rares.length > 0) {
        out.push(flowLine([{ text: '稀有掉落：' }, ...gainChips(e.rares)], maxW, fontPx));
    }
    out.push({ kind: 'text', h: 24, text: `当前垂钓进度：${e.round}次/${e.cap}次` });
    out.push({ kind: 'gap', h: 12 });
    return out;
}

export function showOfflineReport(page: Node, report: OfflineReport) {
    const vis = view.getVisibleSize();
    const root = new Node('OfflineReport');
    root.layer = Layers.Enum.UI_2D;
    root.addComponent(UITransform).setContentSize(vis.width, vis.height);
    page.addChild(root);
    root.setSiblingIndex(page.children.length - 1);

    const mask = new Node('mask');
    mask.layer = Layers.Enum.UI_2D;
    mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
    root.addChild(mask);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = new Color(0, 0, 0, 150);
    mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
    mg.fill();
    mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

    const cardW = Math.min(560, vis.width - 60);
    const contentW = cardW - 72;
    const fontPx = fs(13);

    const lines: DialogLine[] = [];
    const idleChips: Chip[] = [];
    if (report.idleExp > 0) {
        idleChips.push({ icon: { resource: '修为' }, text: `修为 ×${report.idleExp}` });
    }
    if (report.idleStone > 0) {
        idleChips.push({ icon: { resource: '灵石' }, text: `灵石 ×${report.idleStone}` });
    }
    if (idleChips.length > 0) {
        lines.push({ kind: 'heading', h: 28, text: '挂机 · 待收取' });
        lines.push(flowLine(idleChips, contentW, fontPx));
        lines.push({ kind: 'gap', h: 12 });
    }
    if (report.plant.length > 0) {
        lines.push({ kind: 'heading', h: 28, text: '百草园 · 自动收获' });
        lines.push(flowLine(gainChips(report.plant), contentW, fontPx));
        lines.push({ kind: 'gap', h: 12 });
    }
    for (const e of report.wood) lines.push(...woodLines(e, contentW, fontPx));
    for (const e of report.fish) lines.push(...fishLines(e, contentW, fontPx));
    if (report.craft.length > 0) {
        lines.push({ kind: 'heading', h: 28, text: '丹房 · 炼制完成' });
        lines.push(flowLine(gainChips(report.craft), contentW, fontPx));
        lines.push({ kind: 'gap', h: 12 });
    }
    if (lines.length === 0) lines.push({ kind: 'note', h: 34, text: '离线期间没有新的产出' });

    let contentH = 0;
    for (const l of lines) contentH += l.h;

    const cardH = 130 + contentH + 92;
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

    addLabel(card, '离线收益', 24, colorOf('ink'), 0, cardH / 2 - 46, 0.5, 0.5, true);
    addLabel(card, durationText(report.offlineMs), 17, colorOf('inkCyan'), 0, cardH / 2 - 84, 0.5, 0.5, true);

    const lineY = cardH / 2 - 108;
    cg.lineWidth = 1;
    cg.strokeColor = withAlpha(colorOf('ink'), 20);
    cg.moveTo(-cardW / 2 + 28, lineY);
    cg.lineTo(cardW / 2 - 28, lineY);
    cg.stroke();

    const leftX = -cardW / 2 + 36;
    let cursor = cardH / 2 - 132;
    for (const line of lines) {
        if (line.kind === 'heading') {
            addLabel(card, line.text, 16, colorOf('ink'), leftX, cursor - line.h / 2, 0, 0.5, true);
            cursor -= line.h;
        } else if (line.kind === 'note') {
            addLabel(card, line.text, 13, colorOf('navLabel'), leftX, cursor - line.h / 2, 0, 0.5);
            cursor -= line.h;
        } else if (line.kind === 'text') {
            addLabel(card, line.text, 13, withAlpha(colorOf('ink'), 185), leftX, cursor - line.h / 2, 0, 0.5);
            cursor -= line.h;
        } else if (line.kind === 'flow') {
            for (const row of line.rows) {
                const rowY = cursor - ROW_H / 2;
                for (const cell of row) {
                    const x = leftX + cell.x;
                    let tx = x;
                    if (cell.chip.icon) {
                        addIcon(card, cell.chip.icon, x, rowY);
                        tx = x + ICON + ICON_GAP;
                    }
                    addLabel(card, cell.chip.text, 13, withAlpha(colorOf('ink'), 200), tx, rowY, 0, 0.5);
                }
                cursor -= ROW_H;
            }
        } else {
            cursor -= line.h;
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
    bg.fillColor = withAlpha(colorOf('breakGold'), 255);
    bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
    bg.fill();
    bg.lineWidth = 1.5;
    bg.strokeColor = withAlpha(colorOf('ink'), 40);
    bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
    bg.stroke();
    addLabel(close, '知道了', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
    close.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (root.isValid) root.destroy();
    });
}
