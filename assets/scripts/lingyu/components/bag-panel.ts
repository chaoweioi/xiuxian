/**
 * 灵域页：玩家背包弹窗
 *
 * 布局与种子背包一致（5 列 × 3 行格子 + 垂直滚动 + 物品名），
 * 顶部多一栏分类标签（全部 / 种子 / 材料），样式跟灵域的百草园/青木林一致。
 * 丹药分类里回灵/精进类丹药可选中并使用（数量弹框同种子快捷购买）。
 */
import {
    Node, UITransform, Graphics, Layers, Color, EventTouch, Sprite, SpriteFrame,
    ScrollView, Mask, view, resources, Label, EditBox,
} from 'cc';
import { colorOf, withAlpha, COLOR_HEX } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import { MATERIAL_ITEMS, BAG_CATEGORIES, BagCategory } from '../../shared/constants/items';
import { recipeOfItem, pillUsable, RecipeDef } from '../../shared/constants/recipes';
import { AddLabelFn, LoadPlantFrameFn, ToastFn } from '../types/lingyu-types';
import { attachOverlay } from './overlay';
import { loadBundleFrame } from '../../shared/services/bundle-frames';

export interface BagHost {
    page: Node;
    addLabel: AddLabelFn;
    loadPlantFrame: LoadPlantFrameFn;
    toast: ToastFn;
}

const COLS = 5;
const ROWS = 3;
const TILE = 64;
const GAP_X = 26;
const NAME_H = 18;
const GAP_Y = 10;
const PITCH_X = TILE + GAP_X;
const PITCH_Y = TILE + NAME_H + GAP_Y;
const V_PAD = 10;

const CARD_W = 560;
const TAB_H = 52;
const HEAD_H = 150;     // 标题 + 分类标签
const FOOT_H = 96;      // 关闭按钮

interface BagEntry {
    id: string;
    name: string;
    category: BagCategory;
    count: number;
    /** 作物图（bundles/plants 下的名字）；种子用 */
    plant?: string;
    /** resources/icon 下的图标名 */
    icon?: string;
    /** bundles/icons 下的图名（丹药这类） */
    bundleIcon?: string;
    /** 无美术时的占位色 */
    colorKey?: keyof typeof COLOR_HEX;
}

function materialCount(id: string): number {
    return player.itemCount(id);
}

/** 当前拥有的物品（数量为 0 的不列），按分类过滤；种子不进背包，只在下地时的「选择种子」里出现 */
function entriesOf(category: BagCategory): BagEntry[] {
    const all: BagEntry[] = [];

    for (const it of MATERIAL_ITEMS) {
        const n = materialCount(it.id);
        if (n > 0) {
            all.push({
                id: it.id, name: it.name, category: it.category, count: n,
                plant: it.plant, icon: it.icon, bundleIcon: it.bundleIcon, colorKey: it.colorKey,
            });
        }
    }

    return all.filter((e) => e.category === category);
}

