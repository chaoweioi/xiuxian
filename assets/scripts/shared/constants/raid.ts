/**
 * 讨伐玩法配置（唯一数值真源）
 *
 * 妖兽按大境界档位解锁；普通/精英共用一套目标，精英血量、灵力消耗与奖励翻倍，
 * 每日有次数上限且必掉额外妖丹。高出一个大境界后可扫荡低档目标。
 */
import { COLOR_HEX } from './game-colors';

export type RaidQuality = '凡兽' | '灵兽' | '妖兽' | '凶兽' | '妖将' | '妖王' | '大妖' | '魔将' | '魔君' | '魔尊' | '古兽';

export interface RaidRewardRange {
    min: number;
    max: number;
}

export interface RaidReward {
    /** 妖丹 */
    demonCore: number;
    /** 灵兽毛 */
    fur: number;
    /** 兽魂 */
    soul: number;
    /** 灵石 */
    stone: number;
}

export interface RaidTargetDef {
    /** 妖兽 id（存档 raidCleared 与界面逻辑的键） */
    id: string;
    /** 妖兽显示名 */
    name: string;
    /** bundles/plants 下的讨伐对象图名（不含扩展名） */
    art: string;
    /** 品阶（决定图标占位色与卡片标签） */
    quality: RaidQuality;
    /** 解锁的大境界档位（0 = 炼气） */
    tier: number;
    /** 普通讨伐血量（精英按 RAID_ELITE_HP_MULT 翻倍） */
    baseHp: number;
    /** 妖兽攻击（只用于反击飘字演出） */
    attack: number;
    /** 普通讨伐单次灵力消耗 */
    stamina: number;
    /** 奖励区间（min~max；精英按 RAID_ELITE_REWARD_MULT 翻倍并保底妖丹） */
    rewards: Record<keyof RaidReward, RaidRewardRange>;
}

export const RAID_TARGETS: RaidTargetDef[] = [
    {
        id: 'tougu_shujing', name: '偷谷树精', art: '炼气期讨伐对象-偷谷树精', quality: '凡兽', tier: 0,
        baseHp: 120, attack: 6, stamina: 4,
        rewards: { demonCore: { min: 1, max: 1 }, fur: { min: 1, max: 2 }, soul: { min: 1, max: 1 }, stone: { min: 5, max: 10 } },
    },
    {
        id: 'yeling_lang', name: '夜岭妖狼', art: '筑基期讨伐对象-夜岭妖狼', quality: '灵兽', tier: 1,
        baseHp: 300, attack: 12, stamina: 6,
        rewards: { demonCore: { min: 1, max: 2 }, fur: { min: 1, max: 2 }, soul: { min: 1, max: 2 }, stone: { min: 8, max: 14 } },
    },
    {
        id: 'heifeng_hu', name: '黑风妖狐', art: '金丹期讨伐对象-黑风妖狐', quality: '妖兽', tier: 2,
        baseHp: 600, attack: 26, stamina: 8,
        rewards: { demonCore: { min: 1, max: 2 }, fur: { min: 2, max: 3 }, soul: { min: 1, max: 2 }, stone: { min: 12, max: 20 } },
    },
    {
        id: 'chisha_xie', name: '赤沙妖蝎', art: '金丹期讨伐对象-赤沙妖蝎', quality: '妖兽', tier: 2,
        baseHp: 760, attack: 32, stamina: 9,
        rewards: { demonCore: { min: 1, max: 3 }, fur: { min: 2, max: 3 }, soul: { min: 1, max: 2 }, stone: { min: 14, max: 22 } },
    },
    {
        id: 'rongyan_zhu', name: '熔岩蛮猪', art: '元婴期讨伐对象-熔岩蛮猪', quality: '凶兽', tier: 3,
        baseHp: 1050, attack: 48, stamina: 10,
        rewards: { demonCore: { min: 2, max: 3 }, fur: { min: 2, max: 3 }, soul: { min: 2, max: 3 }, stone: { min: 18, max: 28 } },
    },
    {
        id: 'youming_jiao', name: '幽冥鬼蛟', art: '元婴期讨伐对象-幽冥鬼蛟', quality: '凶兽', tier: 3,
        baseHp: 1280, attack: 56, stamina: 11,
        rewards: { demonCore: { min: 2, max: 3 }, fur: { min: 2, max: 4 }, soul: { min: 2, max: 3 }, stone: { min: 20, max: 32 } },
    },
    {
        id: 'xuanbing_yuan', name: '玄冰魔猿', art: '化神期讨伐对象-玄冰魔猿', quality: '妖将', tier: 4,
        baseHp: 1700, attack: 80, stamina: 12,
        rewards: { demonCore: { min: 2, max: 3 }, fur: { min: 2, max: 4 }, soul: { min: 2, max: 3 }, stone: { min: 25, max: 40 } },
    },
    {
        id: 'shitian_peng', name: '噬天妖鹏', art: '炼虚期讨伐对象-噬天妖鹏', quality: '妖王', tier: 5,
        baseHp: 2600, attack: 120, stamina: 15,
        rewards: { demonCore: { min: 2, max: 4 }, fur: { min: 3, max: 4 }, soul: { min: 2, max: 4 }, stone: { min: 35, max: 55 } },
    },
    {
        id: 'wandu_zhumu', name: '万毒蛛母', art: '合体期讨伐对象-万毒蛛母', quality: '大妖', tier: 6,
        baseHp: 3800, attack: 175, stamina: 18,
        rewards: { demonCore: { min: 3, max: 4 }, fur: { min: 3, max: 5 }, soul: { min: 3, max: 4 }, stone: { min: 50, max: 75 } },
    },
    {
        id: 'leiyu_long', name: '雷狱妖龙', art: '大乘期讨伐对象-雷狱妖龙', quality: '魔君', tier: 7,
        baseHp: 5300, attack: 245, stamina: 22,
        rewards: { demonCore: { min: 3, max: 5 }, fur: { min: 3, max: 5 }, soul: { min: 3, max: 5 }, stone: { min: 70, max: 100 } },
    },
    {
        id: 'hundun_gu', name: '混沌古兽', art: '仙界讨伐对象-混沌古兽', quality: '古兽', tier: 9,
        baseHp: 9500, attack: 440, stamina: 30,
        rewards: { demonCore: { min: 5, max: 7 }, fur: { min: 4, max: 7 }, soul: { min: 5, max: 7 }, stone: { min: 130, max: 180 } },
    },
];

