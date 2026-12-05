/**
 * 背包物品目录（材料类）与分类口径
 *
 * 六个分类对应灵域的六块产地：百草园→灵药、听风林→灵木、碧水潭→水产、
 * 仙膳坊→灵食、灵脉矿洞→灵矿、万兽栏→灵兽。
 * 种子在 seeds.ts 里，按产地归到「灵药」。
 * icon 取 resources/icon/<icon>；留空表示还没有美术，背包里用 colorKey 的纯色圆占位。
 */

/** 背包分类（顺序即标签顺序） */
export const BAG_CATEGORIES = ['灵药', '灵木', '水产', '灵食', '灵矿', '灵兽'] as const;

export type BagCategory = typeof BAG_CATEGORIES[number];

export interface ItemDef {
    id: string;
    name: string;
    /** 背包里归到哪个分类 */
    category: BagCategory;
    /** bundles/plants 下的作物图（有就用它，优先于 icon） */
    plant?: string;
    /** resources/icon 下的图标名 */
    icon: string;
    /** 无美术时的占位色（键名见 game-colors 的 COLOR_HEX） */
    colorKey?: 'demonCore';
}

export const MATERIAL_ITEMS: ItemDef[] = [
    // 灵谷直接用百草园里的那张作物图，跟顶栏、田里保持一致
    { id: 'linggu', name: '灵谷', category: '灵药', plant: '灵谷', icon: '' },
    { id: 'wood', name: '灵木', category: '灵木', icon: '灵木' },
    { id: 'stone', name: '灵石', category: '灵矿', icon: '灵石' },
    { id: 'demonCore', name: '妖丹', category: '灵兽', icon: '', colorKey: 'demonCore' },
];
