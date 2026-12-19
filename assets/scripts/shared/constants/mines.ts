/**
 * 灵脉矿洞配置（唯一真源）
 *
 * 两条灵脉：聚灵脉（修为获取加成）/ 回灵脉（灵力恢复加成），每条都提供灵石产出。
 * 每条灵脉的等级配置写成 levels 数组：数组下标 0 = Lv.1，依次到 Lv.10；
 * 每条等级对象的 cost 是「从上一级升到这一级」的灵石花费（Lv.1 的 cost 即解锁费用）。
 * 两条灵脉默认未解锁（等级 0）。
 */
export type MineId = 'juling' | 'huiling';

export interface MineLevelDef {
    /** 本等级效果加成（0.05 = +5%） */
    effect: number;
    /** 本等级灵石产出 / 小时 */
    stonePerHour: number;
    /** 升到本等级需要的灵石（Lv.1 为解锁费用） */
    cost: number;
}

export interface MineDef {
    id: MineId;
    name: string;
    /** bundles/icons 下的晶石图标名 */
    icon: string;
    /** 标题右侧的小胶囊标签 */
    tag: string;
    /** 效果文案前缀（修为获取 / 灵力恢复） */
    effectName: string;
    /** 各等级配置：下标 0 = Lv.1 */
    levels: MineLevelDef[];
}

/** 聚灵脉 / 回灵脉各等级：效果每级 +5%，灵石产出每级 +10/小时 */
export const MINES: MineDef[] = [
    {
        id: 'juling', name: '聚灵脉', icon: '聚灵金晶', tag: '修为',
        effectName: '修为获取',
        levels: [
            { effect: 0.05, stonePerHour: 10, cost: 100 },
            { effect: 0.10, stonePerHour: 15, cost: 200 },
            { effect: 0.15, stonePerHour: 20, cost: 400 },
            { effect: 0.20, stonePerHour: 25, cost: 700 },
            { effect: 0.25, stonePerHour: 30, cost: 1100 },
            { effect: 0.30, stonePerHour: 35, cost: 1600 },
            { effect: 0.35, stonePerHour: 40, cost: 2200 },
            { effect: 0.40, stonePerHour: 45, cost: 2900 },
            { effect: 0.45, stonePerHour: 50, cost: 3700 },
            { effect: 0.50, stonePerHour: 55, cost: 4800 },
        ],
    },
    {
        id: 'huiling', name: '回灵脉', icon: '回灵蓝晶', tag: '灵力',
        effectName: '灵力恢复',
        levels: [
            { effect: 0.05, stonePerHour: 10, cost: 100 },
            { effect: 0.10, stonePerHour: 15, cost: 200 },
            { effect: 0.15, stonePerHour: 20, cost: 400 },
            { effect: 0.20, stonePerHour: 25, cost: 700 },
            { effect: 0.25, stonePerHour: 30, cost: 1100 },
            { effect: 0.30, stonePerHour: 35, cost: 1600 },
            { effect: 0.35, stonePerHour: 40, cost: 2200 },
            { effect: 0.40, stonePerHour: 45, cost: 2900 },
            { effect: 0.45, stonePerHour: 50, cost: 3700 },
            { effect: 0.50, stonePerHour: 55, cost: 4800 },
        ],
    },
];

export const MINE_MAX_LEVEL = 10;

/** 当前大境界（tier：0 炼气、1 筑基 …）能升到的最高等级 */
export function mineCapOfTier(tier: number): number {
    return Math.min(MINE_MAX_LEVEL, 3 + Math.max(0, tier) * 2);
}

export function mineById(id: string): MineDef | null {
    return MINES.find((m) => m.id === id) || null;
}

/** 千分位显示（1800 → 1,800） */
export function formatStone(n: number): string {
    return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
