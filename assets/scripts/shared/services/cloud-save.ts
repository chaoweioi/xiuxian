/**
 * 云存档服务（微信小游戏 · 云开发）
 *
 * 设计约束：
 * - 本地存档是权威，云端只是「备份 + 换机通道」：本地照常同步写，云端异步跟随，断网也能玩。
 * - 这个文件是全项目唯一碰 wx.cloud 的地方；没有 wx 环境（Cocos 编辑器 / web 预览）
 *   或没配 cloudEnv 时整体降级为空实现，不抛错、不发请求。
 * - 不继承 Component：纯 TS 单例，生命周期由 GlobalRoot 编排。
 *
 * 存储布局（云数据库）：
 *   saves      一条/玩家，_id = openid，字段 { data: 存档JSON字符串, ver, updatedAt: db.serverDate(), ts: 服务端毫秒 }
 *   saves_bak  快照，_id = `${openid}_${ts}`，保留最近 3 份
 *
 * 本地辅助键（和存档分开，不污染 SaveData）：
 *   yijianrudao_cloud_pending  上次上传没成功（下次启动补传）
 */
import { sys } from 'cc';
import { GAME_CONFIG } from '../constants/game-config';
import { player } from './player-state';

/** 变更合并窗口：这段时间内的多次 markDirty 合并成一次上传 */
const MERGE_MS = 4000;
/** 与服务端 MIN_GAP_MS 对齐（云函数 save/index.js 里写的是 10 秒） */
const MIN_GAP_MS = 10 * 1000;
/** 单次云函数调用超时（云函数冷启动常见 2~3 秒，留够余量） */
const TIMEOUT_MS = 8000;
/** 存档体积上限（超过说明有 bug，拒绝上传） */
const MAX_BYTES = 256 * 1024;
const PENDING_KEY = 'yijianrudao_cloud_pending';
/** 云端更新了但要等下次冷启动再采用：记下云端时间戳 */
const APPLY_KEY = 'yijianrudao_cloud_apply';

/** 拉取结果，给编排层决定要不要提示玩家 */
export type CloudPullReason =
    | 'disabled'
    | 'no-data'
    | 'applied'        // 采用云端（本地无进度）
    | 'local-newer'
    | 'cloud-newer'    // 云端更新，但游戏已经开跑，不中途覆盖
    | 'error';

export interface CloudPullResult {
    reason: CloudPullReason;
    cloudTs?: number;
    localSavedAt?: number;
}

function log(...args: any[]) {
    console.log('[cloudSave]', ...args);
}

export class CloudSave {
    /** wx.cloud 句柄；编辑器里为 null */
    private cloud: any = null;
    private enabled = false;
    /** 合并窗口定时器 */
    private timer: any = null;
    /** 窗口起点 */
    private dirtyAt = 0;
    /** 最近一次变更原因（日志用） */
    private dirtyReason = '';
    /** 正在上传：避免并发重复提交 */
    private pushing = false;
    /** 云端更新了、但本局不覆盖，留给下次启动采用 */
    private cloudNewerTs = 0;
    /**
     * 首次拉取状态：idle = 还没拉完，failed = 拉取失败/超时。
     * 这两种状态下**禁止上传**，否则清缓存后的空白档会把云端进度覆盖掉。
     */
    private pullState: 'idle' | 'ok' | 'failed' = 'idle';
    /** 上传过程中又要求强制上传：排队保留 force，不能被降级成普通推送 */
    private forceQueued = false;

    /** 是否启用（wx 环境 + cloudEnv 已配 + 非 devMode） */
    get active(): boolean {
        return this.enabled;
    }

    /** 云端有比本地新的存档、但这一局不覆盖（留给下次冷启动 / UI 提示用） */
    get hasCloudNewer(): boolean {
        return this.cloudNewerTs > 0;
    }

    /** GlobalRoot 启动时调一次 */
    init() {
        if (this.enabled) return;
        // 不要直接写 wx 标识符：TS 里没有它的声明，各种环境检查也会炸。
        // 统一从 globalThis 上取，编辑器/web 预览里是 undefined。
        const WX: any = (globalThis as any).wx;
        if (!WX || !WX.cloud) {
            log('没有 wx.cloud（编辑器 / web 预览），云存档停用');
            return;
        }
        if (!GAME_CONFIG.cloudEnv) {
            log('GAME_CONFIG.cloudEnv 为空，云存档停用');
            return;
        }
        if (GAME_CONFIG.devMode && !GAME_CONFIG.debugCloud) {
            log('devMode 下不连云存档（要联调就把 GAME_CONFIG.debugCloud 打开）');
            return;
        }
        try {
            WX.cloud.init({ env: GAME_CONFIG.cloudEnv, traceUser: true });
            this.cloud = WX.cloud;
            this.enabled = true;
            log('已启用，env =', GAME_CONFIG.cloudEnv);
            // 注意：这里不能补传——第一次拉取还没回来，补传可能用空白档覆盖云端。
            // 拉取有了结论后由 pull() 负责补传。
        } catch (e) {
            console.warn('[cloudSave] init 失败', e);
        }
    }

