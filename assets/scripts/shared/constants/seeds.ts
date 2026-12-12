/**
 * 种子目录
 * 一种作物一种种子；crop 是 bundles/plants 下的作物图名（成熟/生长共用），
 * 新作物图统一带境界前缀，如 `炼气期种植物-灵谷`。
 * 每个 id 对应 crops.ts 里同名的 crop（seedItemId = 'seed_' + id）。
 */
export interface SeedDef {
    id: string;
    name: string;
    /** 占位纯色（#RRGGBB），没有种子专门图时用于染色/占位 */
    color: string;
    /** 生长中/成熟用的作物图（assets/bundles/plants 下的名字，带境界前缀） */
    crop: string;
}

export const SEEDS: SeedDef[] = [
    // ---------------- 炼气期 ----------------
    { id: 'linggu', name: '灵谷种子', color: '#E3C271', crop: '炼气期种植物-灵谷' },
    { id: 'qingyu_luobo', name: '青玉萝卜种子', color: '#A6C29B', crop: '炼气期种植物-青玉萝卜' },
    // ---------------- 筑基期 ----------------
    { id: 'yuehua_dao', name: '月华稻种子', color: '#CFD8E3', crop: '筑基期种植物-月华稻' },
    { id: 'lushui_bohe', name: '露水薄荷种子', color: '#8FBF8A', crop: '筑基期种植物-露水薄荷' },
    // ---------------- 金丹期 ----------------
    { id: 'binglian_ou', name: '冰莲藕种子', color: '#BFD9E8', crop: '金丹期种植物-冰莲藕' },
    { id: 'chixia_cao', name: '赤霞草种子', color: '#E8A0A6', crop: '金丹期种植物-赤霞草' },
    // ---------------- 元婴期 ----------------
    { id: 'xuanbing_shen', name: '玄冰参种子', color: '#A9C6D8', crop: '元婴期种植物-玄冰参' },
    { id: 'huanxin_lan', name: '幻心兰种子', color: '#B69BD8', crop: '元婴期种植物-幻心兰' },
    // ---------------- 化神期 ----------------
    { id: 'jiuye_huancao', name: '九叶还魂草种子', color: '#7FA889', crop: '化神期种植物-九叶还魂草' },
    { id: 'chiyan_longkui', name: '赤焰龙葵种子', color: '#D9654A', crop: '化神期种植物-赤焰龙葵' },
    // ---------------- 炼虚期 ----------------
    { id: 'taixu_xianteng', name: '太虚仙藤种子', color: '#9FC6C0', crop: '炼虚期种植物-太虚仙藤' },
    { id: 'ziwen_lingzhi', name: '紫纹灵芝种子', color: '#8E6BAF', crop: '炼虚期种植物-紫纹灵芝' },
    // ---------------- 合体期 ----------------
    { id: 'jiuyou_mantuo', name: '九幽曼陀罗种子', color: '#6E5E8C', crop: '合体期种植物-九幽曼陀罗' },
    // TODO 金雷竹的美术图还没补，先借灵谷的图占位；补图后把 crop 改成「合体期种植物-金雷竹」
    { id: 'jinlei_zhu', name: '金雷竹种子', color: '#D8B44A', crop: '炼气期种植物-灵谷' },
    // ---------------- 大乘期 ----------------
    { id: 'jiuyao_xingchenhua', name: '九曜星辰花种子', color: '#C9A9E8', crop: '大乘期种植物-九曜星辰花' },
    // ---------------- 渡劫 / 飞升期 ----------------
    { id: 'hundun_qinglian', name: '混沌青莲种子', color: '#7FB7C9', crop: '渡劫期种植物-混沌青莲' },
];