export function showBagPanel(host: BagHost, initialCategory?: BagCategory): { refresh: () => void } {
    const vis = view.getVisibleSize();
    const gridW = COLS * TILE + (COLS - 1) * GAP_X;
    const viewW = gridW + V_PAD * 2;
    const viewH = ROWS * PITCH_Y;
    const viewOuterH = viewH + V_PAD * 2;
    const cardH = HEAD_H + viewOuterH + FOOT_H;

    const root = new Node('BagPanel');
    root.layer = Layers.Enum.UI_2D;
    root.addComponent(UITransform).setContentSize(vis.width, vis.height);
    // 弹框要盖住常驻 UI（底部导航栏/顶栏），挂到页面外层再置顶
    attachOverlay(host.page, root);

    const mask = new Node('mask');
    mask.layer = Layers.Enum.UI_2D;
    mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
    root.addChild(mask);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = new Color(0, 0, 0, 150);
    mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
    mg.fill();
    mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (root.isValid) root.destroy();
    });

    const card = new Node('card');
    card.layer = Layers.Enum.UI_2D;
    card.addComponent(UITransform).setContentSize(CARD_W, cardH);
    root.addChild(card);
    const cg = card.addComponent(Graphics);
    cg.fillColor = withAlpha(colorOf('cardBg'), 252);
    cg.roundRect(-CARD_W / 2, -cardH / 2, CARD_W, cardH, 26);
    cg.fill();
    cg.lineWidth = 1.5;
    cg.strokeColor = colorOf('ink', 22);
    cg.roundRect(-CARD_W / 2 + 1, -cardH / 2 + 1, CARD_W - 2, cardH - 2, 25);
    cg.stroke();

    host.addLabel(card, '背包', 24, colorOf('ink'), 0, cardH / 2 - 44, 0.5, 0.5, true);

    // ---------------- 分类标签（样式同灵域顶部 Tab：底色条 + 金色下划线）
    const tabBar = new Node('bagTabs');
    tabBar.layer = Layers.Enum.UI_2D;
    tabBar.addComponent(UITransform).setContentSize(gridW, TAB_H);
    card.addChild(tabBar);
    tabBar.setPosition(0, cardH / 2 - 100, 0);

    const track = tabBar.addComponent(Graphics);
    track.fillColor = withAlpha(colorOf('statBg'), 255);
    track.roundRect(-gridW / 2, -TAB_H / 2, gridW, TAB_H, 14);
    track.fill();

    const tabLabels: Label[] = [];
    const tabInds: Node[] = [];
    // 4 字分类「灵兽材料」单独给宽槽，其余五个短标签平分剩余宽度（间距收紧）
    const LONG_W = 100;
    const shortCount = Math.max(1, BAG_CATEGORIES.filter((c) => c.length <= 3).length);
    const shortW = (gridW - LONG_W) / shortCount;
    let cursorX = -gridW / 2;

    for (let i = 0; i < BAG_CATEGORIES.length; i++) {
        const long = BAG_CATEGORIES[i].length > 3;
        const slotW = long ? LONG_W : shortW;
        const indW = slotW - 26;
        const slot = new Node('bagTab_' + i);
        slot.layer = Layers.Enum.UI_2D;
        slot.addComponent(UITransform).setContentSize(slotW, TAB_H);
        tabBar.addChild(slot);
        slot.setPosition(cursorX + slotW / 2, 0, 0);
        cursorX += slotW;

        tabLabels.push(host.addLabel(slot, BAG_CATEGORIES[i], 15, colorOf('navLabel'), 0, 2, 0.5, 0.5, true));

        const ind = new Node('indicator');
        ind.layer = Layers.Enum.UI_2D;
        ind.addComponent(UITransform).setContentSize(indW, 4);
        slot.addChild(ind);
        ind.setPosition(0, -TAB_H / 2 + 7, 0);
        const ig = ind.addComponent(Graphics);
        ig.fillColor = colorOf('navActive');
        ig.roundRect(-indW / 2, -2, indW, 4, 2);
        ig.fill();
        tabInds.push(ind);

        const idx = i;
        slot.on(Node.EventType.TOUCH_END, () => selectTab(idx));
    }

    // ---------------- 可视区 + 滚动
    const viewport = new Node('bagView');
    viewport.layer = Layers.Enum.UI_2D;
    viewport.addComponent(UITransform).setContentSize(viewW, viewOuterH);
    card.addChild(viewport);
    viewport.setPosition(0, cardH / 2 - HEAD_H - viewOuterH / 2, 0);
    const vmask = viewport.addComponent(Mask);
    vmask.type = Mask.Type.GRAPHICS_RECT;

    const content = new Node('bagContent');
    content.layer = Layers.Enum.UI_2D;
    content.addComponent(UITransform).setContentSize(gridW, 0);
    content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
    viewport.addChild(content);
    content.setPosition(0, viewH / 2, 0);

    const sv = viewport.addComponent(ScrollView);
    sv.content = content;
    sv.vertical = true;
    sv.horizontal = false;
    sv.bounceDuration = 0.2;

    // 从哪个场景打开就落在对应分类（青木林 → 青木，百草园 → 灵药），缺省第 0 个
    let tabIndex = initialCategory ? BAG_CATEGORIES.indexOf(initialCategory) : 0;
    if (tabIndex < 0) tabIndex = 0;

    const applyTab = () => {
        for (let i = 0; i < tabLabels.length; i++) {
            const active = i === tabIndex;
            tabLabels[i].color = active ? colorOf('navActive') : colorOf('navLabel');
            tabLabels[i].isBold = active;
            tabInds[i].active = active;
        }
    };

    /** 当前这一页已渲染的物品 id，用来判断要不要整页重建 */
    let renderedIds: string[] = [];
    /** 每格右下角的数量文字，数量变了只改文字 */
    const countLabels: Record<string, Label> = {};
    /** 每格选中金圈（样式同种子背包） */
    const rings: Record<string, Node> = {};
    /** 当前选中的丹药 id（只有回灵/精进可用丹药会被选中） */
    let selectedId: string | null = null;

    const refreshSelection = () => {
        for (const id of Object.keys(rings)) {
            const ring = rings[id];
            if (ring && ring.isValid) ring.active = id === selectedId;
        }
    };

    /** 按当前标签重排格子 */
    const render = () => {
        for (const c of content.children.slice()) c.destroy();
        for (const k of Object.keys(countLabels)) delete countLabels[k];
        for (const k of Object.keys(rings)) delete rings[k];
        renderedIds = [];

        const list = entriesOf(BAG_CATEGORIES[tabIndex]);
        const rows = Math.max(ROWS, Math.ceil(list.length / COLS));
        content.getComponent(UITransform)!.setContentSize(gridW, rows * PITCH_Y);
        content.setPosition(0, viewH / 2, 0);

        for (let i = 0; i < rows * COLS; i++) {
            const r = Math.floor(i / COLS);
            const c = i % COLS;
            addSlot(content,
                -gridW / 2 + TILE / 2 + c * PITCH_X, -r * PITCH_Y - TILE / 2, TILE);
        }

        for (let i = 0; i < list.length; i++) {
            const r = Math.floor(i / COLS);
            const c = i % COLS;
            const x = -gridW / 2 + TILE / 2 + c * PITCH_X;
            const y = -r * PITCH_Y - TILE / 2;
            const entry = list[i];
            const added = addItem(host, content, entry, x, y);
            countLabels[entry.id] = added.count;
            const ring = addSelectionRing(content, x, y);
            rings[entry.id] = ring;
            added.node.on(Node.EventType.TOUCH_END, () => handleItemTap(entry));
            ring.active = entry.id === selectedId;
            host.addLabel(content, entry.name, 12, withAlpha(colorOf('ink'), 200), x, y - TILE / 2 - 13);
        }

        if (list.length === 0) {
            host.addLabel(content, '暂无物品', 15, withAlpha(colorOf('ink'), 130), 0, -PITCH_Y);
        }

        renderedIds = list.map((e) => e.id);
        sv.scrollToTop(0);
        refreshSelection();
    };

    /** 背包开着时数据还在变（比如砍伐持续入账）：只更新数量，物品增删才重建 */
    const refresh = () => {
        if (!root.isValid) return;
        const list = entriesOf(BAG_CATEGORIES[tabIndex]);
        const same = list.length === renderedIds.length
            && list.every((e, i) => e.id === renderedIds[i]);
        if (!same) {
            if (selectedId && !list.some((e) => e.id === selectedId)) selectedId = null;
            render();
            return;
        }
        for (const e of list) {
            const lb = countLabels[e.id];
            if (lb && lb.isValid) lb.string = `x${e.count}`;
        }
        refreshSelection();
    };

    function selectTab(i: number) {
        if (i === tabIndex) return;
        tabIndex = i;
        selectedId = null;
        applyTab();
        render();
    }

    /** 点格子：只有丹药分类里回灵/精进类丹药可以选中并弹出使用数量框 */
    function handleItemTap(e: BagEntry) {
        if (e.category !== '丹药') return;
        const def = recipeOfItem(e.id);
        if (!pillUsable(def)) return;
        selectedId = e.id;
        refreshSelection();
        openUseDialog(e, def);
    }

    /** 使用数量弹框：样式同种子背包的快捷购买 */
    function openUseDialog(e: BagEntry, def: RecipeDef) {
        const dlg = new Node('UsePillDialog');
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
        dmask.on(Node.EventType.TOUCH_END, (ev: EventTouch) => { ev.propagationStopped = true; });

        const w = 500;
        const h = 400;
        const dcard = new Node('card');
        dcard.layer = Layers.Enum.UI_2D;
        dcard.addComponent(UITransform).setContentSize(w, h);
        dlg.addChild(dcard);
        const cg = dcard.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 252);
        cg.roundRect(-w / 2, -h / 2, w, h, 24);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 22);
        cg.roundRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 23);
        cg.stroke();

        host.addLabel(dcard, `使用${e.name}`, 24, colorOf('ink'), 0, h / 2 - 48, 0.5, 0.5, true);

        const max = player.itemCount(e.id);
        const upper = Math.max(1, max);

        const rowY = 42;
        const step = 62;
        const boxW = 130;
        const boxH = 56;

        const minus = new Node('minus');
        minus.layer = Layers.Enum.UI_2D;
        minus.addComponent(UITransform).setContentSize(step, step);
        dcard.addChild(minus);
        minus.setPosition(-(boxW / 2 + step / 2 + 12), rowY, 0);
        const mg = minus.addComponent(Graphics);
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
        for (const lb of [textLabel, placeholder]) {
            const ut = lb.node.getComponent(UITransform)!;
            ut.setAnchorPoint(0.5, 0.5);
            lb.node.setPosition(0, 0, 0);
            lb.horizontalAlign = Label.HorizontalAlign.CENTER;
            lb.verticalAlign = Label.VerticalAlign.CENTER;
        }

        host.addLabel(dcard, def.effect, 12, withAlpha(colorOf('ink'), 160), 0, -12);
        host.addLabel(dcard, `当前拥有 ${max} 个`, 12, withAlpha(colorOf('ink'), 150), 0, -36);

        const parseValue = (): number => {
            const n = parseInt(eb.string, 10);
            if (!Number.isFinite(n) || n < 1) return 1;
            return Math.floor(n);
        };

        const paintSteps = () => {
            const v = parseValue();
            const minusOn = v >= 2;
            mg.clear();
            mg.fillColor = withAlpha(colorOf('navBg'), 255);
            mg.roundRect(-step / 2, -step / 2, step, step, 16);
            mg.fill();
            mg.lineWidth = 1.5;
            mg.strokeColor = withAlpha(colorOf('ink'), minusOn ? 40 : 18);
            mg.roundRect(-step / 2, -step / 2, step, step, 16);
            mg.stroke();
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

        minus.on(Node.EventType.TOUCH_END, (ev: EventTouch) => {
            ev.propagationStopped = true;
            const v = parseValue();
            if (v >= 2) setValue(v - 1);
        });
        plus.on(Node.EventType.TOUCH_END, (ev: EventTouch) => {
            ev.propagationStopped = true;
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
            bn.on(Node.EventType.TOUCH_END, (ev: EventTouch) => {
                ev.propagationStopped = true;
                cb();
            });
        };

        mkBtn('取消', -(bw2 + gap2) / 2, false, () => {
            if (dlg.isValid) dlg.destroy();
        });
        mkBtn('使用', (bw2 + gap2) / 2, true, () => {
            const n = Math.max(1, Math.min(upper, parseValue()));
            const res = player.usePill(e.id, n);
            if (res === 'ok') {
                if (dlg.isValid) dlg.destroy();
                if (player.itemCount(e.id) <= 0) selectedId = null;
                refresh();
                return;
            }
            if (res === 'no-item') host.toast('数量不足');
            else if (res === 'not-usable') host.toast('该丹药无法使用');
            else host.toast('使用失败');
        });

        paintSteps();
    }

    applyTab();
    render();

    // ---------------- 关闭
    const bw = 200;
    const bh = 64;
    const close = new Node('close');
    close.layer = Layers.Enum.UI_2D;
    close.addComponent(UITransform).setContentSize(bw, bh);
    card.addChild(close);
    close.setPosition(0, -cardH / 2 + 62, 0);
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

    return { refresh };
}

