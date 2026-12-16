/**
 * 青木林区域配置（按《设计文档/砍伐.md》第二节的九棵树逐行配置）
 *
 * 每一行 = 一棵树：按境界解锁，砍伐持续产出基础掉落，每次产出有 critRate 概率掉稀有物。
 * 产出按墙钟时间累计，所以离线期间照常增长，上限只是「本轮最多砍这么多」。
 *
 * 同名的 name（区域）会出现多次，靠 treeName 区分；unlockRealmIndex 取该树所属大境界的
 * 第一小级（炼气 0 / 筑基 10 / 金丹 14 / 元婴 18 / 化神 22 / 大乘 34）。
 */
export interface ForestAreaDef {
    id: string;
    /** 区域名（文档写法，如「青木林-幽谷」） */
    name: string;
    /** 所属大境界（显示用，如「筑基期」） */
    realmName: string;
    /** 树木名（如「铁木树」） */
    treeName: string;
    /** 树木图（bundles/plants/ 下的文件名，不含扩展名） */
    treeArt: string;
    /** 解锁所需境界下标（REALMS 的下标，0 = 炼气一层） */
    unlockRealmIndex: number;
    /** 每产出 1 份所需秒数 */
    secondsPerItem: number;
    /** 每产出一份木材消耗的灵力（按份扣，不是开始时扣） */
    startStamina: number;
    /** 本轮上限基数 */
    capBase: number;
    /** 每提升一个境界，上限增加多少 */
    capPerRealm: number;
    /** 基础掉落：显示名 */
    dropName: string;
    /** 基础掉落：物品 id（'wood' 走玩家青木，其它走 items 背包） */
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
        id: 'outer', name: '青木林-外围', realmName: '炼气期', treeName: '青木树',
        treeArt: '青木林-外围-青木树', unlockRealmIndex: 0,
        secondsPerItem: 10, startStamina: 1, capBase: 30, capPerRealm: 10,
        // 青木就是顶栏那个货币，走 wood 字段
        dropName: '青木', dropItemId: 'wood',
        rareName: '青木芯', rareItemId: 'lingmuxin', critRate: 0.007,
    },
    {
        id: 'yougu_tiemu', name: '青木林-幽谷', realmName: '筑基期', treeName: '铁木树',
        treeArt: '筑基期区域-青木林-幽谷-铁木树', unlockRealmIndex: 10,
        secondsPerItem: 10, startStamina: 3, capBase: 30, capPerRealm: 10,
        dropName: '铁木', dropItemId: 'tiemu',
        rareName: '风铃果', rareItemId: 'fenglingguo', critRate: 0.006,
    },
    {
        id: 'yougu_chenshui', name: '青木林-幽谷', realmName: '金丹期', treeName: '沉水香樟',
        treeArt: '金丹期区域-青木林-幽谷-沉水香樟', unlockRealmIndex: 14,
        secondsPerItem: 10, startStamina: 5, capBase: 30, capPerRealm: 10,
        dropName: '沉水香木', dropItemId: 'chenshuixiangmu',
        rareName: '凝神树脂', rareItemId: 'ningshensuzhi', critRate: 0.006,
    },
    {
        id: 'yougu_shuangye', name: '青木林-幽谷', realmName: '金丹期', treeName: '霜叶红枫',
        treeArt: '元婴期区域-青木林-幽谷-霜叶红枫', unlockRealmIndex: 14,
        secondsPerItem: 10, startStamina: 5, capBase: 30, capPerRealm: 10,
        dropName: '霜叶木', dropItemId: 'shuangyemu',
        rareName: '枫灵露', rareItemId: 'fenglinglu', critRate: 0.005,
    },
    {
        id: 'shenchu_ziwen', name: '青木林-深处', realmName: '元婴期', treeName: '紫纹灵竹',
        treeArt: '化神期区域-青木林-深处-紫纹灵竹', unlockRealmIndex: 18,
        secondsPerItem: 10, startStamina: 8, capBase: 30, capPerRealm: 10,
        dropName: '紫纹灵竹', dropItemId: 'ziwenlingzhu',
        rareName: '竹心露', rareItemId: 'zhuxinlu', critRate: 0.005,
    },
    {
        id: 'shenchu_heitan', name: '青木林-深处', realmName: '元婴期', treeName: '鬼面黑檀',
        treeArt: '炼虚期区域-青木林-深处-鬼面黑檀', unlockRealmIndex: 18,
        secondsPerItem: 10, startStamina: 8, capBase: 30, capPerRealm: 10,
        dropName: '黑檀木', dropItemId: 'heitanmu',
        rareName: '鬼面瘤', rareItemId: 'guimianliu', critRate: 0.004,
    },
    {
        id: 'jiaotu_leiji', name: '青木林-焦土崖', realmName: '化神期', treeName: '雷击鬼木',
        treeArt: '合体期区域-青木林-焦土崖-雷击鬼木', unlockRealmIndex: 22,
        secondsPerItem: 10, startStamina: 12, capBase: 30, capPerRealm: 10,
        dropName: '雷击木', dropItemId: 'leijimu',
        rareName: '天雷子', rareItemId: 'tianleizi', critRate: 0.003,
    },
    {
        id: 'jiaotu_liuli', name: '青木林-焦土崖', realmName: '化神期', treeName: '琉璃金枝',
        treeArt: '大乘期区域-青木林-焦土崖-琉璃金枝', unlockRealmIndex: 22,
        secondsPerItem: 10, startStamina: 12, capBase: 30, capPerRealm: 10,
        dropName: '琉璃木', dropItemId: 'liulimu',
        rareName: '金枝玉露', rareItemId: 'jinzhiyulu', critRate: 0.002,
    },
    {
        // 文档写「大乘/飞升期」，取大乘初期（下标 34）
        id: 'yueying_yuehua', name: '青木林-月影古林', realmName: '大乘期', treeName: '月华古树',
        treeArt: '渡劫区域-青木林-月影古林-月华古树', unlockRealmIndex: 34,
        secondsPerItem: 10, startStamina: 20, capBase: 30, capPerRealm: 10,
        dropName: '月华木', dropItemId: 'yuehuamu',
        rareName: '太阴神枝', rareItemId: 'taiyinshenmu', critRate: 0.001,
    },
];
