/**
 * 灵域页：bundles 与作物图缓存
 *
 * 缓存本体挂在宿主（FieldGrid）上，这里只负责取图，保证同一张图只加载一次。
 */
import { SpriteFrame, AssetManager, assetManager } from 'cc';

export interface PlantAssetHost {
    bundle: AssetManager.Bundle | null;
    plantFrames: Record<string, SpriteFrame>;
}

/** bundles 只加载一次，后续土块/作物图都从缓存里取 */
export function withBundle(host: PlantAssetHost, cb: (bundle: AssetManager.Bundle | null) => void) {
    if (host.bundle) {
        cb(host.bundle);
        return;
    }
    assetManager.loadBundle('bundles', (err, bundle: AssetManager.Bundle) => {
        if (err || !bundle) {
            console.warn('[LingyuPanel] bundles 加载失败', err);
            cb(null);
            return;
        }
        host.bundle = bundle;
        cb(bundle);
    });
}

/** 土块在 plants/ 子路径下 */
export function loadSoilFrame(host: PlantAssetHost, cb: (frame: SpriteFrame | null) => void) {
    withBundle(host, (bundle) => {
        if (!bundle) {
            cb(null);
            return;
        }
        bundle.load('plants/百草园-土块/spriteFrame', SpriteFrame, (e, frame) => {
            if (e || !frame) console.warn('[LingyuPanel] 土块加载失败', e);
            cb(frame || null);
        });
    });
}

/** 作物图（嫩芽 / 灵谷…），带缓存 */
export function loadPlantFrame(host: PlantAssetHost, art: string, cb: (frame: SpriteFrame | null) => void) {
    const cached = host.plantFrames[art];
    if (cached) {
        cb(cached);
        return;
    }
    withBundle(host, (bundle) => {
        if (!bundle) {
            cb(null);
            return;
        }
        bundle.load(`plants/${art}/spriteFrame`, SpriteFrame, (e, frame) => {
            if (e || !frame) {
                console.warn(`[LingyuPanel] 作物图加载失败：${art}`, e);
                cb(null);
                return;
            }
            host.plantFrames[art] = frame;
            cb(frame);
        });
    });
}
