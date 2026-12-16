/**
 * 数值微调台
 *
 * 想验证数值逻辑是否合理时，优先改这里：改完在编辑器重新编译 / 重载即可生效，
 * 不需要去翻突破页或玩家逻辑。当前接入的是「每次突破所需材料」，
 * 后面要调丹方、境界时，也按同样方式在本文件里加表（如 PILL_TUNING / REALM_TUNING）。
 *
 * 注意：BREAK_COSTS 的 key 是「突破前的当前境界下标」（player.realmIndex，0 = 炼气一层），
 * 不是突破后的下标。表里没有的下标会按旧规则兜底（见 breakCostAt）。
 */
import { GAME_CONFIG } from './game-config';
import { isBigBreak, realmTierIndex } from './realms';
import { breakPillFor } from './breakthrough-pills';

/** 每次突破额外赠送的「当前大境界作物种子」数量（每种作物各送这么多颗） */
export const BREAK_SEED_REWARD = 3;

export interface BreakCostTune {
    /** 青木 */
    wood: number;
    /** 木材物品 id（items.ts）：'wood' = 顶栏青木，其余进材料背包；影响消耗与显示 */
    woodItem?: string;
    /** 灵石 */
    stone: number;
    /** 需要的破境丹 id（breakthrough-pills.ts 里的 id）；不填 = 不需要 */
    pill?: string;
}

/**
 * 当前境界 → 突破到下一境界的消耗（共 54 条；永恒境 54 已到顶，不需要突破）
 * 每行右侧注明「当前境界 → 下一境界」，想单独调某一级直接改对应数字即可。
 * woodItem 按青木林同境界可砍的树取：炼气青木 → 筑基铁木 → 金丹沉水香木 → 元婴紫纹灵竹
 * → 化神/炼虚/合体雷击木 → 大乘/渡劫/仙界/圣境月华木。
 */
