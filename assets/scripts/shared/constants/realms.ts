/**
 * 境界表：名字、突破所需修为、灵力上限
 * 后续做突破时直接改这里的索引
 */
export interface RealmDef {
    name: string;
    need: number;
    staminaMax: number;
}

export const REALMS: RealmDef[] = [
    { name: '炼气一层', need: 60, staminaMax: 100 },
    { name: '炼气二层', need: 100, staminaMax: 105 },
    { name: '炼气三层', need: 150, staminaMax: 110 },
    { name: '炼气四层', need: 220, staminaMax: 115 },
    { name: '炼气五层', need: 300, staminaMax: 120 },
    { name: '炼气六层', need: 400, staminaMax: 130 },
    { name: '炼气七层', need: 520, staminaMax: 140 },
    { name: '炼气八层', need: 660, staminaMax: 150 },
    { name: '炼气九层', need: 820, staminaMax: 160 },
    { name: '筑基初期', need: 1000, staminaMax: 180 },
];

export const DEFAULT_REALM_INDEX = 2;

export function realmAt(index: number): RealmDef {
    return REALMS[Math.max(0, Math.min(REALMS.length - 1, index))];
}

/** 是否跨大境界（如 炼气九层 → 筑基初期） */
export function isBigBreak(index: number): boolean {
    const a = realmAt(index).name.slice(0, 2);
    const b = realmAt(index + 1).name.slice(0, 2);
    return a !== b;
}
