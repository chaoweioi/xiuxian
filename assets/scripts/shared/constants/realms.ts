/**
 * 境界表：名字、突破所需修为、灵力上限
 *
 * 55 级，按大境界分组配置：同组内 shared 一套曲线，组与组之间跳一档。
 * 「大境界突破」= 下一级的组内序号回到 1（如 炼气十层（大圆满）→ 筑基初期）。
 */
export interface RealmDef {
    name: string;
    /** 修为需求 */
    need: number;
    /**  */
    staminaMax: number;
    /** 每秒恢复的灵力 */
    recovery: number;
    /** 挂机修炼速度：每秒涨多少点修为 */
    cultivateSpeed: number;
}

interface RealmTier {
    /** 大境界名，仅用于分组阅读，不参与逻辑 */
    tier: string;
    /** 境界数 */
    names: string[];
    /**修为需求 */
    need: number[];
    /** 境界灵力上限 */
    stamina: number[];
    /** 每秒灵力恢复数 */
    recovery: number[];
    /** 每秒修为增加数 */
    cultivateSpeed: number[];
}

const TIERS: RealmTier[] = [
    {
        tier: '炼气',
        names: ['炼气一层', '炼气二层', '炼气三层', '炼气四层', '炼气五层', '炼气六层', '炼气七层', '炼气八层', '炼气九层', '炼气十层'],
        need: [50, 61, 74, 91, 111, 135, 165, 201, 246, 300],
        stamina: [50, 70, 95, 130, 175, 230, 300, 380, 480, 600],
        recovery: [0.050, 0.067, 0.087, 0.112, 0.142, 0.177, 0.217, 0.263, 0.313, 0.363],
        cultivateSpeed: [0.50, 0.56, 0.63, 0.71, 0.80, 0.85, 0.90, 0.95, 1.01, 1.07],  // 6层起 ×1.06
    },
    {
        tier: '筑基',
        names: ['筑基初期', '筑基中期', '筑基后期', '筑基巅峰'],
        need: [366, 447, 545, 665],
        stamina: [680, 750, 820, 900],
        recovery: [0.403, 0.440, 0.473, 0.510],
        cultivateSpeed: [1.13, 1.15, 1.18, 1.22],
    },
    {
        tier: '金丹',
        names: ['金丹初期', '金丹中期', '金丹后期', '金丹巅峰'],
        need: [811, 990, 1208, 1474],
        stamina: [1000, 1090, 1190, 1300],
        recovery: [0.573, 0.612, 0.653, 0.697],
        cultivateSpeed: [1.3, 1.35, 1.40, 1.71],
    },
    {
        tier: '元婴',
        names: ['元婴初期', '元婴中期', '元婴后期', '元婴巅峰'],
        need: [1798, 2194, 2677, 3266],
        stamina: [1430, 1560, 1700, 1820],
        recovery: [0.767, 0.813, 0.860, 0.897],
        cultivateSpeed: [1.81, 1.92, 2.04, 2.16],
    },
    {
        tier: '化神',
        names: ['化神初期', '化神中期', '化神后期', '化神巅峰'],
        need: [3984, 4861, 5930, 7235],
        stamina: [1980, 2140, 2300, 2460],
        recovery: [0.970, 1.023, 1.077, 1.130],
        cultivateSpeed: [2.29, 2.43, 2.57, 2.73],
    },
    {
        tier: '炼虚',
        names: ['炼虚初期', '炼虚中期', '炼虚后期', '炼虚巅峰'],
        need: [8827, 10769, 13138, 16028],
        stamina: [2660, 2850, 3050, 3260],
        recovery: [1.193, 1.247, 1.303, 1.360],
        cultivateSpeed: [2.89, 3.07, 3.25, 3.45],
    },
    {
        tier: '合体',
        names: ['合体初期', '合体中期', '合体后期', '合体巅峰'],
        need: [19554, 23856, 29104, 35507],
        stamina: [3500, 3730, 3970, 4220],
        recovery: [1.427, 1.490, 1.557, 1.623],
        cultivateSpeed: [3.65, 3.87, 4.10, 4.35],
    },
    {
        tier: '大乘',
        names: ['大乘初期', '大乘中期', '大乘后期', '大乘巅峰'],
        need: [43319, 52849, 64476, 78661],
        stamina: [4500, 4620, 4750, 4900],
        recovery: [1.683, 1.720, 1.760, 1.803],
        cultivateSpeed: [4.61, 4.89, 5.18, 5.49],
    },
    {
        tier: '渡劫',
        names: ['渡劫初期', '渡劫中期', '渡劫后期', '渡劫巅峰', '飞升'],
        need: [95966, 117079, 142836, 174260, 212597],
        stamina: [5050, 5140, 5230, 5310, 5400],
        recovery: [1.850, 1.877, 1.903, 1.927, 1.953],
        cultivateSpeed: [5.82, 6.17, 6.54, 6.93, 7.35],
    },
    {
        tier: '仙界',
        names: ['地仙', '天仙', '金仙', '大罗金仙', '仙王', '仙尊', '仙帝'],
        need: [259368, 316429, 386043, 470972, 574586, 701035, 855263],
        stamina: [5480, 5550, 5610, 5660, 5700, 5730, 5750],
        recovery: [1.977, 1.997, 2.013, 2.027, 2.037, 2.043, 2.048],
        cultivateSpeed: [7.79, 8.26, 8.76, 9.28, 9.84, 10.43, 11.06],
    },
    {
        tier: '圣境',
        names: ['准圣', '混元大罗金仙（圣人）', '天道境', '大道境', '永恒境'],
        need: [1043421, 1272974, 1553028, 1894694, 3520000],
        stamina: [5800, 5860, 5910, 5960, 6000],
        recovery: [2.057, 2.067, 2.075, 2.083, 2.092],
        cultivateSpeed: [11.72, 12.42, 13.17, 13.96, 14.80],
    },
];

