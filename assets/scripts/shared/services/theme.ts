/**
 * 外观（浅色 / 深色 / 跟随系统）
 *
 * 深色不是换配色，而是在 Canvas 上盖一层全屏深蓝遮罩（见 GlobalRoot 的 NightVeil）：
 * 页面内容和页面里的按钮被压暗，顶栏/底栏/侧栏/弹框仍在遮罩之上保持亮色。
 *
 * 这个服务只做三件事：存偏好、算当前该不该开遮罩、通知订阅者。
 */
import { sys } from 'cc';

export type ThemeMode = 'light' | 'dark' | 'system';

/** 主题偏好的本地键（设备级，不进存档、不上云） */
export const THEME_KEY = 'yijianrudao_theme';

const ORDER: ThemeMode[] = ['light', 'dark', 'system'];
type Listener = (dark: boolean) => void;

const listeners: Listener[] = [];

function readMode(): ThemeMode {
    try {
        const v = sys.localStorage.getItem(THEME_KEY);
        if (v === 'light' || v === 'dark' || v === 'system') return v;
    } catch (e) {
        // 忽略
    }
    return 'light';
}

function writeMode(mode: ThemeMode): void {
    try {
        sys.localStorage.setItem(THEME_KEY, mode);
    } catch (e) {
        // 存不下就只管当前这一次
    }
}

/** 系统当前是否深色（小游戏用 wx 的 theme） */
function systemDark(): boolean {
    const wx: any = (globalThis as any).wx;
    try {
        if (wx && wx.getSystemInfoSync) return wx.getSystemInfoSync().theme === 'dark';
    } catch (e) {
        // 忽略
    }
    return false;
}

function emit(): void {
    const dark = theme.resolved === 'dark';
    for (const cb of listeners) {
        try {
            cb(dark);
        } catch (e) {
            console.warn('[theme] 监听器异常', e);
        }
    }
}

export const theme = {
    get mode(): ThemeMode {
        return readMode();
    },

    /** 实际生效的外观 */
    get resolved(): 'light' | 'dark' {
        const m = readMode();
        if (m === 'system') return systemDark() ? 'dark' : 'light';
        return m;
    },

    /** 按钮上显示的文案 */
    label(mode: ThemeMode = readMode()): string {
        if (mode === 'dark') return '深色';
        if (mode === 'system') return '跟随系统';
        return '浅色';
    },

    /** 浅色 → 深色 → 跟随系统 → 浅色 */
    next(): ThemeMode {
        const i = ORDER.indexOf(readMode());
        return ORDER[(i + 1) % ORDER.length];
    },

    /** 订阅外观变化（GlobalRoot 用它开关遮罩），返回取消函数 */
    onChange(cb: Listener): () => void {
        listeners.push(cb);
        return () => {
            const i = listeners.indexOf(cb);
            if (i >= 0) listeners.splice(i, 1);
        };
    },

    /** 应用某个模式：立即生效，不重载场景 */
    apply(mode: ThemeMode): void {
        writeMode(mode);
        emit();
    },

    /** 点一下按钮：切到下一个模式并应用 */
    cycle(): ThemeMode {
        const m = this.next();
        this.apply(m);
        return m;
    },

    /** 跟随系统时监听系统主题变化（GlobalRoot 启动时调一次） */
    watchSystem(): void {
        const wx: any = (globalThis as any).wx;
        if (!wx || !wx.onThemeChange) return;
        wx.onThemeChange(() => {
            if (readMode() === 'system') emit();
        });
    },
};
