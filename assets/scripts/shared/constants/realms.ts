/**
 * 境界表：名字、突破所需修为、灵力上限
 *
 * 55 级，按大境界分组配置：同组内 shared 一套曲线，组与组之间跳一档。
 * 「大境界突破」= 下一级的组内序号回到 1（如 炼气十层（大圆满）→ 筑基初期）。
 */
export interface RealmDef {
    name: string;
    need: number;
    staminaMax: number;
}

interface RealmTier {
    /** 大境界名，仅用于分组阅读，不参与逻辑 */
    tier: string;
    names: string[];
    need: number[];
    stamina: number[];
}

const TIERS: RealmTier[] = [
    {
        tier: '炼气',
        names: ['炼气一层', '炼气二层', '炼气三层', '炼气四层', '炼气五层',
            '炼气六层', '炼气七层', '炼气八层', '炼气九层', '炼气十层'],
        need: [60, 100, 150, 220, 300, 400, 520, 660, 820, 1000],
        stamina: [100, 105, 110, 115, 120, 125, 130, 135, 140, 145],
    },
    {
        tier: '筑基',
        names: ['筑基初期', '筑基中期', '筑基后期', '筑基巅峰'],
        need: [1200, 1500, 1900, 2400],
        stamina: [180, 190, 200, 210],
    },
    {
        tier: '金丹',
        names: ['金丹初期', '金丹中期', '金丹后期', '金丹巅峰'],
        need: [3000, 3800, 4800, 6000],
        stamina: [240, 255, 270, 285],
    },
    {
        tier: '元婴',
        names: ['元婴初期', '元婴中期', '元婴后期', '元婴巅峰'],
        need: [7500, 9500, 12000, 15000],
        stamina: [320, 340, 360, 380],
    },
    {
        tier: '化神',
        names: ['化神初期', '化神中期', '化神后期', '化神巅峰'],
        need: [19000, 24000, 30000, 38000],
        stamina: [420, 445, 470, 495],
    },
    {
        tier: '炼虚',
        names: ['炼虚初期', '炼虚中期', '炼虚后期', '炼虚巅峰'],
        need: [48000, 60000, 75000, 95000],
        stamina: [550, 580, 610, 640],
    },
    {
        tier: '合体',
        names: ['合体初期', '合体中期', '合体后期', '合体巅峰'],
        need: [120000, 150000, 190000, 240000],
        stamina: [700, 740, 780, 820],
    },
    {
        tier: '大乘',
        names: ['大乘初期', '大乘中期', '大乘后期', '大乘巅峰'],
        need: [300000, 380000, 480000, 600000],
        stamina: [900, 950, 1000, 1050],
    },
    {
        tier: '渡劫',
        names: ['渡劫初期', '渡劫中期', '渡劫后期', '渡劫巅峰', '飞升'],
        need: [750000, 950000, 1200000, 1500000, 1900000],
        stamina: [1100, 1160, 1220, 1280, 1340],
    },
    {
        tier: '仙界',
        names: ['地仙', '天仙', '金仙', '大罗金仙', '仙王', '仙尊', '仙帝'],
        need: [2400000, 3000000, 3800000, 4800000, 6000000, 7500000, 9500000],
        stamina: [1500, 1600, 1700, 1800, 1900, 2000, 2100],
    },
    {
        tier: '圣境',
        names: ['准圣', '混元大罗金仙（圣人）', '天道境', '大道境', '永恒境'],
        need: [12000000, 15000000, 19000000, 24000000, 30000000],
        stamina: [2300, 2500, 2700, 2900, 3100],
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
        REALMS.push({ name: t.names[i], need: t.need[i], staminaMax: t.stamina[i] });
        REALM_SUB.push(i + 1);
        REALM_TIER.push(ti);
    }
}

/** 大境界总数（炼气 … 圣境） */
export const REALM_TIER_COUNT = TIERS.length;

export const DEFAULT_REALM_INDEX = 2;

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
