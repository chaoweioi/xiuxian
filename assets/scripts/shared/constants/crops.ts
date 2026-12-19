/**
 * 作物配置表
 * 一行 = 一种作物；种植玩法、种子商店、背包展示都读这里，不在脚本里写死数值。
 * totalSeconds 只做校验用，必须等于 seedlingSeconds + growingSeconds + matureSeconds（本表按 20% / 40% / 40% 自动拆）。
 * 数值口径见 设计文档/作物设计.md（v2，16 种作物）。
 */
import { BagCategory } from './items';
import { GAME_CONFIG } from './game-config';

/** 品阶：凡品 / 灵品 / 宝品 / 珍品 / 仙品 */
export type CropGrade = 'fan' | 'ling' | 'bao' | 'zhen' | 'xian';

export interface CropConfig {
    /** 作物 ID */
    cropId: string;
    cropName: string;
    grade: CropGrade;
    /** 解锁的大境界序号（0 = 炼气，1 = 筑基 …，见 realms.ts 的 realmTierIndex） */
    unlockRealmTier: number;
    /** 排序权重，越大越靠前 */
    sortWeight: number;
    /** 是否上架（false 时列表不展示、不可种植） */
    isOnline: boolean;
    /** 配置版本号，改数值时 +1 */
    configVersion: number;

    /** 物品分类（背包 Tab）：灵药 / 青木 / 水产 / 丹药 / 灵矿 / 灵兽 */
    itemCategory: BagCategory;
    /** 产自哪个建筑 */
    module: string;
    /** 物品类型，如 材料 */
    itemType: string;
    /** 图鉴/详情用的文案 */
    description: string;

    /** 种子物品 ID */
    seedItemId: string;
    /** 种子价格（灵石） */
    seedPrice: number;
    /** 种一株消耗的灵力 */
    plantStamina: number;
    /** 种子获取途径，如 shop / harvest_drop */
    seedSources: string[];

    /** 幼苗期秒数 */
    seedlingSeconds: number;
    /** 生长期秒数 */
    growingSeconds: number;
    /** 成熟期秒数（成熟后留在田里等收） */
    matureSeconds: number;
    /** 总时长（校验用） */
    totalSeconds: number;

    /** 生长阶段数 */
    stageCount: number;
    /** 各阶段图标资源名，长度应等于 stageCount */
    stageIcons: string[];

    /** 特殊环境类型，'none' 表示无要求 */
    specialEnv: string;
    /** 环境图标资源名，无要求时为空串 */
    envIcon: string;

    /** 离线是否继续生长 */
    offlineGrow: boolean;
    /** 成熟后多久枯萎（秒），0 表示不枯萎 */
    witherSeconds: number;

    /** 浇水影响（预留） */
    waterEffect: string;
    /** 除虫影响（预留） */
    pestEffect: string;

    /** 产出物品 ID（灵谷走顶栏的 grain 货币字段） */
    outputItemId: string;
    /** 产出数量下限 */
    outputMin: number;
    /** 产出数量上限 */
    outputMax: number;

    /** 是否掉落种子 */
    dropSeed: boolean;
    /** 种子掉落概率 0~1 */
    seedDropRate: number;

    /** 品质概率分布（珍品以上）：品阶 → 概率 0~1 */
    qualityDistribution: Partial<Record<CropGrade, number>>;

    /** 每份喂食灵兽增加的饱食度 / 亲密度（CropRow 未填时为 0） */
    satiety: number;
    intimacy: number;
}

/** 一行作物：其余字段（种子 id、分期时长、阶段图标等）由下面统一推导 */
interface CropRow {
    /** 种子 id，同时是作物 id 的后半段与物品 id（灵谷产出走 grain） */
    id: string;
    name: string;
    grade: CropGrade;
    /** 解锁的大境界序号 */
    tier: number;
    /** 总生长时长（秒） */
    total: number;
    /** 单株产量区间 */
    min: number;
    max: number;
    /** 种一株消耗的灵力 */
    stamina: number;
    /** 种子价格（灵石） */
    seedPrice:number;
    /** 收获后的价格（灵石） */
    yieldPrice: number;
    /** 每份喂食灵兽增加的饱食度（未填按 0） */
    satiety?: number;
    /** 每份喂食灵兽增加的亲密度（未填按 0） */
    intimacy?: number;
    desc: string;
}

