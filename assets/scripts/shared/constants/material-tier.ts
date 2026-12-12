/**
 * 材料境界查询（唯一真源）
 *
 * 丹方、活动、商店里写的是材料显示名（青玉萝卜 / 青鳞鲤鱼 / 紫纹灵竹…），
 * 这些材料分别来自三张表：作物（crops.ts）、水产（water-areas.ts）、灵木（forest-areas.ts）。
 * 以前"某材料几境能拿"是各写各的，结果丹方飘到用金丹作物炼筑基丹。
 * 这里统一从三张表派生，任何地方要判材料境界都查这里，不要手抄。
 */
import { CROPS } from './crops';
import { WATER_AREAS } from './water-areas';
import { FOREST_AREAS } from './forest-areas';
import { realmTierIndex, realmTierLabel } from './realms';

/** 表里没登记的材料：调用方应按错误处理（不要当成炼气） */
export const UNKNOWN_TIER = -1;

const TIER_BY_NAME = new Map<string, number>();

for (const c of CROPS) {
    // 作物表用的是 unlockRealmTier，已经是档位
    TIER_BY_NAME.set(c.cropName, c.unlockRealmTier);
}
for (const w of WATER_AREAS) {
    // 水域表用的是 REALMS 下标，换算成档位
    const tier = realmTierIndex(w.unlockRealmIndex);
    if (!TIER_BY_NAME.has(w.dropName)) TIER_BY_NAME.set(w.dropName, tier);
}
for (const f of FOREST_AREAS) {
    const tier = realmTierIndex(f.unlockRealmIndex);
    if (!TIER_BY_NAME.has(f.dropName)) TIER_BY_NAME.set(f.dropName, tier);
}

/** 材料的境界档位：0 = 炼气，1 = 筑基 … 8 = 渡劫；未登记返回 UNKNOWN_TIER */
export function tierOfMaterial(name: string): number {
    const t = TIER_BY_NAME.get(name);
    return t === undefined ? UNKNOWN_TIER : t;
}

/** 材料是否已在表里登记过（自检用） */
export function hasMaterial(name: string): boolean {
    return TIER_BY_NAME.has(name);
}

/** 档位 → 文案（「炼气期」「未登记」），给报错与提示用 */
export function materialTierLabel(tier: number): string {
    if (tier < 0) return '未登记';
    return realmTierLabel(tier);
}
