/**
 * 万兽栏配置（唯一真源）
 *
 * 灵兽定义 + 栏位定义。栏位按大境界解锁（炼气 1 个、筑基 2 个、金丹 3 个），
 * 默认只展示当前大境界已开放的栏位；初始栏位为空闲，由玩家点「放入灵兽」选择。
 * 灵兽等级上限随大境界走：炼气 3 … 化神及以上 10。
 */
import { COLOR_HEX } from './game-colors';
import { cropFeedOfItem } from './crops';

export type BeastQuality = '凡品' | '灵品' | '珍品' | '仙品';
export type BeastRole = '助战' | '产出';

export interface BeastSpecialty {
    /** 特产名称，如 灵兽毛 */
    name: string;
    /** 特产图标（bundles/plants 下的图名；不填就用 name） */
    icon?: string;
    /** 入包物品 id（items.ts 里的灵兽材料） */
    itemId: string;
    /** 每小时产出数量 */
    perHour: number;
}

export interface BeastDef {
    id: string;
    name: string;
    /** bundles/plants 下的图名 */
    icon: string;
    quality: BeastQuality;
    role: BeastRole;
    /** 攻击力（助战伤害 / 次） */
    attack: number;
    /** 灵兽特产（产出型灵兽） */
    specialty?: BeastSpecialty;
    /** 新拥有时的初始等级 / 亲密度 / 饱食度 */
    baseLevel: number;
    baseIntimacy: number;
    baseSatiety: number;
}

export interface BeastSlotDef {
    /** 解锁所需大境界档位：0 炼气、1 筑基 … */
    unlockTier: number;
}

export const BEASTS: BeastDef[] = [
    {
        id: 'xunbao_ling_shu', name: '寻宝小灵鼠', icon: '寻宝小灵鼠',
        quality: '凡品', role: '产出', attack: 5,
        specialty: { name: '灵兽毛', icon: '灵兽毛', itemId: 'lingshou_mao', perHour: 1 },
        baseLevel: 1, baseIntimacy: 0, baseSatiety: 20,
    },
];

export const BEAST_SLOTS: BeastSlotDef[] = [
    { unlockTier: 0 },
    { unlockTier: 1 },
    { unlockTier: 2 },
];

export const BEAST_MAX_LEVEL = 10;

/** 灵兽饱食度消耗周期：每 10 分钟消耗 1 点 */
export const BEAST_SATIETY_DRAIN_MS = 10 * 60 * 1000;
export const BEAST_SATIETY_DRAIN_AMOUNT = 1;

/** 未单独配置喂食效果的水产等物品的兜底：每份增加的饱食度 / 亲密度 */
export const BEAST_FEED_EFFECT = { satiety: 10, intimacy: 5 };

/** 每份食材的喂食效果：灵植读 crops.ts 的 satiety/intimacy，其它走兜底 */
export function feedEffectOfItem(itemId: string): { satiety: number; intimacy: number } {
    const crop = cropFeedOfItem(itemId);
    if (crop) return crop;
    return { satiety: BEAST_FEED_EFFECT.satiety, intimacy: BEAST_FEED_EFFECT.intimacy };
}

export const QUALITY_COLOR_KEY: Record<BeastQuality, keyof typeof COLOR_HEX> = {
    凡品: 'beastCommon',
    灵品: 'beastSpirit',
    珍品: 'beastRare',
    仙品: 'beastImmortal',
};

/** 当前大境界（tier：0 炼气、1 筑基 …）灵兽能升到的最高等级 */
export function beastCapOfTier(tier: number): number {
    return Math.min(BEAST_MAX_LEVEL, 3 + Math.max(0, tier) * 2);
}

export function beastById(id: string): BeastDef | null {
    return BEASTS.find((b) => b.id === id) || null;
}
