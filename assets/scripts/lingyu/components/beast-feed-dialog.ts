/**
 * 万兽栏：喂食弹框
 *
 * 把背包里的灵药（百草园作物）与水产（碧水潭鱼）合并列出，点选一样后展示本次喂食效果，
 * 底部「取消 / 确认」；确认消耗 1 个物品并增加灵兽饱食度 / 亲密度。
 */
import {
    Node, UITransform, Graphics, Layers, Color, EventTouch, Sprite, SpriteFrame,
    ScrollView, Mask, view, resources, EditBox, Label,
} from 'cc';
import { colorOf, withAlpha, COLOR_HEX } from '../../shared/constants/game-colors';
import { player, BeastOwnedState } from '../../shared/services/player-state';
import { MATERIAL_ITEMS, BagCategory } from '../../shared/constants/items';
import { BeastDef, feedEffectOfItem } from '../../shared/constants/beasts';
import { loadBundleFrame, loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { attachOverlay } from './overlay';

export interface BeastFeedHost {
    page: Node;
    addLabel: AddLabelFn;
    toast: ToastFn;
    /** 确认喂食成功、弹框关闭后通知卡片刷新 */
    onFed: () => void;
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
const HEAD_H = 118;
const FOOT_H = 236;

interface FeedEntry {
    id: string;
    name: string;
    category: BagCategory;
    count: number;
    plant?: string;
    icon?: string;
    bundleIcon?: string;
    colorKey?: keyof typeof COLOR_HEX;
}

function foodEntries(): FeedEntry[] {
    const list: FeedEntry[] = [];
    for (const it of MATERIAL_ITEMS) {
        if (it.category !== '灵药' && it.category !== '水产') continue;
        const n = player.itemCount(it.id);
        if (n <= 0) continue;
        list.push({
            id: it.id, name: it.name, category: it.category, count: n,
            plant: it.plant, icon: it.icon, bundleIcon: it.bundleIcon, colorKey: it.colorKey,
        });
    }
    return list;
}

export function showBeastFeedDialog(
    host: BeastFeedHost, beast: BeastDef, state: BeastOwnedState,
) {
    const vis = view.getVisibleSize();
    const gridW = COLS * TILE + (COLS - 1) * GAP_X;
    const viewW = gridW + V_PAD * 2;
    const viewH = ROWS * PITCH_Y;
    const viewOuterH = viewH + V_PAD * 2;
    const cardH = HEAD_H + viewOuterH + FOOT_H;

    const root = new Node('BeastFeedDialog');
    root.layer = Layers.Enum.UI_2D;
    root.addComponent(UITransform).setContentSize(vis.width, vis.height);
    attachOverlay(host.page, root);

    const mask = new Node('mask');
    mask.layer = Layers.Enum.UI_2D;
    mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
    root.addChild(mask);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = new Color(0, 0, 0, 150);
    mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
    mg.fill();
    mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

    const card = new Node('card');
    card.layer = Layers.Enum.UI_2D;
    card.addComponent(UITransform).setContentSize(CARD_W, cardH);
    root.addChild(card);
    const cg = card.addComponent(Graphics);
    cg.fillColor = withAlpha(colorOf('cardBg'), 252);
    cg.roundRect(-CARD_W / 2, -cardH / 2, CARD_W, cardH, 24);
    cg.fill();
    cg.lineWidth = 1.5;
    cg.strokeColor = colorOf('ink', 22);
    cg.roundRect(-CARD_W / 2 + 1, -cardH / 2 + 1, CARD_W - 2, cardH - 2, 23);
    cg.stroke();

    host.addLabel(card, `喂食 · ${beast.name}`, 22, colorOf('ink'), 0, cardH / 2 - 42, 0.5, 0.5, true);
    host.addLabel(card, '选择灵植或水产（消耗 1 个）', 13, withAlpha(colorOf('ink'), 150),
        0, cardH / 2 - 76, 0.5, 0.5);

    // ---------------- 网格 + 垂直滚动
    const viewport = new Node('feedView');
    viewport.layer = Layers.Enum.UI_2D;
    viewport.addComponent(UITransform).setContentSize(viewW, viewOuterH);
    card.addChild(viewport);
    viewport.setPosition(0, cardH / 2 - HEAD_H - viewOuterH / 2, 0);
    const vmask = viewport.addComponent(Mask);
    vmask.type = Mask.Type.GRAPHICS_RECT;

    const entries = foodEntries();
    const rows = Math.max(ROWS, Math.ceil(entries.length / COLS));
    const content = new Node('feedContent');
    content.layer = Layers.Enum.UI_2D;
    content.addComponent(UITransform).setContentSize(gridW, rows * PITCH_Y);
    content.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
    viewport.addChild(content);
    content.setPosition(0, viewH / 2, 0);

    const sv = viewport.addComponent(ScrollView);
    sv.content = content;
    sv.vertical = true;
    sv.horizontal = false;
    sv.bounceDuration = 0.2;

    let selectedId: string | null = null;
    let quantity = 1;
    const rings: Record<string, Node> = {};
    const effectLabel = host.addLabel(card, '请选择要喂食的灵植或水产', 14,
        withAlpha(colorOf('ink'), 170), 0, -cardH / 2 + 198, 0.5, 0.5);

    const slotBg = (parent: Node, x: number, y: number, size: number) => {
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
    };

    const addItem = (e: FeedEntry, x: number, y: number) => {
        const item = new Node('item_' + e.id);
        item.layer = Layers.Enum.UI_2D;
        item.addComponent(UITransform).setContentSize(TILE, TILE);
        content.addChild(item);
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
            loadPlantFrameByName(e.plant, (frame) => {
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
            sp.enabled = false;
            const dot = new Node('dot');
            dot.layer = Layers.Enum.UI_2D;
            dot.addComponent(UITransform).setContentSize(44, 44);
            item.addChild(dot);
            const dg = dot.addComponent(Graphics);
            dg.fillColor = colorOf(e.colorKey || 'navLabel');
            dg.circle(0, 0, 22);
            dg.fill();
            host.addLabel(dot, e.name.substring(0, 1), 20, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);
        }

        const cnt = host.addLabel(item, `x${e.count}`, 11, colorOf('onAccent'),
            TILE / 2 - 6, -TILE / 2 + 6, 1, 0, true);
        cnt.enableOutline = true;
        cnt.outlineColor = withAlpha(colorOf('ink'), 170);
        cnt.outlineWidth = 2;

        host.addLabel(content, e.name, 12, withAlpha(colorOf('ink'), 200), x, y - TILE / 2 - 13);
        item.on(Node.EventType.TOUCH_END, () => select(e));
    };

    for (let i = 0; i < rows * COLS; i += 1) {
        const r = Math.floor(i / COLS);
        const c = i % COLS;
        slotBg(content, -gridW / 2 + TILE / 2 + c * PITCH_X, -r * PITCH_Y - TILE / 2, TILE);
    }
    for (let i = 0; i < entries.length; i += 1) {
        const r = Math.floor(i / COLS);
        const c = i % COLS;
        const x = -gridW / 2 + TILE / 2 + c * PITCH_X;
        const y = -r * PITCH_Y - TILE / 2;
        addItem(entries[i], x, y);
        const RING = TILE - 6;
        const ring = new Node('selRing');
        ring.layer = Layers.Enum.UI_2D;
        ring.addComponent(UITransform).setContentSize(RING, RING);
        content.addChild(ring);
        ring.setPosition(x, y, 0);
        const rg = ring.addComponent(Graphics);
        rg.lineWidth = 3;
        rg.strokeColor = colorOf('breakGold');
        rg.roundRect(-RING / 2, -RING / 2, RING, RING, 12);
        rg.stroke();
        ring.active = false;
        rings[entries[i].id] = ring;
    }
    if (entries.length === 0) {
        host.addLabel(content, '背包里没有可喂食的灵植或水产', 15,
            withAlpha(colorOf('ink'), 140), 0, -PITCH_Y);
    }

    // ---------------- 底部：选中效果 + 数量计数器 + 取消/确认
    const bw = 170;
    const bh = 56;
    const gap = 24;
    const btnY = -cardH / 2 + 54;

    // 数量计数器（参考种子快捷购买：− [输入框] +）
    const countY = -cardH / 2 + 134;
    const step = 50;
    const boxW = 120;
    const boxH = 46;
    const minus = new Node('minus');
    minus.layer = Layers.Enum.UI_2D;
    minus.addComponent(UITransform).setContentSize(step, step);
    card.addChild(minus);
    minus.setPosition(-(boxW / 2 + step / 2 + 10), countY, 0);
    const mg2 = minus.addComponent(Graphics);
    const minusLabel = host.addLabel(minus, '−', 26, colorOf('ink'), 0, 0, 0.5, 0.5, true);

    const plus = new Node('plus');
    plus.layer = Layers.Enum.UI_2D;
    plus.addComponent(UITransform).setContentSize(step, step);
    card.addChild(plus);
    plus.setPosition(boxW / 2 + step / 2 + 10, countY, 0);
    const pg2 = plus.addComponent(Graphics);
    const plusLabel = host.addLabel(plus, '+', 26, colorOf('ink'), 0, 0, 0.5, 0.5, true);

    // 背景单独节点：EditBox 会在自己节点挂背景 Sprite，不能和 Graphics 同节点
    const boxBg = new Node('countBg');
    boxBg.layer = Layers.Enum.UI_2D;
    boxBg.addComponent(UITransform).setContentSize(boxW, boxH);
    card.addChild(boxBg);
    boxBg.setPosition(0, countY, 0);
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
    card.addChild(box);
    box.setPosition(0, countY, 0);
    // EditBox 聚焦时会隐藏它自己的标签并显示 DOM 输入框，文字基线会和居中标签错位产生跳动；
    // 所以输入框自身的标签设透明，数字始终由独立居中的 displayLabel 显示，DOM 只负责收键盘输入
    const textLabel = host.addLabel(box, '1', 18, withAlpha(colorOf('ink'), 0), 0, 0, 0.5, 0.5, true);
    textLabel.node.name = 'TEXT_LABEL';
    const placeholder = host.addLabel(box, '', 18, withAlpha(colorOf('ink'), 0), 0, 0, 0.5, 0.5);
    placeholder.node.name = 'PLACEHOLDER_LABEL';
    const displayLabel = host.addLabel(box, '1', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
    const eb = box.addComponent(EditBox);
    eb.inputMode = EditBox.InputMode.NUMERIC;
    eb.maxLength = 4;
    eb.textLabel = textLabel;
    eb.placeholderLabel = placeholder;
    eb.string = '1';
    eb.enabled = false;
    for (const lb of [textLabel, placeholder, displayLabel]) {
        const ut = lb.node.getComponent(UITransform)!;
        ut.setAnchorPoint(0.5, 0.5);
        lb.node.setPosition(0, 0, 0);
        lb.horizontalAlign = Label.HorizontalAlign.CENTER;
        lb.verticalAlign = Label.VerticalAlign.CENTER;
    }

    const cancel = new Node('cancel');
    cancel.layer = Layers.Enum.UI_2D;
    cancel.addComponent(UITransform).setContentSize(bw, bh);
    card.addChild(cancel);
    cancel.setPosition(-(bw + gap) / 2, btnY, 0);
    const cg2 = cancel.addComponent(Graphics);
    cg2.fillColor = withAlpha(colorOf('navBg'), 255);
    cg2.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
    cg2.fill();
    cg2.lineWidth = 1.5;
    cg2.strokeColor = colorOf('ink', 30);
    cg2.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
    cg2.stroke();
    host.addLabel(cancel, '取消', 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);
    cancel.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (root.isValid) root.destroy();
    });

    const confirm = new Node('confirm');
    confirm.layer = Layers.Enum.UI_2D;
    confirm.addComponent(UITransform).setContentSize(bw, bh);
    card.addChild(confirm);
    confirm.setPosition((bw + gap) / 2, btnY, 0);
    const bgConfirm = confirm.addComponent(Graphics);
    const confirmLabel = host.addLabel(confirm, '确认', 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);

    const paintConfirm = () => {
        const on = !!selectedId;
        bgConfirm.clear();
        bgConfirm.fillColor = on ? withAlpha(colorOf('breakGold'), 255) : withAlpha(colorOf('ink'), 26);
        bgConfirm.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        bgConfirm.fill();
        bgConfirm.lineWidth = 1.5;
        bgConfirm.strokeColor = withAlpha(colorOf('ink'), on ? 40 : 22);
        bgConfirm.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
        bgConfirm.stroke();
        confirmLabel.color = on ? colorOf('ink') : withAlpha(colorOf('ink'), 110);
    };

    const maxQty = (): number => {
        if (!selectedId) return 1;
        const entry = entries.find((x) => x.id === selectedId);
        return Math.max(1, entry ? entry.count : 1);
    };
    const parseQty = (): number => {
        const n = parseInt(eb.string, 10);
        if (!Number.isFinite(n) || n < 1) return 1;
        return Math.min(maxQty(), Math.floor(n));
    };

    const updatePreview = () => {
        const st = player.beasts[beast.id] || state;
        if (!selectedId) {
            effectLabel.string = '请选择要喂食的灵植或水产';
            return;
        }
        const entry = entries.find((x) => x.id === selectedId);
        if (!entry) return;
        const eff = feedEffectOfItem(selectedId);
        const sat = Math.min(100, Math.round(st.satiety + eff.satiety * quantity));
        const inti = Math.min(100, Math.round(st.intimacy + eff.intimacy * quantity));
        effectLabel.string =
            `选中 ${entry.name} ×${quantity}：饱食度 ${Math.round(st.satiety)} → ${sat}，亲密度 ${Math.round(st.intimacy)} → ${inti}`;
    };

    const paintSteps = () => {
        const v = quantity;
        const enabled = !!selectedId;
        const minusOn = enabled && v >= 2;
        const plusOn = enabled && v < maxQty();
        displayLabel.color = enabled ? colorOf('ink') : withAlpha(colorOf('ink'), 110);
        mg2.clear();
        mg2.fillColor = withAlpha(colorOf('navBg'), 255);
        mg2.roundRect(-step / 2, -step / 2, step, step, 14);
        mg2.fill();
        mg2.lineWidth = 1.5;
        mg2.strokeColor = withAlpha(colorOf('ink'), minusOn ? 40 : 18);
        mg2.roundRect(-step / 2, -step / 2, step, step, 14);
        mg2.stroke();
        minusLabel.color = minusOn ? colorOf('ink') : withAlpha(colorOf('ink'), 80);

        pg2.clear();
        pg2.fillColor = withAlpha(colorOf('navBg'), 255);
        pg2.roundRect(-step / 2, -step / 2, step, step, 14);
        pg2.fill();
        pg2.lineWidth = 1.5;
        pg2.strokeColor = withAlpha(colorOf('ink'), plusOn ? 40 : 18);
        pg2.roundRect(-step / 2, -step / 2, step, step, 14);
        pg2.stroke();
        plusLabel.color = plusOn ? colorOf('ink') : withAlpha(colorOf('ink'), 80);
    };

    const setQty = (v: number) => {
        quantity = Math.max(1, Math.min(maxQty(), Math.floor(v)));
        eb.string = String(quantity);
        displayLabel.string = String(quantity);
        paintSteps();
        updatePreview();
    };

    eb.node.on(EditBox.EventType.TEXT_CHANGED, () => {
        const cleaned = eb.string.replace(/[^\d]/g, '');
        if (cleaned !== eb.string) eb.string = cleaned;
        displayLabel.string = cleaned || '1';
        const n = parseInt(cleaned, 10);
        if (Number.isFinite(n) && n >= 1) {
            quantity = Math.min(maxQty(), Math.floor(n));
            paintSteps();
            updatePreview();
        }
    });
    eb.node.on(EditBox.EventType.EDITING_DID_ENDED, () => setQty(parseQty()));

    minus.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (quantity >= 2) setQty(quantity - 1);
    });
    plus.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (quantity < maxQty()) setQty(quantity + 1);
    });

    function select(e: FeedEntry) {
        selectedId = e.id;
        quantity = 1;
        eb.enabled = true;
        eb.string = '1';
        displayLabel.string = '1';
        for (const id of Object.keys(rings)) rings[id].active = id === selectedId;
        paintSteps();
        updatePreview();
        paintConfirm();
    }

    confirm.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        if (!selectedId) return;
        const n = parseQty();
        const res = player.feedBeastWithItem(beast.id, selectedId, n);
        if (res === 'ok') {
            if (root.isValid) root.destroy();
            host.onFed();
            return;
        }
        if (res === 'no-item') host.toast('物品不足');
        else if (res === 'bad-item') host.toast('只能喂灵植或水产');
        else host.toast('喂食失败');
    });

    paintSteps();
    updatePreview();
    paintConfirm();
}
