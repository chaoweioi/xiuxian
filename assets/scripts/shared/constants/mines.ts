/**
 * 灵脉矿洞配置（唯一真源）
 *
 * 两条灵脉：聚灵脉（修为获取加成）/ 回灵脉（灵力恢复加成），每条都提供灵石产出。
 * 等级上限 10；境界上限按大境界放开：炼气 3、筑基 5、金丹 7、元婴 9、化神起 10。
 */
export type MineId = 'juling' | 'huiling';

export interface MineDef {
    id: MineId;
    name: string;
    /** bundles/icons 下的晶石图标名 */
    icon: string;
    /** 标题右侧的小胶囊标签 */
    tag: string;
    /** 效果文案前缀（修为获取 / 灵力恢复） */
    effectName: string;
    /** 每级效果加成（0.05 = +5%） */
    perLevel: number;
    /** 每级灵石产出 / 小时 */
    stonePerHourPerLevel: number;
    /** 最高等级 */
    maxLevel: number;
}

export const MINES: MineDef[] = [
    {
        id: 'juling', name: '聚灵脉', icon: '聚灵金晶', tag: '修为',
        effectName: '修为获取',
        perLevel: 0.05, stonePerHourPerLevel: 5, maxLevel: 10,
    },
    {
        id: 'huiling', name: '回灵脉', icon: '回灵蓝晶', tag: '灵力',
        effectName: '灵力恢复',
        perLevel: 0.05, stonePerHourPerLevel: 10, maxLevel: 10,
    },
];

export const MINE_MAX_LEVEL = 10;

/** 升级价格：1 级升 2 级 1800，之后每级 ×1.6 */
export const MINE_COST_BASE = 300;
export const MINE_COST_GROWTH = 2;

/** 当前大境界（tier：0 炼气、1 筑基 …）能升到的最高等级 */
export function mineCapOfTier(tier: number): number {
    return Math.min(MINE_MAX_LEVEL, 3 + Math.max(0, tier) * 2);
}

/** 从 lv 升到 lv+1 需要的灵石；已满级返回 0 */
export function mineUpgradeCost(lv: number): number {
    if (lv >= MINE_MAX_LEVEL) return 0;
    return Math.round(MINE_COST_BASE * Math.pow(MINE_COST_GROWTH, Math.max(0, lv - 1)));
}

export function mineById(id: string): MineDef | null {
    return MINES.find((m) => m.id === id) || null;
}

/** 千分位显示（1800 → 1,800） */
export function formatStone(n: number): string {
    return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
