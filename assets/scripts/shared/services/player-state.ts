import { sys } from 'cc';
import { GAME_CONFIG } from '../constants/game-config';
import { REALMS, DEFAULT_REALM_INDEX, realmAt, isBigBreak } from '../constants/realms';

const SAVE_KEY = 'yijianrudao_player_v1';
/** 存档结构版本：改动默认背包/田地数据时 +1，读档时做一次性迁移 */
const SAVE_VERSION = 3;

interface SaveData {
    /** 存档结构版本 */
    ver?: number;
    exp: number;
    realmIndex?: number;
    realm?: string;
    stone: number;
    wood: number;
    grain: number;
    demonCore?: number;
    idleStart: number;
    stamina?: number;
    staminaAt?: number;
    expCarry?: number;
    stoneCarry?: number;
    lastSignDay?: string;
    woodTimes?: number;
    plantTimes?: number;
    meditateExp?: number;
    /** 灵域·百草园田地状态，末尾始终有一块 locked */
    fields?: string[];
    /** 种子背包：id → 数量 */
    seeds?: Record<string, number>;
    /** 百草园作物：田格下标 → { 种子, 种下时间 } */
    crops?: Record<string, { seed: string; plantedAt: number }>;
}

/** 一次突破的前后对比数据，给结算面板用 */
export interface BreakResult {
    realmFrom: string;
    realmTo: string;
    staminaFrom: number;
    staminaTo: number;
    expNeed: number;
    /** 结算面板：星级（炼气一层=1 … 筑基初期=10） */
    levelFrom: number;
    levelTo: number;
    /** 挂机修为 / 时 */
    idleFrom: number;
    idleTo: number;
    /** 突破赏赐 */
    rewardWood: number;
    rewardStone: number;
}

/**
 * 玩家数据（单例）
 * - 挂机：只存“本次挂机起点”，已积累时长按墙钟时间现算
 * - 灵力：按时间自动恢复，上限跟境界走
 */
class PlayerState {
    exp = 0;
    realmIndex = DEFAULT_REALM_INDEX;

    stone = 66;
    wood = 128;
    grain = 96;
    /** 妖丹（突破材料，暂未产出） */
    demonCore = 0;

    /** 本次挂机起点（毫秒时间戳）；离线时间也算在这里面 */
    idleStart = Date.now();

    /** 上一次收取剩下的零头（不足 1 点的部分，留到下一轮） */
    expCarry = 0;
    stoneCarry = 0;

    /** 上次签到的日期（YYYY-M-D），空表示没签过 */
    lastSignDay = '';

    /** 灵域·百草园田地：默认 3 块已解锁，末尾始终跟 1 块未解锁 */
    fields: string[] = ['normal', 'normal', 'normal', 'locked'];

    /** 种子背包（id → 数量）；美术未到，用 Seeds.ts 的纯色占位 */
    seeds: Record<string, number> = { lingmai: 3 };

    /** 百草园作物：田格下标 → { seed, plantedAt }，阶段按时间现算 */
    crops: Record<string, { seed: string; plantedAt: number }> = {};

    /** 任务进度（玩法接上后改成真实计数；现在给一组演示值） */
    woodTimes = 12;
    plantTimes = 2;
    meditateExp = 340;

    /** 灵力（内部保留小数，显示时取整） */
    stamina = 0;
    staminaAt = Date.now();

    constructor() {
        this.stamina = this.staminaMax;
        this.load();
        this.syncStamina();
    }

    // ---------------------------------------------------------------- 境界

    get realm(): string {
        return realmAt(this.realmIndex).name;
    }

    get need(): number {
        return realmAt(this.realmIndex).need;
    }

    get staminaMax(): number {
        return realmAt(this.realmIndex).staminaMax;
    }

    // ---------------------------------------------------------------- 灵力

    /** 每小时恢复量 */
    regenPerHour(): number {
        return GAME_CONFIG.staminaRegenPerHour;
    }

    /** 把时间流逝换算成灵力，并推进计时点 */
    private syncStamina() {
        const now = Date.now();
        const max = this.staminaMax;
        if (this.stamina >= max) {
            this.stamina = max;
            this.staminaAt = now;
            return;
        }
        const dt = Math.max(0, (now - this.staminaAt) / 1000);
        if (dt <= 0) {
            this.staminaAt = now;
            return;
        }
        this.stamina = Math.min(max, this.stamina + dt * this.regenPerHour() / 3600);
        this.staminaAt = now;
    }

