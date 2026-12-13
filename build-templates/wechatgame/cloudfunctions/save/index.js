/**
 * 云存档云函数（微信小游戏 · 云开发）
 *
 * 两个动作：
 *   { action: 'pull' }                          → 取存档
 *   { action: 'push', data, ver, reason, force } → 存档 + 快照
 *
 * 安全约定：
 * - openid 只从 getWXContext() 取，客户端传的一律不认；
 * - updatedAt 用 db.serverDate()，ts 用服务端 Date.now()，都不信客户端时间；
 * - 同一个 openid 10 秒内最多接受一次 push（force 除外），客户端限频可以被绕过，这里兜底。
 *
 * 集合：
 *   saves      一条/玩家，_id = openid
 *   saves_bak  快照，_id = `${openid}_${ts}`，每个玩家保留最近 3 份
 */
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const SAVES = 'saves';
const BAK = 'saves_bak';
const KEEP_SNAPSHOTS = 3;
const MIN_GAP_MS = 10 * 1000;
const MAX_BYTES = 256 * 1024;

/** 集合不存在时自动建一次（首次部署不用手动建表） */
async function ensureCollection(name) {
    try {
        await db.createCollection(name);
    } catch (e) {
        // 已存在 / 无权限（无权限时会在后面的读写里报出来）
    }
}

async function readSave(openid) {
    try {
        const got = await db.collection(SAVES).doc(openid).get();
        return got && got.data ? got.data : null;
    } catch (e) {
        return null;
    }
}

/** 把旧存档写进快照，并只保留最近 KEEP_SNAPSHOTS 份 */
async function pushSnapshot(openid, old) {
    if (!old || typeof old.data !== 'string' || !old.ts) return;
    const id = `${openid}_${old.ts}`;
    try {
        await db.collection(BAK).doc(id).set({
            data: { openid, data: old.data, ver: old.ver || 0, ts: old.ts, updatedAt: old.updatedAt || db.serverDate() },
        });
    } catch (e) {
        return;
    }
    try {
        const res = await db.collection(BAK)
            .where({ openid })
            .orderBy('ts', 'desc')
            .limit(100)
            .field({ _id: true })
            .get();
        const extra = (res.data || []).slice(KEEP_SNAPSHOTS).map((d) => d._id);
        if (extra.length > 0) await db.collection(BAK).where({ _id: _.in(extra) }).remove();
    } catch (e) {
        // 清理失败不影响存档本身
    }
}

exports.main = async (event) => {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) {
        // 云开发控制台/「云端测试」发起的是控制台调用，没有用户上下文，OPENID 为空。
        // 验证请在游戏内或开发者工具 Console 里用 wx.cloud.callFunction 调用。
        return {
            ok: false,
            error: 'no openid',
            hint: '云端测试台/控制台调用没有用户上下文，请在游戏内或 DevTools Console 里用 wx.cloud.callFunction 调用',
        };
    }

    const action = event && event.action;

    if (action === 'pull') {
        await ensureCollection(SAVES);
        const doc = await readSave(OPENID);
        if (!doc) return { ok: true, data: null };
        return { ok: true, data: doc.data, ver: doc.ver || 0, ts: doc.ts || 0, updatedAt: doc.updatedAt || null };
    }

    if (action === 'push') {
        const raw = event.data;
        if (typeof raw !== 'string' || raw.length === 0) return { ok: false, error: 'empty data' };
        if (raw.length > MAX_BYTES) return { ok: false, error: 'too large' };
        try {
            JSON.parse(raw);
        } catch (e) {
            return { ok: false, error: 'invalid json' };
        }

        await ensureCollection(SAVES);
        const old = await readSave(OPENID);
        const now = Date.now();

        // 限频：同一玩家 10 秒一次；force（切后台等关键节点）放行
        if (old && old.ts && !event.force && now - old.ts < MIN_GAP_MS) {
            return { ok: false, error: 'too frequent', ts: old.ts };
        }

        await pushSnapshot(OPENID, old);

        try {
            await db.collection(SAVES).doc(OPENID).set({
                data: {
                    data: raw,
                    ver: typeof event.ver === 'number' ? event.ver : 0,
                    ts: now,
                    updatedAt: db.serverDate(),
                    reason: typeof event.reason === 'string' ? event.reason : '',
                },
            });
        } catch (e) {
            return { ok: false, error: String((e && e.message) || e) };
        }
        return { ok: true, ts: now };
    }

    return { ok: false, error: 'unknown action' };
};