/** 16 种作物：境界从低到高，同境界一短一长（顺序即 sortWeight 顺序） */
const ROWS: CropRow[] = [
    // ---------------- 炼气期 ----------------
{
    id: 'linggu', name: '灵谷', grade: 'fan', tier: 0, total: 30, min: 1, max: 3, stamina: 1,
    seedPrice: 5, yieldPrice: 10, satiety: 2, intimacy: 1,
    desc: '百草园最基础的灵植，熟得快、收成稳，顶栏的灵谷就是它。',
},
{
    id: 'qingyu_luobo', name: '青玉萝卜', grade: 'fan', tier: 0, total: 300, min: 1, max: 3, stamina: 3,
    seedPrice: 12, yieldPrice: 16,
    desc: '通体青玉色的灵萝卜，根茎入药，是回灵丹的主料。',
},
// ---------------- 筑基期 ----------------
{
    id: 'yuehua_dao', name: '月华稻', grade: 'ling', tier: 1, total: 1800, min: 1, max: 3, stamina: 5,
    seedPrice: 45, yieldPrice: 40,
    desc: '夜里泛着月光的灵稻，米粒饱含月华，煮食可养神。',
},
{
    id: 'lushui_bohe', name: '露水薄荷', grade: 'ling', tier: 1, total: 2400, min: 1, max: 3, stamina: 6,
    seedPrice: 60, yieldPrice: 45,
    desc: '叶面常凝露水的薄荷，清凉醒神，清心丹少不了它。',
},
// ---------------- 金丹期 ----------------
{
    id: 'binglian_ou', name: '冰莲藕', grade: 'ling', tier: 2, total: 3600, min: 1, max: 3, stamina: 8,
    seedPrice: 120, yieldPrice: 80,
    desc: '长在寒潭冰莲下的藕节，入口生寒，能压住丹火的燥性。',
},
{
    id: 'chixia_cao', name: '赤霞草', grade: 'ling', tier: 2, total: 7200, min: 1, max: 3, stamina: 10,
    seedPrice: 220, yieldPrice: 120,
    desc: '花如赤霞铺陈，性温走窜，是破境丹与淬体丹的常用药引。',
},
// ---------------- 元婴期 ----------------
{
    id: 'xuanbing_shen', name: '玄冰参', grade: 'zhen', tier: 3, total: 14400, min: 1, max: 3, stamina: 14,
    seedPrice: 550, yieldPrice: 300,
    desc: '生在万年玄冰里的参王，一须一叶都带寒髓，大补元气。',
},
{
    id: 'huanxin_lan', name: '幻心兰', grade: 'zhen', tier: 3, total: 16200, min: 1, max: 3, stamina: 15,
    seedPrice: 600, yieldPrice: 320,
    desc: '花开时会散出幻境香气，采药人须定心才能近前。',
},
// ---------------- 化神期 ----------------
{
    id: 'jiuye_huancao', name: '九叶还魂草', grade: 'zhen', tier: 4, total: 21600, min: 1, max: 3, stamina: 18,
    seedPrice: 950, yieldPrice: 600,
    desc: '九叶轮生，汁液可续残魂，是传说级的救命灵草。',
},
{
    id: 'chiyan_longkui', name: '赤焰龙葵', grade: 'zhen', tier: 4, total: 21600, min: 1, max: 3, stamina: 18,
    seedPrice: 950, yieldPrice: 600,
    desc: '叶脉如火，果似龙珠，入药后药力刚猛，善破郁结。',
},
// ---------------- 炼虚期 ----------------
{
    id: 'taixu_xianteng', name: '太虚仙藤', grade: 'xian', tier: 5, total: 28800, min: 1, max: 3, stamina: 22,
    seedPrice: 1600, yieldPrice: 1200,
    desc: '藤蔓虚空生发，触之如水，据说是仙家洞府的遗种。',
},
{
    id: 'ziwen_lingzhi', name: '紫纹灵芝', grade: 'xian', tier: 5, total: 28800, min: 1, max: 3, stamina: 22,
    seedPrice: 1600, yieldPrice: 1200,
    desc: '灵芝盖上紫色云纹流转，百年成形，可凝练神魂。',
},
// ---------------- 合体期 ----------------
{
    id: 'jiuyou_mantuo', name: '九幽曼陀罗', grade: 'xian', tier: 6, total: 32400, min: 1, max: 3, stamina: 25,
    seedPrice: 2200, yieldPrice: 1600,
    desc: '开在九幽阴地的曼陀罗，花音能引人心魔，慎用。',
},
{
    id: 'jinlei_zhu', name: '金雷竹', grade: 'xian', tier: 6, total: 32400, min: 1, max: 3, stamina: 25,
    seedPrice: 2200, yieldPrice: 1600,
    desc: '竹身蕴金雷，一节一炸响，削成丹引可入破境之药。',
},
// ---------------- 大乘期 ----------------
{
    id: 'jiuyao_xingchenhua', name: '九曜星辰花', grade: 'xian', tier: 7, total: 43200, min: 1, max: 3, stamina: 30,
    seedPrice: 3500, yieldPrice: 2400,
    desc: '九瓣应九曜，夜里随星象舒展，一花可抵一炉丹。',
},
// ---------------- 渡劫 / 飞升期 ----------------
{
    id: 'hundun_qinglian', name: '混沌青莲', grade: 'xian', tier: 8, total: 86400, min: 1, max: 3, stamina: 40,
    seedPrice: 8000, yieldPrice: 4800,
    desc: '生于混沌之隙的青莲，一开一合便是一日一夜，可涤荡劫气。',
},
];

