/**
 * 突破页：突破演出（屏震 → 法阵急转放大 → 冲击波 → 结算面板）
 *
 * 依赖全部显式传入，不持有组件状态：调用方把 page / formation / waveRoot /
 * waveFrame 取值器 / scheduleOnce / 回调打包成 BreakFxContext。
 */
import {
    Node, UITransform, Sprite, SpriteFrame, Layers, Vec3, tween, Tween, UIOpacity,
} from 'cc';
import { GAME_CONFIG } from '../../shared/constants/game-config';
import { BreakResult } from '../../shared/services/player-state';
import { WAVE_SIZE, WAVE_SCALE_FROM, WAVE_SCALE_TO, WAVE_DURATION } from '../constants/break-layout';

export interface BreakFxContext {
    /** 页面根节点（原 BreakPanel 的 this.node），屏震作用在它上面 */
    page: Node;
    /** 法阵节点（缓慢自转的那层） */
    formation: Node | null;
    /** 冲击波容器：挂在法阵中心，垫在小人下面 */
    waveRoot: Node | null;
    /** 冲击波资源帧是异步加载的，延迟播放时再取一次 */
    getWaveFrame: () => SpriteFrame | null;
    /** 组件上的 scheduleOnce（保持宿主生命周期） */
    schedule: (cb: () => void, delay: number) => void;
    /** 演出结束后弹结算 */
    showResult: (res: BreakResult) => void;
    /** 不弹结算时收尾：宿主复位 busy 并刷新 */
    onDone: () => void;
}

/** 屏震 → 法阵急转放大 → 白光 → 结算面板 */
export function playBreakFx(ctx: BreakFxContext, res: BreakResult) {
    const page = ctx.page;
    const base = new Vec3(page.position);
    const sx = 10;

    Tween.stopAllByTarget(page);
    page.setPosition(base);
    tween(page)
        .to(0.05, { position: new Vec3(base.x - sx, base.y, 0) })
        .to(0.05, { position: new Vec3(base.x + sx, base.y + 5, 0) })
        .to(0.05, { position: new Vec3(base.x - sx, base.y - 4, 0) })
        .to(0.05, { position: new Vec3(base.x + sx * 0.7, base.y, 0) })
        .to(0.05, { position: new Vec3(base.x - sx * 0.4, base.y + 2, 0) })
        .to(0.06, { position: base })
        .start();

    // 法阵：猛转一圈半 + 放大再收
    const f = ctx.formation;
    if (f) {
        Tween.stopAllByTarget(f);
        tween(f)
            .to(0.5, { scale: new Vec3(1.34, 1.34, 1), angle: f.angle - 1000 }, { easing: 'quadIn' })
            .to(0.4, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
            .start();
    }

    // 三圈冲击波，间隔 0.15s 依次荡开
    spawnWave(ctx, 0);
    spawnWave(ctx, 0.15);
    spawnWave(ctx, 0.3);

    // 演出结束后弹结算（GAME_CONFIG.showBreakResultPanel 控制开关）
    if (GAME_CONFIG.showBreakResultPanel) {
        ctx.schedule(() => ctx.showResult(res), 0.8);
    } else {
        ctx.schedule(() => ctx.onDone(), 0.8);
    }
}

/** 播一圈冲击波：0.6s 内从 0.2 放大到 2.5，同时淡到全透明后销毁 */
export function spawnWave(ctx: BreakFxContext, delay: number) {
    const root = ctx.waveRoot;
    if (!root || !ctx.getWaveFrame()) return;

    ctx.schedule(() => {
        const frame = ctx.getWaveFrame();
        if (!root.isValid || !frame) return;

        const n = new Node('shockwave');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(WAVE_SIZE, WAVE_SIZE);
        root.addChild(n);
        n.setScale(WAVE_SCALE_FROM, WAVE_SCALE_FROM, 1);

        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        sp.spriteFrame = frame;

        const op = n.addComponent(UIOpacity);
        op.opacity = 255;

        tween(n)
            .to(WAVE_DURATION, { scale: new Vec3(WAVE_SCALE_TO, WAVE_SCALE_TO, 1) }, { easing: 'quadOut' })
            .start();
        tween(op)
            .to(WAVE_DURATION, { opacity: 0 }, { easing: 'quadOut' })
            .call(() => { if (n.isValid) n.destroy(); })
            .start();
    }, delay);
}
