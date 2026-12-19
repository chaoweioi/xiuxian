/**
 * 碧水潭水域配置（按《设计文档/碧水潭.md》第二节的九种水产逐行配置）
 *
 * 一行 = 一种水产：按境界解锁，抛竿后按固定节奏自动上鱼，每次上鱼有 critRate 概率掉稀有物。
 * 计时口径与青木林一致（按墙钟时间累计，离线也照常增长）。
 */
export interface WaterAreaDef {
    id: string;
    /** 水域名（文档写法，如「碧水潭·深湾」） */
    name: string;
    /** 所属大境界（显示用，如「金丹期」） */
    realmName: string;
    /** 目标物 / 鱼种（如「碧水玉蟹」） */
    fishName: string;
    /** 水产图（bundles/plants/ 下的文件名，不含扩展名） */
    fishArt: string;
    /** 解锁所需境界下标（REALMS 的下标，0 = 炼气一层） */
    unlockRealmIndex: number;
    /** 每上一条所需秒数 */
    secondsPerItem: number;
    /** 每钓上一条鱼消耗的灵力（按条扣，不是抛竿时扣） */
    startStamina: number;
    /** 本轮上限基数 */
    capBase: number;
    /** 每提升一个境界，上限增加多少 */
    capPerRealm: number;
    /** 基础产出：显示名 */
    dropName: string;
    /** 基础产出：物品 id（走 items 背包） */
    dropItemId: string;
    /** 稀有掉落：显示名 */
    rareName: string;
    /** 稀有掉落：物品 id */
    rareItemId: string;
    /** 暴击率：每上一条，按这个概率额外掉一个稀有物 */
    critRate: number;
    /** 上鱼几率（0~1）：每次抛竿按这个概率决定是否上鱼，未上鱼也扣灵力 */
    catchRate: number;
}

export const WATER_AREAS: WaterAreaDef[] = [
    {
        id: 'qiantan', name: '碧水潭·浅滩', realmName: '炼气期', fishName: '灵须小鲫', fishArt: '炼气期区域-碧水潭-浅滩-灵须小鲫',
        unlockRealmIndex: 0,
        secondsPerItem: 20, startStamina: 2, capBase: 30, capPerRealm: 10,
        dropName: '灵须小鲫', dropItemId: 'lingxu_xiaoji',
        rareName: '水灵珠', rareItemId: 'shuilingzhu', critRate: 0.007, catchRate: 0.8,
    },
    {
        id: 'shenwan_qinglin', name: '碧水潭·深湾', realmName: '筑基期', fishName: '青鳞鲤鱼', fishArt: '筑基期区域-碧水潭-深湾-青鳞鲤鱼',
        unlockRealmIndex: 10,
        secondsPerItem: 30, startStamina: 3, capBase: 30, capPerRealm: 10,
        dropName: '青鳞鲤鱼', dropItemId: 'qinglin_youli',
        rareName: '鲤鱼王须', rareItemId: 'liyuwangxu', critRate: 0.006, catchRate: 0.8,
    },
    {
        id: 'shenwan_yuxie', name: '碧水潭·深湾', realmName: '金丹期', fishName: '碧水玉蟹', fishArt: '金丹期区域-碧水潭-深湾-碧水玉蟹',
        unlockRealmIndex: 14,
        secondsPerItem: 35, startStamina: 5, capBase: 30, capPerRealm: 10,
        dropName: '碧水玉蟹', dropItemId: 'bishui_yuxie',
        rareName: '避水砂', rareItemId: 'bishuisha', critRate: 0.006, catchRate: 0.8,
    },
    {
        id: 'shenwan_hanquan', name: '碧水潭·深湾', realmName: '金丹期', fishName: '寒泉锦鲤', fishArt: '金丹期区域-碧水潭-深湾-寒泉锦鲤',
        unlockRealmIndex: 14,
        secondsPerItem: 40, startStamina: 5, capBase: 30, capPerRealm: 10,
        dropName: '寒泉锦鲤', dropItemId: 'hanquan_jinli',
        rareName: '锦鲤尾', rareItemId: 'jinyuwei', critRate: 0.005, catchRate: 0.8,
    },
    {
        id: 'hanyuan_xuangui', name: '碧水潭·寒渊', realmName: '元婴期', fishName: '墨影玄龟', fishArt: '元婴期区域-碧水潭-寒渊-墨影玄龟',
        unlockRealmIndex: 18,
        secondsPerItem: 45, startStamina: 8, capBase: 30, capPerRealm: 10,
        dropName: '墨影玄龟', dropItemId: 'moying_xuangui',
        rareName: '千年龟甲', rareItemId: 'qiannianguijia', critRate: 0.005, catchRate: 0.8,
    },
    {
        id: 'hanyuan_shuimu', name: '碧水潭·寒渊', realmName: '元婴期', fishName: '幽冥水母', fishArt: '元婴期区域-碧水潭-寒渊-幽冥水母',
        unlockRealmIndex: 18,
        secondsPerItem: 50, startStamina: 8, capBase: 30, capPerRealm: 10,
        dropName: '幽冥水母', dropItemId: 'youming_shuimu',
        rareName: '幽光露', rareItemId: 'youguanglu', critRate: 0.004, catchRate: 0.8,
    },
    {
        id: 'leize_kuiniu', name: '碧水潭·雷泽', realmName: '化神期', fishName: '雷泽小蛟', fishArt: '化神期区域-碧水潭-雷泽-雷泽小蛟',
        unlockRealmIndex: 22,
        secondsPerItem: 55, startStamina: 12, capBase: 30, capPerRealm: 10,
        dropName: '雷泽小蛟', dropItemId: 'kuiniu_youzai',
        rareName: '夔牛雷骨', rareItemId: 'kuiniuleigu', critRate: 0.003, catchRate: 0.8,
    },
    {
        id: 'leize_liuli', name: '碧水潭·雷泽', realmName: '化神期', fishName: '琉璃水螅', fishArt: '化神期区域-碧水潭-雷泽-琉璃水螅',
        unlockRealmIndex: 22,
        secondsPerItem: 60, startStamina: 12, capBase: 30, capPerRealm: 10,
        dropName: '琉璃水螅', dropItemId: 'liuli_shuixi',
        rareName: '琉璃水晶', rareItemId: 'liulishuijing', critRate: 0.002, catchRate: 0.8,
    },
    {
        // 文档写「大乘/飞升期」，取大乘初期（下标 34）
        id: 'yueyingquan', name: '碧水潭·月影泉', realmName: '大乘期', fishName: '太阴冰鳐', fishArt: '大乘期区域-碧水潭-月影泉-太阴冰鳐',
        unlockRealmIndex: 34,
        secondsPerItem: 65, startStamina: 20, capBase: 30, capPerRealm: 10,
        dropName: '太阴冰鳐', dropItemId: 'taiyin_bingyao',
        rareName: '太阴洗髓水', rareItemId: 'taiyinxisuishui', critRate: 0.001, catchRate: 0.8,
    },
];
