import {
    _decorator, Component, Node, UITransform, Label, Graphics, Layers,
    view, Color, EventTouch, Mask, UIOpacity, tween, ScrollView, Sprite, Vec3,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import { TABS, VIEW_INSET, TAB_H, STAM_H } from '../constants/lingyu-layout';
import { DialogButton, AddLabelFn } from '../types/lingyu-types';
import { buildTabs as buildTabBar, applyTabState, buildPlaceholder } from './tab-bar';
import { TopHud } from '../../shared/components/top-hud';
import { FieldGrid } from './field-grid';
import { StaminaBar } from './stamina-bar';

const { ccclass } = _decorator;

/**
 * 灵域页：顶部沿用共用 TopHud；六个 Tab 切换内容；
 * 内容区垂直滚动；灵力条悬浮在内容与底部栏之间，始终可见。
 */
@ccclass('LingyuPanel')
export class LingyuPanel extends Component {
    private viewW = 0;
    private viewH = 0;
    private baseTopY = 0;
    private tabY = 0;
    private stamY = 0;
    private viewTop = 0;
    private viewBottom = 0;
    private content: Node | null = null;
    private contentH = 0;

    private tabIndex = 0;
    private tabLabels: Label[] = [];
    private tabBars: Node[] = [];

    private panels: Node[] = [];
    private panelHeights: number[] = [];

    private scrollView: ScrollView | null = null;

    private refreshTimer = 0;

    private stamina!: StaminaBar;
    private grid!: FieldGrid;

    /** 传给子视图的 addLabel：保持 this 绑定 */
    private readonly addLabelFn: AddLabelFn = (parent, text, size, color, x, y, ax, ay, bold) =>
        this.addLabel(parent, text, size, color, x, y, ax, ay, bold);

    onLoad() {
        this.build();
        this.stamina.refresh();
    }

    update(dt: number) {
        this.refreshTimer += dt;
        if (this.refreshTimer >= 0.25) {
            this.refreshTimer = 0;
            this.stamina.refresh();
            this.grid.refreshCrops();
        }
    }

    private build() {
        const vis = view.getVisibleSize();
        const H = vis.height;
        this.viewW = vis.width - VIEW_INSET * 2;

        // FIXED_WIDTH 下可见高度可能大于 1280，跟着顶栏/底栏算才不会飘
        this.tabY = H / 2 - 264;                 // 境界条下方约 24px
        this.viewTop = this.tabY - TAB_H / 2 - 16;
        this.stamY = -H / 2 + 188;               // 底部栏上方约 12px
        this.viewBottom = this.stamY + STAM_H / 2 + 12;
        this.viewH = this.viewTop - this.viewBottom;
        this.baseTopY = this.viewH / 2;

        this.grid = new FieldGrid({
            page: this.node,
            viewW: this.viewW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
            showDialog: (title, lines, buttons) => this.showDialog(title, lines, buttons),
            onGridHeight: (h) => this.onGridHeight(h),
        });

        this.buildTabs();
        this.buildScrollView();
        this.buildStaminaBar();
        this.buildHarvestAll();
    }

    /** 灵力条上方的「一键收获」 */
    private buildHarvestAll() {
        const bw = 190;
        const bh = 56;
        const btn = new Node('harvestAll');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(bw, bh);
        this.node.addChild(btn);
        // 灵力条上边、靠右，少挡田块
        btn.setPosition(this.viewW / 2 - bw / 2, this.stamY + STAM_H / 2 + 40, 0);

        const g = btn.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('breakGold'), 245);
        g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf('ink'), 40);
        g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        g.stroke();

        this.addLabelFn(btn, '一键收获', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        btn.on(Node.EventType.TOUCH_END, () => {
            const res = this.grid.harvestAll();
            if (!res) {
                this.toast('还没有成熟的作物');
                return;
            }
            this.flyGrain(res.positions, res.grain);
        });
    }

    /** 每株灵麦从田里飞向右上角资源栏 */
    private flyGrain(positions: Vec3[], grain: number) {
        const vis = view.getVisibleSize();
        // 优先向顶栏要灵谷格子的真实位置；拿不到再用布局常量兜底
        let target = new Vec3(vis.width / 2 - 270, vis.height / 2 - 124, 0);
        const hud = this.node.getComponent(TopHud);
        const world = hud ? hud.getGrainIconPosition() : null;
        const pageUT = this.node.getComponent(UITransform);
        if (world && pageUT) target = pageUT.convertToNodeSpaceAR(world);

        positions.forEach((from, i) => {
            this.scheduleOnce(() => {
                const n = new Node('flyGrain');
                n.layer = Layers.Enum.UI_2D;
                n.addComponent(UITransform).setContentSize(48, 48);
                this.node.addChild(n);
                n.setPosition(from);

                const sp = n.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = true;
                this.grid.loadPlantFrame('灵麦', (frame) => {
                    if (!frame || !n.isValid) return;
                    sp.spriteFrame = frame;
                    const r = frame.rect;
                    if (r.width <= 0 || r.height <= 0) return;
                    const k = Math.min(48 / r.width, 48 / r.height);
                    n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                });

                tween(n)
                    .to(0.55, { position: target, scale: new Vec3(0.5, 0.5, 1) }, { easing: 'quadIn' })
                    .call(() => { if (n.isValid) n.destroy(); })
                    .start();
            }, i * 0.05);
        });

        this.toast(`一键收获 · +${grain} 灵谷`);
    }

    private buildStaminaBar() {
        this.stamina = new StaminaBar({ page: this.node, stamY: this.stamY, addLabel: this.addLabelFn });
        this.stamina.build();
    }

    // ---------------------------------------------------------------- Tab 栏

    private buildTabs() {
        buildTabBar({
            page: this.node,
            viewW: this.viewW,
            tabY: this.tabY,
            tabIndex: this.tabIndex,
            tabLabels: this.tabLabels,
            tabBars: this.tabBars,
            addLabel: this.addLabelFn,
            selectTab: (i) => this.selectTab(i),
        });
    }

    // ---------------------------------------------------------------- 可滚动内容

    private buildScrollView() {
        const root = new Node('ScrollView');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(this.viewW, this.viewH);
        this.node.addChild(root);
        root.setPosition(0, (this.viewTop + this.viewBottom) / 2, 0);

        const mask = root.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;

        const content = new Node('Content');
        content.layer = Layers.Enum.UI_2D;
        const ct = content.addComponent(UITransform);
        ct.setContentSize(this.viewW, 0);
        ct.setAnchorPoint(0.5, 1);
        root.addChild(content);
        content.setPosition(0, this.baseTopY, 0);
        this.content = content;

        for (let i = 0; i < TABS.length; i++) {
            this.panels.push(this.buildTabPanel(content, i));
        }
        this.selectTabContent(0);

        // 原生 ScrollView：田块/卡片总高超出可视区时自动垂直滚动（带惯性 + 回弹）
        const sv = root.addComponent(ScrollView);
        sv.content = content;
        sv.vertical = true;
        sv.horizontal = false;
        sv.inertia = true;
        sv.bounceDuration = 0.25;
        this.scrollView = sv;
    }

    /** 百草园 = 2×2 网格田地；其它 Tab 暂用占位卡片 */
    private buildTabPanel(parent: Node, index: number): Node {
        const panel = new Node('panel_' + TABS[index]);
        panel.layer = Layers.Enum.UI_2D;
        const pt = panel.addComponent(UITransform);
        pt.setContentSize(this.viewW, 0);
        pt.setAnchorPoint(0.5, 1);
        parent.addChild(panel);
        panel.setPosition(0, 0, 0);

        const h = index === 0
            ? this.grid.build(panel)
            : buildPlaceholder({ viewW: this.viewW, addLabel: this.addLabelFn }, panel, index);
        pt.setContentSize(this.viewW, h);
        this.panelHeights[index] = h;
        return panel;
    }

    /** 田地行数变化后，把面板 / 内容区高度同步到新行数 */
    private onGridHeight(h: number) {
        const panel = this.panels[0];
        if (panel && panel.isValid) panel.getComponent(UITransform)!.setContentSize(this.viewW, h);
        this.panelHeights[0] = h;

        if (this.tabIndex === 0 && this.content) {
            this.contentH = h;
            this.content.getComponent(UITransform)!.setContentSize(this.viewW, h);
            this.content.setPosition(0, this.baseTopY, 0);
            // 解锁后视线停在最底部：新追加的锁地就在眼前，不用再手动往下滑
            if (this.scrollView) this.scrollView.scrollToBottom(0);
        }
    }

    /** 外部跳转用：按 Tab 名切换（找不到就忽略） */
    selectTabByName(name: string) {
        const i = TABS.indexOf(name);
        if (i >= 0) this.selectTab(i);
    }

    private selectTab(index: number) {
        if (index === this.tabIndex) return;
        this.tabIndex = index;
        applyTabState(this.tabLabels, this.tabBars, this.tabIndex);
        this.selectTabContent(index);
    }

    private selectTabContent(index: number) {
        for (let i = 0; i < this.panels.length; i++) {
            this.panels[i].active = i === index;
        }
        if (this.content) {
            this.contentH = this.panelHeights[index] || 0;
            this.content.getComponent(UITransform)!.setContentSize(this.viewW, this.contentH);
            this.content.setPosition(0, this.baseTopY, 0);
        }
        if (this.scrollView) this.scrollView.scrollToTop(0);
    }

    /** 通用弹窗：全屏遮罩 + 居中卡片 + 横排按钮 */
    private showDialog(title: string, lines: string[], buttons: DialogButton[]) {
        const vis = view.getVisibleSize();
        const root = new Node('Dialog');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(vis.width, vis.height);
        this.node.addChild(root);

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
        const cardH = 240;
        const card = new Node('card');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(cardW, cardH);
        root.addChild(card);
        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(Color.WHITE, 250);
        cg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-cardW / 2 + 1, -cardH / 2 + 1, cardW - 2, cardH - 2, 23);
        cg.stroke();

        this.addLabel(card, title, 24, colorOf('ink'), 0, cardH / 2 - 46, 0.5, 0.5, true);
        for (let i = 0; i < lines.length; i++) {
            this.addLabel(card, lines[i], 16, withAlpha(colorOf('ink'), 180), 0, 28 - i * 34);
        }

        const bw = 180;
        const bh = 60;
        const gap = 20;
        const totalW = buttons.length * bw + (buttons.length - 1) * gap;
        for (let i = 0; i < buttons.length; i++) {
            const b = buttons[i];
            const bn = new Node('btn_' + i);
            bn.layer = Layers.Enum.UI_2D;
            bn.addComponent(UITransform).setContentSize(bw, bh);
            card.addChild(bn);
            bn.setPosition(-totalW / 2 + bw / 2 + i * (bw + gap), -cardH / 2 + 52, 0);
            const bg = bn.addComponent(Graphics);
            bg.fillColor = b.primary ? withAlpha(colorOf('breakGold'), 255) : withAlpha(colorOf('navBg'), 255);
            bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
            bg.fill();
            bg.lineWidth = 1.5;
            bg.strokeColor = colorOf('ink', 30);
            bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
            bg.stroke();
            this.addLabel(bn, b.text, 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
            bn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                root.destroy();
                b.cb();
            });
        }
    }

    private toast(text: string) {
        const vis = view.getVisibleSize();
        const n = new Node('toast');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(420, 64);
        this.node.addChild(n);
        n.setPosition(0, vis.height * 0.12, 0);
        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(Color.WHITE, 245);
        g.roundRect(-210, -32, 420, 64, 16);
        g.fill();
        this.addLabel(n, text, 16, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        const op = n.addComponent(UIOpacity);
        op.opacity = 0;
        tween(op).to(0.15, { opacity: 255 }).delay(1.4).to(0.3, { opacity: 0 })
            .call(() => { if (n.isValid) n.destroy(); }).start();
    }

    // ---------------------------------------------------------------- 工具

    private addLabel(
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
}
