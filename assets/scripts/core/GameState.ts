import { sys } from 'cc';
import { GAME_CONFIG } from '../config/GameConfig';
import { REALMS, DEFAULT_REALM_INDEX, realmAt } from '../config/Realms';

const SAVE_KEY = 'yijianrudao_player_v1';

interface SaveData {
    exp: number;
    realmIndex?: number;
    realm?: string;
    stone: number;
    wood: number;
    grain: number;
    idleStart: number;
    stamina?: number;
    staminaAt?: number;
    expCarry?: number;
    stoneCarry?: number;
    lastSignDay?: string;
    woodTimes?: number;
    plantTimes?: number;
    meditateExp?: number;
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

    /** 本次挂机起点（毫秒时间戳）；离线时间也算在这里面 */
    idleStart = Date.now();

    /** 上一次收取剩下的零头（不足 1 点的部分，留到下一轮） */
    expCarry = 0;
    stoneCarry = 0;

    /** 上次签到的日期（YYYY-M-D），空表示没签过 */
    lastSignDay = '';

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

    /** 含零头的原始值（未取整） */
    rawExp(): number {
        return this.elapsedSec() / 3600 * GAME_CONFIG.idleExpPerHour + this.expCarry;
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

    // ---------------------------------------------------------------- 存档

    save() {
        this.syncStamina();
        const data: SaveData = {
            exp: this.exp,
            realmIndex: this.realmIndex,
            stone: this.stone,
            wood: this.wood,
            grain: this.grain,
            idleStart: this.idleStart,
            stamina: this.stamina,
            staminaAt: this.staminaAt,
            expCarry: this.expCarry,
            stoneCarry: this.stoneCarry,
            lastSignDay: this.lastSignDay,
            woodTimes: this.woodTimes,
            plantTimes: this.plantTimes,
            meditateExp: this.meditateExp,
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
        } catch (e) {
            // 数据损坏时用默认值
        }
        this.stamina = Math.min(this.stamina, this.staminaMax);
    }
}

export const player = new PlayerState();