    /** 内容有变化：进合并窗口，窗口结束后上传一次 */
    markDirty(reason: string) {
        if (!this.enabled) return;
        this.dirtyReason = reason;
        if (this.dirtyAt > 0) return; // 窗口已经开着，继续攒
        this.dirtyAt = Date.now();
        this.timer = setTimeout(() => this.fire(false), MERGE_MS);
    }

    /**
     * 立即上传（force=true 用于切后台 / 突破 / 炼丹完成这类关键节点）。
     * 非 force 时等价于 markDirty，进合并窗口。
     */
    push(reason: string, force = false) {
        if (!this.enabled) return;
        this.dirtyReason = reason;
        if (force) {
            this.cancelTimer();
            this.fire(true);
            return;
        }
        this.markDirty(reason);
    }

    /** 启动时补传上次没发成功的那次 */
    flushPending() {
        if (!this.enabled) return;
        if (!this.hasPending()) return;
        log('发现上次未上传的存档，补传');
        this.cancelTimer();
        this.fire(true);
    }

    /**
     * 拉取云端存档。
     * 只有「本地完全没有进度」（新装 / 清缓存 / 换机）才直接采用；
     * 其它情况只返回原因，不在游戏中途覆盖状态（面板节点会和数据不一致）。
     *
     * 拉取有结论之后才允许上传：失败/超时期间挂起的变更不会把云端冲掉。
     */
    async pull(): Promise<CloudPullResult> {
        if (!this.enabled) return { reason: 'disabled' };
        let res: any = null;
        try {
            res = await this.call('pull', {});
        } catch (e) {
            this.pullState = 'failed';
            console.warn('[cloudSave] pull 失败：本次暂缓上传，避免空白档覆盖云端', e);
            return { reason: 'error' };
        }
        // 服务端正常应答了（哪怕是「没有存档」），都说明可以安全上传
        this.pullState = 'ok';

        const r = res && res.result;
        let out: CloudPullResult = { reason: 'no-data' };
        if (r && r.ok && r.data) {
            out = this.decideCloudSave(r);
        }
        log('首次拉取:', out.reason);

        // 结论已经落定（本地用的是「该用的那份」），这时候才补传挂起的变更
        if (out.reason !== 'error') this.flushPending();
        return out;
    }

    /** 拿到云端存档后决定用不用它（返回原因） */
    private decideCloudSave(r: any): CloudPullResult {
        const cloudTs = typeof r.ts === 'number' ? r.ts : 0;
        const localSavedAt = player.savedAt;

        // 采用规则：
        //  1. 启动时本地根本没有存档（新装 / 清缓存 / 换机）→ 直接采用云端；
        //     注意不能用 savedAt === 0 判断：构造期 ensureDailyTasks() 会先存一次盘；
        //  2. 上次启动发现云端更新、已经提示过的 → 这次冷启动采用；
        //  3. 否则只记录，不在游戏中途覆盖状态（面板节点会和数据不一致）。
        const pendingApply = this.readApplyFlag();
        if (!player.hadLocalSave) {
            if (this.applyCloud(r)) {
                log('已采用云端存档（新装）');
                return { reason: 'applied', cloudTs, localSavedAt };
            }
            return { reason: 'error', cloudTs };
        }
        if (pendingApply > 0 && cloudTs > localSavedAt) {
            if (this.applyCloud(r)) {
                log('已采用云端存档（上次标记）');
                return { reason: 'applied', cloudTs, localSavedAt };
            }
            return { reason: 'error', cloudTs };
        }
        if (cloudTs > localSavedAt) {
            this.writeApplyFlag(cloudTs);
            this.cloudNewerTs = cloudTs;
            log('云端存档更新（' + cloudTs + ' > 本地 ' + localSavedAt + '），下次冷启动采用');
            return { reason: 'cloud-newer', cloudTs, localSavedAt };
        }
        return { reason: 'local-newer', cloudTs, localSavedAt };
    }