export const REALMS: RealmDef[] = [];
/** 每级在本大境界内的序号（1 起），给「星星」这类小级展示用 */
const REALM_SUB: number[] = [];
/** 每级属于第几个大境界（0 = 炼气） */
const REALM_TIER: number[] = [];
/** 大境界名（按 TIERS 顺序） */
const TIER_TITLES: string[] = [];
for (let ti = 0; ti < TIERS.length; ti += 1) {
    const t = TIERS[ti];
    TIER_TITLES.push(t.tier);
    for (let i = 0; i < t.names.length; i += 1) {
        REALMS.push({
            name: t.names[i],
            need: t.need[i],
            staminaMax: t.stamina[i],
            recovery: t.recovery[i],
            cultivateSpeed: t.cultivateSpeed[i],
        });
        REALM_SUB.push(i + 1);
        REALM_TIER.push(ti);
    }
}

/** 大境界总数（炼气 … 圣境） */
export const REALM_TIER_COUNT = TIERS.length;

/** 新档的初始境界下标（0 = 炼气一层）；存档里存了 realmIndex 时以存档为准 */
export const DEFAULT_REALM_INDEX = 0;

export function realmAt(index: number): RealmDef {
    return REALMS[Math.max(0, Math.min(REALMS.length - 1, index))];
}

/** 该境界在本大境界内的第几小级（1 起） */
export function realmSubIndex(index: number): number {
    const i = Math.max(0, Math.min(REALM_SUB.length - 1, index));
    return REALM_SUB[i];
}

/** 是否跨大境界（如 炼气十层（大圆满） → 筑基初期） */
export function isBigBreak(index: number): boolean {
    if (index >= REALMS.length - 1) return false;
    return REALM_SUB[index + 1] === 1;
}

/** 该境界属于第几个大境界（0 = 炼气，1 = 筑基 …） */
export function realmTierIndex(index: number): number {
    const i = Math.max(0, Math.min(REALM_TIER.length - 1, index));
    return REALM_TIER[i];
}

/** 大境界的读法（带「期」），给「需突破至 X」这类文案用 */
export function realmTierLabel(tier: number): string {
    const t = TIER_TITLES[Math.max(0, Math.min(TIER_TITLES.length - 1, tier))];
    return t === '仙界' || t === '圣境' ? t : `${t}期`;
}

/** 大境界档位 → 徽章图名（bundles/icons 下的文件名，不含目录）；没有图的档位为 null */
const TIER_BADGES: Array<string | null> = [
    '境界徽章-炼气期',
    '境界徽章-筑基期',
    '境界徽章-金丹期',
    '境界徽章-元婴期',
    '境界徽章-化神期',
    '境界徽章-炼虚期',
    '境界徽章-合体期',
    '境界徽章-大乘期',
    '境界徽章-渡劫期',
    null, // 仙界：暂无徽章图
    null, // 圣境：暂无徽章图
];

/** 该境界对应的徽章图名（bundles/icons 下）；没有图返回 null */
export function realmBadgeName(index: number): string | null {
    const i = Math.max(0, Math.min(REALM_TIER.length - 1, index));
    // 渡劫的最后一小级「飞升」单独用「渡劫飞升期」徽章
    if (REALM_TIER[i] === 8 && REALM_SUB[i] === 5) return '境界徽章-渡劫飞升期';
    return TIER_BADGES[REALM_TIER[i]] || null;
}
