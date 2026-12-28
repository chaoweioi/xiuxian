import { sys } from 'cc';
import { GAME_CONFIG, debugOn } from '../constants/game-config';
import { REALMS, DEFAULT_REALM_INDEX, realmAt, realmTierIndex, realmTierLabel, REALM_TIER_COUNT } from '../constants/realms';
import { cropRipeSec, cropOfSeed, CROPS } from '../constants/crops';
import { SEEDS } from '../constants/seeds';
import { FOREST_AREAS, ForestAreaDef } from '../constants/forest-areas';
import { WATER_AREAS, WaterAreaDef } from '../constants/water-areas';
import { breakPillById, BreakPillDef } from '../constants/breakthrough-pills';
import { breakCostAt, BREAK_SEED_REWARD } from '../constants/tuning';
import { itemById } from '../constants/items';
import { RECIPES, recipeOfItem, pillUsable } from '../constants/recipes';
import { MINES, MineId, mineById, mineCapOfTier } from '../constants/mines';
import {
    RAID_ELITE_DAILY_LIMIT, RAID_ELITE_GUARANTEED_DEMON, RAID_ELITE_REWARD_MULT,
    RaidTargetDef, RaidReward, raidPlayerAttack, raidStaminaCost, raidSweepStaminaCost,
} from '../constants/raid';
import {
    BEASTS, BEAST_SLOTS, BEAST_MAX_LEVEL, beastById, feedEffectOfItem,
    BEAST_SATIETY_DRAIN_MS, BEAST_SATIETY_DRAIN_AMOUNT,
} from '../constants/beasts';
import { buffs } from './buffs';

const SAVE_KEY = 'yijianrudao_player_v1';
/** 存档结构版本：改动默认背包/田地数据时 +1，读档时做一次性迁移 */
const SAVE_VERSION = 25;

/** 一次收获产出的一种物品 */
export interface HarvestGain {
    /** 物品 id（灵谷是 grain） */
    id: string;
    /** 显示名，toast 用 */
    name: string;
    count: number;
}

/** 收一株作物的结果：种子 id + 实际入包的东西 */
export interface HarvestResult {
    seedId: string;
    gains: HarvestGain[];
}

/** 离线报告里的一条砍伐记录 */
export interface OfflineWoodEntry {
    treeName: string;
    treeArt: string;
    /** 本次离线累计砍伐棵数 */
    chops: number;
    dropId: string;
    dropName: string;
    dropCount: number;
    rares: HarvestGain[];
    /** 结算后该树本轮累计进度 / 本轮上限 */
    round: number;
    cap: number;
}

/** 离线报告里的一条垂钓记录 */
export interface OfflineFishEntry {
    fishName: string;
    fishArt: string;
    /** 本次离线累计抛竿次数（无论是否上鱼） */
    casts: number;
    fishId: string;
    fishCount: number;
    rares: HarvestGain[];
    /** 结算后该水域本轮累计进度 / 本轮上限 */
    round: number;
    cap: number;
}

/** 冷启动时结算出来的上次离线收益，进游戏后弹框展示一次 */
/** 万兽栏里一只已拥有灵兽的成长状态 */
export interface BeastOwnedState {
    level: number;
    intimacy: number;
    satiety: number;
    deployed: boolean;
    /** 上次结算饱食度消耗的基准时间戳 */
    satietyAt: number;
}

/** 灵兽特产产出的计时起点 */
export interface BeastProduceState {
    since: number;
}

export interface OfflineReport {
    /** 离线时长（毫秒） */
    offlineMs: number;
    /** 百草园离线自动收获 */
    plant: HarvestGain[];
    /** 青木林离线砍伐 */
    wood: OfflineWoodEntry[];
    /** 碧水潭离线垂钓 */
    fish: OfflineFishEntry[];
    /** 丹房离线炼成的丹药 */
    craft: HarvestGain[];
    /** 离线期间挂机新增的修为（仍为待收取状态，不自动入账） */
    idleExp: number;
    /** 离线期间挂机新增的灵石（待收取） */
    idleStone: number;
}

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
    /** 已解锁的种子：id → true（未解锁的即使有数量也不能种） */
    unlockedSeeds?: Record<string, boolean>;
    /** 百草园作物：田格下标 → { 种子, 种下时间 } */
    crops?: Record<string, { seed: string; plantedAt: number }>;
    /** 离线自动收获开关 */
    offlineAutoHarvest?: boolean;
    /** 青木林：区域 id → { since, round } */
    forests?: Record<string, { since: number | null; round: number }>;
    /** 碧水潭：水域 id → { since, round（已钓获）, casts（已抛竿次数） } */
    waters?: Record<string, { since: number | null; round: number; casts?: number }>;
    /** 灵脉矿洞：灵脉 id → 等级 */
    mines?: Record<string, number>;
    /** 万兽栏：栏位下标 → 灵兽 id（'' 为空闲） */
    beastSlots?: string[];
    /** 万兽栏：灵兽 id → 成长状态 */
    beasts?: Record<string, BeastOwnedState>;
    /** 万兽栏：灵兽 id → 特产产出计时起点 */
    beastProduce?: Record<string, BeastProduceState>;
    /** 讨伐：已通关妖兽 */
    raidCleared?: Record<string, boolean>;
    /** 讨伐：精英次数所属日期 */
    raidEliteDay?: string;
    /** 讨伐：今日已用精英次数 */
    raidEliteCount?: number;
    /** 丹房：正在炼制的丹方名（同时只能炼一种） */
    craftingId?: string | null;
    /** 丹房：这一炉的开炉时间戳（算进度用） */
    craftingStartAt?: number | null;
    /** 丹房：这一炉实际扣掉的材料（停止炼制时原样退回） */
    craftingCost?: Array<{ id: string; count: number }>;
    /** 通用材料背包 */
    items?: Record<string, number>;
    /** 本次落盘的时间戳（云存档比新旧用；老存档没有就是 0） */
    savedAt?: number;
}

/** 活跃任务的一项奖励（界面显示与领取入账共用） */
export interface TaskRewardItem {
    /** 入包物品 id */
    id: string;
    name: string;
    count: number;
    /** bundles/plants 下的图名 */
    art?: string;
    /** resources/icon 下的图标名（如灵石） */
    resourceIcon?: string;
}

/** 一次突破的前后对比数据，给结算面板用 */
export interface BreakResult {
    realmFrom: string;
    realmTo: string;
    staminaFrom: number;
    staminaTo: number;
    /** 突破前修为上限；突破后上限见 expNeed */
    needFrom: number;
    expNeed: number;
    /** 打坐修为 / 秒 */
    speedFrom: number;
    speedTo: number;
    /** 灵力恢复 / 秒 */
    recoveryFrom: number;
    recoveryTo: number;
    /** 结算面板：星级（炼气一层=1 … 筑基初期=10） */
    levelFrom: number;
    levelTo: number;
    /** 挂机修为 / 时 */
    idleFrom: number;
    idleTo: number;
    /** 突破赏赐 */
    rewardWood: number;
    rewardStone: number;
    /** 突破赏赐里额外赠送的种子（每种作物各 BREAK_SEED_REWARD 颗） */
    rewardSeeds: Array<{ seedId: string; name: string; art: string; count: number }>;
    /** 突破前超出当前境界所需的修为 */
    carryExp: number;
    /** 本次转结使用的比例（0~1） */
    carryRate: number;
    /** 实际转结到新境界的修为 */
    carryGained: number;
    /** 转结目标境界名 */
    carryRealm: string;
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
    /** 妖丹（讨伐玩法产出；已不参与突破，突破改要破境丹） */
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

    /** 种子背包（id → 数量）；每种作物一颗种子，开局只给炼气期的两种（开发期会按境界自动补） */
    seeds: Record<string, number> = {
        linggu: 3,
        qingyu_luobo: 3,
    };

    /** 已解锁的种子（id → true）；新档全部未解锁，需要玩家花灵石解锁 */
    unlockedSeeds: Record<string, boolean> = {};

    /** 百草园作物：田格下标 → { seed, plantedAt }，阶段按时间现算 */
    crops: Record<string, { seed: string; plantedAt: number }> = {};

    /** 离线自动收获：开启后，下次进游戏时把离线期间已经成熟的作物直接收进仓库 */
    offlineAutoHarvest = false;

    /** 本次冷启动结算掉的离线收获，等灵域页展示后清空 */
    private pendingOfflineHarvest: { count: number; gains: HarvestGain[] } | null = null;

    /** 冷启动结算期间的采集器：只在这个阶段记录，在线 settle 不记录 */
    private offlineCapture: {
        plant: HarvestGain[];
        craft: HarvestGain[];
        wood: Record<string, OfflineWoodEntry>;
        fish: Record<string, OfflineFishEntry>;
    } | null = null;
    /** 冷启动结算完的离线报告，弹框取一次后清空 */
    private pendingOfflineReport: OfflineReport | null = null;

    /** 青木林伐木状态：区域 id → { since（本轮起点，null = 停工）, round（本轮已砍到的数量） } */
    forests: Record<string, { since: number | null; round: number }> = {};