/** 格子底 */
function addSlot(parent: Node, x: number, y: number, size: number) {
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

/** 选中金圈（与种子背包同款：格子内侧金色圆角框） */
function addSelectionRing(parent: Node, x: number, y: number): Node {
    const RING = TILE - 6;
    const ring = new Node('selRing');
    ring.layer = Layers.Enum.UI_2D;
    ring.addComponent(UITransform).setContentSize(RING, RING);
    parent.addChild(ring);
    ring.setPosition(x, y, 0);
    const rg = ring.addComponent(Graphics);
    rg.lineWidth = 3;
    rg.strokeColor = colorOf('breakGold');
    rg.roundRect(-RING / 2, -RING / 2, RING, RING, 12);
    rg.stroke();
    ring.active = false;
    return ring;
}

/** 一件物品：作物图 / 资源图标 / 纯色占位圆，右下角数量（返回数量文字与节点） */
function addItem(host: BagHost, parent: Node, e: BagEntry, x: number, y: number): { count: Label; node: Node } {
    const item = new Node('item_' + e.id);
    item.layer = Layers.Enum.UI_2D;
    item.addComponent(UITransform).setContentSize(TILE, TILE);
    parent.addChild(item);
    item.setPosition(x, y, 0);

    const sp = item.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.trim = true;

    const fit = (w: number, h: number) => {
        if (w <= 0 || h <= 0 || !item.isValid) return;
        const k = Math.min((TILE - 10) / w, (TILE - 10) / h);
        item.getComponent(UITransform)!.setContentSize(w * k, h * k);
    };

    if (e.bundleIcon) {
        loadBundleFrame(`icons/${e.bundleIcon}`, (frame) => {
            if (!frame || !item.isValid) return;
            sp.spriteFrame = frame;
            fit(frame.rect.width, frame.rect.height);
        });
    } else if (e.plant) {
        host.loadPlantFrame(e.plant, (frame) => {
            if (!frame || !item.isValid) return;
            sp.spriteFrame = frame;
            fit(frame.rect.width, frame.rect.height);
        });
    } else if (e.icon) {
        sp.trim = false;
        resources.load(`icon/${e.icon}/spriteFrame`, SpriteFrame, (err, frame) => {
            if (err || !frame || !item.isValid) return;
            sp.spriteFrame = frame;
            fit(frame.originalSize.width, frame.originalSize.height);
        });
    } else {
        // 还没有美术的道具：画一个纯色圆 + 名字首字（位图就空着，不用 Sprite）
        sp.enabled = false;
        const dot = new Node('dot');
        dot.layer = Layers.Enum.UI_2D;
        dot.addComponent(UITransform).setContentSize(44, 44);
        item.addChild(dot);
        dot.setPosition(0, 0, 0);
        const dg = dot.addComponent(Graphics);
        dg.fillColor = colorOf(e.colorKey || 'navLabel');
        dg.circle(0, 0, 22);
        dg.fill();

        const ch = host.addLabel(dot, e.name.substring(0, 1), 20, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);
        ch.enableOutline = true;
        ch.outlineColor = withAlpha(colorOf('ink'), 120);
        ch.outlineWidth = 2;
    }

    const cnt = host.addLabel(item, `x${e.count}`, 11, colorOf('onAccent'),
        TILE / 2 - 6, -TILE / 2 + 6, 1, 0, true);
    cnt.enableOutline = true;
    cnt.outlineColor = withAlpha(colorOf('ink'), 170);
    cnt.outlineWidth = 2;

    return { count: cnt, node: item };
}
