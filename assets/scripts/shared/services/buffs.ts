import { sys } from 'cc';
import { NEWS, NewsItem } from '../constants/news-data';

const SAVE_KEY = 'yijianrudao_buffs_v1';

export interface ActiveBuff {
    key: string;
    /** 0.2 = +20% */
    value: number;
    endsAt: number;
    label: string;
    /** 来源标记：daily = 今日世界事件 */
    source: string;
}

interface SaveShape {
    buffs: ActiveBuff[];
    eventDay: string;
}

/**
 * 全局增益管理
 * - 今日世界事件（按日期固定，换日自动换）
 * - 各玩法通过 multOf('plantSpeed') 之类取倍率
 */
class BuffManager {
    private list: ActiveBuff[] = [];
    private eventDay = '';

    constructor() {
        this.load();
        this.prune();
    }

    // ---------------------------------------------------------------- 时间

    private todayKey(): string {
        const d = new Date();
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }

    private dayEndTs(): number {
        const d = new Date();
        d.setHours(24, 0, 0, 0);
        return d.getTime();
    }

    private hash(s: string): number {
        let h = 0;
        for (let i = 0; i < s.length; i++) {
            h = (h * 31 + s.charCodeAt(i)) >>> 0;
        }
        return h;
    }

    // ---------------------------------------------------------------- 今日事件

    /** 今天的世界事件（带 buff 的新闻里按日期取一条） */
    dailyEvent(): NewsItem | null {
        const pool = NEWS.filter((n) => !!n.buff);
        if (pool.length === 0) return null;
        return pool[this.hash(this.todayKey()) % pool.length];
    }

    /** 启动时调用：换日就换掉日常增益 */
    ensureDaily() {
        const ev = this.dailyEvent();
        if (!ev || !ev.buff) return;

        const day = this.todayKey();
        if (this.eventDay === day && this.list.some((b) => b.source === 'daily')) return;

        this.list = this.list.filter((b) => b.source !== 'daily');
        this.add(ev.buff.key, ev.buff.value, this.dayEndTs() - Date.now(), ev.title, 'daily');
        this.eventDay = day;
        this.save();
    }

    // ---------------------------------------------------------------- buff

    add(key: string, value: number, durationMs: number, label: string, source = 'misc') {
        this.list = this.list.filter((b) => !(b.key === key && b.source === source));
        this.list.push({ key, value, endsAt: Date.now() + Math.max(0, durationMs), label, source });
        this.save();
    }

    private prune() {
        const now = Date.now();
        this.list = this.list.filter((b) => b.endsAt > now);
    }

    private active(): ActiveBuff[] {
        this.prune();
        return this.list;
    }

    /** 某类增益的总倍率：没有就是 1（全场乘算） */
    multOf(key: string): number {
        return this.active()
            .filter((b) => b.key === key)
            .reduce((m, b) => m * (1 + b.value), 1);
    }

    remainingMs(key: string): number {
        const bs = this.active().filter((b) => b.key === key);
        if (bs.length === 0) return 0;
        return Math.max(0, Math.max(...bs.map((b) => b.endsAt)) - Date.now());
    }

    listOf(): ActiveBuff[] {
        return this.active().slice();
    }

    // ---------------------------------------------------------------- 存档

    private save() {
        try {
            const data: SaveShape = { buffs: this.list, eventDay: this.eventDay };
            sys.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
        } catch (e) {
            // 忽略
        }
    }

    private load() {
        try {
            const raw = sys.localStorage.getItem(SAVE_KEY);
            if (!raw) return;
            const d = JSON.parse(raw) as SaveShape;
            if (Array.isArray(d.buffs)) this.list = d.buffs;
            if (typeof d.eventDay === 'string') this.eventDay = d.eventDay;
        } catch (e) {
            // 忽略
        }
    }
}

export const buffs = new BuffManager();