    /** 碧水潭垂钓状态：水域 id → { since（本轮起点，null = 收竿）, round（已钓获）, casts（已抛竿次数） } */
    waters: Record<string, { since: number | null; round: number; casts: number }> = {};

    /** 灵脉矿洞：灵脉 id → 当前等级（新档默认 0 = 未解锁） */
    mines: Record<string, number> = {};

    /** 万兽栏：栏位下标 → 灵兽 id（'' 为空闲） */
    beastSlots: string[] = [];
    /** 万兽栏：灵兽 id → 成长状态 */
    beasts: Record<string, BeastOwnedState> = {};
    /** 万兽栏：灵兽 id → 特产产出计时起点 */
    beastProduce: Record<string, BeastProduceState> = {};

    /** 讨伐：已通关的妖兽 id → true */
    raidCleared: Record<string, boolean> = {};
    /** 讨伐：精英次数所属日期（YYYY-M-D） */
    raidEliteDay = '';
    /** 讨伐：今日已用精英次数 */
    raidEliteCount = 0;

    /** 丹房：正在炼制的丹方名（null = 没在炼；同时只允许一种） */
    craftingId: string | null = null;

    /** 丹房：这一炉的开炉时间戳，配 craftingId 算进度 */
    craftingStartAt: number | null = null;

    /** 丹房：这一炉实际扣掉的材料清单，停止炼制时原样退回（空 = 没有记录，退不了） */
    craftingCost: Array<{ id: string; count: number }> = [];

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
        // 离线时长要在任何收尾存档之前取（ensureDailyTasks 等会刷新 savedAt）
        const bootAt = Date.now();
        const offlineMs = this.hadLocalSave && this.savedAt > 0
            ? Math.max(0, bootAt - this.savedAt)
            : 0;
        const idleGain = this.calcOfflineIdleGain(offlineMs);