export const BREAK_COSTS: Record<number, BreakCostTune> = {
    // ---------------- 炼气期（0~9）· 青木 ----------------
    0: { wood: 10, woodItem: 'wood', stone: 10 },   // 炼气一层 → 炼气二层
    1: { wood: 20, woodItem: 'wood', stone: 20 },   // 炼气二层 → 炼气三层
    2: { wood: 30, woodItem: 'wood', stone: 30 },   // 炼气三层 → 炼气四层
    3: { wood: 40, woodItem: 'wood', stone: 40 },   // 炼气四层 → 炼气五层
    4: { wood: 50, woodItem: 'wood', stone: 50 },   // 炼气五层 → 炼气六层
    5: { wood: 60, woodItem: 'wood', stone: 60 },   // 炼气六层 → 炼气七层
    6: { wood: 70, woodItem: 'wood', stone: 70 },   // 炼气七层 → 炼气八层
    7: { wood: 80, woodItem: 'wood', stone: 80 },   // 炼气八层 → 炼气九层
    8: { wood: 90, woodItem: 'wood', stone: 90 },   // 炼气九层 → 炼气十层
    9: { wood: 100, woodItem: 'wood', stone: 100, pill: 'zhuji_dan' },   // 炼气十层 → 筑基初期（筑基丹）

    // ---------------- 筑基期（10~13）· 铁木 ----------------
    10: { wood: 200, woodItem: 'tiemu', stone: 200 },  // 筑基初期 → 筑基中期
    11: { wood: 235, woodItem: 'tiemu', stone: 235 },  // 筑基中期 → 筑基后期
    12: { wood: 265, woodItem: 'tiemu', stone: 265 },  // 筑基后期 → 筑基巅峰
    13: { wood: 300, woodItem: 'tiemu', stone: 300, pill: 'jiejin_dan' },   // 筑基巅峰 → 金丹初期（结金丹）

    // ---------------- 金丹期（14~17）· 沉水香木 ----------------
    14: { wood: 300, woodItem: 'chenshuixiangmu', stone: 30 },  // 金丹初期 → 金丹中期
    15: { wood: 335, woodItem: 'chenshuixiangmu', stone: 30 },  // 金丹中期 → 金丹后期
    16: { wood: 365, woodItem: 'chenshuixiangmu', stone: 30 },  // 金丹后期 → 金丹巅峰
    17: { wood: 400, woodItem: 'chenshuixiangmu', stone: 60, pill: 'huaying_dan' },   // 金丹巅峰 → 元婴初期（化婴丹）

    // ---------------- 元婴期（18~21）· 紫纹灵竹 ----------------
    18: { wood: 400, woodItem: 'ziwenlingzhu', stone: 30 },  // 元婴初期 → 元婴中期
    19: { wood: 435, woodItem: 'ziwenlingzhu', stone: 30 },  // 元婴中期 → 元婴后期
    20: { wood: 465, woodItem: 'ziwenlingzhu', stone: 30 },  // 元婴后期 → 元婴巅峰
    21: { wood: 500, woodItem: 'ziwenlingzhu', stone: 60, pill: 'huashen_dan' },   // 元婴巅峰 → 化神初期（化神丹）

    // ---------------- 化神期（22~25）· 雷击木 ----------------
    22: { wood: 500, woodItem: 'leijimu', stone: 30 },  // 化神初期 → 化神中期
    23: { wood: 535, woodItem: 'leijimu', stone: 30 },  // 化神中期 → 化神后期
    24: { wood: 565, woodItem: 'leijimu', stone: 30 },  // 化神后期 → 化神巅峰
    25: { wood: 600, woodItem: 'leijimu', stone: 60, pill: 'lianxu_dan' },   // 化神巅峰 → 炼虚初期（炼虚丹）

    // ---------------- 炼虚期（26~29）· 雷击木（沿用化神已解锁） ----------------
    26: { wood: 600, woodItem: 'leijimu', stone: 30 },  // 炼虚初期 → 炼虚中期
    27: { wood: 635, woodItem: 'leijimu', stone: 30 },  // 炼虚中期 → 炼虚后期
    28: { wood: 665, woodItem: 'leijimu', stone: 30 },  // 炼虚后期 → 炼虚巅峰
    29: { wood: 700, woodItem: 'leijimu', stone: 60, pill: 'heti_dan' },   // 炼虚巅峰 → 合体初期（合体丹）

    // ---------------- 合体期（30~33）· 雷击木（沿用化神已解锁） ----------------
    30: { wood: 700, woodItem: 'leijimu', stone: 30 },  // 合体初期 → 合体中期
    31: { wood: 735, woodItem: 'leijimu', stone: 30 },  // 合体中期 → 合体后期
    32: { wood: 765, woodItem: 'leijimu', stone: 30 },  // 合体后期 → 合体巅峰
    33: { wood: 800, woodItem: 'leijimu', stone: 60, pill: 'dacheng_dan' },   // 合体巅峰 → 大乘初期（大乘丹）

    // ---------------- 大乘期（34~37）· 月华木 ----------------
    34: { wood: 800, woodItem: 'yuehuamu', stone: 30 },  // 大乘初期 → 大乘中期
    35: { wood: 835, woodItem: 'yuehuamu', stone: 30 },  // 大乘中期 → 大乘后期
    36: { wood: 865, woodItem: 'yuehuamu', stone: 30 },  // 大乘后期 → 大乘巅峰
    37: { wood: 900, woodItem: 'yuehuamu', stone: 60 }, // 大乘巅峰 → 渡劫初期（渡劫丹暂无配方，不卡丹）

    // ---------------- 渡劫期（38~42）· 月华木（沿用大乘已解锁） ----------------
    38: { wood: 900, woodItem: 'yuehuamu', stone: 30 },  // 渡劫初期 → 渡劫中期
    39: { wood: 935, woodItem: 'yuehuamu', stone: 30 },  // 渡劫中期 → 渡劫后期
    40: { wood: 965, woodItem: 'yuehuamu', stone: 30 },  // 渡劫后期 → 渡劫巅峰
    41: { wood: 985, woodItem: 'yuehuamu', stone: 30 },  // 渡劫巅峰 → 飞升
    42: { wood: 1000, woodItem: 'yuehuamu', stone: 60 }, // 飞升 → 仙界地仙

    // ---------------- 仙界（43~49）· 月华木（沿用大乘已解锁） ----------------
    43: { wood: 1000, woodItem: 'yuehuamu', stone: 30 },  // 地仙 → 天仙
    44: { wood: 1100, woodItem: 'yuehuamu', stone: 30 },  // 天仙 → 金仙
    45: { wood: 1200, woodItem: 'yuehuamu', stone: 30 },  // 金仙 → 大罗金仙
    46: { wood: 1300, woodItem: 'yuehuamu', stone: 30 },  // 大罗金仙 → 仙王
    47: { wood: 1400, woodItem: 'yuehuamu', stone: 30 },  // 仙王 → 仙尊
    48: { wood: 1500, woodItem: 'yuehuamu', stone: 30 },  // 仙尊 → 仙帝
    49: { wood: 1600, woodItem: 'yuehuamu', stone: 60 }, // 仙帝 → 准圣

    // ---------------- 圣境（50~53）· 月华木（沿用大乘已解锁） ----------------
    50: { wood: 2000, woodItem: 'yuehuamu', stone: 30 },  // 准圣 → 混元大罗金仙（圣人）
    51: { wood: 2200, woodItem: 'yuehuamu', stone: 30 },  // 混元大罗金仙（圣人） → 天道境
    52: { wood: 2400, woodItem: 'yuehuamu', stone: 30 },  // 天道境 → 大道境
    53: { wood: 4000, woodItem: 'yuehuamu', stone: 30 },  // 大道境 → 永恒境
};

/**
 * 取某个境界突破到下一境界的材料。
 * 调参表里没写这一级时，按旧规则（小/大境界 + 对应破境丹）兜底。
 */
export function breakCostAt(realmIndex: number): BreakCostTune {
    const row = BREAK_COSTS[realmIndex];
    if (row) return row;

    if (isBigBreak(realmIndex)) {
        const pill = breakPillFor(realmTierIndex(realmIndex + 1));
        return {
            wood: GAME_CONFIG.breakWoodBig,
            woodItem: 'wood',
            stone: GAME_CONFIG.breakStoneBig,
            ...(pill ? { pill: pill.id } : {}),
        };
    }
    return { wood: GAME_CONFIG.breakWoodSmall, woodItem: 'wood', stone: GAME_CONFIG.breakStoneSmall };
}
