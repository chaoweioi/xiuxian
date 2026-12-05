/**
 * 种子目录
 * 一种作物一种种子；crop 是 bundles/plants 下的作物图名（成熟/生长共用）。
 * 每个 id 对应 crops.ts 里同名的 crop（seedItemId = 'seed_' + id）。
 */
export interface SeedDef {
    id: string;
    name: string;
    /** 占位纯色（#RRGGBB），没有种子专门图时用于染色/占位 */
    color: string;
    /** 生长中/成熟用的作物图（assets/bundles/plants 下的名字） */
    crop: string;
}

export const SEEDS: SeedDef[] = [
    { id: 'linggu', name: '灵谷种子', color: '#E3C271', crop: '灵谷' },
    { id: 'lushui_bohe', name: '露水薄荷种子', color: '#8FBF8A', crop: '露水薄荷' },
    { id: 'lingyu_luobo', name: '灵玉萝卜种子', color: '#A6C29B', crop: '灵玉萝卜' },
    { id: 'chixia_cao', name: '赤霞草种子', color: '#E8A0A6', crop: '赤霞草' },
    { id: 'shiwen_tudou', name: '石纹土豆种子', color: '#C8B08A', crop: '石纹土豆' },
    { id: 'yuehua_dao', name: '月华稻种子', color: '#CFD8E3', crop: '月华稻' },
    { id: 'huozao', name: '火枣种子', color: '#D9654A', crop: '火枣' },
];
