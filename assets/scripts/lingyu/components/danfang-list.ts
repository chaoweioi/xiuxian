/**
 * 丹房：丹方列表（第一版）
 *
 * 固定高度 330 的窗口，行多了在内部垂直滚动。一行 = 一张丹方：
 *   左：丹药图标（还没有丹药美术，先用 Graphics 画的丹丸，名字挂图标下面）
 *   中：配方：<材料图标>xN …  ／ 效果：…
 *   右：炼制按钮（玩法未接，先弹 toast）
 * 材料图标走 bundles/plants（灵玉萝卜、青木、火枣…）。
 */
import {
    Node, UITransform, Layers, Color, Graphics, Label, Sprite, SpriteFrame,
    Mask, ScrollView, tween, Tween, Vec3,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';

/** 列表窗口高度（用户指定） */
const LIST_H = 450;
/** 列表左右两侧留白（相对 680 内容区） */
const LIST_INSET = 10;
/** 底板比滚动窗口每边大出来的距离（背景要包住列表） */
const CARD_PAD = 8;
/** 行高与行距 */
const ROW_H = 104;
const ROW_GAP = 10;
const ROW_PAD = 12;
/** 左侧丹药图标 */
const PILL_ICON = 64;
/** 右侧按钮 */
const BTN_W = 110;
const BTN_H = 52;
/** 材料图标 */
const MAT_ICON = 20;
/** 分类 Tab 行 */
const CATEGORIES = ['回灵', '精进', '破境'] as const;
const TAB_H = 40;
const TAB_W = 130;
const TAB_GAP = 16;
/** Tab 行距离卡片顶部的留白 */
const TAB_TOP_PAD = 20;
/** Tab 行与列表卡片的间距 */
const TAB_GAP_Y = 6;
/** 卡片最小显示高度 = 至少几行（不够就按最小高度撑住） */
const MIN_ROWS = 2;
/** 卡片高度自适应时的缓动时长 */
const ANIM_SEC = 0.22;

type Category = typeof CATEGORIES[number];

interface Ingredient {
    /** bundles/plants 下的图名 */
    art: string;
    /** 显示名（不填就与图名相同） */
    name?: string;
    count: number;
}

interface RecipeDef {
    name: string;
    /** 属于哪个分类 Tab */
    category: Category;
    /** 丹丸配色（取自全局色表） */
    colorKey: Parameters<typeof colorOf>[0];
    effect: string;
    ingredients: Ingredient[];
}

/** 第一版先写死的丹方（后面会挪进配置表） */
const RECIPES: RecipeDef[] = [
    {
        name: '回灵丹', category: '回灵', colorKey: 'barFillCyan',
        effect: '立刻恢复 30 点灵力',
        ingredients: [{ art: '灵玉萝卜', count: 2 }, { art: '青木', count: 5 }],
    },
    {
        name: '清心丹', category: '精进', colorKey: 'stamBarFill',
        effect: '清心定神，心魔 -1',
        ingredients: [{ art: '露水薄荷', count: 3 }, { art: '青木', count: 4 }],
    },
    {
        name: '聚气丹', category: '精进', colorKey: 'breakGold',
        effect: '30 分钟内修为获取 +20%',
        ingredients: [{ art: '月华稻', count: 2 }, { art: '火枣', count: 1 }],
    },
    {
        name: '石髓丹', category: '精进', colorKey: 'wood',
        effect: '体魄 +5（临时）',
        ingredients: [{ art: '石纹土豆', count: 4 }, { art: '赤霞草', count: 2 }],
    },
    {
        name: '玄元丹', category: '回灵', colorKey: 'inkCyan',
        effect: '立刻恢复 120 点灵力',
        ingredients: [{ art: '灵谷', count: 5 }, { art: '火枣', count: 2 }],
    },
    {
        name: '破障丹', category: '破境', colorKey: 'warn',
        effect: '下一次突破成功率 +10%',
        ingredients: [{ art: '火枣', count: 3 }, { art: '灵谷', count: 6 }],
    },
    {
        name: '护脉丹', category: '破境', colorKey: 'breakGold',
        effect: '突破时灵力反噬 -20%',
        ingredients: [{ art: '赤霞草', count: 3 }, { art: '青木', count: 6 }],
    },
];

export interface DanfangListHost {
    /** 内容区宽度（680） */
    viewW: number;
    addLabel: AddLabelFn;
    toast: ToastFn;
}

/** 粗估一行文字宽度：中文按字号算，ASCII 按 0.55 字号算 */
function textWidth(text: string, size: number): number {
    let w = 0;
    for (const ch of text) w += ch.charCodeAt(0) > 255 ? size : size * 0.55;
    return w;
}

/** 丹方列表：白底板 + 固定高度滚动窗口 */
export class DanfangList {
    private catIndex = 0;
    private tabG: Graphics[] = [];
    private tabLabels: Label[] = [];
    private contentNode: Node | null = null;
    private contentUT: UITransform | null = null;
    private scrollView: ScrollView | null = null;
    private viewW = 0;
    private cardW = 0;
    private cardUT: UITransform | null = null;
    private cardG: Graphics | null = null;
    private rootNode: Node | null = null;
    private rootUT: UITransform | null = null;
    /** 卡片底部留白（与顶部可见留白对齐） */
    private bottomPad = CARD_PAD + ROW_PAD;
    /** 当前窗口高度（缓动用） */
    private visH = LIST_H;
    private anim = { v: LIST_H };

    constructor(private host: DanfangListHost) {}

    /** 建整块列表（卡片顶部的分类 Tab + 下方滚动窗口），返回它占的总高度 */
    build(panel: Node): number {
        const listW = this.host.viewW - LIST_INSET * 2;
        const viewW = listW - CARD_PAD * 2;
        this.viewW = viewW;

        const cardW = listW;
        this.cardW = cardW;
        this.bottomPad = CARD_PAD + ROW_PAD;

        // 底板：Tab 行在卡片内部顶上，滚动窗口在它下面（高度跟着分类内容走）
        const card = new Node('danfangListCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setAnchorPoint(0.5, 1);
        ct.setContentSize(cardW, TAB_TOP_PAD + TAB_H + TAB_GAP_Y + LIST_H + this.bottomPad);
        panel.addChild(card);
        card.setPosition(0, 0, 0);
        this.cardUT = ct;
        this.cardG = card.addComponent(Graphics);

        // 分类 Tab：回灵 / 精进 / 破境（压在卡片顶部，也就是滚动区上方）
        const tabs = new Node('danfangTabs');
        tabs.layer = Layers.Enum.UI_2D;
        const ttu = tabs.addComponent(UITransform);
        ttu.setAnchorPoint(0.5, 1);
        ttu.setContentSize(cardW, TAB_H);
        card.addChild(tabs);
        tabs.setPosition(0, -TAB_TOP_PAD, 0);

        for (let i = 0; i < CATEGORIES.length; i += 1) {
            const n = new Node('tab_' + CATEGORIES[i]);
            n.layer = Layers.Enum.UI_2D;
            n.addComponent(UITransform).setContentSize(TAB_W, TAB_H);
            tabs.addChild(n);
            n.setPosition((i - (CATEGORIES.length - 1) / 2) * (TAB_W + TAB_GAP), -TAB_H / 2, 0);
            const g = n.addComponent(Graphics);
            const label = this.host.addLabel(n, CATEGORIES[i], 15, colorOf('ink'), 0, 0, 0.5, 0.5, true);
            n.on(Node.EventType.TOUCH_END, () => this.setCategory(i));
            this.tabG.push(g);
            this.tabLabels.push(label);
        }

        // 滚动窗口：两侧内缩 CARD_PAD，顶在 Tab 行下面
        const root = new Node('danfangScroll');
        root.layer = Layers.Enum.UI_2D;
        const rt = root.addComponent(UITransform);
        rt.setContentSize(viewW, LIST_H);
        card.addChild(root);
        root.setPosition(0, -(TAB_TOP_PAD + TAB_H + TAB_GAP_Y + LIST_H / 2), 0);
        const mask = root.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;
        this.rootNode = root;
        this.rootUT = rt;

        const content = new Node('Content');
        content.layer = Layers.Enum.UI_2D;
        const ct2 = content.addComponent(UITransform);
        ct2.setContentSize(viewW, 0);
        ct2.setAnchorPoint(0.5, 1);
        root.addChild(content);
        content.setPosition(0, LIST_H / 2, 0);
        this.contentNode = content;
        this.contentUT = ct2;

        const sv = root.addComponent(ScrollView);
        sv.content = content;
        sv.vertical = true;
        sv.horizontal = false;
        sv.inertia = true;
        sv.bounceDuration = 0.25;
        this.scrollView = sv;

        this.applyLayout(LIST_H);
        this.renderRows(true);
        this.paintTabs();

        return TAB_TOP_PAD + TAB_H + TAB_GAP_Y + LIST_H + this.bottomPad;
    }

    /** 切分类：重画 Tab 选中态 + 重建行（高度缓动过去） */
    private setCategory(i: number) {
        if (i === this.catIndex) return;
        this.catIndex = i;
        this.paintTabs();
        this.renderRows(false);
    }

    /** 按当前分类重建列表行；instant=true 时高度不缓动 */
    private renderRows(instant: boolean) {
        const content = this.contentNode;
        const ut = this.contentUT;
        if (!content || !content.isValid || !ut) return;

        for (const child of content.children.slice()) {
            child.removeFromParent();
            child.destroy();
        }

        const list = RECIPES.filter((r) => r.category === CATEGORIES[this.catIndex]);
        const n = list.length;
        for (let i = 0; i < n; i += 1) {
            this.buildRow(content, list[i], this.viewW, ROW_PAD + i * (ROW_H + ROW_GAP));
        }
        const contentH = ROW_PAD * 2 + n * ROW_H + Math.max(0, n - 1) * ROW_GAP;
        ut.setContentSize(this.viewW, Math.max(contentH, 1));

        // 窗口高度：内容多高就多高，夹在「最少 MIN_ROWS 行」和「LIST_H 上限」之间
        const minH = ROW_PAD * 2 + MIN_ROWS * ROW_H + (MIN_ROWS - 1) * ROW_GAP;
        const target = Math.min(LIST_H, Math.max(minH, contentH));

        if (this.scrollView) {
            this.scrollView.enabled = contentH > LIST_H;
            this.scrollView.scrollToTop(0);
        }
        this.animateTo(target, instant);
    }

    /** 高度缓动到目标值；instant=true 直接落位 */
    private animateTo(target: number, instant: boolean) {
        Tween.stopAllByTarget(this.anim);
        if (instant || Math.abs(target - this.visH) < 0.5) {
            this.visH = target;
            this.anim.v = target;
            this.applyLayout(target);
            return;
        }
        const from = this.visH;
        this.anim.v = from;
        tween(this.anim)
            .to(ANIM_SEC, { v: target }, {
                easing: 'sineOut',
                onUpdate: () => this.applyLayout(this.anim.v),
            })
            .call(() => { this.visH = target; this.anim.v = target; })
            .start();
    }

    /** 按窗口高度 v 摆好卡片 / 滚动窗口 / 内容位置（Tab 行固定在卡片顶部下方 TAB_TOP_PAD） */
    private applyLayout(v: number) {
        const cardH = TAB_TOP_PAD + TAB_H + TAB_GAP_Y + v + this.bottomPad;
        if (this.cardUT && this.cardUT.isValid) this.cardUT.setContentSize(this.cardW, cardH);
        this.drawCard(cardH);
        if (this.rootUT && this.rootUT.isValid) this.rootUT.setContentSize(this.viewW, v);
        if (this.rootNode && this.rootNode.isValid) {
            this.rootNode.setPosition(0, -(TAB_TOP_PAD + TAB_H + TAB_GAP_Y + v / 2), 0);
        }
        if (this.contentNode && this.contentNode.isValid) this.contentNode.setPosition(0, v / 2, 0);
    }

    private drawCard(h: number) {
        const g = this.cardG;
        if (!g || !g.isValid) return;
        const w = this.cardW;
        g.clear();
        g.fillColor = withAlpha(Color.WHITE, 232);
        g.roundRect(-w / 2, -h, w, h, 22);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf('ink'), 20);
        g.roundRect(-w / 2 + 1, -h + 1, w - 2, h - 2, 21);
        g.stroke();
    }

    /** 画 Tab 选中态：选中金色胶囊，未选中只留文字 */
    private paintTabs() {
        for (let i = 0; i < this.tabG.length; i += 1) {
            const g = this.tabG[i];
            if (!g || !g.isValid) continue;
            const on = i === this.catIndex;
            g.clear();
            if (on) {
                g.fillColor = withAlpha(colorOf('breakGold'), 240);
                g.roundRect(-TAB_W / 2, -TAB_H / 2, TAB_W, TAB_H, TAB_H / 2);
                g.fill();
                g.lineWidth = 1.5;
                g.strokeColor = withAlpha(colorOf('ink'), 40);
                g.roundRect(-TAB_W / 2, -TAB_H / 2, TAB_W, TAB_H, TAB_H / 2);
                g.stroke();
            }
            const lb = this.tabLabels[i];
            if (lb && lb.isValid) lb.color = on ? colorOf('ink') : withAlpha(colorOf('ink'), 150);
        }
    }

    private buildRow(parent: Node, def: RecipeDef, listW: number, top: number) {
        const rowW = listW - ROW_PAD * 2;
        const row = new Node('recipe_' + def.name);
        row.layer = Layers.Enum.UI_2D;
        const rt = row.addComponent(UITransform);
        rt.setContentSize(rowW, ROW_H);
        rt.setAnchorPoint(0.5, 1);
        parent.addChild(row);
        row.setPosition(0, -top, 0);

        const g = row.addComponent(Graphics);
        g.fillColor = withAlpha(Color.WHITE, 245);
        g.roundRect(-rowW / 2, -ROW_H, rowW, ROW_H, 18);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf('ink'), 14);
        g.roundRect(-rowW / 2 + 1, -ROW_H + 1, rowW - 2, ROW_H - 2, 17);
        g.stroke();

        // 左侧：丹药图标 + 名称
        const iconX = -rowW / 2 + ROW_PAD + PILL_ICON / 2;
        const icon = new Node('pillIcon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(PILL_ICON, PILL_ICON);
        row.addChild(icon);
        icon.setPosition(iconX, -ROW_H / 2 + 6, 0);
        this.paintPill(icon, colorOf(def.colorKey));
        this.host.addLabel(row, def.name, 12, colorOf('ink'), iconX, -ROW_H + 14, 0.5, 0.5, true);

        // 中间：配方 / 效果
        const midLeft = iconX + PILL_ICON / 2 + 14;
        const midW = rowW - (midLeft + rowW / 2) - 12 - BTN_W - 10;

        const matY = -34;
        const recipeLabel = this.host.addLabel(row, '配方：', 12, withAlpha(colorOf('ink'), 160), midLeft, matY, 0, 0.5);
        let x = midLeft + textWidth('配方：', fs(12));
        for (const ing of def.ingredients) {
            const n = new Node('mat');
            n.layer = Layers.Enum.UI_2D;
            n.addComponent(UITransform).setContentSize(MAT_ICON, MAT_ICON);
            row.addChild(n);
            n.setPosition(x + MAT_ICON / 2, matY, 0);
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadPlantFrameByName(ing.art, (frame) => {
                if (!frame || !sp.isValid || !n.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width > 0 && r.height > 0) {
                    const k = Math.min(MAT_ICON / r.width, MAT_ICON / r.height);
                    n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                }
            });
            x += MAT_ICON;
            // 图标后面跟「材料名 xN」
            const txt = `${ing.name || ing.art}x${ing.count}`;
            this.host.addLabel(row, txt, 12, colorOf('ink'), x + 4, matY, 0, 0.5, true);
            x += 4 + textWidth(txt, fs(12)) + 14;
        }

        this.host.addLabel(row, `效果：${def.effect}`, 12, withAlpha(colorOf('ink'), 175),
            midLeft, -72, 0, 0.5);

        // 右侧：炼制
        const btnX = rowW / 2 - ROW_PAD - BTN_W / 2;
        const btn = new Node('craftBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
        row.addChild(btn);
        btn.setPosition(btnX, -ROW_H / 2 + 6, 0);
        const bg = btn.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('breakGold'), 240);
        bg.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 40);
        bg.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        bg.stroke();
        const btnLabel = this.host.addLabel(btn, '炼制', 16, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        btn.on(Node.EventType.TOUCH_END, () => {
            tween(btn)
                .to(0.06, { scale: new Vec3(0.94, 0.94, 1) })
                .to(0.08, { scale: new Vec3(1, 1, 1) })
                .start();
            if (this.host.toast) this.host.toast(`${def.name} · 炼制玩法待接入`);
        });
    }

    /** 丹药图标：还没有专属美术，用 Graphics 画一颗丹丸（外圈深色 + 主体色 + 高光） */
    private paintPill(parent: Node, color: Color) {
        const g = parent.addComponent(Graphics);
        const r = PILL_ICON / 2;
        g.fillColor = withAlpha(colorOf('statBg'), 235);
        g.roundRect(-r, -r, PILL_ICON, PILL_ICON, 18);
        g.fill();

        g.fillColor = new Color(color.r, color.g, color.b, 255);
        g.circle(0, -2, 20);
        g.fill();
        g.lineWidth = 3;
        g.strokeColor = withAlpha(colorOf('ink'), 110);
        g.circle(0, -2, 20);
        g.stroke();

        g.fillColor = new Color(255, 255, 255, 150);
        g.circle(-7, 6, 6);
        g.fill();
    }
}
