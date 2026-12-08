import { sys } from 'cc';
import { GAME_CONFIG, debugOn } from '../constants/game-config';
import { REALMS, DEFAULT_REALM_INDEX, realmAt, isBigBreak } from '../constants/realms';
import { SEEDS } from '../constants/seeds';
import { cropRipeSec } from '../constants/crops';
import { FOREST_AREAS, ForestAreaDef } from '../constants/forest-areas';
import { WATER_AREAS, WaterAreaDef } from '../constants/water-areas';

const SAVE_KEY = 'yijianrudao_player_v1';
/** 存档结构版本：改动默认背包/田地数据时 +1，读档时做一次性迁移 */
const SAVE_VERSION = 10;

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
    /** 活跃任务进度所属日期（跨天刷新） */
    taskDay?: string;
    /** 今日已领取过的活跃任务 */
    taskDone?: Record<string, boolean>;
    /** 灵域·百草园田地状态，末尾始终有一块 locked */
    fields?: string[];
    /** 种子背包：id → 数量 */
    seeds?: Record<string, number>;
    /** 百草园作物：田格下标 → { 种子, 种下时间 } */
    crops?: Record<string, { seed: string; plantedAt: number }>;
    /** 离线自动收获开关 */
    offlineAutoHarvest?: boolean;
    /** 青木林：区域 id → { since, round } */
    forests?: Record<string, { since: number | null; round: number }>;
    /** 碧水潭：水域 id → { since, round } */
    waters?: Record<string, { since: number | null; round: number }>;
    /** 通用材料背包 */
    items?: Record<string, number>;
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
    wood = 150;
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

    /** 种子背包（id → 数量）；每种作物一颗种子，开局各给几颗 */
    seeds: Record<string, number> = {
        linggu: 3,
        lushui_bohe: 3,
        lingyu_luobo: 3,
        chixia_cao: 3,
        shiwen_tudou: 3,
        yuehua_dao: 3,
        huozao: 3,
    };

    /** 百草园作物：田格下标 → { seed, plantedAt }，阶段按时间现算 */
    crops: Record<string, { seed: string; plantedAt: number }> = {};

    /** 离线自动收获：开启后，下次进游戏时把离线期间已经成熟的作物直接收进仓库 */
    offlineAutoHarvest = false;

    /** 本次冷启动结算掉的离线收获，等灵域页展示后清空 */
    private pendingOfflineHarvest: { count: number; grain: number } | null = null;

    /** 青木林伐木状态：区域 id → { since（本轮起点，null = 停工）, round（本轮已砍到的数量） } */
    forests: Record<string, { since: number | null; round: number }> = {};

    /** 碧水潭垂钓状态：水域 id → { since（本轮起点，null = 收竿）, round（本轮已钓到的数量） } */
    waters: Record<string, { since: number | null; round: number }> = {};

    /** 通用材料背包：物品 id → 数量（青木/灵石等货币不放这里，见 itemCount） */
    items: Record<string, number> = {};

    /** 任务进度（每日刷新，跨天清零） */
    woodTimes = 0;
    plantTimes = 0;
    meditateExp = 0;

    /** 活跃任务进度所属日期（YYYY-M-D）；跨天时进度和完成标记一起清零 */
    taskDay = '';
    /** 今日已完成的活跃任务（领取后置 true，当天不再可领） */
    taskDone: Record<string, boolean> = {};

    /** 灵力（内部保留小数，显示时取整） */
    stamina = 0;
    staminaAt = Date.now();

    constructor() {
        this.stamina = this.staminaMax;
        this.load();
        this.syncStamina();
        this.ensureDailyTasks();
        this.settleOfflineHarvest();
        // 青木林：把离线期间产出的青木补进账
        this.settleForests();
        // 碧水潭：离线期间的钓获同样补进账
        this.settleWaters();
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

    /** 免消耗：只有 devMode + devNoCost 同时打开才跳过校验与扣减 */
    private get noCost(): boolean {
        return debugOn(GAME_CONFIG.devNoCost);
    }

    /** 消耗灵力；不够则返回 false */
    spendStamina(cost: number): boolean {
        this.syncStamina();
        if (this.noCost) return true;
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
        // 任务「打坐」计数 = 真正收到的挂机修为
        this.meditateExp += exp;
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

    /** 活跃任务每日刷新：跨天就把三项进度清零、完成标记清空 */
    private ensureDailyTasks() {
        const key = this.todayKey();
        if (this.taskDay === key) return;
        this.taskDay = key;
        this.woodTimes = 0;
        this.plantTimes = 0;
        this.meditateExp = 0;
        this.taskDone = {};
        this.save();
    }

    /** 今日这项任务是否已经领过（按钮显示「已完成」并置灰） */
    isTaskDone(kind: 'wood' | 'plant' | 'meditate'): boolean {
        this.ensureDailyTasks();
        return this.taskDone[kind] === true;
    }

    /** 今日签到，返回实际发放的奖励；今天已签过返回 null */
    signToday(): { exp: number; stone: number; wood: number } | null {
        if (this.hasSignedToday()) return null;
        this.lastSignDay = this.todayKey();

        // 修为满了就不发修为，只发灵石和青木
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
        this.ensureDailyTasks();
        if (this.taskDone[kind]) return false;
        if (kind === 'wood') return this.woodTimes >= GAME_CONFIG.woodNeed;
        if (kind === 'plant') return this.plantTimes >= GAME_CONFIG.plantNeed;
        return this.meditateExp >= GAME_CONFIG.meditateNeed;
    }

    claim(kind: 'wood' | 'plant' | 'meditate'): boolean {
        if (!this.canClaim(kind)) return false;
        // 进度不扣减：领完后仍显示「已完成」时那一刻的数值，次日才清零
        if (kind === 'wood') {
            this.wood += GAME_CONFIG.taskRewardWood;
        } else if (kind === 'plant') {
            this.grain += GAME_CONFIG.taskRewardGrain;
        } else {
            this.stone += GAME_CONFIG.taskRewardStone;
        }
        this.taskDone[kind] = true;
        this.save();
        return true;
    }

    /** 任务完成后发的是什么（给界面文案用） */
    taskReward(kind: 'wood' | 'plant' | 'meditate'): { name: string; amount: number } {
        if (kind === 'wood') return { name: '青木', amount: GAME_CONFIG.taskRewardWood };
        if (kind === 'plant') return { name: '灵谷', amount: GAME_CONFIG.taskRewardGrain };
        return { name: '灵石', amount: GAME_CONFIG.taskRewardStone };
    }

    // ---------------------------------------------------------------- 调试

    /**
     * 调试用：把角色固定在炼气三层、修为顶满、材料充足
     * 只在 devMode 打开时生效，上线前记得关
     */
    private applyBreakTestState() {
        if (!debugOn(GAME_CONFIG.debugBreakTest)) return;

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
        if (left <= 0 && !this.noCost) return false;
        if (!this.noCost) this.seeds[seedId] = left - 1;
        this.crops[String(i)] = { seed: seedId, plantedAt: Date.now() };
        // 任务「种植」计数跟着真实播种走
        this.plantTimes += 1;
        this.save();
        return true;
    }

    /** 消耗木材（开发模式不扣），成功返回 true */
    consumeWood(cost: number): boolean {
        if (this.wood < cost && !this.noCost) return false;
        if (!this.noCost) this.wood -= cost;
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

    /** 一株作物从种下到成熟要几秒（与 crop-view 的阶段判定同源） */
    private ripeAfterSec(seedId: string): number {
        return cropRipeSec(seedId);
    }

    setOfflineAutoHarvest(on: boolean) {
        this.offlineAutoHarvest = on;
        this.save();
    }

    /** 离线自动收获是否已解锁（筑基期起开放） */
    get autoHarvestUnlocked(): boolean {
        return this.realmIndex >= GAME_CONFIG.autoHarvestUnlockRealmIndex;
    }

    /**
     * 冷启动结算：开关打开时，把离线期间已经成熟的作物直接收进仓库。
     * 只处理「进游戏这一刻已经熟透」的，在线时仍要手动收。
     */
    private settleOfflineHarvest() {
        if (!this.offlineAutoHarvest || !this.autoHarvestUnlocked) return;

        const now = Date.now();
        let count = 0;
        for (const key of Object.keys(this.crops)) {
            const c = this.crops[key];
            if (!c || now - c.plantedAt < this.ripeAfterSec(c.seed) * 1000) continue;
            delete this.crops[key];
            count += 1;
        }
        if (count === 0) return;

        const grain = count * GAME_CONFIG.cropHarvestGrain;
        this.grain += grain;
        this.pendingOfflineHarvest = { count, grain };
        this.save();
    }

    /** 取走离线收获的提示数据（取一次就清空，避免每次进灵域都弹） */
    takeOfflineHarvest(): { count: number; grain: number } | null {
        const r = this.pendingOfflineHarvest;
        this.pendingOfflineHarvest = null;
        return r;
    }

    // ---------------------------------------------------------------- 青木林

    private areaOf(id: string): ForestAreaDef | null {
        for (const a of FOREST_AREAS) {
            if (a.id === id) return a;
        }
        return null;
    }

    /** 每个区域都要有一条状态，读档/首次进游戏时补齐 */
    private ensureForests() {
        for (const a of FOREST_AREAS) {
            if (!this.forests[a.id]) this.forests[a.id] = { since: null, round: 0 };
        }
    }

    /** 仓库上限：随境界提高 */
    forestCap(id: string): number {
        const a = this.areaOf(id);
        if (!a) return 0;
        return a.capBase + this.realmIndex * a.capPerRealm;
    }

    forestUnlocked(id: string): boolean {
        const a = this.areaOf(id);
        return a ? this.realmIndex >= a.unlockRealmIndex : false;
    }

    /** 是否正在砍 */
    forestChopping(id: string): boolean {
        const st = this.forests[id];
        return !!st && st.since !== null;
    }

    /** 某物品的数量：货币类直接读玩家字段，其余读材料背包 */
    itemCount(id: string): number {
        if (id === 'wood') return this.wood;
        if (id === 'stone') return this.stone;
        if (id === 'grain' || id === 'linggu') return this.grain;
        if (id === 'demonCore') return this.demonCore;
        return this.items[id] || 0;
    }

    /** 加物品：货币类记到玩家字段，其余进材料背包 */
    addItem(id: string, amount: number) {
        if (amount <= 0) return;
        if (id === 'wood') this.wood += amount;
        else if (id === 'stone') this.stone += amount;
        else if (id === 'grain') this.grain += amount;
        else if (id === 'demonCore') this.demonCore += amount;
        else this.items[id] = (this.items[id] || 0) + amount;
    }

    /**
     * 把「已经产出但还没入账」的掉落立刻发到玩家身上，并推进本轮计数。
     * 每一份产出都可能按 critRate 暴击，额外掉一个稀有物。
     * 到本轮上限就自动结束（按钮回到「开始砍伐」）。
     * 每帧、读档、停止前都会调，所以离线期间的产出也会在下次进游戏时补齐。
     */
    settleForest(id: string) {
        const a = this.areaOf(id);
        const st = this.forests[id];
        if (!a || !st || st.since === null) return;

        const cap = this.forestCap(id);
        const due = Math.min(cap, Math.floor((Date.now() - st.since) / 1000 / a.secondsPerItem));
        if (due <= st.round) return;

        const gained = due - st.round;
        for (let i = 0; i < gained; i += 1) {
            this.addItem(a.dropItemId, 1);
            if (Math.random() < a.critRate) this.addItem(a.rareItemId, 1);
        }
        // 砍下一份木材 = 一次砍伐，计入仙府的每日「伐木」任务（跨天先重置再累加）
        this.ensureDailyTasks();
        this.woodTimes += gained;
        st.round = due;
        if (st.round >= cap) st.since = null;
        this.save();
    }

    /** 所有区域一起结算（进游戏时清一遍离线产出） */
    settleForests() {
        for (const a of FOREST_AREAS) this.settleForest(a.id);
    }

    /** 本轮已砍伐的数量 */
    forestRound(id: string): number {
        const st = this.forests[id];
        return st ? st.round : 0;
    }

    /** 本轮是否已经砍满（自动停工） */
    forestRoundFull(id: string): boolean {
        return this.forestRound(id) >= this.forestCap(id);
    }

    /** 当前这一份青木的进度 0~1，给进度条用 */
    forestItemProgress(id: string): number {
        const a = this.areaOf(id);
        const st = this.forests[id];
        if (!a || !st) return 0;
        if (this.forestRoundFull(id)) return 1;
        if (st.since === null) return 0;
        const sec = (Date.now() - st.since) / 1000;
        return (sec % a.secondsPerItem) / a.secondsPerItem;
    }

    /** 当前这一份已经走了几秒 */
    forestItemSeconds(id: string): number {
        const a = this.areaOf(id);
        const st = this.forests[id];
        if (!a || !st || st.since === null) return 0;
        return ((Date.now() - st.since) / 1000) % a.secondsPerItem;
    }

    /**
     * 筑基之前只能同时砍一处：除自己以外还有别的区域在砍才返回 true。
     * 砍满会自动停工，所以不存在「满了还占名额」的情况。
     */
    forestBusyByOther(id: string): boolean {
        if (this.realmIndex >= GAME_CONFIG.forestMultiChopRealmIndex) return false;
        for (const a of FOREST_AREAS) {
            if (a.id === id) continue;
            if (this.forestChopping(a.id)) return true;
        }
        return false;
    }

    /** 开始新一轮：扣灵力、重置本轮计数；已在砍或未解锁返回 false */
    startForest(id: string): boolean {
        if (!this.forestUnlocked(id) || this.forestChopping(id)) return false;
        if (this.forestBusyByOther(id)) return false;
        if (!this.spendStamina(GAME_CONFIG.forestStartStamina)) return false;
        const st = this.forests[id];
        if (st) {
            st.since = Date.now();
            st.round = 0;
        }
        this.save();
        return true;
    }

    /** 停止：先把已产出的入账，再结束这一轮（本轮计数保留到下次开始） */
    stopForest(id: string) {
        const st = this.forests[id];
        if (!st || st.since === null) return;
        this.settleForest(id);
        st.since = null;
        this.save();
    }

    // ---------------------------------------------------------------- 碧水潭

    private waterAreaOf(id: string): WaterAreaDef | null {
        for (const a of WATER_AREAS) {
            if (a.id === id) return a;
        }
        return null;
    }

    private ensureWaters() {
        for (const a of WATER_AREAS) {
            if (!this.waters[a.id]) this.waters[a.id] = { since: null, round: 0 };
        }
    }

    waterCap(id: string): number {
        const a = this.waterAreaOf(id);
        if (!a) return 0;
        return a.capBase + this.realmIndex * a.capPerRealm;
    }

    waterUnlocked(id: string): boolean {
        const a = this.waterAreaOf(id);
        return a ? this.realmIndex >= a.unlockRealmIndex : false;
    }

    /** 是否正在钓（浮漂已经抛下去） */
    waterFishing(id: string): boolean {
        const st = this.waters[id];
        return !!st && st.since !== null;
    }

    /** 把已经钓到但还没入账的产出发到背包，并推进本轮计数 */
    settleWater(id: string) {
        const a = this.waterAreaOf(id);
        const st = this.waters[id];
        if (!a || !st || st.since === null) return;

        const cap = this.waterCap(id);
        const due = Math.min(cap, Math.floor((Date.now() - st.since) / 1000 / a.secondsPerItem));
        if (due <= st.round) return;

        const gained = due - st.round;
        for (let i = 0; i < gained; i += 1) {
            this.addItem(a.dropItemId, 1);
            if (Math.random() < a.critRate) this.addItem(a.rareItemId, 1);
        }
        st.round = due;
        if (st.round >= cap) st.since = null;
        this.save();
    }

    /** 所有水域一起结算（进游戏时补离线钓获） */
    settleWaters() {
        for (const a of WATER_AREAS) this.settleWater(a.id);
    }

    waterRound(id: string): number {
        const st = this.waters[id];
        return st ? st.round : 0;
    }

    waterRoundFull(id: string): boolean {
        return this.waterRound(id) >= this.waterCap(id);
    }

    /** 当前这一条的进度 0~1 */
    waterItemProgress(id: string): number {
        const a = this.waterAreaOf(id);
        const st = this.waters[id];
        if (!a || !st) return 0;
        if (this.waterRoundFull(id)) return 1;
        if (st.since === null) return 0;
        const sec = (Date.now() - st.since) / 1000;
        return (sec % a.secondsPerItem) / a.secondsPerItem;
    }

    waterItemSeconds(id: string): number {
        const a = this.waterAreaOf(id);
        const st = this.waters[id];
        if (!a || !st || st.since === null) return 0;
        return ((Date.now() - st.since) / 1000) % a.secondsPerItem;
    }

    /** 筑基之前只能同时钓一处 */
    waterBusyByOther(id: string): boolean {
        if (this.realmIndex >= GAME_CONFIG.forestMultiChopRealmIndex) return false;
        for (const a of WATER_AREAS) {
            if (a.id === id) continue;
            if (this.waterFishing(a.id)) return true;
        }
        return false;
    }

    /** 抛竿：扣灵力、重置本轮计数；已在钓或未解锁返回 false */
    startWater(id: string): boolean {
        if (!this.waterUnlocked(id) || this.waterFishing(id)) return false;
        if (this.waterBusyByOther(id)) return false;
        if (!this.spendStamina(GAME_CONFIG.forestStartStamina)) return false;
        const st = this.waters[id];
        if (st) {
            st.since = Date.now();
            st.round = 0;
        }
        this.save();
        return true;
    }

    /** 收竿：先把已钓到的入账，再结束这一轮 */
    stopWater(id: string) {
        const st = this.waters[id];
        if (!st || st.since === null) return;
        this.settleWater(id);
        st.since = null;
        this.save();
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
        if (!this.noCost && (this.wood < wood || this.stone < stone || this.demonCore < core)) {
            return null;
        }

        const from = realmAt(this.realmIndex);
        const staminaFrom = this.staminaMax;
        const levelFrom = this.realmIndex + 1;
        const idleFrom = this.idleExpRate();
        const reward = this.breakReward();

        if (!this.noCost) {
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
        if (debugOn(GAME_CONFIG.debugBreakTest)) {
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
            taskDay: this.taskDay,
            taskDone: { ...this.taskDone },
            fields: this.fields.slice(),
            seeds: { ...this.seeds },
            crops: { ...this.crops },
            offlineAutoHarvest: this.offlineAutoHarvest,
            forests: { ...this.forests },
            waters: { ...this.waters },
            items: { ...this.items },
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
            if (typeof d.offlineAutoHarvest === 'boolean') this.offlineAutoHarvest = d.offlineAutoHarvest;
            if (d.forests && typeof d.forests === 'object') {
                const next: Record<string, { since: number | null; round: number }> = {};
                for (const k of Object.keys(d.forests)) {
                    const v = d.forests[k];
                    if (!v || typeof v !== 'object') continue;
                    next[k] = {
                        since: typeof v.since === 'number' ? v.since : null,
                        round: typeof v.round === 'number' && v.round > 0 ? Math.floor(v.round) : 0,
                    };
                }
                this.forests = next;
            }
            if (d.waters && typeof d.waters === 'object') {
                const nextW: Record<string, { since: number | null; round: number }> = {};
                for (const k of Object.keys(d.waters)) {
                    const v = d.waters[k];
                    if (!v || typeof v !== 'object') continue;
                    nextW[k] = {
                        since: typeof v.since === 'number' ? v.since : null,
                        round: typeof v.round === 'number' && v.round > 0 ? Math.floor(v.round) : 0,
                    };
                }
                this.waters = nextW;
            }
            if (d.items && typeof d.items === 'object') {
                const next: Record<string, number> = {};
                for (const k of Object.keys(d.items)) {
                    const v = d.items[k];
                    if (typeof v === 'number' && v > 0) next[k] = Math.floor(v);
                }
                this.items = next;
            }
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
            if (typeof d.taskDay === 'string') this.taskDay = d.taskDay;
            if (d.taskDone && typeof d.taskDone === 'object') {
                const next: Record<string, boolean> = {};
                for (const k of Object.keys(d.taskDone)) {
                    if (d.taskDone[k] === true) next[k] = true;
                }
                this.taskDone = next;
            }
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
            // 旧存档的种子目录/数量（v1 占位目录、v2 已被种空）统一补成默认 3 颗灵谷
            const ver = typeof d.ver === 'number' ? d.ver : 1;
            if (ver < 3) this.seeds = { linggu: 3 };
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
            // v4：灵麦种子并入灵谷种子（背包只保留灵谷这一种）
            if (ver < 4) {
                const lm = this.seeds['lingmai'];
                if (lm && lm > 0) this.seeds['linggu'] = (this.seeds['linggu'] || 0) + lm;
                delete this.seeds['lingmai'];
                for (const k of Object.keys(this.crops)) {
                    if (this.crops[k].seed === 'lingmai') this.crops[k].seed = 'linggu';
                }
            }
            // v5：新加了 6 种作物，老存档里没有这些 id 的补 3 颗，免得背包里看不到
            if (ver < 5) {
                for (const s of SEEDS) {
                    if (this.seeds[s.id] === undefined) this.seeds[s.id] = 3;
                }
            }
            // v7：境界表从 10 级扩到 55 级，炼气多了「十层（大圆满）」，筑基初期从下标 9 挪到 10
            if (ver < 7 && this.realmIndex >= 9) this.realmIndex += 1;
            // v8：伐木改成「产出一份即入账」，旧的三段式(accum)状态作废，全部重置
            if (ver < 8) this.forests = {};
            // v9：青木林从 5 个林区拆成 9 棵树，区域 id 全换，旧进度对不上新树
            if (ver < 9) this.forests = {};
            // v10：青木林掉落物品 id 改成跟图名一致，旧 id 的数量并到新 id
            if (ver < 10) {
                const RENAMED: Record<string, string> = {
                    chenshuixiang: 'chenshuixiangmu',
                    shuangye: 'shuangyemu',
                    ziwenzhu: 'ziwenlingzhu',
                    liulijinye: 'liulimu',
                };
                for (const from of Object.keys(RENAMED)) {
                    const to = RENAMED[from];
                    if (this.items[from]) {
                        this.items[to] = (this.items[to] || 0) + this.items[from];
                        delete this.items[from];
                    }
                }
            }
        } catch (e) {
            // 数据损坏时用默认值
        }
        // 修为不超过当前境界的突破上限（旧存档可能带着超出的数值）
        this.exp = Math.min(this.exp, this.need);
        this.stamina = Math.min(this.stamina, this.staminaMax);

        this.ensureTrailingLockedField();
        this.ensureForests();
        this.ensureWaters();

        // 调试：固定成随时可突破的状态
        this.applyBreakTestState();
    }
}

export const player = new PlayerState();