    /** 把云端存档落到本地状态（失败返回 false） */
    private applyCloud(r: any): boolean {
        try {
            player.applySave(JSON.parse(r.data));
            player.saveNow();
            this.clearApplyFlag();
            return true;
        } catch (e) {
            console.warn('[cloudSave] 云端存档解析失败', e);
            return false;
        }
    }

    // ---------------------------------------------------------------- 内部

    private cancelTimer() {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        this.dirtyAt = 0;
    }

    /** 被限频/临时失败后排一次重试（和 markDirty 共用同一个 timer，不会双发） */
    private scheduleRetry(ms: number) {
        this.cancelTimer();
        this.dirtyAt = Date.now();
        const wait = Math.min(Math.max(ms, 1000), MIN_GAP_MS + 2000);
        this.timer = setTimeout(() => this.fire(false), wait);
    }

    private fire(force: boolean) {
        this.cancelTimer();
        if (!this.enabled) return;
        // 首次拉取还没结论（或失败）：先挂起，别拿空白档去覆盖云端
        if (this.pullState !== 'ok') {
            this.setPending(true);
            log('拉取未完成，暂缓上传（pullState=' + this.pullState + '）');
            return;
        }
        if (this.pushing) {
            // 正在传：排队，且记住这次是不是强制上传（force 不能被丢）
            this.setPending(true);
            this.forceQueued = this.forceQueued || force;
            this.dirtyAt = Date.now();
            this.timer = setTimeout(() => {
                const f = this.forceQueued;
                this.forceQueued = false;
                this.fire(f);
            }, 500);
            return;
        }
        const raw = player.serialize();
        if (raw.length > MAX_BYTES) {
            console.warn('[cloudSave] 存档过大，拒绝上传：', raw.length, '字节');
            return;
        }
        this.pushing = true;
        this.setPending(true);
        this.call('push', { data: raw, ver: 1, reason: this.dirtyReason, force })
            .then((res: any) => {
                const r = res && res.result;
                if (r && r.ok) {
                    this.setPending(false);
                    this.cloudNewerTs = 0;
                    return;
                }
                if (r && r.error === 'too frequent') {
                    // 服务端刚写过：等过限频窗口再补一次，别拖到下次启动
                    const base = Number(r.ts) || Date.now();
                    const wait = Math.max(1000, base + MIN_GAP_MS - Date.now() + 500);
                    this.setPending(true);
                    this.scheduleRetry(wait);
                    return;
                }
                console.warn('[cloudSave] push 被拒绝：', r && r.error);
            })
            .catch((e) => {
                console.warn('[cloudSave] push 失败（下次启动补传）', e);
            })
            .then(() => {
                this.pushing = false;
                // 上传期间又来了强制上传：立刻补发（force 能绕过服务端限频）
                if (this.forceQueued) {
                    this.forceQueued = false;
                    this.fire(true);
                }
            });
    }

    /** 云函数调用 + 超时保护 */
    private call(action: string, data: Record<string, any>): Promise<any> {
        return new Promise((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                reject(new Error('timeout'));
            }, TIMEOUT_MS);
            const done = (fn: () => void) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                fn();
            };
            try {
                this.cloud.callFunction({
                    name: 'save',
                    data: { action, ...data },
                    success: (res: any) => done(() => resolve(res)),
                    fail: (err: any) => done(() => reject(err)),
                });
            } catch (e) {
                done(() => reject(e));
            }
        });
    }

    private hasPending(): boolean {
        try {
            return sys.localStorage.getItem(PENDING_KEY) === '1';
        } catch (e) {
            return false;
        }
    }

    private setPending(on: boolean) {
        try {
            if (on) sys.localStorage.setItem(PENDING_KEY, '1');
            else sys.localStorage.removeItem(PENDING_KEY);
        } catch (e) {
            // 存储不可用：忽略
        }
    }

    /** 「下次冷启动采用云端」的标记 */
    private readApplyFlag(): number {
        try {
            const v = Number(sys.localStorage.getItem(APPLY_KEY));
            return Number.isFinite(v) && v > 0 ? v : 0;
        } catch (e) {
            return 0;
        }
    }

    private writeApplyFlag(ts: number) {
        try {
            sys.localStorage.setItem(APPLY_KEY, String(ts));
        } catch (e) {
            // 忽略
        }
    }

    private clearApplyFlag() {
        try {
            sys.localStorage.removeItem(APPLY_KEY);
        } catch (e) {
            // 忽略
        }
    }
}

export const cloudSave = new CloudSave();
