/**
 * bundles/plants 下整图的通用加载器
 *
 * 木材类产出图（青木/铁木/…）与作物图都放在 assets/bundles 这个 bundle 里，
 * 顶栏、突破结算、田地解锁、伐木列表都从这里取；同一张图只加载一次。
 * bundle 只在第一次调用时加载，之后的请求排队等同一次回调。
 */
import { AssetManager, assetManager, SpriteFrame } from 'cc';

let bundle: AssetManager.Bundle | null = null;
let loading = false;
let waiters: Array<() => void> = [];
const cache: Record<string, SpriteFrame> = {};

export function loadPlantFrameByName(name: string, cb: (frame: SpriteFrame | null) => void) {
    const hit = cache[name];
    if (hit) {
        cb(hit);
        return;
    }
    if (bundle) {
        loadNow(name, cb);
        return;
    }
    waiters.push(() => loadNow(name, cb));
    if (loading) return;
    loading = true;
    assetManager.loadBundle('bundles', (err, b: AssetManager.Bundle) => {
        loading = false;
        if (err || !b) console.warn('[bundle] bundles 加载失败', err);
        else bundle = b;
        const queued = waiters;
        waiters = [];
        for (const fn of queued) fn();
    });
}

function loadNow(name: string, cb: (frame: SpriteFrame | null) => void) {
    const hit = cache[name];
    if (hit) {
        cb(hit);
        return;
    }
    if (!bundle) {
        cb(null);
        return;
    }
    bundle.load(`plants/${name}/spriteFrame`, SpriteFrame, (e, frame: SpriteFrame) => {
        if (e || !frame) {
            console.warn(`[bundle] 图加载失败：${name}`, e);
            cb(null);
            return;
        }
        cache[name] = frame;
        cb(frame);
    });
}
