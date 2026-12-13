/**
 * 丹房：丹方列表（第一版）
 *
 * 固定高度 330 的窗口，行多了在内部垂直滚动。一行 = 一张丹方：
 *   左：丹药图标（还没有丹药美术，先用 Graphics 画的丹丸，名字挂图标下面）
 *   中：配方：<材料图标>xN …  ／ 效果：…
 *   右：炼制按钮（玩法未接，先弹 toast）
 * 材料图标走 bundles/plants（青玉萝卜、青木、灵谷…）。
 */
import {
    Node, UITransform, Layers, Color, Graphics, Label, Sprite, SpriteFrame,
    Mask, ScrollView, tween, Tween, Vec3,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs, GAME_CONFIG } from '../../shared/constants/game-config';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { loadPlantFrameByName, loadBundleFrame } from '../../shared/services/bundle-frames';
import { player } from '../../shared/services/player-state';
import { WATER_AREAS } from '../../shared/constants/water-areas';
import { itemByName } from '../../shared/constants/items';
import { realmTierIndex, realmTierLabel } from '../../shared/constants/realms';
import { tierOfMaterial, materialTierLabel, UNKNOWN_TIER } from '../../shared/constants/material-tier';
import { breakPillFor } from '../../shared/constants/breakthrough-pills';
import { cloudSave } from '../../shared/services/cloud-save';

/** 丹方里写的是鱼种短名（灵须小鲫…），实际图在 bundles/plants 下用长文件名：做个短名→图名映射 */
const FISH_ART: Record<string, string> = (() => {
    const m: Record<string, string> = {};
    for (const a of WATER_AREAS) m[a.fishName] = a.fishArt;
    return m;
})();

/**
 * 材料名 → bundle 里的图名
 * 配方写的是显示名（青玉萝卜、灵谷…），作物图现在带境界前缀（炼气期种植物-青玉萝卜），
 * 所以先查物品目录里的 plant；鱼种短名再用 FISH_ART 兜底。
 */
function artOf(name: string): string {
    const it = itemByName(name);
    if (it && it.plant) return it.plant;
    return FISH_ART[name] || name;
}

/** 列表窗口高度（用户指定） */
const LIST_H = 450;
/** 列表左右两侧留白（相对 680 内容区） */
const LIST_INSET = 10;
/** 底板比滚动窗口每边大出来的距离（背景要包住列表） */
const CARD_PAD = 8;
/** 行高与行距 */
const ROW_H = 120;
const ROW_GAP = 10;
const ROW_PAD = 12;
/** 效果下方那条炼制进度条 */
const BAR_H = 12;
const BAR_Y = -104;
/** 行内三行文字的纵向位置（配方 / 丹薪 / 效果），行距 24 */
const COST_Y1 = -32;
const COST_Y2 = -56;
const EFFECT_Y = -80;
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
    fuel: Ingredient[];                            // 丹薪（燃料）
    /** 最低大境界（0 = 炼气）：只有破境丹要填，回灵 / 精进不设门槛 */
    minRealmTier?: number;
    /** 丹药图标（bundles/icons 下的图名，如 `破境丹-筑基丹`）；不填就用 Graphics 画一颗圆丹 */
    icon?: string;
    /**
     * 这张丹方的材料上限档位（0 炼气、1 筑基 …）。
     * 规则：所有材料（含丹薪）的境界必须 ≤ tier，否则就是「炼气期要金丹作物」那种死锁。
     * 破境丹的 tier 恒等于 minRealmTier；普通丹方只用于开发自检与排序，不当门槛。
     */
    tier: number;
    /** 炼制时长（秒）：进度条跑满就出丹 */
    craftSeconds: number;
    /** 炼成后入包的丹药（items.ts 里的 id + 数量） */
    output: { id: string; count: number };
}

/**
 * 第一版先写死的丹方（后面会挪进配置表）
 *
 * 材料境界纪律：每条丹方只用 ≤ 自己 tier 的材料。
 * 破境丹尤其关键——要用"突破前境界"能拿到的东西，否则玩家会卡死（做筑基丹要先有金丹作物）。
 */