    /** 当前灵力（取整，给 UI） */
    staminaNow(): number {
        this.syncStamina();
        return Math.floor(this.stamina);
    }

    /** 回满剩余秒数 */
    secondsToFull(): number {
        this.syncStamina();
        const perSec = this.regenPerHour() / 3600;
        if (perSec <= 0) return 0;
        return Math.ceil(Math.max(0, this.staminaMax - this.stamina) / perSec);
    }

    /** 消耗灵力；不够则返回 false */
    spendStamina(cost: number): boolean {
        this.syncStamina();
        if (GAME_CONFIG.devNoCost) return true;
        if (this.stamina < cost) return false;
        this.stamina -= cost;
        this.save();
        return true;
    }

    // ---------------------------------------------------------------- 挂机

    get capSec(): number {
        return GAME_CONFIG.idleCapHours * 3600;
    }

    elapsedSec(): number {
        return Math.min(this.capSec, Math.max(0, (Date.now() - this.idleStart) / 1000));
    }

    isFull(): boolean {
        return this.elapsedSec() >= this.capSec - 1;
    }

    /** 当前境界的挂机修为产出 / 时（随境界成长） */
    idleExpRate(): number {
        return GAME_CONFIG.idleExpPerHour + this.realmIndex * GAME_CONFIG.idleExpPerRealm;
    }

    /** 当前境界的突破赏赐 */
    breakReward(): { wood: number; stone: number } {
        return {
            wood: GAME_CONFIG.breakRewardWoodBase + this.realmIndex * GAME_CONFIG.breakRewardWoodPerRealm,
            stone: GAME_CONFIG.breakRewardStoneBase + this.realmIndex * GAME_CONFIG.breakRewardStonePerRealm,
        };
    }

    /** 含零头的原始值（未取整） */
    rawExp(): number {
        return this.elapsedSec() / 3600 * this.idleExpRate() + this.expCarry;
    }

    rawStone(): number {
        return this.elapsedSec() / 3600 * GAME_CONFIG.idleStonePerHour + this.stoneCarry;
    }

    /** 修为还能装多少（满了就是 0，不再累计） */
    expRoom(): number {
        return Math.max(0, this.need - this.exp);
    }

    pendingExp(): number {
        return Math.min(Math.floor(this.rawExp()), this.expRoom());
    }

    pendingStone(): number {
        return Math.floor(this.rawStone());
    }

    collect(): { exp: number; stone: number } {
        const room = this.expRoom();
        const rawE = this.rawExp();
        const rawS = this.rawStone();

        // 修为满了就不再累积，只收灵石
        const exp = Math.min(Math.floor(rawE), room);
        const stone = Math.floor(rawS);
        if (exp <= 0 && stone <= 0) return { exp: 0, stone: 0 };

        this.exp += exp;
        this.stone += stone;
        this.expCarry = room > 0 ? rawE - exp : 0;
        this.stoneCarry = rawS - stone;
        this.idleStart = Date.now();
        this.save();
        return { exp, stone };
    }

    // ---------------------------------------------------------------- 任务

    private todayKey(): string {
        const d = new Date();
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }

    hasSignedToday(): boolean {
        return this.lastSignDay === this.todayKey();
    }

    /** 今日签到，返回实际发放的奖励；今天已签过返回 null */
    signToday(): { exp: number; stone: number; wood: number } | null {
        if (this.hasSignedToday()) return null;
        this.lastSignDay = this.todayKey();

        // 修为满了就不发修为，只发灵石和灵木
        const exp = Math.min(GAME_CONFIG.signRewardExp, this.expRoom());
        const stone = GAME_CONFIG.signRewardStone;
        const wood = GAME_CONFIG.signRewardWood;

        this.exp += exp;
        this.stone += stone;
        this.wood += wood;
        this.save();
        return { exp, stone, wood };
    }

    canClaim(kind: 'wood' | 'plant' | 'meditate'): boolean {
        if (kind === 'wood') return this.woodTimes >= GAME_CONFIG.woodNeed;
        if (kind === 'plant') return this.plantTimes >= GAME_CONFIG.plantNeed;
        return this.meditateExp >= GAME_CONFIG.meditateNeed;
    }

    claim(kind: 'wood' | 'plant' | 'meditate'): boolean {
        if (!this.canClaim(kind)) return false;
        if (kind === 'wood') this.woodTimes -= GAME_CONFIG.woodNeed;
        else if (kind === 'plant') this.plantTimes -= GAME_CONFIG.plantNeed;
        else this.meditateExp -= GAME_CONFIG.meditateNeed;
        this.save();
        return true;
    }

