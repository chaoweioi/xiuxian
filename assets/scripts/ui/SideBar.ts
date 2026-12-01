import {
    _decorator, Component, Node, Sprite, SpriteFrame, UITransform, Label, Graphics,
    Layers, resources, view, UIOpacity,
} from 'cc';
import { LoadingScreen } from './LoadingScreen';
import { colorOf } from '../config/GameColors';

const { ccclass } = _decorator;

// 布局（设计分辨率 720 宽）
const PANEL_W = 72;
const ITEM_H = 80;
const ICON = 40;
const ICON_ACTIVE = 45;          // 选中图标放大（同底部栏的 1.12 倍）
const LABEL_SIZE = 12;
const PAD_Y = 14;
const ICON_DIM = 195;            // 未选中图标不透明度（约 76%）

const ITEMS = [
    { key: 'tianji', name: '天机' },
    { key: 'lianqi', name: '炼器' },
    { key: 'fangshi', name: '坊市' },
    { key: 'shijie', name: '世界' },
];

interface Slot {
    node: Node;
    icon: Node;
    label: Label;
    opacity: UIOpacity;
}

/**
 * 全局右侧竖排侧边栏：天机 / 炼器 / 坊市 / 世界
 * 选中态与底部栏一致：暖金加粗 + 图标放大 + 未选中图标降透明
 */
@ccclass('SideBar')
export class SideBar extends Component {
    private panel: Node | null = null;
    private slots: Slot[] = [];
    private selected = -1;   // -1 = 未选中

    onLoad() {
        this.build();
        this.applyState();

        // 底部栏选中时，取消侧边栏选中并关掉它打开的窗口
        this.node.on('bar-select', this.onBottomSelect, this);
        if (this.node.getComponent(LoadingScreen) && this.panel) {
            this.panel.active = false;
            this.node.on('loading-complete', this.reveal, this);
        }
    }

    onDestroy() {
        this.node.off('loading-complete', this.reveal, this);
        this.node.off('bar-select', this.onBottomSelect, this);
    }

    /** 底部栏被选中：侧边栏回到未选中状态 */
    private onBottomSelect() {
        if (this.selected < 0) return;
        this.selected = -1;
        this.applyState();
        this.closePanel();
    }

    /** 关闭侧边栏打开的窗口（目前还没有窗口，先留接口） */
    private closePanel() {
        // TODO: 侧边栏功能页接入后在这里收起
    }

    private reveal() {
        if (this.panel) this.panel.active = true;
    }

    private build() {
        const vis = view.getVisibleSize();
        const panelH = ITEMS.length * ITEM_H + PAD_Y * 2;

        const panel = new Node('SideBar');
        panel.layer = Layers.Enum.UI_2D;
        panel.addComponent(UITransform).setContentSize(PANEL_W, panelH);
        this.node.addChild(panel);
        panel.setPosition(vis.width / 2 - PANEL_W / 2, 0, 0);
        this.panel = panel;

        // 底板：右侧多画 30，圆角露在屏幕外
        const bgNode = new Node('bg');
        bgNode.layer = Layers.Enum.UI_2D;
        bgNode.addComponent(UITransform).setContentSize(PANEL_W, panelH);
        panel.addChild(bgNode);
        bgNode.setSiblingIndex(0);

        const bg = bgNode.addComponent(Graphics);
        bg.fillColor = colorOf('navBg', 224);
        bg.roundRect(-PANEL_W / 2, -panelH / 2, PANEL_W + 30, panelH, 12);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = colorOf('ink', 22);
        bg.roundRect(-PANEL_W / 2, -panelH / 2, PANEL_W + 30, panelH, 12);
        bg.stroke();

        for (let i = 0; i < ITEMS.length; i++) {
            const item = ITEMS[i];
            const slot = new Node('side_' + item.name);
            slot.layer = Layers.Enum.UI_2D;
            slot.addComponent(UITransform).setContentSize(PANEL_W, ITEM_H);
            panel.addChild(slot);
            slot.setPosition(0, panelH / 2 - PAD_Y - ITEM_H / 2 - i * ITEM_H, 0);

            // 图标
            const icon = new Node('icon');
            icon.layer = Layers.Enum.UI_2D;
            icon.addComponent(UITransform).setContentSize(ICON, ICON);
            slot.addChild(icon);
            icon.setPosition(0, 9, 0);

            const sp = icon.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = false;
            resources.load(`icon/${item.name}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (err || !frame) {
                    console.warn(`[SideBar] 图标加载失败：${item.name}`, err);
                    return;
                }
                sp.spriteFrame = frame;
            });

            const op = icon.addComponent(UIOpacity);

            // 文字
            const ln = new Node('label');
            ln.layer = Layers.Enum.UI_2D;
            ln.addComponent(UITransform);
            slot.addChild(ln);
            ln.setPosition(0, -24, 0);

            const lb = ln.addComponent(Label);
            lb.string = item.name;
            lb.fontSize = LABEL_SIZE;
            lb.lineHeight = 16;
            lb.color = colorOf('navLabel');

            const index = i;
            slot.on(Node.EventType.TOUCH_END, () => this.select(index));

            this.slots.push({ node: slot, icon, label: lb, opacity: op });
        }

        // 保证盖在内容区之上
        this.scheduleOnce(() => {
            if (panel.isValid) panel.setSiblingIndex(this.node.children.length - 1);
        }, 0);
    }

    private select(index: number) {
        if (index === this.selected) return;
        this.selected = index;
        this.applyState();
        const item = ITEMS[index];
        this.node.emit('side-select', item.key, item.name);
    }

    /** 选中：暖金字 + 加粗 + 图标放大；未选中：灰青字 + 图标 76% 透明 */
    private applyState() {
        for (let i = 0; i < this.slots.length; i++) {
            const s = this.slots[i];
            const active = i === this.selected;
            s.label.color = colorOf(active ? 'navActive' : 'navLabel');
            s.label.isBold = active;
            const k = active ? ICON_ACTIVE / ICON : 1;
            s.icon.setScale(k, k, 1);
            s.opacity.opacity = active ? 255 : ICON_DIM;
        }
    }
}
