import {
    _decorator, Component, Node, Sprite, SpriteFrame, UITransform, Label, Color,
    Layers, resources, view, Graphics, UIOpacity,
} from 'cc';
import { LoadingScreen } from './LoadingScreen';
import { colorOf } from '../config/GameColors';

const { ccclass } = _decorator;

/** 底部栏布局（设计分辨率 720 宽） */
const BAR_H = 120;            // 栏高
const BOTTOM_GAP = 24;        // 距底
const SLOT_W = 180;           // 每个槽位宽
const ICON_SIZE = 64;         // 图标视觉尺寸
const ICON_SIZE_ACTIVE = 72;  // 选中时图标尺寸
const LABEL_SIZE = 20;        // 文字标签
const ICON_DIM = 195;         // 未选中图标不透明度（约 76%）
const SHADOW_H = 20;          // 栏顶部阴影高度

const ITEMS = [
    { key: 'xianfu', name: '仙府' },
    { key: 'lingyu', name: '灵域' },
    { key: 'tupo', name: '突破' },
    { key: 'taofa', name: '讨伐' },
];

interface Slot {
    node: Node;
    icon: Node;
    label: Label;
    opacity: UIOpacity;
}

/**
 * 底部核心栏：仙府 / 灵域 / 突破 / 讨伐
 * 图标从 resources/icon/<名字>.png 加载
 */
@ccclass('BottomBar')
export class BottomBar extends Component {
    private bar: Node | null = null;
    private slots: Slot[] = [];
    private selected = 0;

    onLoad() {
        this.build();
        this.applyState();

        // 有加载页时，等加载完成再出现
        if (this.node.getComponent(LoadingScreen) && this.bar) {
            this.bar.active = false;
            this.node.on('loading-complete', this.reveal, this);
        }
    }

    onDestroy() {
        this.node.off('loading-complete', this.reveal, this);
    }

    private reveal() {
        if (this.bar) this.bar.active = true;
    }

    private build() {
        const vis = view.getVisibleSize();

        const bar = new Node('BottomBar');
        bar.layer = Layers.Enum.UI_2D;
        const bt = bar.addComponent(UITransform);
        bt.setContentSize(vis.width, BAR_H);
        this.node.addChild(bar);
        bar.setPosition(0, -vis.height / 2 + BOTTOM_GAP + BAR_H / 2, 0);
        this.bar = bar;

        // 栏底色：#182226，88% 不透明
        const barBg = new Node('BarBg');
        barBg.layer = Layers.Enum.UI_2D;
        const bgt = barBg.addComponent(UITransform);
        bgt.setContentSize(vis.width, BAR_H);
        bar.addChild(barBg);
        barBg.setSiblingIndex(0);
        const bgG = barBg.addComponent(Graphics);
        bgG.fillColor = colorOf('navBg', 224);
        bgG.rect(-vis.width / 2, -BAR_H / 2, vis.width, BAR_H);
        bgG.fill();

        // 栏顶向上的浅阴影
        const shadow = new Node('BarShadow');
        shadow.layer = Layers.Enum.UI_2D;
        shadow.addComponent(UITransform).setContentSize(vis.width, SHADOW_H);
        bar.addChild(shadow);
        shadow.setPosition(0, BAR_H / 2, 0);
        const sg = shadow.addComponent(Graphics);
        const steps = 16;
        for (let i = 0; i < steps; i++) {
            const t = i / steps;
            sg.fillColor = new Color(0, 0, 0, Math.round(64 * (1 - t)));
            sg.rect(-vis.width / 2, SHADOW_H * t, vis.width, SHADOW_H / steps);
            sg.fill();
        }

        for (let i = 0; i < ITEMS.length; i++) {
            const item = ITEMS[i];
            const slot = new Node('slot_' + item.name);
            slot.layer = Layers.Enum.UI_2D;
            const st = slot.addComponent(UITransform);
            st.setContentSize(SLOT_W, BAR_H);
            bar.addChild(slot);
            slot.setPosition(-vis.width / 2 + SLOT_W * (i + 0.5), 0, 0);

            // 图标
            const icon = new Node('icon');
            icon.layer = Layers.Enum.UI_2D;
            const it = icon.addComponent(UITransform);
            it.setContentSize(ICON_SIZE, ICON_SIZE);
            slot.addChild(icon);
            icon.setPosition(0, 16, 0);

            const sp = icon.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = false;
            resources.load(`icon/${item.name}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (err || !frame) {
                    console.warn(`[BottomBar] 图标加载失败：${item.name}`, err);
                    return;
                }
                sp.spriteFrame = frame;
            });

            const op = icon.addComponent(UIOpacity);

            // 文字标签
            const ln = new Node('label');
            ln.layer = Layers.Enum.UI_2D;
            ln.addComponent(UITransform);
            slot.addChild(ln);
            ln.setPosition(0, -36, 0);

            const lb = ln.addComponent(Label);
            lb.string = item.name;
            lb.fontSize = LABEL_SIZE;
            lb.lineHeight = 26;
            lb.color = colorOf('navLabel');

            const index = i;
            slot.on(Node.EventType.TOUCH_END, () => this.select(index));

            this.slots.push({ node: slot, icon, label: lb, opacity: op });
        }
    }

    /** 外部切换选中项（不触发 bar-select） */
    selectByKey(key: string) {
        const i = ITEMS.findIndex((it) => it.key === key);
        if (i < 0 || i === this.selected) return;
        this.selected = i;
        this.applyState();
    }

    private select(index: number) {
        if (index === this.selected) return;
        this.selected = index;
        this.applyState();
        const item = ITEMS[index];
        this.node.emit('bar-select', item.key, item.name);
    }

    /** 选中：暖金字 + 加粗 + 图标 72；未选中：灰青字 + 图标 76% 透明 */
    private applyState() {
        for (let i = 0; i < this.slots.length; i++) {
            const s = this.slots[i];
            const active = i === this.selected;
            s.label.color = colorOf(active ? 'navActive' : 'navLabel');
            s.label.isBold = active;
            const k = active ? ICON_SIZE_ACTIVE / ICON_SIZE : 1;
            s.icon.setScale(k, k, 1);
            s.opacity.opacity = active ? 255 : ICON_DIM;
        }
    }
}