        this.syncStamina();
        this.ensureDailyTasks();
        // 冷启动结算期间把所有进账按类别收集进离线报告
        this.offlineCapture = { plant: [], craft: [], wood: {}, fish: {} };
        this.settleOfflineHarvest();
        // 青木林：把离线期间产出的青木补进账
        this.settleForests();
        // 碧水潭：离线期间的钓获同样补进账
        this.settleWaters();
        // 丹房：离线期间炼完的那一炉直接结算入包
        this.settleOfflineCraft();
        this.finishOfflineReport(offlineMs, idleGain);
        // 万兽栏：已放入的产出型灵兽把离线期间的特产补进背包
        this.settleBeasts();
    }

    /** 离线期间炼制完成：进度已满就出丹入包并记进离线报告 */
    private settleOfflineCraft() {
        const id = this.craftingId;
        if (!id || !this.craftingStartAt) return;
        const def = RECIPES.find((r) => r.name === id);
        if (!def) return;
        const elapsed = (Date.now() - this.craftingStartAt) / 1000;
        if (elapsed < def.craftSeconds) return;
        this.finishCraft();
        this.addItem(def.output.id, def.output.count);
        const out = itemById(def.output.id);
        if (this.offlineCapture) this.addOfflineGain(this.offlineCapture.craft, def.output.id, out ? out.name : def.name, def.output.count);
        this.save();
    }

    /** 把一条产出合并进一个 HarvestGain 列表（同 id 累加数量） */
    private addOfflineGain(list: HarvestGain[], id: string, name: string, count: number) {
        if (count <= 0) return;
        const hit = list.find((g) => g.id === id);
        if (hit) hit.count += count;
        else list.push({ id, name, count });
    }

    private offlineWoodOf(a: ForestAreaDef): OfflineWoodEntry | null {
        if (!this.offlineCapture) return null;
        let e = this.offlineCapture.wood[a.id];
        if (!e) {
            e = {
                treeName: a.treeName, treeArt: a.treeArt, chops: 0,
                dropId: a.dropItemId, dropName: a.dropName, dropCount: 0,
                rares: [], round: 0, cap: 0,
            };
            this.offlineCapture.wood[a.id] = e;
        }
        return e;
    }

    private offlineFishOf(a: WaterAreaDef): OfflineFishEntry | null {
        if (!this.offlineCapture) return null;
        let e = this.offlineCapture.fish[a.id];
        if (!e) {
            e = {
                fishName: a.fishName, fishArt: a.fishArt, casts: 0,
                fishId: a.dropItemId, fishCount: 0, rares: [], round: 0, cap: 0,
            };
            this.offlineCapture.fish[a.id] = e;
        }
        return e;
    }

    /** 离线期间新增的挂机修为/灵石（按离线秒数、8 小时上限与当前境界/灵脉速率估算，不自动入账） */
    private calcOfflineIdleGain(offlineMs: number): { exp: number; stone: number } {
        if (offlineMs <= 0) return { exp: 0, stone: 0 };
        const bootAt = Date.now();
        const savedAt = bootAt - offlineMs;
        const capSec = this.capSec;
        const prevSec = Math.max(0, Math.min(capSec, (savedAt - this.idleStart) / 1000));
        const totalSec = Math.max(0, Math.min(capSec, (bootAt - this.idleStart) / 1000));
        const deltaSec = Math.max(0, totalSec - prevSec);
        return {
            exp: Math.floor(deltaSec * this.cultivateSpeed() * buffs.multOf('expGain')),
            stone: Math.floor(deltaSec / 3600 * this.idleStonePerHour()),
        };
    }

    private finishOfflineReport(offlineMs: number, idleGain: { exp: number; stone: number }) {
        const cap = this.offlineCapture;
        const plant = cap ? cap.plant : [];
        const craft = cap ? cap.craft : [];
        const wood = cap ? Object.keys(cap.wood).map((k) => cap.wood[k]) : [];
        const fish = cap ? Object.keys(cap.fish).map((k) => cap.fish[k]) : [];
        // 离线超过 5 分钟才弹离线收益框
        if (offlineMs > 5 * 60 * 1000) {
            this.pendingOfflineReport = {
                offlineMs, plant, wood, fish, craft,
                idleExp: idleGain.exp,
                idleStone: idleGain.stone,
            };
        }
        this.offlineCapture = null;
    }

    /** 取走冷启动离线报告（取一次就清空） */
    takeOfflineReport(): OfflineReport | null {
        const r = this.pendingOfflineReport;
        this.pendingOfflineReport = null;
        return r;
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

    /** 每秒恢复的灵力（按当前境界，见 realms.ts 的 recovery；含回灵脉加成） */
    regenPerSecond(): number {
        return realmAt(this.realmIndex).recovery * this.mineRegenMultiplier();
    }

    /** 每分钟恢复量（兼容旧调用，= 每秒 × 60） */
    regenPerMinute(): number {
        return this.regenPerSecond() * 60;
    }

    /** 每小时恢复量（= 每秒 × 3600） */
    regenPerHour(): number {
        return this.regenPerSecond() * 3600;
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
        this.stamina = Math.min(max, this.stamina + dt * this.regenPerSecond());
        this.staminaAt = now;
    }

    // ---------------------------------------------------------------- 灵脉矿洞

    /** 某条灵脉当前等级（0 = 未解锁，新档默认未解锁） */
    mineLevel(id: MineId): number {
        const lv = this.mines[id];
        return typeof lv === 'number' ? lv : 0;
    }

    /** 当前大境界允许的灵脉等级上限 */
    mineRealmCap(): number {
        return mineCapOfTier(realmTierIndex(this.realmIndex));
    }

    /** 某条灵脉从当前等级升下一级要多少灵石（0 级 = 解锁费；满级返回 0） */
    mineUpgradeCost(id: MineId): number {
        const def = mineById(id);
        if (!def) return 0;
        const lv = this.mineLevel(id);
        if (lv >= def.levels.length) return 0;
        return def.levels[lv].cost;
    }

    /** 某条灵脉当前带来的加成比例（读当前等级对应的数组对象） */
    mineBonusOf(id: MineId): number {
        const def = mineById(id);
        if (!def) return 0;
        const lv = this.mineLevel(id);
        return lv > 0 && lv <= def.levels.length ? def.levels[lv - 1].effect : 0;
    }

    /** 聚灵脉：修为获取倍率 */
    mineExpMultiplier(): number {
        return 1 + this.mineBonusOf('juling');
    }

    /** 回灵脉：灵力恢复倍率 */
    mineRegenMultiplier(): number {
        return 1 + this.mineBonusOf('huiling');
    }

    /** 两条灵脉当前灵石产出的合计（/小时） */
    mineStonePerHour(): number {
        let total = 0;
        for (const def of MINES) {
            const lv = this.mineLevel(def.id);
            if (lv > 0 && lv <= def.levels.length) total += def.levels[lv - 1].stonePerHour;
        }
        return total;
    }

    /** 挂机灵石每小时总产出（当前境界基础 + 矿洞） */
    idleStonePerHour(): number {
        return realmAt(this.realmIndex).stonePerHour + this.mineStonePerHour();
    }

    /** 点升级：校验满级 / 境界上限 / 灵石，足够就扣灵石并升 1 级（0→1 即解锁） */
    upgradeMine(id: MineId): 'ok' | 'invalid' | 'max' | 'locked' | 'stone' {
        const def = mineById(id);
        if (!def) return 'invalid';
        const lv = this.mineLevel(id);
        if (lv >= def.levels.length) return 'max';
        if (lv >= this.mineRealmCap()) return 'locked';
        const cost = this.mineUpgradeCost(id);
        if (this.stone < cost) return 'stone';
        this.stone -= cost;
        this.mines[id] = lv + 1;
        this.save();
        return 'ok';
    }

    private ensureMines() {
        for (const def of MINES) {
            const lv = this.mineLevel(def.id);
            this.mines[def.id] = Math.max(0, Math.min(def.levels.length, Math.floor(lv)));
        }
    }

    // ---------------------------------------------------------------- 万兽栏

    private ensureBeasts() {
        const slots: string[] = [];
        for (let i = 0; i < BEAST_SLOTS.length; i += 1) {
            const raw = Array.isArray(this.beastSlots) ? this.beastSlots[i] : '';
            slots.push(typeof raw === 'string' && beastById(raw) ? raw : '');
        }
        this.beastSlots = slots;

        const next: Record<string, BeastOwnedState> = {};
        for (const def of BEASTS) {
            const raw = this.beasts[def.id];
            const level = raw && typeof raw.level === 'number'
                ? Math.floor(raw.level) : def.baseLevel;
            const intimacy = raw && typeof raw.intimacy === 'number'
                ? raw.intimacy : def.baseIntimacy;
            const satiety = raw && typeof raw.satiety === 'number'
                ? raw.satiety : def.baseSatiety;
            const satietyAt = raw && typeof raw.satietyAt === 'number'
                ? raw.satietyAt : Date.now();
            next[def.id] = {
                level: Math.max(1, Math.min(BEAST_MAX_LEVEL, level)),
                intimacy: Math.max(0, Math.min(100, intimacy)),
                satiety: Math.max(0, Math.min(100, satiety)),
                deployed: !!(raw && raw.deployed),
                satietyAt,
            };
        }
        this.beasts = next;

        // 特产计时：已放入栏位的产出型灵兽必须有起点；未放入的清掉
        const nextProduce: Record<string, BeastProduceState> = {};
        for (const def of BEASTS) {
            if (!def.specialty) continue;
            if (this.beastSlots.indexOf(def.id) < 0) continue;
            const raw = this.beastProduce[def.id];
            nextProduce[def.id] = {
                since: raw && typeof raw.since === 'number' ? raw.since : Date.now(),
            };
        }
        this.beastProduce = nextProduce;
    }

    /** 结算灵兽：饱食度按时间消耗（所有灵兽），已放入栏位的产出型灵兽按 perHour 累计入包 */
    settleBeasts() {
        const now = Date.now();
        for (const def of BEASTS) {
            const st = this.beasts[def.id];
            if (st) {
                const at = typeof st.satietyAt === 'number' ? st.satietyAt : now;
                if (st.satietyAt !== at) {
                    st.satietyAt = at;
                    this.markDirty();
                }
                const ticks = Math.floor((now - at) / BEAST_SATIETY_DRAIN_MS);
                if (ticks > 0) {
                    st.satiety = Math.max(0, st.satiety - ticks * BEAST_SATIETY_DRAIN_AMOUNT);
                    // 即使饱食度已为 0 也推进基准，避免喂食后把空栏期间一次性扣光
                    st.satietyAt = at + ticks * BEAST_SATIETY_DRAIN_MS;
                    this.markDirty();
                }
            }

            const sp = def.specialty;
            if (!sp || sp.perHour <= 0) continue;
            if (this.beastSlots.indexOf(def.id) < 0) continue;
            const rec = this.beastProduce[def.id];
            if (!rec || typeof rec.since !== 'number') {
                this.beastProduce[def.id] = { since: now };
                continue;
            }
            const intervalMs = 3600000 / sp.perHour;
            const due = Math.floor((now - rec.since) / intervalMs);
            if (due <= 0) continue;
            this.addItem(sp.itemId, due);
            rec.since += due * intervalMs;
            this.markDirty();
        }
    }

    /** 栏位是否已按当前大境界解锁 */
    beastSlotUnlocked(slotIndex: number): boolean {
        const slot = BEAST_SLOTS[slotIndex];
        return !!slot && realmTierIndex(this.realmIndex) >= slot.unlockTier;
    }

    /** 把一只暂未放入栏位的灵兽放进指定空栏位 */
    placeBeast(slotIndex: number, beastId: string): boolean {
        if (!this.beastSlotUnlocked(slotIndex)) return false;
        if (!beastById(beastId)) return false;
        if (this.beastSlots[slotIndex]) return false;
        if (this.beastSlots.indexOf(beastId) >= 0) return false;
        this.beastSlots[slotIndex] = beastId;
        const def = beastById(beastId);
        if (def && def.specialty) this.beastProduce[beastId] = { since: Date.now() };
        this.save();
        return true;
    }

    /** 找一只还没被放进任何栏位的灵兽（给空栏位「放入灵兽」用） */
    findUnassignedBeast(): string | null {
        for (const def of BEASTS) {
            if (this.beastSlots.indexOf(def.id) < 0) return def.id;
        }
        return null;
    }

    /** 喂食：按数量消耗灵植/水产，饱食度 / 亲密度按每份效果累加，均不超过 100 */
    feedBeastWithItem(
        beastId: string, itemId: string, count = 1,
    ): 'ok' | 'no-beast' | 'no-item' | 'bad-item' | 'invalid' {
        const st = this.beasts[beastId];
        if (!st) return 'no-beast';
        if (!Number.isInteger(count) || count < 1) return 'invalid';
        const item = itemById(itemId);
        if (!item || (item.category !== '灵药' && item.category !== '水产')) return 'bad-item';
        if (this.itemCount(itemId) < count) return 'no-item';
        const effect = feedEffectOfItem(itemId);
        this.removeItem(itemId, count);
        st.satiety = Math.min(100, st.satiety + effect.satiety * count);
        st.intimacy = Math.min(100, st.intimacy + effect.intimacy * count);
        this.save();
        return 'ok';
    }

    /** 出战 / 休息切换，返回切换后是否出战中 */
    toggleBeastDeployed(beastId: string): boolean {
        const st = this.beasts[beastId];
        if (!st) return false;
        st.deployed = !st.deployed;
        this.save();
        return st.deployed;
    }

    // ---------------------------------------------------------------- 讨伐

    /** 跨天重置精英讨伐次数 */
    private ensureRaidDaily() {
        const key = this.todayKey();
        if (this.raidEliteDay === key) return;
        this.raidEliteDay = key;
        this.raidEliteCount = 0;
        this.save();
    }

    /** 玩家基础攻击：按大境界查表，含讨伐伤害增益（淬体丹等） */
    raidPlayerAttack(): number {
        const base = raidPlayerAttack(realmTierIndex(this.realmIndex));
        return Math.round(base * buffs.multOf('raidDamage'));
    }

    /** 出战灵兽攻击之和（万兽栏 deployed 的灵兽） */
    raidBeastAttack(): number {
        let total = 0;
        for (const def of BEASTS) {
            const st = this.beasts[def.id];
            if (st && st.deployed) total += def.attack;
        }
        return total;
    }

    /** 是否有已出战的灵兽 */
    hasDeployedBeast(): boolean {
        for (const def of BEASTS) {
            const st = this.beasts[def.id];
            if (st && st.deployed) return true;
        }
        return false;
    }

    /** 第一只已出战的灵兽 id（战斗面板取头像用） */
    deployedBeastId(): string | null {
        for (const def of BEASTS) {
            const st = this.beasts[def.id];
            if (st && st.deployed) return def.id;
        }
        return null;
    }

    raidTotalAttack(): number {
        return this.raidPlayerAttack() + this.raidBeastAttack();
    }

    raidTargetUnlocked(target: RaidTargetDef): boolean {
        return realmTierIndex(this.realmIndex) >= target.tier;
    }

    raidTargetCleared(targetId: string): boolean {
        return this.raidCleared[targetId] === true;
    }

    /** 今日剩余精英讨伐次数 */
    raidEliteLeft(): number {
        this.ensureRaidDaily();
        return Math.max(0, RAID_ELITE_DAILY_LIMIT - this.raidEliteCount);
    }

    /** 高出一个大境界后可扫荡低档妖兽 */
    raidCanSweep(target: RaidTargetDef): boolean {
        return this.raidTargetUnlocked(target)
            && realmTierIndex(this.realmIndex) >= target.tier + 1;
    }

    /** 开始讨伐：校验解锁 / 灵力 / 精英次数，并扣除 */
    raidBegin(target: RaidTargetDef, elite: boolean): 'ok' | 'locked' | 'stamina' | 'elite-limit' {
        if (!this.raidTargetUnlocked(target)) return 'locked';
        this.ensureRaidDaily();
        if (elite && this.raidEliteCount >= RAID_ELITE_DAILY_LIMIT) return 'elite-limit';
        const cost = raidStaminaCost(target, elite);
        if (!this.canSpendStamina(cost)) return 'stamina';
        if (!this.spendStamina(cost)) return 'stamina';
        if (elite) {
            this.raidEliteCount += 1;
            this.save();
        }
        return 'ok';
    }

    private rollRewardRange(range: { min: number; max: number }): number {
        const min = Math.max(0, Math.floor(range.min));
        const max = Math.max(min, Math.floor(range.max));
        return min + Math.floor(Math.random() * (max - min + 1));
    }

    /** 结算讨伐奖励并入账（精英奖励翻倍 + 额外保底妖丹），标记已通关 */
    raidSettle(target: RaidTargetDef, elite: boolean): RaidReward {
        const mult = elite ? RAID_ELITE_REWARD_MULT : 1;
        const reward: RaidReward = {
            demonCore: this.rollRewardRange(target.rewards.demonCore) * mult
                + (elite ? RAID_ELITE_GUARANTEED_DEMON : 0),
            fur: this.rollRewardRange(target.rewards.fur) * mult,
            soul: this.rollRewardRange(target.rewards.soul) * mult,
            stone: this.rollRewardRange(target.rewards.stone) * mult,
        };
        this.addItem('demonCore', reward.demonCore);
        this.addItem('lingshou_mao', reward.fur);
        this.addItem('shouhun', reward.soul);
        this.stone += reward.stone;
        this.raidCleared[target.id] = true;
        this.save();
        return reward;
    }

    /** 扫荡：消耗普通档灵力，立刻结算普通奖励并标记通关 */
    raidSweep(target: RaidTargetDef): { ok: boolean; reward?: RaidReward; reason?: 'locked' | 'unavailable' | 'stamina' } {
        if (!this.raidTargetUnlocked(target)) return { ok: false, reason: 'locked' };
        if (!this.raidCanSweep(target)) return { ok: false, reason: 'unavailable' };
        const cost = raidSweepStaminaCost(target);
        if (!this.canSpendStamina(cost) || !this.spendStamina(cost)) return { ok: false, reason: 'stamina' };
        return { ok: true, reward: this.raidSettle(target, false) };
    }

    /** 当前灵力（取整，给 UI） */
    staminaNow(): number {
        this.syncStamina();
        return Math.floor(this.stamina);
    }

    /** 回满剩余秒数 */
    secondsToFull(): number {
        this.syncStamina();
        const perSec = this.regenPerSecond();
        if (perSec <= 0) return 0;
        return Math.ceil(Math.max(0, this.staminaMax - this.stamina) / perSec);
    }

    /** 免消耗：只有 devMode + devNoCost 同时打开才跳过校验与扣减 */
    private get noCost(): boolean {
        return debugOn(GAME_CONFIG.devNoCost);
    }

    /** 灵力免扣：单独一个开发开关（物资免扣不影响灵力，方便验灵力条） */
    private get staminaFree(): boolean {
        return debugOn(GAME_CONFIG.devNoStamina);
    }

    /** 消耗灵力；不够则返回 false（扣成功后广播，UI 可立刻刷新） */
    spendStamina(cost: number): boolean {
        this.syncStamina();
        if (this.staminaFree) return true;
        if (this.stamina < cost) return false;
        this.stamina -= cost;
        this.save();
        this.notifyStamina();
        return true;
    }

    /** 灵力够不够（会先按时间补算回复） */
    canSpendStamina(cost: number): boolean {
        if (this.staminaFree) return true;
        this.syncStamina();
        return this.stamina >= cost;
    }

    /** 清心丹等「灵力消耗 -X%」增益后的实际消耗（至少 1 点） */
    private pillStaminaCost(base: number): number {
        const cut = Math.max(0, buffs.multOf('staminaCost') - 1);
        return Math.max(1, Math.min(base, Math.ceil(base * (1 - Math.min(cut, 0.9)))));
    }

    /**
     * 砍树/钓鱼按产出扣灵力：每份产出扣一次，不单独存档/广播。
     * 调用方结算完统一 markDirty + notifyStamina。
     */
    private payStaminaForItem(cost: number): boolean {
        if (this.staminaFree) return true;
        this.syncStamina();
        if (this.stamina < cost) return false;
        this.stamina -= cost;
        return true;
    }

    /** 灵力变化广播：种植/砍伐/垂钓/炼丹扣完后让灵力条立刻刷新 */
    onStaminaChange(cb: () => void): () => void {
        this.staminaCbs.push(cb);
        return () => {
            const i = this.staminaCbs.indexOf(cb);
            if (i >= 0) this.staminaCbs.splice(i, 1);
        };
    }

    private notifyStamina() {
        for (const cb of this.staminaCbs) {
            try {
                cb();
            } catch (e) {
                console.warn('[player] 灵力回调异常', e);
            }
        }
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

    /** 当前境界的修炼速度：每秒涨多少点修为（realms.ts 的 cultivateSpeed；含聚灵脉加成） */
    cultivateSpeed(): number {
        return (realmAt(this.realmIndex).cultivateSpeed || 0) * this.mineExpMultiplier();
    }

    /** 当前境界的挂机修为产出 / 时（每秒速度 × 3600，给 UI 展示） */
    idleExpRate(): number {
        return this.cultivateSpeed() * 3600;
    }

    /** 当前境界的突破赏赐 */
    breakReward(): { wood: number; stone: number } {
        return {
            wood: GAME_CONFIG.breakRewardWoodBase + this.realmIndex * GAME_CONFIG.breakRewardWoodPerRealm,
            stone: GAME_CONFIG.breakRewardStoneBase + this.realmIndex * GAME_CONFIG.breakRewardStonePerRealm,
        };
    }

    /** 含零头的原始值（未取整）：挂机秒数 × 每秒修为 */
    rawExp(): number {
        return this.elapsedSec() * this.cultivateSpeed() + this.expCarry;
    }

    rawStone(): number {
        return this.elapsedSec() / 3600 * this.idleStonePerHour() + this.stoneCarry;
    }

    /** 修为还能装多少（满了就是 0，不再累计） */
    expRoom(): number {
        return Math.max(0, this.need - this.exp);
    }

    /** 聚气丹等「修为获取 +X%」增益只作用于新产出的挂机修为（不回溯已攒的） */
    private pendingExpRaw(): number {
        return this.elapsedSec() * this.cultivateSpeed() * buffs.multOf('expGain') + this.expCarry;
    }

    /** 超出当前境界所需的修为（突破时按比例转结到下一境界） */
    overflowExp(): number {
        return Math.max(0, this.exp - this.need);
    }

    pendingExp(): number {
        return Math.floor(this.pendingExpRaw());
    }

    pendingStone(): number {
        return Math.floor(this.rawStone());
    }

    collect(): { exp: number; stone: number } {
        const rawE = this.pendingExpRaw();
        const rawS = this.rawStone();

        // 修为不再按当前境界截断：超出部分先存着，突破时按配置比例转结
        const exp = Math.floor(rawE);
        const stone = Math.floor(rawS);
        if (exp <= 0 && stone <= 0) return { exp: 0, stone: 0 };

        this.exp += exp;
        this.stone += stone;
        // 任务「打坐」计数 = 真正收到的挂机修为
        this.meditateExp += exp;
        this.expCarry = rawE - exp;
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
        for (const item of this.taskReward(kind)) {
            this.addItem(item.id, item.count);
        }
        this.taskDone[kind] = true;
        this.save();
        return true;
    }

    /**
     * 任务完成后发什么（界面文案与领取入账共用这一份）：
     * 伐木 → 当前大境界能砍的木材；种植 → 当前大境界解锁的每种作物各 taskCropReward 个；打坐 → 灵石。
     */
    taskReward(kind: 'wood' | 'plant' | 'meditate'): TaskRewardItem[] {
        if (kind === 'wood') {
            const woodId = breakCostAt(this.realmIndex).woodItem || 'wood';
            const def = itemById(woodId);
            return [{
                id: woodId,
                name: def ? def.name : '青木',
                count: GAME_CONFIG.taskRewardWood,
                art: def ? (def.plant || def.icon) : '青木',
            }];
        }
        if (kind === 'plant') {
            const tier = realmTierIndex(this.realmIndex);
            const items: TaskRewardItem[] = [];
            for (const c of CROPS) {
                if (c.unlockRealmTier !== tier) continue;
                const seedId = c.cropId.replace(/^crop_/, '');
                const def = itemById(seedId);
                items.push({
                    id: seedId,
                    name: c.cropName,
                    count: GAME_CONFIG.taskCropReward,
                    art: def ? (def.plant || def.icon) : '',
                });
            }
            return items;
        }
        return [{
            id: 'stone',
            name: '灵石',
            count: GAME_CONFIG.taskRewardStone,
            resourceIcon: '灵石',
        }];
    }

    // ---------------------------------------------------------------- 调试

    /**
     * 调试用：把角色固定在炼气三层、修为顶满、材料充足
     * 只在 devMode 打开时生效，上线前记得关
     */
    private applyBreakTestState() {
        if (!debugOn(GAME_CONFIG.debugBreakTest)) return;

        this.realmIndex = DEFAULT_REALM_INDEX; // 跟新档默认境界一致（炼气一层）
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

    /** 当前大境界序号（0 = 炼气） */
    realmTier(): number {
        return realmTierIndex(this.realmIndex);
    }

    /** 已解锁的田块数量 */
    unlockedFieldCount(): number {
        return this.fields.filter((f) => f !== 'locked').length;
    }

    /**
     * 土地解锁上限：初始 3 块，**每突破一个大境界 +1**。
     * 也就是解锁第 4 块要先到筑基期，第 5 块要到金丹期…
     */
    fieldUnlockLimit(): number {
        return 3 + this.realmTier();
    }

    /** 现在还能不能解锁新土地（木材另算） */
    canUnlockField(): boolean {
        return this.unlockedFieldCount() < this.fieldUnlockLimit();
    }

    /** 被境界卡住时的提示文案：需要突破到哪个大境界 */
    fieldUnlockRequirement(): string {
        const next = Math.min(this.realmTier() + 1, REALM_TIER_COUNT - 1);
        return `需突破至${realmTierLabel(next)}`;
    }

    /** 读档兜底：数组不能为空，且末尾必须留一块未解锁 */
    private ensureTrailingLockedField() {
        if (this.fields.length === 0) {
            this.fields = ['normal', 'normal', 'normal', 'locked'];
            return;
        }
        if (this.fields[this.fields.length - 1] !== 'locked') this.fields.push('locked');
    }

    /** 种子是否已解锁 */
    isSeedUnlocked(seedId: string): boolean {
        return this.unlockedSeeds[seedId] === true;
    }

    /** 当前大境界是否达到解锁该种子的门槛 */
    canUnlockSeed(seedId: string): boolean {
        const c = cropOfSeed(seedId);
        if (!c) return false;
        return realmTierIndex(this.realmIndex) >= c.unlockRealmTier;
    }

    /** 种子单价（解锁价与购买价共用作物表的 seedPrice） */
    seedPrice(seedId: string): number {
        return cropOfSeed(seedId)?.seedPrice ?? 0;
    }

    /**
     * 花灵石解锁一种种子（只解锁，不给种子）。
     * 解锁与购买一律真实扣灵石，不跟 devNoCost 走，方便调试验证经济链路。
     */
    unlockSeed(seedId: string): 'ok' | 'realm' | 'stone' | 'owned' | 'invalid' {
        const c = cropOfSeed(seedId);
        if (!c) return 'invalid';
        if (this.isSeedUnlocked(seedId)) return 'owned';
        if (!this.canUnlockSeed(seedId)) return 'realm';
        if (this.stone < c.seedPrice) return 'stone';
        this.stone -= c.seedPrice;
        this.unlockedSeeds[seedId] = true;
        this.save();
        return 'ok';
    }

    /** 按当前灵石最多能买多少颗该种子（未解锁也按单价算，给快捷购买提示用） */
    maxSeedsAffordable(seedId: string): number {
        const price = this.seedPrice(seedId);
        if (price <= 0) return 0;
        return Math.max(0, Math.floor(this.stone / price));
    }

    /** 快捷购买：已解锁种子按单价扣灵石并入包 */
    buySeed(seedId: string, count: number): 'ok' | 'locked' | 'no-stone' | 'invalid' {
        const c = cropOfSeed(seedId);
        if (!c) return 'invalid';
        if (!this.isSeedUnlocked(seedId)) return 'locked';
        if (!Number.isInteger(count) || count < 1) return 'invalid';
        const total = c.seedPrice * count;
        if (this.stone < total) return 'no-stone';
        this.stone -= total;
        this.seeds[seedId] = (this.seeds[seedId] || 0) + count;
        this.save();
        return 'ok';
    }

    /** 某一格上的作物数据 */
    cropAt(i: number): { seed: string; plantedAt: number } | null {
        return this.crops[String(i)] || null;
    }

    /**
     * 种下一颗种子：扣种子 + 扣灵力（数量看作物配置的 plantStamina）、记录时间、存档。
     * 返回 'ok' / 'no-seed'（种子不足）/ 'no-stamina'（灵力不足），方便 UI 分别提示。
     */
    plantCrop(i: number, seedId: string): 'ok' | 'no-seed' | 'no-stamina' | 'locked' {
        if (!this.isSeedUnlocked(seedId)) return 'locked';
        const left = this.seeds[seedId] || 0;
        if (left <= 0 && !this.noCost) return 'no-seed';
        const cost = this.pillStaminaCost(cropOfSeed(seedId)?.plantStamina ?? 1);
        if (!this.spendStamina(cost)) return 'no-stamina';
        if (!this.noCost) this.seeds[seedId] = left - 1;
        this.crops[String(i)] = { seed: seedId, plantedAt: Date.now() };
        // 任务「种植」计数跟着真实播种走
        this.plantTimes += 1;
        this.save();
        return 'ok';
    }

    /** 消耗木材（开发模式不扣），成功返回 true */
    consumeWood(cost: number): boolean {
        if (this.wood < cost && !this.noCost) return false;
        if (!this.noCost) this.wood -= cost;
        this.save();
        return true;
    }

    /** 收走一格作物：按作物配置产出物品 + 掷种子掉落，返回入包结果（没有则 null） */
    harvestCrop(i: number): HarvestResult | null {
        const c = this.crops[String(i)];
        if (!c) return null;
        delete this.crops[String(i)];
        const gains = this.rollHarvest(c.seed);
        this.save();
        return { seedId: c.seed, gains };
    }

    /** 按种子 id 结算一份产出（在线收、一键收、离线收共用一套规则） */
    private rollHarvest(seedId: string): HarvestGain[] {
        const cfg = cropOfSeed(seedId);
        if (!cfg) return [];

        const lo = Math.max(0, cfg.outputMin);
        const hi = Math.max(lo, cfg.outputMax);
        const n = lo + Math.floor(Math.random() * (hi - lo + 1));
        const gains: HarvestGain[] = [];
        if (n > 0) {
            this.addItem(cfg.outputItemId, n);
            gains.push({ id: cfg.outputItemId, name: cfg.cropName, count: n });
        }
        // 种子掉回背包（数量进 seeds，不进材料背包）
        if (cfg.dropSeed && Math.random() < cfg.seedDropRate) {
            this.seeds[seedId] = (this.seeds[seedId] || 0) + 1;
        }
        return gains;
    }

    /** 把多份产出按物品 id 合并成一张汇总（离线收获 / 一键收获用） */
    mergeGains(list: HarvestGain[]): HarvestGain[] {
        const out: HarvestGain[] = [];
        for (const g of list) {
            const hit = out.find((x) => x.id === g.id);
            if (hit) hit.count += g.count;
            else out.push({ id: g.id, name: g.name, count: g.count });
        }
        return out;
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
        const all: HarvestGain[] = [];
        for (const key of Object.keys(this.crops)) {
            const c = this.crops[key];
            if (!c || now - c.plantedAt < this.ripeAfterSec(c.seed) * 1000) continue;
            delete this.crops[key];
            count += 1;
            all.push(...this.rollHarvest(c.seed));
        }
        if (count === 0) return;

        const gains = this.mergeGains(all);
        if (this.offlineCapture) {
            for (const g of gains) this.addOfflineGain(this.offlineCapture.plant, g.id, g.name, g.count);
        }
        this.pendingOfflineHarvest = { count, gains };
        this.save();
    }

    /** 取走离线收获的提示数据（取一次就清空，避免每次进灵域都弹） */
    takeOfflineHarvest(): { count: number; gains: HarvestGain[] } | null {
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

    /** 灵力变化回调（UI 订阅用） */
    private staminaCbs: Array<() => void> = [];

    /** 加物品：货币类记到玩家字段，其余进材料背包 */
    addItem(id: string, amount: number) {
        if (amount <= 0) return;
        if (id === 'wood') this.wood += amount;
        else if (id === 'stone') this.stone += amount;
        else if (id === 'grain' || id === 'linggu') this.grain += amount;
        else if (id === 'demonCore') this.demonCore += amount;
        else this.items[id] = (this.items[id] || 0) + amount;
    }

    /** 扣物品（内部用，不管够不够）：货币类扣玩家字段，其余扣材料背包 */
    private removeItem(id: string, amount: number) {
        if (amount <= 0) return;
        if (id === 'wood') this.wood = Math.max(0, this.wood - amount);
        else if (id === 'stone') this.stone = Math.max(0, this.stone - amount);
        else if (id === 'grain' || id === 'linggu') this.grain = Math.max(0, this.grain - amount);
        else if (id === 'demonCore') this.demonCore = Math.max(0, this.demonCore - amount);
        else {
            const left = (this.items[id] || 0) - amount;
            if (left > 0) this.items[id] = left;
            else delete this.items[id];
        }
    }

    /**
     * 一次性扣一批材料（炼丹这类「够才扣、不够一个都不扣」的场景）：
     * 先全部校验再统一扣，返回是否成功。**不看 devNoCost**，是实打实的消耗。
     */
    spendItems(list: Array<{ id: string; count: number }>): boolean {
        for (const it of list) {
            if (!it.id || it.count <= 0) continue;
            if (this.itemCount(it.id) < it.count) return false;
        }
        for (const it of list) {
            if (!it.id || it.count <= 0) continue;
            this.removeItem(it.id, it.count);
        }
        this.save();
        return true;
    }

    /**
     * 背包里使用丹药：扣 count 枚，按丹方配置的 use 效果同步到玩家数据并落盘。
     * 回灵 → 立刻回灵力；+修为 → 立刻加修为（不超过当前突破所需）；定时增益 → 写入 buffs。
     */
    usePill(itemId: string, count: number): 'ok' | 'invalid' | 'not-usable' | 'no-item' {
        const def = recipeOfItem(itemId);
        if (!def || !Number.isInteger(count) || count < 1) return 'invalid';
        if (!pillUsable(def)) return 'not-usable';
        if (this.itemCount(itemId) < count) return 'no-item';

        const e = def.use!;
        this.removeItem(itemId, count);
        if (e.kind === 'stamina') {
            this.syncStamina();
            this.stamina = Math.min(this.staminaMax, this.stamina + e.amount * count);
            this.notifyStamina();
        } else if (e.kind === 'exp') {
            this.exp += Math.min(this.expRoom(), e.amount * count);
        } else {
            buffs.add(e.key, e.value, e.minutes * 60 * 1000 * count, def.name, 'pill');
        }
        this.save();
        return 'ok';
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

        // 每产出一份扣一份灵力；不够就停下，这一份不产出
        let gained = 0;
        let stopped = false;
        let offlineEntry: OfflineWoodEntry | null = null;
        for (let i = st.round; i < due; i += 1) {
            if (!this.payStaminaForItem(this.pillStaminaCost(a.startStamina))) {
                stopped = true;
                break;
            }
            this.addItem(a.dropItemId, 1);
            if (!offlineEntry) offlineEntry = this.offlineWoodOf(a);
            if (offlineEntry) {
                offlineEntry.chops += 1;
                offlineEntry.dropCount += 1;
            }
            // 稀有掉落用确定性骰子：同一份产出（区域 + 序号）永远同一个结果，
            // 这样「结算 → 回滚 → 重算」是幂等的，不会因为杀进程重摇而白得稀有物
            if (this.rollCrit(a.id, i, a.critRate)) {
                this.addItem(a.rareItemId, 1);
                const rare = itemById(a.rareItemId);
                if (offlineEntry) this.addOfflineGain(offlineEntry.rares, a.rareItemId, rare ? rare.name : a.rareItemId, 1);
            }
            gained += 1;
        }
        if (gained === 0 && !stopped) return;
        st.round += gained;
        if (stopped || st.round >= cap) st.since = null;
        if (offlineEntry) {
            offlineEntry.round = st.round;
            offlineEntry.cap = cap;
        }
        if (gained > 0) {
            // 砍下一份木材 = 一次砍伐，计入仙府的每日「伐木」任务（跨天先重置再累加）
            this.ensureDailyTasks();
            this.woodTimes += gained;
            this.notifyStamina();
        }
        // 这些字段都能由 since/round 重新推导，不急着落盘，交给 GlobalRoot 的 flush
        this.markDirty();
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
     * 同一时间只能砍一棵：除自己以外还有别处正在砍就返回 true。
     * （以前筑基期后允许多处同时砍，现在不论境界都只允许一处；砍满自动停工，不会占名额）
     */
    forestBusyByOther(id: string): boolean {
        for (const a of FOREST_AREAS) {
            if (a.id === id) continue;
            if (this.forestChopping(a.id)) return true;
        }
        return false;
    }

    /** 开始新一轮：重置本轮计数；不预扣灵力，每产出一份时再扣；已在砍或未解锁返回 false */
    startForest(id: string): boolean {
        if (!this.forestUnlocked(id) || this.forestChopping(id)) return false;
        if (this.forestBusyByOther(id)) return false;
        // 容器缺失（理论上 finalizeSaveState 已补齐）
        const st = this.forests[id];
        if (!st) return false;
        // 至少够扣第一份产出才允许开始（不预扣，产出时再扣）
        if (!this.canSpendStamina(this.pillStaminaCost(this.areaOf(id)?.startStamina ?? 1))) return false;
        st.since = Date.now();
        st.round = 0;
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
            if (!this.waters[a.id]) this.waters[a.id] = { since: null, round: 0, casts: 0 };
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

    /** 把已经抛竿但还没结算的次发给到背包：每次抛竿都扣灵力，按 catchRate 决定是否上鱼 */
    settleWater(id: string) {
        const a = this.waterAreaOf(id);
        const st = this.waters[id];
        if (!a || !st || st.since === null) return;

        const cap = this.waterCap(id);
        const due = Math.floor((Date.now() - st.since) / 1000 / a.secondsPerItem);
        if (due <= st.casts) return;

        let casts = 0;
        let stopped = false;
        let offlineEntry: OfflineFishEntry | null = null;
        for (let i = st.casts; i < due; i += 1) {
            if (st.round >= cap) {
                stopped = true;
                break;
            }
            // 抛竿即扣灵力：不管这一竿有没有上鱼
            if (!this.payStaminaForItem(this.pillStaminaCost(a.startStamina))) {
                stopped = true;
                break;
            }
            casts += 1;
            st.casts = i + 1;
            if (!offlineEntry) offlineEntry = this.offlineFishOf(a);
            if (offlineEntry) offlineEntry.casts += 1;

            // 上鱼判定：确定性骰子，同一竿永远同一个结果
            if (!this.rollCrit(`${a.id}#catch`, i, a.catchRate)) continue;

            st.round += 1;
            this.addItem(a.dropItemId, 1);
            if (offlineEntry) {
                offlineEntry.fishCount += 1;
                offlineEntry.fishId = a.dropItemId;
            }
            // 每上一条，按 critRate 额外掉一个稀有物
            if (this.rollCrit(a.id, i, a.critRate)) {
                this.addItem(a.rareItemId, 1);
                const rare = itemById(a.rareItemId);
                if (offlineEntry) this.addOfflineGain(offlineEntry.rares, a.rareItemId, rare ? rare.name : a.rareItemId, 1);
            }
            if (st.round >= cap) {
                stopped = true;
                break;
            }
        }
        if (offlineEntry) {
            offlineEntry.round = st.round;
            offlineEntry.cap = cap;
        }
        if (casts === 0 && !stopped) return;
        if (stopped || st.round >= cap) st.since = null;
        if (casts > 0) this.notifyStamina();
        this.markDirty();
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

    /** 同一时间只能钓一处：除自己以外还有别处在钓就返回 true（不随境界放宽） */
    waterBusyByOther(id: string): boolean {
        for (const a of WATER_AREAS) {
            if (a.id === id) continue;
            if (this.waterFishing(a.id)) return true;
        }
        return false;
    }

    /** 抛竿：重置本轮计数；不预扣灵力，每钓上一条时再扣；已在钓或未解锁返回 false */
    startWater(id: string): boolean {
        if (!this.waterUnlocked(id) || this.waterFishing(id)) return false;
        if (this.waterBusyByOther(id)) return false;
        // 容器缺失时明确失败（同 startForest）
        const st = this.waters[id];
        if (!st) return false;
        // 至少够扣第一条产出才允许开始（不预扣，产出时再扣）
        if (!this.canSpendStamina(this.waterAreaOf(id)?.startStamina ?? 1)) return false;
        st.since = Date.now();
        st.round = 0;
        st.casts = 0;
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

    // ---------------------------------------------------------------- 丹房

    /** 开始炼制：已有别的丹方在炼就返回 false（同时只能炼一种） */
    startCraft(id: string, cost: Array<{ id: string; count: number }> = []): boolean {
        if (this.craftingId && this.craftingId !== id) return false;
        this.craftingId = id;
        // 换丹方或刚开炉都重新计时（同一炉重复点不会走到这里：按钮此时是「停止」）
        this.craftingStartAt = Date.now();
        // 记下这一炉实际扣掉的材料：中途停止时原样退回去（休闲游戏不做惩罚）
        this.craftingCost = cost.filter((c) => c.id && c.count > 0).map((c) => ({ id: c.id, count: c.count }));
        this.save();
        return true;
    }

    /**
     * 停止炼制：把这一炉扣掉的材料原样退还，返回退还清单（给 UI 做飞回演出）。
     * 老存档（v14 之前开的炉）没有材料清单，退不了，返回空数组。
     */
    stopCraft(): Array<{ id: string; count: number }> {
        if (!this.craftingId) return [];
        const back = this.craftingCost.filter((c) => c.id && c.count > 0).map((c) => ({ id: c.id, count: c.count }));
        for (const c of back) this.addItem(c.id, c.count);
        this.craftingId = null;
        this.craftingStartAt = null;
        this.craftingCost = [];
        this.save();
        return back;
    }

    /** 是否正在炼这一炉 */
    craftingIs(id: string): boolean {
        return this.craftingId === id;
    }

    /** 当前这炉的进度（0~1），seconds 是该丹方的炼制时长 */
    craftProgress(seconds: number): number {
        if (!this.craftingId || !this.craftingStartAt || seconds <= 0) return 0;
        const p = (Date.now() - this.craftingStartAt) / (seconds * 1000);
        return Math.max(0, Math.min(1, p));
    }

    /** 这一炉还剩几秒（向上取整，便于 UI 显示） */
    craftLeftSec(seconds: number): number {
        if (!this.craftingId || !this.craftingStartAt) return 0;
        const left = seconds - (Date.now() - this.craftingStartAt) / 1000;
        return Math.max(0, Math.ceil(left));
    }

    /** 炼制完成：清掉槽位并返回炼的是哪颗丹（产出由丹房那边入包），没有在炼返回 null */
    finishCraft(): string | null {
        const id = this.craftingId;
        if (!id) return null;
        this.craftingId = null;
        this.craftingStartAt = null;
        // 材料已经炼成丹药，清单作废（不能再退）
        this.craftingCost = [];
        this.save();
        return id;
    }

    // ---------------------------------------------------------------- 突破

    /** 最后一次突破的前后数据（结算面板读它） */
    lastBreak: BreakResult | null = null;

    /**
     * 这次突破额外要的那颗破境丹：由 tuning.ts 的 BREAK_COSTS 指定（没填 pill = 不需要）。
     * 指定的丹 id 找不到定义时按不需要处理。
     */
    get breakPillNeed(): { def: BreakPillDef; need: number; have: number } | null {
        if (this.realmIndex >= REALMS.length - 1) return null;
        const id = breakCostAt(this.realmIndex).pill;
        if (!id) return null;
        const def = breakPillById(id);
        if (!def) return null;
        return { def, need: 1, have: this.itemCount(def.id) };
    }

    /** 修为满 + 材料够才突破：扣材料（含破境丹）、境界 +1、修为清零 */
    breakthrough(): BreakResult | null {
        if (this.realmIndex >= REALMS.length - 1) return null;
        if (this.exp < this.need) return null;

        const cost = breakCostAt(this.realmIndex);
        const wood = cost.wood;
        const woodId = cost.woodItem || 'wood';
        const stone = cost.stone;
        // 跨大境界还要一颗对应破境丹
        const pill = this.breakPillNeed;
        if (!this.noCost && (this.itemCount(woodId) < wood || this.stone < stone)) {
            return null;
        }
        if (!this.noCost && pill && pill.have < pill.need) return null;

        const from = realmAt(this.realmIndex);
        const staminaFrom = this.staminaMax;
        const levelFrom = this.realmIndex + 1;
        const idleFrom = this.idleExpRate();
        const reward = this.breakReward();
        // 超出当前境界的修为按本境界配置的比例转结到下一境界
        const carryExp = Math.max(0, this.exp - this.need);
        const carryRate = from.carryRate;
        const carryGained = Math.floor(carryExp * carryRate);

        if (!this.noCost) {
            this.removeItem(woodId, wood);
            this.stone -= stone;
            if (pill) this.removeItem(pill.def.id, pill.need);
        }
        this.realmIndex += 1;
        this.exp = carryGained;
        this.expCarry = 0;
        this.idleStart = Date.now();
        // 新境界灵力上限可能更高，旧的当前值保持不动，只夹到新上限
        this.stamina = Math.min(this.stamina, this.staminaMax);
        // 突破赏赐入账
        this.wood += reward.wood;
        this.stone += reward.stone;

        const to = realmAt(this.realmIndex);
        // 每次突破都按突破后的大境界，赠送该档全部作物的种子各 BREAK_SEED_REWARD 颗
        const rewardSeeds: Array<{ seedId: string; name: string; art: string; count: number }> = [];
        const targetTier = realmTierIndex(this.realmIndex);
        for (const c of CROPS) {
            if (c.unlockRealmTier !== targetTier) continue;
            const seedId = c.cropId.replace(/^crop_/, '');
            const seed = SEEDS.find((s) => s.id === seedId);
            if (!seed) continue;
            this.seeds[seedId] = (this.seeds[seedId] || 0) + BREAK_SEED_REWARD;
            rewardSeeds.push({ seedId, name: seed.name, art: seed.crop, count: BREAK_SEED_REWARD });
        }
        this.save();

        this.lastBreak = {
            realmFrom: from.name,
            realmTo: to.name,
            staminaFrom,
            staminaTo: to.staminaMax,
            needFrom: from.need,
            expNeed: to.need,
            speedFrom: from.cultivateSpeed,
            speedTo: to.cultivateSpeed,
            recoveryFrom: from.recovery,
            recoveryTo: to.recovery,
            levelFrom,
            levelTo: this.realmIndex + 1,
            idleFrom,
            idleTo: this.idleExpRate(),
            rewardWood: reward.wood,
            rewardStone: reward.stone,
            rewardSeeds,
            carryExp,
            carryRate,
            carryGained,
            carryRealm: to.name,
        };

        // 调试模式：结算数据已经拿到，立刻退回「三层可突破」，方便反复测试
        if (debugOn(GAME_CONFIG.debugBreakTest)) {
            this.applyBreakTestState();
            this.save();
        }
        return this.lastBreak;
    }

    // ---------------------------------------------------------------- 存档

    /**
     * 确定性骰子：同一个 seed 永远得到同一个 [0,1) 结果。
     * 用在 settle 这类「同一段区间可能被反复重算」的产出上——
     * 如果用 Math.random，重启重算会重摇，既不等价也留了杀进程刷稀有物的口子。
     */
    private rollCrit(areaId: string, index: number, rate: number): boolean {
        if (rate <= 0) return false;
        const s = `${areaId}#${index}`;
        let h = 2166136261 >>> 0; // FNV-1a 32 位
        for (let i = 0; i < s.length; i += 1) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h / 4294967296 < rate;
    }

    /** 上一次真正落盘的时间（0 = 老存档没有这个字段） */
    savedAt = 0;
    /**
     * 启动时本地有没有读到存档（清缓存 / 新装 = false）。
     * 只在 load() 里定一次，之后任何 save() 都不会改——云存档靠它判断「是不是新装」。
     */
    hadLocalSave = false;
    /** 脏标记：settle 这类高频路径只标脏，由 flush 统一落盘 */
    private dirty = false;
    /** 落盘成功后的回调（云同步挂在这个口子上） */
    private savedCbs: Array<() => void> = [];

    /** 注册「已落盘」回调；返回取消函数 */
    onSaved(cb: () => void): () => void {
        this.savedCbs.push(cb);
        return () => {
            const i = this.savedCbs.indexOf(cb);
            if (i >= 0) this.savedCbs.splice(i, 1);
        };
    }

    private serializeBeasts(): Record<string, BeastOwnedState> {
        const out: Record<string, BeastOwnedState> = {};
        for (const id of Object.keys(this.beasts)) out[id] = { ...this.beasts[id] };
        return out;
    }

    private serializeBeastProduce(): Record<string, BeastProduceState> {
        const out: Record<string, BeastProduceState> = {};
        for (const id of Object.keys(this.beastProduce)) out[id] = { ...this.beastProduce[id] };
        return out;
    }

    /** 把当前状态序列化成存档 JSON（本地落盘与云上传共用这一份） */
    serialize(): string {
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
            unlockedSeeds: { ...this.unlockedSeeds },
            crops: { ...this.crops },
            offlineAutoHarvest: this.offlineAutoHarvest,
            forests: { ...this.forests },
            waters: { ...this.waters },
            mines: { ...this.mines },
            beastSlots: this.beastSlots.slice(),
            beasts: this.serializeBeasts(),
            beastProduce: this.serializeBeastProduce(),
            raidCleared: { ...this.raidCleared },
            raidEliteDay: this.raidEliteDay,
            raidEliteCount: this.raidEliteCount,
            craftingId: this.craftingId,
            craftingStartAt: this.craftingStartAt,
            craftingCost: this.craftingCost.map((c) => ({ id: c.id, count: c.count })),
            items: { ...this.items },
            savedAt: Date.now(),
        };
        return JSON.stringify(data);
    }

    /** 只知道「有变化了」：高频路径（settle）用它，由 flush 合并落盘 */
    markDirty() {
        this.dirty = true;
    }

    /** 脏了才真正写盘；没脏直接返回，因此可以放心每帧调 */
    flush() {
        if (!this.dirty) return;
        this.dirty = false;
        this.saveNow();
    }

    /** 立即序列化并写盘（关键节点用：突破、开炉/停炉、种植收获、消费、切后台） */
    saveNow() {
        this.dirty = false;
        let raw: string;
        try {
            raw = this.serialize();
        } catch (e) {
            return;
        }
        try {
            sys.localStorage.setItem(SAVE_KEY, raw);
            this.savedAt = Date.now();
        } catch (e) {
            // 存储不可用时忽略
            return;
        }
        for (const cb of this.savedCbs) {
            try {
                cb();
            } catch (e) {
                // 回调异常不影响存档
            }
        }
    }

    /** 兼容旧调用点：等同 saveNow() */
    save() {
        this.saveNow();
    }

    /** 读本地存档并应用（构造时调一次）；没有存档 / 解析失败按新档收尾 */
    private load() {
        let d: SaveData | null = null;
        try {
            const raw = sys.localStorage.getItem(SAVE_KEY);
            if (raw) d = JSON.parse(raw) as SaveData;
        } catch (e) {
            d = null; // 存储不可用 / 数据损坏：按新档处理
        }
        if (d) {
            this.hadLocalSave = true;
            this.applySave(d);
            return;
        }
        // 新档：没有存档也要把 forests/waters/田地这些容器补齐
        this.finalizeSaveState();
    }

    /**
     * 把一份存档对象应用到当前状态。
     * 本地读档与云端拉取共用这一套「赋值 + 迁移 + 收尾」，云端不再单独维护迁移逻辑。
     */
    applySave(d: SaveData) {
        try {
            if (typeof d.savedAt === 'number') this.savedAt = d.savedAt;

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
                const nextW: Record<string, { since: number | null; round: number; casts: number }> = {};
                for (const k of Object.keys(d.waters)) {
                    const v = d.waters[k];
                    if (!v || typeof v !== 'object') continue;
                    const round = typeof v.round === 'number' && v.round > 0 ? Math.floor(v.round) : 0;
                    nextW[k] = {
                        since: typeof v.since === 'number' ? v.since : null,
                        round,
                        // v18 之前没有抛竿计数：当时每竿必上鱼，已钓获数就等于已抛竿数
                        casts: typeof v.casts === 'number' && v.casts >= 0 ? Math.floor(v.casts) : round,
                    };
                }
                this.waters = nextW;
            }
            // v17：灵脉矿洞上线；v19：两条灵脉默认改为未解锁（0 级），旧档等级统一重置
            this.mines = {};
            if (typeof d.ver !== 'number' || d.ver >= 19) {
                if (d.mines && typeof d.mines === 'object') {
                    for (const def of MINES) {
                        const v = d.mines[def.id];
                        if (typeof v === 'number') this.mines[def.id] = Math.floor(v);
                    }
                }
            }
            // v20：万兽栏上线；v21：初始栏位改为空闲（由玩家点「放入灵兽」选择），旧档栏位清空
            this.beastSlots = typeof d.ver === 'number' && d.ver >= 21 && Array.isArray(d.beastSlots)
                ? d.beastSlots.filter((id): id is string => typeof id === 'string')
                : [];
            this.beastProduce = {};
            if (d.beastProduce && typeof d.beastProduce === 'object') {
                for (const def of BEASTS) {
                    const v = d.beastProduce[def.id];
                    if (v && typeof v.since === 'number') this.beastProduce[def.id] = { since: v.since };
                }
            }
            // v25：讨伐页上线（通关记录 + 每日精英次数）；旧档默认无通关、次数按今日重新计
            this.raidCleared = {};
            if (d.raidCleared && typeof d.raidCleared === 'object') {
                for (const k of Object.keys(d.raidCleared)) {
                    if (d.raidCleared[k] === true) this.raidCleared[k] = true;
                }
            }
            if (typeof d.raidEliteDay === 'string') this.raidEliteDay = d.raidEliteDay;
            this.raidEliteCount = typeof d.raidEliteCount === 'number' && d.raidEliteCount > 0
                ? Math.floor(d.raidEliteCount) : 0;
            // v22：临时成长数值重置为新默认（收下时亲密度 0、饱食度 20）
            this.beasts = {};            if (typeof d.ver === 'number' && d.ver >= 22 && d.beasts && typeof d.beasts === 'object') {
                for (const def of BEASTS) {
                    const v = d.beasts[def.id];
                    if (v && typeof v === 'object') {
                        this.beasts[def.id] = {
                            level: typeof v.level === 'number' ? v.level : def.baseLevel,
                            intimacy: typeof v.intimacy === 'number' ? v.intimacy : def.baseIntimacy,
                            satiety: typeof v.satiety === 'number' ? v.satiety : def.baseSatiety,
                            deployed: v.deployed === true,
                            satietyAt: typeof v.satietyAt === 'number' ? v.satietyAt : Date.now(),
                        };
                    }
                }
            }
            this.craftingId = typeof d.craftingId === 'string' && d.craftingId ? d.craftingId : null;
            this.craftingStartAt = this.craftingId && typeof d.craftingStartAt === 'number' ? d.craftingStartAt : null;
            // 这一炉实际扣掉的材料（停止时退还）；老存档没有这项，停止时就退不了
            this.craftingCost = [];
            if (Array.isArray(d.craftingCost)) {
                for (const c of d.craftingCost) {
                    if (!c || typeof c.id !== 'string' || !c.id) continue;
                    if (typeof c.count !== 'number' || c.count <= 0) continue;
                    this.craftingCost.push({ id: c.id, count: Math.floor(c.count) });
                }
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
            // 已解锁种子：只认种子表里存在的 id
            this.unlockedSeeds = {};
            if (d.unlockedSeeds && typeof d.unlockedSeeds === 'object') {
                for (const s of SEEDS) {
                    if (d.unlockedSeeds[s.id] === true) this.unlockedSeeds[s.id] = true;
                }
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
            // v11：作物表换成 16 种，旧的 灵玉萝卜 / 石纹土豆 / 火枣 下线：
            //   灵玉萝卜 → 青玉萝卜；石纹土豆 / 火枣 的种子并到灵谷，背包里的残留直接清掉
            if (ver < 11) {
                const SEED_RENAMED: Record<string, string> = {
                    lingyu_luobo: 'qingyu_luobo',
                    shiwen_tudou: 'linggu',
                    huozao: 'linggu',
                    // 极老存档可能还留着 lingmai（v4 已并过一次，这里兜底）
                    lingmai: 'linggu',
                };
                for (const from of Object.keys(SEED_RENAMED)) {
                    const to = SEED_RENAMED[from];
                    if (this.seeds[from]) {
                        this.seeds[to] = (this.seeds[to] || 0) + this.seeds[from];
                        delete this.seeds[from];
                    }
                }
                for (const k of Object.keys(this.crops)) {
                    const to = SEED_RENAMED[this.crops[k].seed];
                    if (to) this.crops[k].seed = to;
                }
                if (this.items['lingyu_luobo']) {
                    this.items['qingyu_luobo'] = (this.items['qingyu_luobo'] || 0) + this.items['lingyu_luobo'];
                }
                delete this.items['lingyu_luobo'];
                delete this.items['shiwen_tudou'];
                delete this.items['huozao'];
            }
            // v12：种子改成「按境界解锁」。旧版本（v<5 的迁移）曾经给所有种子各补过 3 颗，
            // 加上赤霞草这类作物换了境界，老存档背包里会躺着当前境界种不了的种子，这里一次性清掉
            if (ver < 12) {
                const tier = realmTierIndex(this.realmIndex);
                for (const c of CROPS) {
                    if (c.unlockRealmTier > tier) delete this.seeds[c.cropId.replace(/^crop_/, '')];
                }
            }
            // v13：土地上限改成「3 + 大境界序号」之后，老存档里多解锁的地要收回去：
            //   只保留前 limit 块可种地（状态不动），多出来的连同那格上的作物一起丢掉，末尾补一块锁地
            if (ver < 13) {
                const limit = 3 + realmTierIndex(this.realmIndex);
                const next: string[] = [];
                let unlocked = 0;
                for (let i = 0; i < this.fields.length; i += 1) {
                    const f = this.fields[i];
                    if (f !== 'locked') {
                        if (unlocked >= limit) break;
                        unlocked += 1;
                    }
                    next.push(f);
                }
                for (let i = next.length; i < this.fields.length; i += 1) delete this.crops[String(i)];
                if (next.length === 0 || next[next.length - 1] !== 'locked') next.push('locked');
                this.fields = next;
            }
            // v14：炼丹改成带时长的进度条，老存档只有 craftingId、没有开炉时间，补一个（从现在重新计时）
            if (ver < 14 && this.craftingId && !this.craftingStartAt) {
                this.craftingStartAt = Date.now();
            }
            // v15：中间停止炼制改成「材料全额退还」，退还要靠这一炉的材料清单。
            //      老存档已经开着的炉没有清单，停止时就退不了（不凭空造材料），这是可接受的过渡。
            // v16：种子改成「先解锁才能播种 / 购买」。
            //      老存档按旧规则迁移：有库存的种子、以及当前大境界及以下原本就可用的种子，自动记为已解锁
            if (ver < 16) {
                const tier = realmTierIndex(this.realmIndex);
                for (const s of SEEDS) {
                    const c = cropOfSeed(s.id);
                    if (!c) continue;
                    if ((this.seeds[s.id] || 0) > 0 || c.unlockRealmTier <= tier) {
                        this.unlockedSeeds[s.id] = true;
                    }
                }
            }

        } catch (e) {
            // 数据损坏时用默认值
        }
        this.finalizeSaveState();
    }

    /**
     * 读档 / 新档共用的收尾：数值夹取 + 补齐运行时容器 + 调试状态。
     * 新档（没有本地存档）也必须跑一遍，否则 forests / waters 是空对象，
     * 砍伐/垂钓会「提示成功但状态没变」。
     */
    private finalizeSaveState() {
        this.stamina = Math.min(this.stamina, this.staminaMax);

        this.ensureTrailingLockedField();
        this.ensureForests();
        this.ensureWaters();
        this.ensureMines();
        this.ensureBeasts();

        // 调试：固定成随时可突破的状态
        this.applyBreakTestState();
    }
}

export const player = new PlayerState();
