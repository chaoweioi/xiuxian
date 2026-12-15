/**
 * 丹方配置（唯一真源）
 *
 * 丹房列表、突破结算的「本境界丹方」展示都读这里；改丹方只改这一份。
 */
import { colorOf } from './game-colors';

/** 丹方分类 Tab（顺序即标签顺序） */
export const CATEGORIES = ['回灵', '精进', '破境'] as const;

export type Category = typeof CATEGORIES[number];

export interface Ingredient {
    /** bundles/plants 下的图名 */
    art: string;
    /** 显示名（不填就与图名相同） */
    name?: string;
    count: number;
}

export interface RecipeDef {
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
    /** 开炉消耗的灵力（中途停止不退） */
    craftStamina: number;
    /** 炼成后入包的丹药（items.ts 里的 id + 数量） */
    output: { id: string; count: number };
}

/**
 * 第一版先写死的丹方（后面会挪进配置表）
 *
 * 材料境界纪律：每条丹方只用 ≤ 自己 tier 的材料。
 * 破境丹尤其关键——要用"突破前境界"能拿到的东西，否则玩家会卡死（做筑基丹要先有金丹作物）。
 */
export const RECIPES: RecipeDef[] = [
{
        name: '回灵丹', category: '回灵', colorKey: 'barFillCyan', tier: 0,
        effect: '立刻恢复 30 点灵力',
        craftSeconds: 30,                         // 炼制时长（秒）：改这里就改进度条快慢
        craftStamina: 2,                          // 开炉消耗灵力
        output: { id: 'huiling_dan', count: 1 },  // 炼成后入包的丹药
        ingredients: [{ art: '青玉萝卜', count: 2 }],
        fuel: [{ art: '青木', count: 5 }]
    },
    {
        name: '玄元丹', category: '回灵', colorKey: 'inkCyan', tier: 1,
        effect: '立刻恢复 120 点灵力',
        craftSeconds: 90,
        craftStamina: 4,
        output: { id: 'xuanyuan_dan', count: 1 },
        ingredients: [{ art: '月华稻', count: 5 }, { art: '露水薄荷', count: 2 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '太清玉液丹', category: '回灵', colorKey: 'barFillCyan', tier: 2,
        effect: '立刻恢复满灵力，并清除负面状态',
        craftSeconds: 180,
        craftStamina: 6,
        output: { id: 'taiqing_yuye_dan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 3 }, { art: '露水薄荷', count: 5 }, { art: '青鳞鲤鱼', count: 1 }],
        fuel: [{ art: '青木', count: 15 }]
    },

    // ================= 🔵 精进类 =================
    {
        name: '修为丹', category: '精进', colorKey: 'barFillCyan', tier: 0,
        effect: '立刻获得 50 点修为',
        craftSeconds: 60,
        craftStamina: 3,
        output: { id: 'xiuwei_dan', count: 1 },
        ingredients: [{ art: '灵谷', count: 3 }, { art: '灵须小鲫', count: 1 }],
        fuel: [{ art: '青木', count: 5 }]
    },
    {
        name: '聚气丹', category: '精进', colorKey: 'breakGold', tier: 0,
        effect: '30 分钟内修为获取 +20%',
        craftSeconds: 120,
        craftStamina: 4,
        output: { id: 'juqi_dan', count: 1 },
        ingredients: [{ art: '灵谷', count: 3 }, { art: '青玉萝卜', count: 3 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '清心丹', category: '精进', colorKey: 'stamBarFill', tier: 1,
        effect: '60 分钟内伐木/种植灵力消耗 -10%',
        craftSeconds: 120,
        craftStamina: 4,
        output: { id: 'qingxin_dan', count: 1 },
        ingredients: [{ art: '露水薄荷', count: 3 }, { art: '青玉萝卜', count: 2 }],
        fuel: [{ art: '青木', count: 15 }]
    },
    {
        name: '淬体丹', category: '精进', colorKey: 'wood', tier: 2,
        effect: '60 分钟内讨伐伤害 +20%',
        craftSeconds: 180,
        craftStamina: 6,
        output: { id: 'cuiti_dan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 4 }, { art: '赤霞草', count: 2 }, { art: '青鳞鲤鱼', count: 1 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '造化金丹', category: '精进', colorKey: 'breakGold', tier: 2,
        effect: '立刻获得 500 点修为',
        craftSeconds: 300,
        craftStamina: 8,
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
        craftStamina: 10,
        output: { id: 'zhuji_dan', count: 1 },
        ingredients: [{ art: '青玉萝卜', count: 5 }, { art: '灵须小鲫', count: 1 }, { art: '灵谷', count: 5 }],
        fuel: [{ art: '青木', count: 10 }]
    },
    {
        name: '结金丹', category: '破境', colorKey: 'warn', minRealmTier: 1, tier: 1, icon: '破境丹-结金丹',
        effect: '突破至金丹期必需材料（100%成功）',
        craftSeconds: 600,
        craftStamina: 15,
        output: { id: 'jiejin_dan', count: 1 },
        ingredients: [{ art: '月华稻', count: 3 }, { art: '青鳞鲤鱼', count: 1 }, { art: '露水薄荷', count: 2 }],
        fuel: [{ art: '青木', count: 20 }]
    },
    {
        name: '化婴丹', category: '破境', colorKey: 'warn', minRealmTier: 2, tier: 2, icon: '破境丹-化婴丹',
        effect: '突破至元婴期必需材料（100%成功）',
        craftSeconds: 900,
        craftStamina: 20,
        output: { id: 'huaying_dan', count: 1 },
        ingredients: [{ art: '冰莲藕', count: 3 }, { art: '寒泉锦鲤', count: 1 }, { art: '赤霞草', count: 3 }],
        fuel: [{ art: '青木', count: 30 }]
    },
    {
        name: '化神丹', category: '破境', colorKey: 'warn', minRealmTier: 3, tier: 3, icon: '破境丹-化神丹',
        effect: '突破至化神期必需材料（100%成功）',
        craftSeconds: 1200,
        craftStamina: 25,
        output: { id: 'huashen_dan', count: 1 },
        ingredients: [{ art: '玄冰参', count: 3 }, { art: '墨影玄龟', count: 1 }, { art: '幻心兰', count: 2 }],
        fuel: [{ art: '紫纹灵竹', count: 10 }] // 丹薪升级为紫纹灵竹（元婴期可伐）
    },
    {
        name: '炼虚丹', category: '破境', colorKey: 'warn', minRealmTier: 4, tier: 4, icon: '破境丹-炼虚丹',
        effect: '突破至炼虚期必需材料（100%成功）',
        craftSeconds: 1800,
        craftStamina: 35,
        output: { id: 'lianxu_dan', count: 1 },
        ingredients: [{ art: '赤焰龙葵', count: 5 }, { art: '雷泽小蛟', count: 1 }, { art: '紫纹灵竹', count: 15 }],
        fuel: [{ art: '紫纹灵竹', count: 20 }]
    },
    {
        name: '合体丹', category: '破境', colorKey: 'warn', minRealmTier: 5, tier: 5, icon: '破境丹-合体丹',
        effect: '突破至合体期必需材料（100%成功）',
        craftSeconds: 2400,
        craftStamina: 45,
        output: { id: 'heti_dan', count: 1 },
        ingredients: [{ art: '太虚仙藤', count: 3 }, { art: '琉璃水螅', count: 2 }, { art: '雷泽小蛟', count: 1 }],
        fuel: [{ art: '紫纹灵竹', count: 30 }]
    },
    {
        name: '大乘丹', category: '破境', colorKey: 'warn', minRealmTier: 6, tier: 6, icon: '破境丹-大乘丹',
        effect: '突破至大乘期必需材料（100%成功）',
        craftSeconds: 3600,
        craftStamina: 60,
        output: { id: 'dacheng_dan', count: 1 },
        ingredients: [{ art: '九幽曼陀罗', count: 3 }, { art: '金雷竹', count: 2 }, { art: '雷泽小蛟', count: 2 }],
        fuel: [{ art: '雷击木', count: 10 }] // 丹薪最高级，雷击木（化神期可伐）
    },
];

