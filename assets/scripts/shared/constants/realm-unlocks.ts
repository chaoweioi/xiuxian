/**
 * 按大境界查「这一档解锁了什么」
 *
 * 突破结算面板第 5 行用它展示：种植 / 砍伐的树 / 钓的鱼 / 丹方。
 * 以后加灵脉矿洞、万兽栏等内容时，在这里继续追加分组即可，面板不用改。
 * 当前口径：只列「该大境界新开放的一档」，不是累计全部（累计全量在面板里放不下）。
 */
import { CROPS } from './crops';
import { FOREST_AREAS } from './forest-areas';
import { WATER_AREAS } from './water-areas';
import { RECIPES } from './recipes';
import { itemByName, itemById } from './items';
import { realmTierIndex } from './realms';
import { COLOR_HEX } from './game-colors';

export interface RealmUnlockEntry {
    name: string;
    /** bundles/plants 下的图名（作物 / 树 / 鱼） */
    plantArt?: string;
    /** bundles/icons 下的图名（破境丹等） */
    bundleIcon?: string;
    /** 没有图时的占位色（取自全局色表） */
    colorKey?: keyof typeof COLOR_HEX;
}

export interface RealmUnlockGroup {
    key: string;
    label: string;
    entries: RealmUnlockEntry[];
}

/** 取某个大境界档位新开放的内容分组（没有内容的分类不返回） */
export function realmUnlockGroups(tier: number): RealmUnlockGroup[] {
    const groups: RealmUnlockGroup[] = [];

    // 种植：作物表按 unlockRealmTier 的档位
    groups.push({
        key: 'plant',
        label: '种植',
        entries: CROPS
            .filter((c) => c.unlockRealmTier === tier)
            .map((c) => ({ name: c.cropName, plantArt: itemByName(c.cropName)?.plant || '' })),
    });

    // 砍伐：青木林的树，按解锁境界换算成档位
    groups.push({
        key: 'tree',
        label: '砍伐',
        entries: FOREST_AREAS
            .filter((a) => realmTierIndex(a.unlockRealmIndex) === tier)
            .map((a) => ({ name: a.treeName, plantArt: a.treeArt })),
    });

    // 钓鱼：碧水潭的鱼，口径同上
    groups.push({
        key: 'fish',
        label: '钓鱼',
        entries: WATER_AREAS
            .filter((a) => realmTierIndex(a.unlockRealmIndex) === tier)
            .map((a) => ({ name: a.fishName, plantArt: a.fishArt })),
    });

    // 丹方：按丹方的 tier 归到对应大境界；破境丹有 bundleIcon，其余用物品占位色
    groups.push({
        key: 'recipe',
        label: '丹方',
        entries: RECIPES
            .filter((r) => r.tier === tier)
            .map((r) => {
                const item = itemById(r.output.id);
                return {
                    name: r.name,
                    bundleIcon: item?.bundleIcon || r.icon || '',
                    colorKey: item?.colorKey || r.colorKey,
                };
            }),
    });

    return groups.filter((g) => g.entries.length > 0);
}
