/**
 * 背包物品目录（材料类）与分类口径
 *
 * 六个分类对应灵域的六块产地：百草园→灵药、青木林→青木、碧水潭→水产、
 * 仙膳坊→灵食、灵脉矿洞→灵矿、万兽栏→灵兽。
 * 种子在 seeds.ts 里，按产地归到「灵药」。
 * icon 取 resources/icon/<icon>；留空表示还没有美术，背包里用 colorKey 的纯色圆占位。
 */
import { COLOR_HEX } from './game-colors';

/** 背包分类（顺序即标签顺序） */
export const BAG_CATEGORIES = ['灵药', '灵木', '水产', '灵食', '灵矿', '灵兽'] as const;

export type BagCategory = typeof BAG_CATEGORIES[number];

/** 占位色取自全局颜色表 */
type ColorKey = keyof typeof COLOR_HEX;

export interface ItemDef {
    id: string;
    name: string;
    /** 背包里归到哪个分类 */
    category: BagCategory;
    /** bundles/plants 下的作物图（有就用它，优先于 icon） */
    plant?: string;
    /** resources/icon 下的图标名 */
    icon: string;
    /** 无美术时的占位色 */
    colorKey?: ColorKey;
}

export const MATERIAL_ITEMS: ItemDef[] = [
    // 灵谷直接用百草园里的那张作物图，跟顶栏、田里保持一致
    { id: 'linggu', name: '灵谷', category: '灵药', plant: '灵谷', icon: '' },
    // 青木（顶栏那个货币）的图跟其它木材一起放在 bundles/plants
    { id: 'wood', name: '青木', category: '灵木', plant: '青木', icon: '' },
    // 青木林各林区的基础掉落（九棵树，见 forest-areas.ts；除「青木」走青木图标外都有专属图）
    { id: 'tiemu', name: '铁木', category: '灵木', plant: '铁木', icon: '', colorKey: 'wood' },
    { id: 'chenshuixiangmu', name: '沉水香木', category: '灵木', plant: '沉水香木', icon: '', colorKey: 'wood' },
    { id: 'shuangyemu', name: '霜叶木', category: '灵木', plant: '霜叶木', icon: '', colorKey: 'wood' },
    { id: 'ziwenlingzhu', name: '紫纹灵竹', category: '灵木', plant: '紫纹灵竹', icon: '', colorKey: 'wood' },
    { id: 'heitanmu', name: '黑檀木', category: '灵木', plant: '黑檀木', icon: '', colorKey: 'wood' },
    { id: 'leijimu', name: '雷击木', category: '灵木', plant: '雷击木', icon: '', colorKey: 'wood' },
    { id: 'liulimu', name: '琉璃木', category: '灵木', plant: '琉璃木', icon: '', colorKey: 'breakGold' },
    { id: 'yuehuamu', name: '月华木', category: '灵木', plant: '月华木', icon: '', colorKey: 'wood' },
    // 稀有掉落（暴击）
    { id: 'lingmuxin', name: '青木芯', category: '灵木', icon: '', colorKey: 'breakGold' },
    { id: 'fenglingguo', name: '风铃果', category: '灵木', icon: '', colorKey: 'upGreen' },
    { id: 'ningshensuzhi', name: '凝神树脂', category: '灵木', icon: '', colorKey: 'breakGold' },
    { id: 'fenglinglu', name: '枫灵露', category: '灵木', icon: '', colorKey: 'upGreen' },
    { id: 'zhuxinlu', name: '竹心露', category: '灵木', icon: '', colorKey: 'upGreen' },
    { id: 'guimianliu', name: '鬼面瘤', category: '灵木', icon: '', colorKey: 'demonCore' },
    { id: 'tianleizi', name: '天雷子', category: '灵木', icon: '', colorKey: 'stone' },
    { id: 'jinzhiyulu', name: '金枝玉露', category: '灵木', icon: '', colorKey: 'breakGold' },
    { id: 'taiyinshenmu', name: '太阴神枝', category: '灵木', icon: '', colorKey: 'breakGold' },
    // 碧水潭钓获：直接就是鱼种本身，图跟木材一样放在 bundles/plants
    { id: 'lingxu_xiaoji', name: '灵须小鲫', category: '水产', plant: '炼气期区域-碧水潭-浅滩-灵须小鲫', icon: '', colorKey: 'stone' },
    { id: 'qinglin_youli', name: '青鳞鲤鱼', category: '水产', plant: '筑基期区域-碧水潭-深湾-青鳞鲤鱼', icon: '', colorKey: 'stamBarFill' },
    { id: 'bishui_yuxie', name: '碧水玉蟹', category: '水产', plant: '金丹期区域-碧水潭-深湾-碧水玉蟹', icon: '', colorKey: 'stamBarFill' },
    { id: 'hanquan_jinli', name: '寒泉锦鲤', category: '水产', plant: '金丹期区域-碧水潭-深湾-寒泉锦鲤', icon: '', colorKey: 'stone' },
    { id: 'moying_xuangui', name: '墨影玄龟', category: '水产', plant: '元婴期区域-碧水潭-寒渊-墨影玄龟', icon: '', colorKey: 'inkCyan' },
    { id: 'youming_shuimu', name: '幽冥水母', category: '水产', plant: '元婴期区域-碧水潭-寒渊-幽冥水母', icon: '', colorKey: 'demonCore' },
    { id: 'kuiniu_youzai', name: '雷泽小蛟', category: '水产', plant: '化神期区域-碧水潭-雷泽-雷泽小蛟', icon: '', colorKey: 'wood' },
    { id: 'liuli_shuixi', name: '琉璃水螅', category: '水产', plant: '化神期区域-碧水潭-雷泽-琉璃水螅', icon: '', colorKey: 'breakGold' },
    { id: 'taiyin_bingyao', name: '太阴冰鳐', category: '水产', plant: '大乘期区域-碧水潭-月影泉-太阴冰鳐', icon: '', colorKey: 'stone' },
    // 碧水潭稀有掉落
    { id: 'shuilingzhu', name: '水灵珠', category: '水产', icon: '', colorKey: 'barFillCyan' },
    { id: 'liyuwangxu', name: '鲤鱼王须', category: '水产', icon: '', colorKey: 'breakGold' },
    { id: 'bishuisha', name: '避水砂', category: '水产', icon: '', colorKey: 'grain' },
    { id: 'jinyuwei', name: '锦鲤尾', category: '水产', icon: '', colorKey: 'warn' },
    { id: 'qiannianguijia', name: '千年龟甲', category: '水产', icon: '', colorKey: 'inkCyan' },
    { id: 'youguanglu', name: '幽光露', category: '水产', icon: '', colorKey: 'demonCore' },
    { id: 'kuiniuleigu', name: '夔牛雷骨', category: '水产', icon: '', colorKey: 'stone' },
    { id: 'liulishuijing', name: '琉璃水晶', category: '水产', icon: '', colorKey: 'breakGold' },
    { id: 'taiyinxisuishui', name: '太阴洗髓水', category: '水产', icon: '', colorKey: 'stone' },
    { id: 'stone', name: '灵石', category: '灵矿', icon: '灵石' },
    { id: 'demonCore', name: '妖丹', category: '灵兽', icon: '', colorKey: 'demonCore' },
];

/** 按 id 取物品定义；伐木列表用它取掉落物的图 */
export function itemById(id: string): ItemDef | null {
    for (const it of MATERIAL_ITEMS) {
        if (it.id === id) return it;
    }
    return null;
}