/** 精英讨伐：血量倍率 / 灵力消耗倍率 / 奖励倍率 / 额外保底妖丹 / 每日次数 */
export const RAID_ELITE_HP_MULT = 2;
export const RAID_ELITE_STAMINA_MULT = 2;
export const RAID_ELITE_REWARD_MULT = 2;
export const RAID_ELITE_GUARANTEED_DEMON = 1;
export const RAID_ELITE_DAILY_LIMIT = 3;

/** 扫荡灵力倍率（按普通档灵力 × 该倍率） */
export const RAID_SWEEP_STAMINA_MULT = 1;

/** 战斗时长范围（秒） */
export const RAID_FIGHT_MIN_SEC = 5;
export const RAID_FIGHT_MAX_SEC = 15;

/** 玩家基础攻击（按大境界档位逐级递增） */
export const PLAYER_ATTACK_BY_TIER = [12, 28, 55, 95, 150, 225, 320, 440, 580, 760, 980];

export function raidPlayerAttack(tier: number): number {
    const i = Math.max(0, Math.min(PLAYER_ATTACK_BY_TIER.length - 1, tier));
    return PLAYER_ATTACK_BY_TIER[i];
}

export function raidBeastAttack(attacks: number[]): number {
    let total = 0;
    for (const a of attacks) total += Math.max(0, a);
    return total;
}

export function raidTargetById(id: string): RaidTargetDef | null {
    return RAID_TARGETS.find((t) => t.id === id) || null;
}

/** 高出一个大境界即可扫荡该档妖兽 */
export function raidSweepAvailable(playerTier: number, targetTier: number): boolean {
    return playerTier >= targetTier + 1;
}

export const RAID_QUALITY_COLOR_KEY: Record<RaidQuality, keyof typeof COLOR_HEX> = {
    凡兽: 'beastCommon',
    灵兽: 'beastSpirit',
    妖兽: 'beastRare',
    凶兽: 'beastImmortal',
    妖将: 'chopStop',
    妖王: 'breakGold',
    大妖: 'warn',
    魔将: 'demonCore',
    魔君: 'inkCyan',
    魔尊: 'navActive',
    古兽: 'wood',
};

export function raidEliteHp(target: RaidTargetDef): number {
    return Math.round(target.baseHp * RAID_ELITE_HP_MULT);
}

export function raidStaminaCost(target: RaidTargetDef, elite: boolean): number {
    return Math.round(target.stamina * (elite ? RAID_ELITE_STAMINA_MULT : 1));
}

export function raidSweepStaminaCost(target: RaidTargetDef): number {
    return Math.round(target.stamina * RAID_SWEEP_STAMINA_MULT);
}
