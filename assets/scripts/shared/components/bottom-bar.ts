import {
    _decorator, Component, Node, Sprite, SpriteFrame, UITransform, Label, Color,
    Layers, resources, view, Graphics, UIOpacity,
} from 'cc';
import { LoadingScreen } from './loading-screen';
import { colorOf } from '../constants/game-colors';
import { fs } from '../constants/game-config';
import { player } from '../services/player-state';
import { REALMS } from '../constants/realms';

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
    { key: 'taofa', name: '讨伐' },
    { key: 'tupo', name: '突破' },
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
    /** 压暗态（突破页用）：更透的底 + 更灰的图标文字，但不隐藏 */
    private faded = false;
    private barW = 0;
    private bgG: Graphics = null!;
    private shadowG: Graphics = null!;
    /** 突破可用的红点提醒 */
    private breakDot: Node | null = null;
    private dotTimer = 0;

    onLoad() {
        this.build();
        this.applyState();
        this.refreshBreakDot();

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

    update(dt: number) {
        this.dotTimer += dt;
        if (this.dotTimer < 0.25) return;
        this.dotTimer = 0;
        this.refreshBreakDot();
    }

    /** 修为满了且不是最高境界时，突破项显示小红点 */
    private refreshBreakDot() {
        if (!this.breakDot || !this.breakDot.isValid) return;
        const canBreak = player.exp >= player.need && player.realmIndex < REALMS.length - 1;
        if (this.breakDot.active !== canBreak) this.breakDot.active = canBreak;
    }

    /** 外部控制压暗（突破页） */
    setFaded(v: boolean) {
        if (this.faded === v) return;
        this.faded = v;
        this.paintBarBg();
        this.paintShadow();
        this.applyState();
    }

    private build() {
        const vis = view.getVisibleSize();
        this.barW = vis.width;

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
        this.bgG = bgG;
        this.paintBarBg();

        // 栏顶向上的浅阴影
        const shadow = new Node('BarShadow');
        shadow.layer = Layers.Enum.UI_2D;
        shadow.addComponent(UITransform).setContentSize(vis.width, SHADOW_H);
        bar.addChild(shadow);
        shadow.setPosition(0, BAR_H / 2, 0);
        const sg = shadow.addComponent(Graphics);
        this.shadowG = sg;
        this.paintShadow();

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
            lb.fontSize = fs(LABEL_SIZE);
            lb.lineHeight = fs(26);
            lb.color = colorOf('navLabel');

            const index = i;
            slot.on(Node.EventType.TOUCH_END, () => this.select(index));

            if (item.key === 'tupo') {
                const dot = new Node('breakDot');
                dot.layer = Layers.Enum.UI_2D;
                dot.addComponent(UITransform).setContentSize(16, 16);
                slot.addChild(dot);
                dot.setPosition(26, 40, 0);
                const dg = dot.addComponent(Graphics);
                dg.fillColor = colorOf('warn');
                dg.circle(0, 0, 7);
                dg.fill();
                dg.lineWidth = 2;
                dg.strokeColor = colorOf('onAccent');
                dg.circle(0, 0, 7);
                dg.stroke();
                dot.active = false;
                this.breakDot = dot;
            }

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

    /** 栏底色：正常 88% 不透明，压暗态 80% 半透明白 */
    private paintBarBg() {
        if (!this.bgG) return;
        const g = this.bgG;
        g.clear();
        g.fillColor = colorOf('navBg', this.faded ? 204 : 224);
        g.rect(-this.barW / 2, -BAR_H / 2, this.barW, BAR_H);
        g.fill();
    }

    /** 栏顶阴影：压暗态同步减淡 */
    private paintShadow() {
        if (!this.shadowG) return;
        const g = this.shadowG;
        g.clear();
        const steps = 16;
        const alpha = this.faded ? 42 : 64;
        for (let i = 0; i < steps; i++) {
            const t = i / steps;
            g.fillColor = new Color(0, 0, 0, Math.round(alpha * (1 - t)));
            g.rect(-this.barW / 2, SHADOW_H * t, this.barW, SHADOW_H / steps);
            g.fill();
        }
    }

    /** 选中：暖金字 + 加粗 + 图标 72；未选中：灰青字 + 图标 76% 透明 */
    private applyState() {
        for (let i = 0; i < this.slots.length; i++) {
            const s = this.slots[i];
            const active = i === this.selected;

            // 压暗态只压未选中项和栏底；选中项是当前页，仍是暖金 + 加粗
            if (active) {
                s.label.color = colorOf('navActive');
                s.opacity.opacity = 255;
            } else {
                s.label.color = colorOf('navLabel', this.faded ? 165 : 255);
                s.opacity.opacity = Math.round(ICON_DIM * (this.faded ? 0.78 : 1));
            }
            s.label.isBold = active;

            const k = active ? ICON_SIZE_ACTIVE / ICON_SIZE : 1;
            s.icon.setScale(k, k, 1);
        }
    }
}