const RECIPES: RecipeDef[] = [
{
        name: '回灵丹', category: '回灵', colorKey: 'barFillCyan', tier: 0,
        effect: '立刻恢复 30 点灵力',
        craftSeconds: 30,                         // 炼制时长（秒）：改这里就改进度条快慢
        output: { id: 'huiling_dan', count: 1 },  // 炼成后入包的丹药
        ingredients: [{ art: '青玉萝卜', count: 2 }],
        fuel: [{ art: '青木', count: 5 }]
    },
    {
        name: '玄元丹', category: '回灵', colorKey: 'inkCyan', tier: 1,
        effect: '立刻恢复 120 点灵力',
        craftSeconds: 90,
        output: { id: 'xuanyuan_dan', count: 1 },
        ingredients: [{ art: '月华稻', count: 5 }, { art: '露水薄荷', count: 2 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '太清玉液丹', category: '回灵', colorKey: 'barFillCyan', tier: 2,
        effect: '立刻恢复满灵力，并清除负面状态',
        craftSeconds: 180,
        output: { id: 'taiqing_yuye_dan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 3 }, { art: '露水薄荷', count: 5 }, { art: '青鳞鲤鱼', count: 1 }],
        fuel: [{ art: '青木', count: 15 }]
    },

    // ================= 🔵 精进类 =================
    {
        name: '修为丹', category: '精进', colorKey: 'barFillCyan', tier: 0,
        effect: '立刻获得 50 点修为',
        craftSeconds: 60,
        output: { id: 'xiuwei_dan', count: 1 },
        ingredients: [{ art: '灵谷', count: 3 }, { art: '灵须小鲫', count: 1 }],
        fuel: [{ art: '青木', count: 5 }]
    },
    {
        name: '聚气丹', category: '精进', colorKey: 'breakGold', tier: 0,
        effect: '30 分钟内修为获取 +20%',
        craftSeconds: 120,
        output: { id: 'juqi_dan', count: 1 },
        ingredients: [{ art: '灵谷', count: 3 }, { art: '青玉萝卜', count: 3 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '清心丹', category: '精进', colorKey: 'stamBarFill', tier: 1,
        effect: '60 分钟内伐木/种植灵力消耗 -10%',
        craftSeconds: 120,
        output: { id: 'qingxin_dan', count: 1 },
        ingredients: [{ art: '露水薄荷', count: 3 }, { art: '青玉萝卜', count: 2 }],
        fuel: [{ art: '青木', count: 15 }]
    },
    {
        name: '淬体丹', category: '精进', colorKey: 'wood', tier: 2,
        effect: '60 分钟内讨伐伤害 +20%',
        craftSeconds: 180,
        output: { id: 'cuiti_dan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 4 }, { art: '赤霞草', count: 2 }, { art: '青鳞鲤鱼', count: 1 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '造化金丹', category: '精进', colorKey: 'breakGold', tier: 2,
        effect: '立刻获得 500 点修为',
        craftSeconds: 300,
        output: { id: 'zaohua_jindan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 5 }, { art: '赤霞草', count: 3 }],
        fuel: [{ art: '青木', count: 20 }]
    },

    // ================= 🟣 破境类 (上限大乘) =================
    // 主材取「当前境界能拿到的最高一档」：炼气鱼 → 筑基鱼 → 金丹鱼 → 元婴兽 → 化神蛟 → …
    {
        name: '筑基丹', category: '破境', colorKey: 'warn', minRealmTier: 0, tier: 0, icon: '破境丹-筑基丹',
        effect: '突破至筑基期必需材料（100%成功）',
        craftSeconds: 300,
        output: { id: 'zhuji_dan', count: 1 },
        ingredients: [{ art: '青玉萝卜', count: 5 }, { art: '灵须小鲫', count: 1 }, { art: '灵谷', count: 5 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '结金丹', category: '破境', colorKey: 'warn', minRealmTier: 1, tier: 1, icon: '破境丹-结金丹',
        effect: '突破至金丹期必需材料（100%成功）',
        craftSeconds: 600,
        output: { id: 'jiejin_dan', count: 1 },
        ingredients: [{ art: '月华稻', count: 3 }, { art: '青鳞鲤鱼', count: 1 }, { art: '露水薄荷', count: 2 }],
        fuel: [{ art: '青木', count: 20 }]
    },
    {
        name: '化婴丹', category: '破境', colorKey: 'warn', minRealmTier: 2, tier: 2, icon: '破境丹-化婴丹',
        effect: '突破至元婴期必需材料（100%成功）',
        craftSeconds: 900,
        output: { id: 'huaying_dan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 3 }, { art: '寒泉锦鲤', count: 1 }, { art: '赤霞草', count: 3 }],
        fuel: [{ art: '青木', count: 30 }]
    },
    {
        name: '化神丹', category: '破境', colorKey: 'warn', minRealmTier: 3, tier: 3, icon: '破境丹-化神丹',
        effect: '突破至化神期必需材料（100%成功）',
        craftSeconds: 1200,
        output: { id: 'huashen_dan', count: 1 },
        ingredients: [{ art: '玄冰参', count: 3 }, { art: '墨影玄龟', count: 1 }, { art: '幻心兰', count: 2 }],
        fuel: [{ art: '紫纹灵竹', count: 10 }] // 丹薪升级为紫纹灵竹（元婴期可伐）
    },
    {
        name: '炼虚丹', category: '破境', colorKey: 'warn', minRealmTier: 4, tier: 4, icon: '破境丹-炼虚丹',
        effect: '突破至炼虚期必需材料（100%成功）',
        craftSeconds: 1800,
        output: { id: 'lianxu_dan', count: 1 },
        ingredients: [{ art: '赤焰龙葵', count: 5 }, { art: '雷泽小蛟', count: 1 }, { art: '紫纹灵竹', count: 15 }],
        fuel: [{ art: '紫纹灵竹', count: 20 }]
    },
    {
        name: '合体丹', category: '破境', colorKey: 'warn', minRealmTier: 5, tier: 5, icon: '破境丹-合体丹',
        effect: '突破至合体期必需材料（100%成功）',
        craftSeconds: 2400,
        output: { id: 'heti_dan', count: 1 },
        ingredients: [{ art: '太虚仙藤', count: 3 }, { art: '琉璃水螅', count: 2 }, { art: '雷泽小蛟', count: 1 }],
        fuel: [{ art: '紫纹灵竹', count: 30 }]
    },
    {
        name: '大乘丹', category: '破境', colorKey: 'warn', minRealmTier: 6, tier: 6, icon: '破境丹-大乘丹',
        effect: '突破至大乘期必需材料（100%成功）',
        craftSeconds: 3600,
        output: { id: 'dacheng_dan', count: 1 },
        ingredients: [{ art: '九幽曼陀罗', count: 3 }, { art: '金雷竹', count: 2 }, { art: '雷泽小蛟', count: 2 }],
        fuel: [{ art: '雷击木', count: 10 }] // 丹薪最高级，雷击木（化神期可伐）
    },
];

export interface DanfangListHost {
    /** 内容区宽度（680） */
    viewW: number;
    addLabel: AddLabelFn;
    toast: ToastFn;
    /** 材料飞行：back=false 开炉（背包→炉心），back=true 停止退还（炉心→背包）；id 是物品 id */
    flyMaterials: (ids: string[], back?: boolean) => void;
    /** 炼成：丹药从炼丹炉飞进背包（icon 为空时用占位圆） */
    flyPill: (icon: string | null, name: string, count: number) => void;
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
    /** 每行的「炼制」按钮（带丹方定义，用来判境界门槛） */
    private rowBtns: Array<{ def: RecipeDef; g: Graphics; label: Label }> = [];
    /** 每行配方 / 丹薪里的「名称xN」，库存不足时刷成红色 */
    private costLabels: Array<{ label: Label; id: string | null; need: number }> = [];
    /** 每行的炼制进度条（只有正在炼的那一行显示） */
    private bars: Array<{ def: RecipeDef; node: Node; g: Graphics; w: number }> = [];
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

    constructor(private host: DanfangListHost) {
        this.auditRecipeTiers();
    }

    /**
     * 开发期自检：丹方材料境界不能高于丹方自己的 tier。
     * 只报错不拦，避免影响正常进丹房；上线时 devMode 关掉就自动不跑。
     */
    private auditRecipeTiers(): void {
        if (!GAME_CONFIG.devMode) return;
        for (const def of RECIPES) {
            const all = [...def.ingredients, ...def.fuel];
            const bad: string[] = [];
            for (const ing of all) {
                const t = tierOfMaterial(ing.art);
                if (t === UNKNOWN_TIER) {
                    bad.push(`${ing.art}（未登记境界）`);
                } else if (t > def.tier) {
                    bad.push(`${ing.art}（需${materialTierLabel(t)}）`);
                }
            }
            if (bad.length > 0) {
                console.warn(`[丹方自检] ${def.name} 的 tier=${def.tier}，但有材料超档：${bad.join('、')}`);
            }
            if (def.minRealmTier !== undefined && def.minRealmTier !== def.tier) {
                console.warn(`[丹方自检] ${def.name} 的 minRealmTier=${def.minRealmTier} 与 tier=${def.tier} 不一致`);
            }
            // 破境丹：突破页要求的丹必须就是这张配方产出的那颗
            if (def.minRealmTier !== undefined) {
                const expect = breakPillFor(def.minRealmTier + 1);
                if (!expect) {
                    console.warn(`[丹方自检] ${def.name} 突破了 ${def.minRealmTier + 1} 档，但 breakthrough-pills 里没有对应丹`);
                } else if (expect.id !== def.output.id) {
                    console.warn(`[丹方自检] ${def.name} 产出 ${def.output.id}，突破却要 ${expect.id}（${expect.name}）`);
                }
            }
        }
    }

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
        this.rowBtns.length = 0;
        this.costLabels.length = 0;
        this.bars.length = 0;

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
        this.refresh();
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
        // 有丹药图就用图（下面再叠 Sprite），没有就画一颗圆丹
        this.paintPill(icon, colorOf(def.colorKey), !def.icon);
        if (def.icon) this.paintPillArt(icon, def.icon);
        this.host.addLabel(row, def.name, 12, colorOf('ink'), iconX, -ROW_H + 14, 0.5, 0.5, true);

        // 中间：配方 / 丹薪 / 效果 —— 三行行距 24
        const midLeft = iconX + PILL_ICON / 2 + 14;
        this.buildCostLine(row, '配方：', def.ingredients, midLeft, COST_Y1);
        this.buildCostLine(row, '丹薪：', def.fuel, midLeft, COST_Y2);

        this.host.addLabel(row, `效果：${def.effect}`, 12, withAlpha(colorOf('ink'), 175),
            midLeft, EFFECT_Y, 0, 0.5);

        // 效果下方：炼制进度条（这一行在炼时才显示，由 tick() 推进）
        const barX2 = rowW / 2 - ROW_PAD - BTN_W - 12;
        const barW = Math.max(40, barX2 - midLeft);
        const bar = new Node('craftBar');
        bar.layer = Layers.Enum.UI_2D;
        const bt = bar.addComponent(UITransform);
        bt.setAnchorPoint(0, 0.5);
        bt.setContentSize(barW, BAR_H);
        row.addChild(bar);
        bar.setPosition(midLeft, BAR_Y, 0);
        const barG = bar.addComponent(Graphics);
        bar.active = false;
        this.bars.push({ def, node: bar, g: barG, w: barW });

        // 右侧：炼制
        const btnX = rowW / 2 - ROW_PAD - BTN_W / 2;
        const btn = new Node('craftBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
        row.addChild(btn);
        btn.setPosition(btnX, -ROW_H / 2 + 6, 0);
        const bg = btn.addComponent(Graphics);
        const btnLabel = this.host.addLabel(btn, '炼制', 16, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        this.rowBtns.push({ def, g: bg, label: btnLabel });

        btn.on(Node.EventType.TOUCH_END, () => {
            tween(btn)
                .to(0.06, { scale: new Vec3(0.94, 0.94, 1) })
                .to(0.08, { scale: new Vec3(1, 1, 1) })
                .start();
            // 境界不够：只提示要突破到哪，不碰炼制状态
            if (!this.craftUnlocked(def)) {
                this.host.toast(`需${realmTierLabel(def.minRealmTier as number)}才能炼制`);
                return;
            }
            // 正在炼这一炉：点一下就是停止（材料全额退还，所以中途停不亏）
            if (player.craftingIs(def.name)) {
                const back = player.stopCraft();
                this.paintCraftButtons();
                this.refresh();
                if (back.length > 0) {
                    this.host.flyMaterials(back.map((c) => c.id), true);
                    this.host.toast(`已停止炼制${def.name}，材料已全额退还`);
                } else {
                    // 老存档开着的炉没有材料清单，退不了（不凭空造材料）
                    this.host.toast(`已停止炼制${def.name}`);
                }
                return;
            }
            // 丹房同一时间只能炼一种：别的丹方在炼时先停下
            if (player.craftingId) {
                this.host.toast(`正在炼制${player.craftingId}，先停下再换`);
                return;
            }
            // 材料 / 丹薪不够：只提示，不开炉
            const missing = this.missingOf(def);
            if (missing.length > 0) {
                this.host.toast(`材料不足：${missing.join('、')}`);
                return;
            }
            // 开炉即扣材料；中途停止会原样退还，所以扣了也不怕（退还靠 startCraft 记下的清单）
            const cost = this.costOf(def).map((c) => ({ id: c.id, count: c.need }));
            if (!player.spendItems(cost)) {
                this.host.toast('材料不足，开炉失败');
                this.refresh();
                return;
            }
            player.startCraft(def.name, cost);
            // 扣掉的材料从背包飞进炼丹炉（纯演出，料已经扣过了）
            this.host.flyMaterials(cost.map((c) => c.id));
            this.host.toast(`开始炼制${def.name}，约 ${this.durationText(def.craftSeconds)}`);
            this.refresh();
        });
    }

    /** 秒数转成人话：90 → 1分30秒 */
    private durationText(sec: number): string {
        if (sec < 60) return `${sec} 秒`;
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分钟`;
    }

    /**
     * 这一炉要哪些材料（配方 + 丹薪，按物品 id 合并同名材料）。
     * 比如炼虚丹的紫纹灵竹在配方里 15、丹薪里 20，合并成 35 一起校验/扣。
     */
    private costOf(def: RecipeDef): Array<{ id: string; name: string; need: number }> {
        const out: Array<{ id: string; name: string; need: number }> = [];
        for (const ing of [...def.ingredients, ...def.fuel]) {
            const label = ing.name || ing.art;
            const it = itemByName(label) || itemByName(ing.art);
            const id = it ? it.id : '';
            const name = it ? it.name : label;
            const hit = id ? out.find((x) => x.id === id) : null;
            if (hit) hit.need += ing.count;
            else out.push({ id, name, need: ing.count });
        }
        return out;
    }

    /** 这一行缺哪些材料，空数组表示凑齐了 */
    private missingOf(def: RecipeDef): string[] {
        const missing: string[] = [];
        for (const c of this.costOf(def)) {
            if (!c.id || player.itemCount(c.id) < c.need) missing.push(c.name);
        }
        return missing;
    }

    /** 这个丹方的境界门槛过了没有（回灵 / 精进没有门槛） */
    private craftUnlocked(def: RecipeDef): boolean {
        if (def.minRealmTier === undefined) return true;
        return realmTierIndex(player.realmIndex) >= def.minRealmTier;
    }

    /** 一行「标题：[图标]名称xN …」（配方 / 丹薪共用） */
    private buildCostLine(row: Node, title: string, items: Ingredient[], midLeft: number, y: number) {
        const size = 11;
        this.host.addLabel(row, title, size, withAlpha(colorOf('ink'), 160), midLeft, y, 0, 0.5);
        let x = midLeft + textWidth(title, fs(size));
        for (const ing of items) {
            const n = new Node('mat');
            n.layer = Layers.Enum.UI_2D;
            n.addComponent(UITransform).setContentSize(MAT_ICON, MAT_ICON);
            row.addChild(n);
            n.setPosition(x + MAT_ICON / 2, y, 0);
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadPlantFrameByName(artOf(ing.art), (frame) => {
                if (!frame || !sp.isValid || !n.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width > 0 && r.height > 0) {
                    const k = Math.min(MAT_ICON / r.width, MAT_ICON / r.height);
                    n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                }
            });
            x += MAT_ICON;
            const txt = `${ing.name || ing.art}x${ing.count}`;
            const label = this.host.addLabel(row, txt, size, colorOf('ink'), x + 3, y, 0, 0.5, true);
            // 配方写的是显示名，换成物品 id 才能查库存（灵谷→grain、青木→wood…）
            const def = itemByName(ing.name || ing.art) || itemByName(ing.art);
            this.costLabels.push({ label, id: def ? def.id : null, need: ing.count });
            x += 3 + textWidth(txt, fs(size)) + 12;
        }
    }

    /** 按当前库存刷材料红字（不够变警示红）+ 按钮门禁；只改 Label / 底图，不重建节点 */
    refresh() {
        for (const c of this.costLabels) {
            if (!c.label || !c.label.isValid) continue;
            const enough = !!c.id && player.itemCount(c.id) >= c.need;
            c.label.color = enough ? colorOf('ink') : colorOf('warn');
        }
        this.paintCraftButtons();
    }

    /** 每帧推进：只处理正在炼的那一行（进度条 + 炼成入包） */
    tick() {
        const crafting = player.craftingId;
        for (const b of this.bars) {
            if (!b.node || !b.node.isValid) continue;
            const active = !!crafting && player.craftingIs(b.def.name);
            if (b.node.active !== active) b.node.active = active;
            if (!active) continue;
            const p = player.craftProgress(b.def.craftSeconds);
            this.paintBar(b, p);
            if (p >= 1) this.completeCraft(b.def);
        }
    }

    /** 进度条：底槽 + 金色填充 */
    private paintBar(b: { g: Graphics; w: number }, p: number) {
        const g = b.g;
        if (!g || !g.isValid) return;
        const w = b.w;
        g.clear();
        g.fillColor = withAlpha(colorOf('ink'), 22);
        g.roundRect(0, -BAR_H / 2, w, BAR_H, BAR_H / 2);
        g.fill();
        if (p <= 0) return;
        g.fillColor = withAlpha(colorOf('breakGold'), 240);
        g.roundRect(0, -BAR_H / 2, Math.max(BAR_H, w * Math.min(1, p)), BAR_H, BAR_H / 2);
        g.fill();
    }

    /** 炼成：产出进背包、清槽位、刷新按钮，并让丹药从炼丹炉飞向背包 */
    private completeCraft(def: RecipeDef) {
        if (!player.finishCraft()) return;
        player.addItem(def.output.id, def.output.count);
        player.save();
        // 关键节点：立刻云端备份一次（不等合并窗口）
        cloudSave.push('craft', true);

        this.host.flyPill(def.icon || null, def.name, def.output.count);

        this.refresh();
        for (const b of this.bars) {
            if (b.def === def && b.node && b.node.isValid) b.node.active = false;
        }
    }

    /** 按「境界够不够 / 是否正在炼制」刷新所有按钮 */
    private paintCraftButtons() {
        const busy = !!player.craftingId;
        for (const b of this.rowBtns) {
            if (!b.g || !b.g.isValid) continue;
            const unlocked = this.craftUnlocked(b.def);
            const active = player.craftingIs(b.def.name);
            // 境界不足最优先：永远压灰 + 显示「境界不足」
            const on = unlocked && (active || !busy);
            b.g.clear();
            b.g.fillColor = on ? withAlpha(colorOf('breakGold'), 240) : withAlpha(colorOf('statBg'), 235);
            b.g.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
            b.g.fill();
            b.g.lineWidth = 1.5;
            b.g.strokeColor = on ? withAlpha(colorOf('ink'), 40) : withAlpha(colorOf('ink'), 26);
            b.g.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
            b.g.stroke();
            if (b.label && b.label.isValid) {
                b.label.string = !unlocked ? '境界不足' : (active ? '停止' : '炼制');
                b.label.color = on ? colorOf('ink') : withAlpha(colorOf('ink'), 120);
            }
        }
    }

    /** 丹药图标：还没有专属美术时，用 Graphics 画一颗丹丸（外圈深色 + 主体色 + 高光） */
    private paintPill(parent: Node, color: Color, withOrb = true) {
        const g = parent.addComponent(Graphics);
        const r = PILL_ICON / 2;
        g.fillColor = withAlpha(colorOf('statBg'), 235);
        g.roundRect(-r, -r, PILL_ICON, PILL_ICON, 18);
        g.fill();

        if (!withOrb) return;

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

    /** 丹药图（bundles/icons 下的图）：等比塞进图标框，留 6px 内边距 */
    private paintPillArt(parent: Node, iconName: string) {
        const inner = PILL_ICON - 12;
        const n = new Node('pillArt');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(inner, inner);
        parent.addChild(n);
        n.setPosition(0, 0, 0);

        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;

        loadBundleFrame(`icons/${iconName}`, (frame) => {
            if (!frame || !sp.isValid || !n.isValid) return;
            sp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            const k = Math.min(inner / r.width, inner / r.height);
            n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });
    }
}
