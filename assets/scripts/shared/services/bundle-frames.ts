/**
 * bundles 资源加载器
 *
 * 木材类产出图（青木/铁木/…）、作物图、序列帧（frame/波纹）都放在 assets/bundles 这个
 * bundle 里，顶栏、突破结算、田地解锁、伐木/垂钓列表、抛竿弹窗都从这里取；同一张图只加载一次。
 * bundle 只在第一次调用时加载，之后的请求排队等同一次回调。
 */
import { AssetManager, assetManager, Rect, Size, SpriteFrame, Texture2D, Vec2 } from 'cc';

let bundle: AssetManager.Bundle | null = null;
let loading = false;
const waiters: Array<(b: AssetManager.Bundle | null) => void> = [];
const cache: Record<string, SpriteFrame> = {};
/** 目录级缓存：`frame/波纹` → 已按文件名排好序的帧 */
const dirCache: Record<string, SpriteFrame[]> = {};
/** 雪碧图切片缓存：path|帧尺寸|行列|数量 → 按行优先切好的帧 */
const sheetCache: Record<string, SpriteFrame[]> = {};

/**
 * 把一张网格雪碧图切成多个 SpriteFrame（像素风，最近邻过滤）。
 * 帧序按行优先：左→右、上→下。
 */
export function loadSpriteSheetFrames(
    path: string, frameW: number, frameH: number, cols: number, rows: number, count: number,
    cb: (frames: SpriteFrame[]) => void,
) {
    const key = `${path}|${frameW}|${frameH}|${cols}|${rows}|${count}`;
    const hit = sheetCache[key];
    if (hit) {
        cb(hit);
        return;
    }
    loadBundleFrame(path, (src) => {
        if (!src || !src.texture) {
            cb([]);
            return;
        }
        const tex = src.texture as Texture2D;
        try {
            tex.setFilters(Texture2D.Filter.NEAREST, Texture2D.Filter.NEAREST);
        } catch (e) {
            // 过滤设置失败不影响播放
        }
        const frames: SpriteFrame[] = [];
        const max = Math.min(count, cols * rows);
        for (let i = 0; i < max; i += 1) {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const sf = new SpriteFrame();
            sf.texture = src.texture;
            sf.rect = new Rect(col * frameW, row * frameH, frameW, frameH);
            sf.originalSize = new Size(frameW, frameH);
            sf.offset = new Vec2(0, 0);
            sf.rotated = false;
            sf.packable = false;
            frames.push(sf);
        }
        sheetCache[key] = frames;
        cb(frames);
    });
}

/** bundle 就绪后回调；加载失败也回调 null，避免调用方永远等不到结果 */
function withBundle(cb: (b: AssetManager.Bundle | null) => void) {
    if (bundle) {
        cb(bundle);
        return;
    }
    waiters.push(cb);
    if (loading) return;
    loading = true;
    assetManager.loadBundle('bundles', (err, b: AssetManager.Bundle) => {
        loading = false;
        if (err || !b) console.warn('[bundle] bundles 加载失败', err);
        else bundle = b;
        const queued = waiters.splice(0, waiters.length);
        for (const fn of queued) fn(bundle);
    });
}

/**
 * 按 bundle 内的完整路径取一张图，如 `plants/青木`、`icons/鱼漂`。
 * 内部拼 `${path}/spriteFrame`，缓存按完整路径记（不同目录同名图不会串）。
 */
export function loadBundleFrame(path: string, cb: (frame: SpriteFrame | null) => void) {
    const hit = cache[path];
    if (hit) {
        cb(hit);
        return;
    }
    withBundle((b) => {
        if (!b) {
            cb(null);
            return;
        }
        b.load(`${path}/spriteFrame`, SpriteFrame, (e, frame: SpriteFrame) => {
            if (e || !frame) {
                console.warn(`[bundle] 图加载失败：${path}`, e);
                cb(null);
                return;
            }
            cache[path] = frame;
            cb(frame);
        });
    });
}

/** 按名字取 `bundles/plants/<名字>` 的整图（作物、木材、鱼图都走这里） */
export function loadPlantFrameByName(name: string, cb: (frame: SpriteFrame | null) => void) {
    loadBundleFrame(`plants/${name}`, cb);
}

/**
 * 整个目录当序列帧加载（如 `frame/波纹`）。
 *
 * 帧序按资源路径字典序排——文件名用 `00_`~`19_` 零填充命名，字典序即帧序。
 * 序列帧一张就好几百 KB，统一 `packable = false`：不进动态图集，避免 20 张大图把图集撑爆。
 */
export function loadFramesInDir(
    dir: string,
    cb: (frames: SpriteFrame[]) => void,
    compare?: (pathA: string, pathB: string) => number,
) {
    const hit = dirCache[dir];
    if (hit) {
        cb(hit);
        return;
    }
    withBundle((b) => {
        if (!b) {
            cb([]);
            return;
        }
        const infos = b.getDirWithPath(dir, SpriteFrame);
        if (!infos || infos.length === 0) {
            console.warn(`[bundle] 目录下没找到序列帧：${dir}`);
            cb([]);
            return;
        }
        infos.sort(compare
            ? (x, y) => compare(x.path, y.path)
            : (x, y) => (x.path < y.path ? -1 : (x.path > y.path ? 1 : 0)));

        const slots: Array<SpriteFrame | null> = new Array(infos.length);
        let pending = infos.length;
        infos.forEach((info, i) => {
            b.load(info.path, SpriteFrame, (e, frame: SpriteFrame) => {
                pending -= 1;
                if (e || !frame) console.warn(`[bundle] 序列帧加载失败：${info.path}`, e);
                else {
                    frame.packable = false;
                    slots[i] = frame;
                }
                if (pending > 0) return;

                const frames = slots.filter((f) => !!f) as SpriteFrame[];
                // 有缺帧就不写缓存，下次再试
                if (frames.length === slots.length) dirCache[dir] = frames;
                cb(frames);
            });
        });
    });
}
