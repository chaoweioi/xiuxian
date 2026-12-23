/**
 * 背包物品目录（材料类）与分类口径
 *
 * 六个分类对应灵域的六块产地：百草园→灵药、青木林→灵木、碧水潭→水产、
 * 丹房→丹药、灵脉矿洞→灵矿、万兽栏→灵兽材料。
 * 种子在 seeds.ts 里，按产地归到「灵药」。
 * icon 取 resources/icon/<icon>；留空表示还没有美术，背包里用 colorKey 的纯色圆占位。
 */
import { COLOR_HEX } from './game-colors';

/** 背包分类（顺序即标签顺序） */
export const BAG_CATEGORIES = ['灵药', '灵木', '水产', '丹药', '灵矿', '灵兽材料'] as const;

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
    /** bundles/icons 下的图名（丹药这类不在 plants 里的图用它） */
    bundleIcon?: string;
    /** 无美术时的占位色 */
    colorKey?: ColorKey;
}

export const MATERIAL_ITEMS: ItemDef[] = [
    // 百草园 16 种作物：收获时按 crops.ts 的 outputItemId 进背包（丹房配方按名字查它们）
    // plant 是 bundles/plants 下的图名，新作物图统一带境界前缀（与 seeds.ts 保持一致）
    { id: 'linggu', name: '灵谷', category: '灵药', plant: '炼气期种植物-灵谷', icon: '' },
    { id: 'qingyu_luobo', name: '青玉萝卜', category: '灵药', plant: '炼气期种植物-青玉萝卜', icon: '' },
    { id: 'yuehua_dao', name: '月华稻', category: '灵药', plant: '筑基期种植物-月华稻', icon: '' },
    { id: 'lushui_bohe', name: '露水薄荷', category: '灵药', plant: '筑基期种植物-露水薄荷', icon: '' },
    { id: 'binglian_ou', name: '冰莲藕', category: '灵药', plant: '金丹期种植物-冰莲藕', icon: '' },
    { id: 'chixia_cao', name: '赤霞草', category: '灵药', plant: '金丹期种植物-赤霞草', icon: '' },
    { id: 'xuanbing_shen', name: '玄冰参', category: '灵药', plant: '元婴期种植物-玄冰参', icon: '' },
    { id: 'huanxin_lan', name: '幻心兰', category: '灵药', plant: '元婴期种植物-幻心兰', icon: '' },
    { id: 'jiuye_huancao', name: '九叶还魂草', category: '灵药', plant: '化神期种植物-九叶还魂草', icon: '' },
    { id: 'chiyan_longkui', name: '赤焰龙葵', category: '灵药', plant: '化神期种植物-赤焰龙葵', icon: '' },
    { id: 'taixu_xianteng', name: '太虚仙藤', category: '灵药', plant: '炼虚期种植物-太虚仙藤', icon: '' },
    { id: 'ziwen_lingzhi', name: '紫纹灵芝', category: '灵药', plant: '炼虚期种植物-紫纹灵芝', icon: '' },
    { id: 'jiuyou_mantuo', name: '九幽曼陀罗', category: '灵药', plant: '合体期种植物-九幽曼陀罗', icon: '' },
    { id: 'jinlei_zhu', name: '金雷竹', category: '灵药', plant: '合体期种植物-金雷竹', icon: '' },
    { id: 'jiuyao_xingchenhua', name: '九曜星辰花', category: '灵药', plant: '大乘期种植物-九曜星辰花', icon: '' },
    { id: 'hundun_qinglian', name: '混沌青莲', category: '灵药', plant: '渡劫期种植物-混沌青莲', icon: '' },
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
    { id: 'demonCore', name: '妖丹', category: '灵兽材料', icon: '', colorKey: 'demonCore' },
    { id: 'lingshou_mao', name: '灵兽毛', category: '灵兽材料', plant: '灵兽毛', icon: '', colorKey: 'breakGold' },
    { id: 'shouhun', name: '兽魂', category: '灵兽材料', icon: '', colorKey: 'beastSoul' },
    // 丹房炼出来的丹药（归「丹药」）：回灵丹有专属图
    { id: 'huiling_dan_1', name: '一阶回灵丹', category: '丹药', icon: '', bundleIcon: '一阶-炼气期筑基期-回灵丹', colorKey: 'barFillCyan' },
    { id: 'huiling_dan_2', name: '二阶回灵丹', category: '丹药', icon: '', bundleIcon: '二阶-金丹期元婴期-回灵丹', colorKey: 'barFillCyan' },
    { id: 'huiling_dan_3', name: '三阶回灵丹', category: '丹药', icon: '', bundleIcon: '三阶-化神期炼虚期-回灵丹', colorKey: 'barFillCyan' },
    { id: 'huiling_dan_4', name: '四阶回灵丹', category: '丹药', icon: '', bundleIcon: '四阶-合体期大乘期-回灵丹', colorKey: 'barFillCyan' },
    { id: 'huiling_dan_5', name: '五阶回灵丹', category: '丹药', icon: '', bundleIcon: '五阶-渡劫期仙界期-回灵丹', colorKey: 'barFillCyan' },
    { id: 'huiling_dan_6', name: '六阶回灵丹', category: '丹药', icon: '', bundleIcon: '六阶-圣境期-回灵丹', colorKey: 'barFillCyan' },
    { id: 'xiuwei_dan', name: '修为丹', category: '丹药', icon: '', colorKey: 'barFillCyan' },
    { id: 'juqi_dan', name: '聚气丹', category: '丹药', icon: '', colorKey: 'breakGold' },
    { id: 'qingxin_dan', name: '清心丹', category: '丹药', icon: '', colorKey: 'stamBarFill' },
    { id: 'cuiti_dan', name: '淬体丹', category: '丹药', icon: '', colorKey: 'wood' },
    { id: 'zaohua_jindan', name: '造化金丹', category: '丹药', icon: '', colorKey: 'breakGold' },
    // 丹房炼出来的丹药（归「丹药」）：破境丹有专属图
    { id: 'zhuji_dan', name: '筑基丹', category: '丹药', icon: '', bundleIcon: '破境丹-筑基丹', colorKey: 'warn' },
    { id: 'jiejin_dan', name: '结金丹', category: '丹药', icon: '', bundleIcon: '破境丹-结金丹', colorKey: 'warn' },
    { id: 'huaying_dan', name: '化婴丹', category: '丹药', icon: '', bundleIcon: '破境丹-化婴丹', colorKey: 'warn' },
    { id: 'huashen_dan', name: '化神丹', category: '丹药', icon: '', bundleIcon: '破境丹-化神丹', colorKey: 'warn' },
    { id: 'lianxu_dan', name: '炼虚丹', category: '丹药', icon: '', bundleIcon: '破境丹-炼虚丹', colorKey: 'warn' },
    { id: 'heti_dan', name: '合体丹', category: '丹药', icon: '', bundleIcon: '破境丹-合体丹', colorKey: 'warn' },
    { id: 'dacheng_dan', name: '大乘丹', category: '丹药', icon: '', bundleIcon: '破境丹-大乘丹', colorKey: 'warn' },
];

/** 按 id 取物品定义；伐木列表用它取掉落物的图 */
export function itemById(id: string): ItemDef | null {
    for (const it of MATERIAL_ITEMS) {
        if (it.id === id) return it;
    }
    return null;
}

/** 按显示名取物品定义（丹房配方写的是「青木 / 灵谷 / 紫纹灵竹」这类名字） */
export function itemByName(name: string): ItemDef | null {
    for (const it of MATERIAL_ITEMS) {
        if (it.name === name) return it;
    }
    return null;
}