/** 把总时长按 20% / 40% / 40% 拆成幼苗 / 生长 / 成熟，三者相加恒等于 total */
function phases(total: number): { seedling: number; growing: number; mature: number } {
    const seedling = Math.round(total * 0.2);
    const growing = Math.round(total * 0.4);
    return { seedling, growing, mature: total - seedling - growing };
}

export const CROPS: CropConfig[] = ROWS.map((r, i) => {
    const p = phases(r.total);
    return {
        cropId: 'crop_' + r.id,
        cropName: r.name,
        grade: r.grade,
        unlockRealmTier: r.tier,
        sortWeight: (i + 1) * 10,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药' as BagCategory,
        module: '百草园',
        itemType: '材料',
        description: r.desc,

        seedItemId: 'seed_' + r.id,
        seedPrice: r.seedPrice,
        plantStamina: r.stamina,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: p.seedling,
        growingSeconds: p.growing,
        matureSeconds: p.mature,
        totalSeconds: r.total,

        stageCount: 3,
        stageIcons: [r.name],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        // 枯萎逻辑还没做，统一填 0（不枯萎）
        witherSeconds: 0,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        // 灵谷就是顶栏那个货币字段，不另建物品
        outputItemId: r.id === 'linggu' ? 'grain' : r.id,
        outputMin: r.min,
        outputMax: r.max,

        dropSeed: true,
        seedDropRate: 0.3,

        qualityDistribution: {},

        satiety: r.satiety ?? 0,
        intimacy: r.intimacy ?? 0,
    };
});

/** 按物品 id 取作物的喂食效果（灵谷等灵药；找不到返回 null） */
export function cropFeedOfItem(itemId: string): { satiety: number; intimacy: number } | null {
    for (const c of CROPS) {
        if (c.cropId === 'crop_' + itemId) return { satiety: c.satiety, intimacy: c.intimacy };
    }
    return null;
}

/** 按种子 id 找作物配置（约定 cropId = 'crop_' + seedId） */
export function cropOfSeed(seedId: string): CropConfig | null {
    for (const c of CROPS) {
        if (c.cropId === 'crop_' + seedId) return c;
    }
    return null;
}

/** 从种下到可以收取的秒数（= 总时长）；开发模式下一律压到 devCropRipeSec */
export function cropRipeSec(seedId: string): number {
    if (GAME_CONFIG.devMode) return GAME_CONFIG.devCropRipeSec;
    const c = cropOfSeed(seedId);
    if (c && c.totalSeconds > 0) return c.totalSeconds;
    return GAME_CONFIG.cropSproutSec + GAME_CONFIG.cropGrowSec;
}

/** 嫩芽期持续秒数；开发模式下取成熟时长的 30% */
export function cropSproutSec(seedId: string): number {
    if (GAME_CONFIG.devMode) return Math.max(1, Math.round(GAME_CONFIG.devCropRipeSec * 0.3));
    const c = cropOfSeed(seedId);
    if (c && c.seedlingSeconds > 0) return c.seedlingSeconds;
    return GAME_CONFIG.cropSproutSec;
}
