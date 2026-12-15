/**
 * 灵域页：顶部六个 Tab 的栏与选中态
 *
 * 只画栏、维护选中样式；切页由宿主传入的 selectTab 回调执行。
 */
import { Node, UITransform, Label, Graphics, Layers, Color } from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { TABS, TAB_H, CARD_H, CARD_GAP, CARD_PAD } from '../constants/lingyu-layout';
import { AddLabelFn } from '../types/lingyu-types';

export interface TabBarHost {
    page: Node;
    viewW: number;
    tabY: number;
    /** 构建时的当前下标（只在建栏时用，之后由 applyTabState 显式传入） */
    tabIndex: number;
    tabLabels: Label[];
    tabBars: Node[];
    addLabel: AddLabelFn;
    selectTab: (index: number) => void;
}

export function buildTabs(host: TabBarHost) {
    const W = host.viewW;               // 与内容区同宽
    const PAD = 10;                     // 栏内左右留白
    const bar = new Node('TabBar');
    bar.layer = Layers.Enum.UI_2D;
    bar.addComponent(UITransform).setContentSize(W, TAB_H);
    host.page.addChild(bar);
    bar.setPosition(0, host.tabY, 0);

    const bg = bar.addComponent(Graphics);
    bg.fillColor = withAlpha(colorOf('cardBg'), 210);
    bg.roundRect(-W / 2, -TAB_H / 2, W, TAB_H, 16);
    bg.fill();
    bg.lineWidth = 1.5;
    bg.strokeColor = colorOf('ink', 18);
    bg.roundRect(-W / 2 + 1, -TAB_H / 2 + 1, W - 2, TAB_H - 2, 15);
    bg.stroke();

    const slotW = (W - PAD * 2) / TABS.length;
    const indW = slotW - 28;            // 选中指示条比标签槽更窄
    for (let i = 0; i < TABS.length; i++) {
        const slot = new Node('tab_' + TABS[i]);
        slot.layer = Layers.Enum.UI_2D;
        slot.addComponent(UITransform).setContentSize(slotW, TAB_H);
        bar.addChild(slot);
        slot.setPosition(-W / 2 + PAD + slotW * (i + 0.5), 0, 0);

        host.tabLabels.push(host.addLabel(slot, TABS[i], 18, colorOf('navLabel'), 0, 6));

        const ind = new Node('indicator');
        ind.layer = Layers.Enum.UI_2D;
        ind.addComponent(UITransform).setContentSize(indW, 4);
        slot.addChild(ind);
        ind.setPosition(0, -TAB_H / 2 + 10, 0);
        const ig = ind.addComponent(Graphics);
        ig.fillColor = colorOf('navActive');
        ig.roundRect(-indW / 2, -2, indW, 4, 2);
        ig.fill();
        host.tabBars.push(ind);

        const idx = i;
        slot.on(Node.EventType.TOUCH_END, () => host.selectTab(idx));
    }
    applyTabState(host.tabLabels, host.tabBars, host.tabIndex);
}

/** 按当前下标刷新标签颜色 / 加粗与指示条显隐 */
export function applyTabState(tabLabels: Label[], tabBars: Node[], tabIndex: number) {
    for (let i = 0; i < tabLabels.length; i++) {
        const active = i === tabIndex;
        tabLabels[i].color = active ? colorOf('navActive') : colorOf('navLabel');
        tabLabels[i].isBold = active;
        tabBars[i].active = active;
    }
}

export interface PlaceholderHost {
    viewW: number;
    addLabel: AddLabelFn;
}

/** 其它 Tab 的占位卡片 */
export function buildPlaceholder(host: PlaceholderHost, parent: Node, index: number): number {
    const count = 5;
    for (let c = 0; c < count; c++) {
        const card = new Node('card_' + c);
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(host.viewW, CARD_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_PAD + c * (CARD_H + CARD_GAP)), 0);

        const g = card.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 215);
        g.roundRect(-host.viewW / 2, -CARD_H, host.viewW, CARD_H, 26);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 18);
        g.roundRect(-host.viewW / 2 + 1, -CARD_H + 1, host.viewW - 2, CARD_H - 2, 25);
        g.stroke();

        host.addLabel(card, `${TABS[index]} · ${c + 1}`, 22, colorOf('ink'), 0, -46, 0.5, 0.5, true);
        host.addLabel(card, '内容占位 · 后续接入具体玩法', 14, withAlpha(colorOf('ink'), 140), 0, -88);
    }
    return CARD_PAD + count * CARD_H + (count - 1) * CARD_GAP + CARD_PAD;
}