    // ---------------------------------------------------------------- 调试

    /**
     * 调试用：把角色固定在炼气三层、修为顶满、材料充足
     * 只在 GAME_CONFIG.debugBreakTest 打开时生效，上线前记得关
     */
    private applyBreakTestState() {
        if (!GAME_CONFIG.debugBreakTest) return;

        this.realmIndex = 2;              // 炼气三层
        this.exp = this.need;             // 修为刚好顶到上限
        this.expCarry = 0;
        this.wood = Math.max(this.wood, 200);
        this.stone = Math.max(this.stone, 200);
        this.demonCore = Math.max(this.demonCore, 5);
    }

    // ---------------------------------------------------------------- 灵域

    /** 下一块土地解锁需要的木材：每多解锁一块按倍率上涨 */
    unlockFieldCost(): number {
        const unlocked = this.fields.filter((f) => f !== 'locked').length;
        const steps = Math.max(0, unlocked - 3);
        return Math.round(GAME_CONFIG.unlockFieldWoodBase
            * Math.pow(GAME_CONFIG.unlockFieldWoodGrowth, steps));
    }

    /** 读档兜底：数组不能为空，且末尾必须留一块未解锁 */
    private ensureTrailingLockedField() {
        if (this.fields.length === 0) {
            this.fields = ['normal', 'normal', 'normal', 'locked'];
            return;
        }
        if (this.fields[this.fields.length - 1] !== 'locked') this.fields.push('locked');
    }

    /** 某一格上的作物数据 */
    cropAt(i: number): { seed: string; plantedAt: number } | null {
        return this.crops[String(i)] || null;
    }

    /** 种下一颗种子：扣背包、记录时间、存档；种子不足返回 false */
    plantCrop(i: number, seedId: string): boolean {
        const left = this.seeds[seedId] || 0;
        if (left <= 0 && !GAME_CONFIG.devNoCost) return false;
        if (!GAME_CONFIG.devNoCost) this.seeds[seedId] = left - 1;
        this.crops[String(i)] = { seed: seedId, plantedAt: Date.now() };
        this.save();
        return true;
    }

    /** 消耗木材（开发模式不扣），成功返回 true */
    consumeWood(cost: number): boolean {
        if (this.wood < cost && !GAME_CONFIG.devNoCost) return false;
        if (!GAME_CONFIG.devNoCost) this.wood -= cost;
        this.save();
        return true;
    }

    /** 收走一格作物，返回种子 id（没有则 null） */
    harvestCrop(i: number): string | null {
        const c = this.crops[String(i)];
        if (!c) return null;
        delete this.crops[String(i)];
        this.save();
        return c.seed;
    }

    // ---------------------------------------------------------------- 突破

    /** 最后一次突破的前后数据（结算面板读它） */
    lastBreak: BreakResult | null = null;

    /** 修为满 + 材料够才突破：扣材料、境界 +1、修为清零 */
    breakthrough(): BreakResult | null {
        if (this.realmIndex >= REALMS.length - 1) return null;
        if (this.exp < this.need) return null;

        const big = isBigBreak(this.realmIndex);
        const wood = big ? GAME_CONFIG.breakWoodBig : GAME_CONFIG.breakWoodSmall;
        const stone = big ? GAME_CONFIG.breakStoneBig : GAME_CONFIG.breakStoneSmall;
        const core = big ? GAME_CONFIG.breakCoreBig : GAME_CONFIG.breakCoreSmall;
        if (!GAME_CONFIG.devNoCost && (this.wood < wood || this.stone < stone || this.demonCore < core)) {
            return null;
        }

        const from = realmAt(this.realmIndex);
        const staminaFrom = this.staminaMax;
        const levelFrom = this.realmIndex + 1;
        const idleFrom = this.idleExpRate();
        const reward = this.breakReward();

        if (!GAME_CONFIG.devNoCost) {
            this.wood -= wood;
            this.stone -= stone;
            this.demonCore -= core;
        }
        this.realmIndex += 1;
        this.exp = 0;
        this.expCarry = 0;
        this.idleStart = Date.now();
        // 新境界灵力上限可能更高，旧的当前值保持不动，只夹到新上限
        this.stamina = Math.min(this.stamina, this.staminaMax);
        // 突破赏赐入账
        this.wood += reward.wood;
        this.stone += reward.stone;
        this.save();

        const to = realmAt(this.realmIndex);
        this.lastBreak = {
            realmFrom: from.name,
            realmTo: to.name,
            staminaFrom,
            staminaTo: to.staminaMax,
            expNeed: to.need,
            levelFrom,
            levelTo: this.realmIndex + 1,
            idleFrom,
            idleTo: this.idleExpRate(),
            rewardWood: reward.wood,
            rewardStone: reward.stone,
        };

        // 调试模式：结算数据已经拿到，立刻退回「三层可突破」，方便反复测试
        if (GAME_CONFIG.debugBreakTest) {
            this.applyBreakTestState();
            this.save();
        }
        return this.lastBreak;
    }

