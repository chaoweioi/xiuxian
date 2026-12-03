/**
 * 种子目录
 * 美术资源还没到位，先用纯色占位（SeedDef.color），出图后把这里换成
 * resources 里的 spriteFrame 路径即可，弹窗布局不用改。
 */
export interface SeedDef {
    id: string;
    name: string;
    /** 占位纯色（#RRGGBB） */
    color: string;
    /** 生长中/成熟用的作物图（assets/bundles/plants 下的名字） */
    crop: string;
}

export const SEEDS: SeedDef[] = [
    // 目前只有「灵麦」一张成熟作物图，先都指向它；以后按种子换成各自的图
    { id: 'lingmai', name: '灵麦种子', color: '#E3C271', crop: '灵麦' },
    { id: 'lingcao', name: '灵草种子', color: '#8FBF8A', crop: '灵麦' },
    { id: 'linghua', name: '灵花种子', color: '#E8A0A6', crop: '灵麦' },
    { id: 'linggu', name: '灵谷种子', color: '#E3C271', crop: '灵麦' },
    { id: 'lingmu', name: '灵木种子', color: '#A6C29B', crop: '灵麦' },
];
