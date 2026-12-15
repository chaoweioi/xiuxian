/**
 * 大境界突破要用的破境丹（唯一真源）
 *
 * 突破页的消耗显示、player 的突破校验、丹房的自检都查这里，
 * 免得「丹房能炼哪颗」和「突破要扣哪颗」各写一份再飘掉。
 *
 * 表里没有的档位（渡劫 8、仙界 9、圣境 10）目前没有丹方，突破就不额外要丹。
 */
export interface BreakPillDef {
    /** items.ts 里的物品 id */
    id: string;
    /** 显示名（筑基丹…） */
    name: string;
    /** bundles/icons 下的图名（与 items.ts 的 bundleIcon 同名） */
    icon: string;
    /** 突破后的大境界档位（0 炼气 … 8 渡劫） */
    targetTier: number;
}

/** 目标大境界档位 → 对应破境丹 */
const BREAK_PILLS: Record<number, BreakPillDef> = {
    1: { id: 'zhuji_dan', name: '筑基丹', icon: '破境丹-筑基丹', targetTier: 1 },
    2: { id: 'jiejin_dan', name: '结金丹', icon: '破境丹-结金丹', targetTier: 2 },
    3: { id: 'huaying_dan', name: '化婴丹', icon: '破境丹-化婴丹', targetTier: 3 },
    4: { id: 'huashen_dan', name: '化神丹', icon: '破境丹-化神丹', targetTier: 4 },
    5: { id: 'lianxu_dan', name: '炼虚丹', icon: '破境丹-炼虚丹', targetTier: 5 },
    6: { id: 'heti_dan', name: '合体丹', icon: '破境丹-合体丹', targetTier: 6 },
    7: { id: 'dacheng_dan', name: '大乘丹', icon: '破境丹-大乘丹', targetTier: 7 },
};

/** 突破到 targetTier 需要哪颗破境丹；没有丹方返回 null */
export function breakPillFor(targetTier: number): BreakPillDef | null {
    return BREAK_PILLS[targetTier] || null;
}

/** 按破境丹 id 取定义（数值微调台按 id 指定丹药时用）；找不到返回 null */
export function breakPillById(id: string): BreakPillDef | null {
    for (const k of Object.keys(BREAK_PILLS)) {
        const def = BREAK_PILLS[Number(k)];
        if (def && def.id === id) return def;
    }
    return null;
}