    // ---------------------------------------------------------------- 存档

    save() {
        this.syncStamina();
        const data: SaveData = {
            ver: SAVE_VERSION,
            exp: this.exp,
            realmIndex: this.realmIndex,
            stone: this.stone,
            wood: this.wood,
            grain: this.grain,
            demonCore: this.demonCore,
            idleStart: this.idleStart,
            stamina: this.stamina,
            staminaAt: this.staminaAt,
            expCarry: this.expCarry,
            stoneCarry: this.stoneCarry,
            lastSignDay: this.lastSignDay,
            woodTimes: this.woodTimes,
            plantTimes: this.plantTimes,
            meditateExp: this.meditateExp,
            fields: this.fields.slice(),
            seeds: { ...this.seeds },
            crops: { ...this.crops },
        };
        try {
            sys.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
        } catch (e) {
            // 存储不可用时忽略
        }
    }

    private load() {
        try {
            const raw = sys.localStorage.getItem(SAVE_KEY);
            if (!raw) return;
            const d = JSON.parse(raw) as SaveData;

            if (typeof d.exp === 'number') this.exp = d.exp;
            if (typeof d.stone === 'number') this.stone = d.stone;
            if (typeof d.wood === 'number') this.wood = d.wood;
            if (typeof d.grain === 'number') this.grain = d.grain;
            if (typeof d.demonCore === 'number') this.demonCore = d.demonCore;
            if (typeof d.idleStart === 'number') this.idleStart = d.idleStart;

            if (typeof d.realmIndex === 'number') {
                this.realmIndex = d.realmIndex;
            } else if (typeof d.realm === 'string') {
                const i = REALMS.findIndex((r) => r.name === d.realm);
                if (i >= 0) this.realmIndex = i;
            }

            if (typeof d.stamina === 'number') this.stamina = d.stamina;
            if (typeof d.staminaAt === 'number') this.staminaAt = d.staminaAt;
            if (typeof d.expCarry === 'number') this.expCarry = d.expCarry;
            if (typeof d.stoneCarry === 'number') this.stoneCarry = d.stoneCarry;
            if (typeof d.lastSignDay === 'string') this.lastSignDay = d.lastSignDay;
            if (typeof d.woodTimes === 'number') this.woodTimes = d.woodTimes;
            if (typeof d.plantTimes === 'number') this.plantTimes = d.plantTimes;
            if (typeof d.meditateExp === 'number') this.meditateExp = d.meditateExp;
            if (Array.isArray(d.fields)) {
                const valid = d.fields.filter((f) => f === 'normal' || f === 'locked' || f === 'fertile');
                if (valid.length > 0) this.fields = valid;
            }
            if (d.seeds && typeof d.seeds === 'object') {
                const next: Record<string, number> = {};
                for (const k of Object.keys(d.seeds)) {
                    const v = d.seeds[k];
                    if (typeof v === 'number' && v > 0) next[k] = Math.floor(v);
                }
                this.seeds = next;
            }
            // 旧存档的种子目录/数量（v1 占位目录、v2 已被种空）统一补成默认 3 颗灵麦
            const ver = typeof d.ver === 'number' ? d.ver : 1;
            if (ver < 3) this.seeds = { lingmai: 3 };
            if (d.crops && typeof d.crops === 'object') {
                const next: Record<string, { seed: string; plantedAt: number }> = {};
                for (const k of Object.keys(d.crops)) {
                    const v = d.crops[k];
                    if (v && typeof v.seed === 'string' && typeof v.plantedAt === 'number') {
                        next[k] = { seed: v.seed, plantedAt: v.plantedAt };
                    }
                }
                this.crops = next;
            }
        } catch (e) {
            // 数据损坏时用默认值
        }
        // 修为不超过当前境界的突破上限（旧存档可能带着超出的数值）
        this.exp = Math.min(this.exp, this.need);
        this.stamina = Math.min(this.stamina, this.staminaMax);

        this.ensureTrailingLockedField();

        // 调试：固定成随时可突破的状态
        this.applyBreakTestState();
    }
}

export const player = new PlayerState();
