/**
 * 青木林区域配置
 *
 * 每个区域是一行：按境界解锁，砍伐持续产出基础掉落，每次产出有 critRate 概率掉稀有物。
 * 产出按墙钟时间累计，所以离线期间照常增长，上限只是「本轮最多砍这么多」。
 */
export interface ForestAreaDef {
    id: string;
    /** 行标题 */
    name: string;
    /** 解锁所需境界下标（REALMS 的下标，0 = 炼气一层） */
    unlockRealmIndex: number;
    /** 每产出 1 份所需秒数 */
    secondsPerItem: number;
    /** 本轮上限基数 */
    capBase: number;
    /** 每提升一个境界，上限增加多少 */
    capPerRealm: number;
    /** 基础掉落：显示名 */
    dropName: string;
    /** 基础掉落：物品 id（'wood' 走玩家灵木，其它走 items 背包） */
    dropItemId: string;
    /** 稀有掉落：显示名 */
    rareName: string;
    /** 稀有掉落：物品 id */
    rareItemId: string;
    /** 暴击率：每产出一份，按这个概率额外掉一个稀有物 */
    critRate: number;
}

export const FOREST_AREAS: ForestAreaDef[] = [
    {
        id: 'outer', name: '青木林·外围', unlockRealmIndex: 0,
        secondsPerItem: 10, capBase: 30, capPerRealm: 10,
        dropName: '灵木', dropItemId: 'wood',
        rareName: '灵木芯', rareItemId: 'lingmuxin', critRate: 0.05,
    },
    {
        id: 'yougu', name: '听风林·幽谷', unlockRealmIndex: 10,
        secondsPerItem: 10, capBase: 30, capPerRealm: 10,
        dropName: '铁木', dropItemId: 'tiemu',
        rareName: '风铃果', rareItemId: 'fenglingguo', critRate: 0.05,
    },
    {
        id: 'shenchu', name: '青木林·深处', unlockRealmIndex: 20,
        secondsPerItem: 10, capBase: 30, capPerRealm: 10,
        dropName: '紫纹灵竹', dropItemId: 'ziwenzhu',
        rareName: '竹心露', rareItemId: 'zhuxinlu', critRate: 0.05,
    },
    {
        id: 'jiaotu', name: '焦土崖', unlockRealmIndex: 30,
        secondsPerItem: 10, capBase: 30, capPerRealm: 10,
        dropName: '雷击木', dropItemId: 'leijimu',
        rareName: '天雷子', rareItemId: 'tianleizi', critRate: 0.05,
    },
    {
        // 月影古林的基础掉落没给，先按同系木材「月影木」占位
        id: 'yueying', name: '月影古林', unlockRealmIndex: 40,
        secondsPerItem: 10, capBase: 30, capPerRealm: 10,
        dropName: '月华木', dropItemId: 'yuehuamu',
        rareName: '太阴神木枝', rareItemId: 'taiyinshenmu', critRate: 0.05,
    },
];
