/**
 * 碧水潭「挥竿一试」钓鱼小游戏（弹窗里的水面演出 + 提竿判定 + 结算）
 *
 * 挂在抛竿弹窗的卡片节点上，由弹窗底部「抛竿」按钮调 startCast() 开始一回合：
 *   等待：水波慢速（pondRippleFps）+ 鱼漂上下浮动（sineInOut），3~6 秒内随机咬钩
 *   咬钩：水波提速到 2 倍，鱼漂变金色「!」——0.1s 弹到 1.2、再 0.1s 回 1.0，
 *        之后 1.0↔1.15 缩放 + x 在 ±3 之间跳；玩家有 1.5 秒点水面提竿
 *   结算：命中 → 随机一条已解锁的鱼、弹小 tips（图标 + 鱼名）、图标飞进左下角背包
 *        超时 → 感叹号消失、水波回慢速、浮出「鱼儿脱钩了...」
 * 水波/鱼漂/感叹号/tips/飞鱼都在这里自己建，弹窗只负责把卡片和裁剪节点传进来。
 */
import {
    _decorator, Component, Node, Sprite, SpriteFrame, Layers, UITransform, Graphics,
    Color, Vec3, tween, Tween, UIOpacity, EventTouch,
} from 'cc';
import { GAME_CONFIG, fs } from '../../shared/constants/game-config';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { WATER_AREAS, WaterAreaDef } from '../../shared/constants/water-areas';
import { player } from '../../shared/services/player-state';
import { loadBundleFrame, loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { AddLabelFn } from '../types/lingyu-types';
import { RippleFx } from './ripple-fx';

const { ccclass } = _decorator;

/** 水波边长（用户指定 120×120） */
const RIPPLE_SIZE = 120;
/** 鱼漂高度（用户指定 40×40；图是竖长条，宽度按图比例约 22） */
const FLOAT_SIZE = 40;
/** 咬钩感叹号的高度（同样按图比例算宽） */
const EXCLAIM_H = 56;
/** 水波中心离卡片边缘的最小留白，保证水波整块都在图里 */
const EDGE_MARGIN = 12;
/**
 * 可行水域：按成品图 1024 量过荷叶内沿——无荷叶的最大矩形是
 * x 0.16~0.85、y 0.27~0.73，这里再收一点余量，取中心左右 ±33% 卡宽、上下 ±22% 卡高。
 * 换水潭背景图后要重新量这两个数。
 */
const SAFE_X = 0.33;
const SAFE_Y = 0.22;

/** 命中后居中展示的鱼图尺寸（用户指定 200×200 的框） */
const SHOW_SIZE = 200;
/** 鱼图从水波处飞向中心时的起始缩放（≈48px） */
const SHOW_FROM_SCALE = 48 / SHOW_SIZE;
const SHOW_FLY_SEC = 0.35;
/** 鱼名到图标底边的距离 */
const NAME_GAP = 18;

/** 鱼漂浮动的幅度与单程时长 */
const BOB_AMPLITUDE = 6;
const BOB_HALF_SEC = 0.9;
/** 刚出水时先压到 0.8 再 0.2 秒弹回，模拟水面挤开 */
const POP_SCALE = 0.8;
const POP_SEC = 0.2;

/** 咬钩：感叹号 0.5 → 1.2 → 1.0 */
const EXCLAIM_FROM = 0.5;
const EXCLAIM_PEAK = 1.2;
const EXCLAIM_STEP_SEC = 0.1;
/** 咬钩后的循环跳动：0.15 秒一拍，缩放与 x 同时翻面（周期 0.3 秒） */
const PULSE_STEP = 0.15;
const PULSE_SCALE_MIN = 1.0;
const PULSE_SCALE_MAX = 1.15;
const PULSE_X = 3;

/** 结算后多久收掉水面（脱钩时用它 + 0.8s） */
const END_DELAY_SEC = 0.6;

export interface PondGameHost {
    /** 整个弹窗卡片（飞入图标 / tips 挂这里，坐标用卡片本地系） */
    card: Node;
    /** 圆角裁剪节点，水波与鱼漂挂这里，超出卡片自动裁掉 */
    clip: Node;
    /** 卡片宽度（= 水潭图宽度） */
    bgW: number;
    /** 卡片当前高度（跟着背景图比例变） */
    bgH: () => number;
    addLabel: AddLabelFn;
    /** 左下角背包按钮的世界坐标，飞入动画落点 */
    bagWorldPos: () => Vec3 | null;
}

/** 粗估文字宽度：中文按字号算，ASCII 按 0.55 字号算（排版够用，不必等 Label 量） */
function textWidth(text: string, size: number): number {
    let w = 0;
    for (const ch of text) w += ch.charCodeAt(0) > 255 ? size : size * 0.55;
    return w;
}

function rand(a: number, b: number): number {
    return a + Math.random() * (b - a);
}

/** 按图里实际内容（spriteFrame 的 rect）等比缩到指定高度，返回实际宽高 */
function fitHeight(node: Node, sp: Sprite, frame: SpriteFrame, h: number): number {
    sp.spriteFrame = frame;
    const r = frame.rect;
    if (r.width <= 0 || r.height <= 0) return h;
    const w = h * (r.width / r.height);
    node.getComponent(UITransform)!.setContentSize(w, h);
    return w;
}

/** 等比装进 size×size 的方框（展示用），节点尺寸按图的比例给 */
function fitBox(node: Node, sp: Sprite, frame: SpriteFrame, size: number) {
    sp.spriteFrame = frame;
    const r = frame.rect;
    if (r.width <= 0 || r.height <= 0) return;
    const k = Math.min(size / r.width, size / r.height);
    node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
}

type Phase = 'idle' | 'wait' | 'bite' | 'resolve';

@ccclass('PondGame')
export class PondGame extends Component {
    private host: PondGameHost | null = null;
    /** 水波帧（由弹窗加载好后塞进来） */
    private frames: SpriteFrame[] = [];
    private phase: Phase = 'idle';

    private root: Node | null = null;
    private rippleFx: RippleFx | null = null;
    private float: Node | null = null;
    private bobber: Node | null = null;
    private exclaim: Node | null = null;
    /** 鱼漂基准 y（底边贴水波中心） */
    private floatBaseY = 0;

    /** 咬钩后的跳动计时 */
    private pulseTimer = 0;
    private pulsing = false;
    private pulseOn = false;

    /** 「抛竿」按钮的可用态由弹窗提供，进行中置灰 */
    private onCastEnabled: ((on: boolean) => void) | null = null;

    setup(host: PondGameHost, onCastEnabled: (on: boolean) => void) {
        this.host = host;
        this.onCastEnabled = onCastEnabled;
        host.card.on(Node.EventType.TOUCH_END, this.onCardTouch, this);
    }

    setFrames(frames: SpriteFrame[]) {
        this.frames = frames;
    }

    /** 是否正在钓（弹窗用它防重复点击） */
    get playing(): boolean {
        return this.phase !== 'idle';
    }

    /** 是否在提竿判定窗口内（弹窗用它决定点遮罩要不要关窗） */
    get judging(): boolean {
        return this.phase === 'bite';
    }

    /** 是否在结算/展示中（这期间点遮罩也别关窗，免得把展示打断） */
    get resolving(): boolean {
        return this.phase === 'resolve';
    }

    // ------------------------------------------------------------ 回合开始

    startCast() {
        const host = this.host;
        if (!host || this.phase !== 'idle') return;
        if (this.frames.length === 0) {
            console.warn('[pond] 水波序列帧还没加载好，先不抛竿');
            return;
        }

        this.phase = 'wait';
        this.pulseTimer = 0;
        this.pulsing = false;
        if (this.onCastEnabled) this.onCastEnabled(false);

        const pos = this.randomPos();
        const root = new Node('fishRoot');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(RIPPLE_SIZE, RIPPLE_SIZE);
        host.clip.addChild(root);
        root.setPosition(pos);
        this.root = root;

        // 水波
        const ripple = new Node('ripple');
        ripple.layer = Layers.Enum.UI_2D;
        ripple.addComponent(UITransform).setContentSize(RIPPLE_SIZE, RIPPLE_SIZE);
        root.addChild(ripple);
        const sp = ripple.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        const fx = ripple.addComponent(RippleFx);
        fx.play(sp, this.frames, GAME_CONFIG.pondRippleFps);
        this.rippleFx = fx;

        // 鱼漂：底边贴水波中心 → 节点 y 抬半个身位
        this.floatBaseY = FLOAT_SIZE / 2;
        const fl = new Node('float');
        fl.layer = Layers.Enum.UI_2D;
        fl.addComponent(UITransform).setContentSize(FLOAT_SIZE, FLOAT_SIZE);
        root.addChild(fl);
        fl.setPosition(0, this.floatBaseY, 0);
        this.float = fl;

        const bob = new Node('bobber');
        bob.layer = Layers.Enum.UI_2D;
        bob.addComponent(UITransform).setContentSize(FLOAT_SIZE, FLOAT_SIZE);
        fl.addChild(bob);
        const bsp = bob.addComponent(Sprite);
        bsp.sizeMode = Sprite.SizeMode.CUSTOM;
        bsp.trim = true;
        loadBundleFrame('icons/鱼漂', (frame) => {
            if (!frame || !bsp.isValid) return;
            fitHeight(bob, bsp, frame, FLOAT_SIZE);
        });
        this.bobber = bob;

        // 咬钩：换成金色感叹号（同一张图里的「!」比 Label 好看）
        const ex = new Node('exclaim');
        ex.layer = Layers.Enum.UI_2D;
        ex.addComponent(UITransform).setContentSize(EXCLAIM_H * 0.45, EXCLAIM_H);
        fl.addChild(ex);
        const esp = ex.addComponent(Sprite);
        esp.sizeMode = Sprite.SizeMode.CUSTOM;
        esp.trim = true;
        loadBundleFrame('icons/金色感叹号', (frame) => {
            if (!frame || !esp.isValid) return;
            fitHeight(ex, esp, frame, EXCLAIM_H);
        });
        ex.active = false;
        this.exclaim = ex;

        this.playFloatIn(fl);
        this.scheduleOnce(() => this.onBite(), rand(GAME_CONFIG.pondWaitMinSec, GAME_CONFIG.pondWaitMaxSec));
    }

    /** 水波中心随机点：只落在没有荷叶的安全水域里，且整块水波都不越界（鱼漂在 40px 内，已被水波半径覆盖） */
    private randomPos(): Vec3 {
        const host = this.host!;
        const halfW = host.bgW / 2;
        const halfH = host.bgH() / 2;
        const rx = Math.max(0, SAFE_X * halfW - RIPPLE_SIZE / 2 - EDGE_MARGIN);
        const ry = Math.max(0, SAFE_Y * halfH - RIPPLE_SIZE / 2 - EDGE_MARGIN);
        return new Vec3(rand(-rx, rx), rand(-ry, ry), 0);
    }

    /** 出水：瞬间压到 0.8，再 0.2 秒弹回 1.0，然后开始上下浮动 */
    private playFloatIn(fl: Node) {
        fl.setScale(POP_SCALE, POP_SCALE, 1);
        tween(fl)
            .to(POP_SEC, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
            .start();

        const base = this.floatBaseY;
        tween(fl)
            .to(BOB_HALF_SEC, { position: new Vec3(0, base - BOB_AMPLITUDE, 0) }, { easing: 'sineInOut' })
            .to(BOB_HALF_SEC, { position: new Vec3(0, base, 0) }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();
    }

    // ------------------------------------------------------------ 咬钩

    private onBite() {
        if (this.phase !== 'wait' || !this.float || !this.float.isValid) return;
        this.phase = 'bite';

        if (this.rippleFx) this.rippleFx.setFps(GAME_CONFIG.pondRippleFps * GAME_CONFIG.pondRippleBiteMultiplier);

        Tween.stopAllByTarget(this.float);
        this.float.setPosition(0, this.floatBaseY, 0);
        this.float.setScale(EXCLAIM_FROM, EXCLAIM_FROM, 1);
        if (this.bobber) this.bobber.active = false;
        if (this.exclaim) this.exclaim.active = true;

        // 0.5 → 1.2 → 1.0 两段，落定后开始跳动
        tween(this.float)
            .to(EXCLAIM_STEP_SEC, { scale: new Vec3(EXCLAIM_PEAK, EXCLAIM_PEAK, 1) }, { easing: 'quadOut' })
            .to(EXCLAIM_STEP_SEC, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
            .call(() => {
                this.pulseTimer = 0;
                this.pulsing = true;
            })
            .start();

        this.scheduleOnce(() => this.onMiss(), GAME_CONFIG.pondJudgeSec);
    }

    update(dt: number) {
        if (!this.pulsing || !this.float || !this.float.isValid) return;
        this.pulseTimer += dt;
        if (this.pulseTimer < PULSE_STEP) return;
        while (this.pulseTimer >= PULSE_STEP) {
            this.pulseTimer -= PULSE_STEP;
            this.pulseOn = !this.pulseOn;
        }
        const s = this.pulseOn ? PULSE_SCALE_MAX : PULSE_SCALE_MIN;
        this.float.setScale(s, s, 1);
        this.float.setPosition(this.pulseOn ? PULSE_X : -PULSE_X, this.floatBaseY, 0);
    }

    // ------------------------------------------------------------ 判定

    /** 统计期内点水潭任意处算提竿；其它时候不拦，让点击照旧打到遮罩上关弹窗 */
    private onCardTouch(e: EventTouch) {
        if (this.phase !== 'bite') return;
        e.propagationStopped = true;
        this.onHit();
    }

    private onHit() {
        if (this.phase !== 'bite') return;
        this.phase = 'resolve';
        this.unscheduleAllCallbacks();
        this.stopPulse();
        this.hideExclaim();

        // 水波到这里就没用了：先记下位置，再收掉水面，免得和中央的展示打架
        const from = this.root && this.root.isValid ? this.root.position.clone() : new Vec3(0, 0, 0);
        this.destroyWater();

        const pick = this.pickFish();
        if (!pick) {
            this.scheduleOnce(() => this.finish(), END_DELAY_SEC);
            return;
        }
        // 真的入包：之后再打开背包能看到这条鱼
        player.addItem(pick.dropItemId, 1);
        player.save();
        this.showcase(pick, from);
    }

    private onMiss() {
        if (this.phase !== 'bite') return;
        this.phase = 'resolve';
        this.stopPulse();
        this.hideExclaim();
        if (this.rippleFx) this.rippleFx.setFps(GAME_CONFIG.pondRippleFps);

        this.showMissText();
        this.scheduleOnce(() => this.finish(), END_DELAY_SEC + 0.8);
    }

    /** 从已解锁的水产里随机一条 */
    private pickFish(): WaterAreaDef | null {
        const pool = WATER_AREAS.filter((a) => player.waterUnlocked(a.id));
        if (pool.length === 0) return null;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    private stopPulse() {
        this.pulsing = false;
        if (this.float && this.float.isValid) {
            Tween.stopAllByTarget(this.float);
            this.float.setPosition(0, this.floatBaseY, 0);
            this.float.setScale(1, 1, 1);
        }
    }

    private hideExclaim() {
        if (this.exclaim && this.exclaim.isValid) this.exclaim.active = false;
    }

    // ------------------------------------------------------------ 结算表现

    /** 收掉水面那一组（水波 + 鱼漂 + 感叹号） */
    private destroyWater() {
        if (this.root && this.root.isValid) {
            Tween.stopAllByTarget(this.root);
            this.root.destroy();
        }
        this.root = null;
        this.rippleFx = null;
        this.float = null;
        this.bobber = null;
        this.exclaim = null;
    }

    /**
     * 命中后的展示：鱼图从水波位置飞到卡片正中放大到 200×200，下方挂鱼名，
     * 停 `pondShowcaseSec` 秒后再缩着飞进背包。
     */
    private showcase(pick: WaterAreaDef, from: Vec3) {
        const host = this.host!;
        const card = host.card;
        if (!card || !card.isValid) {
            this.finish();
            return;
        }

        const n = new Node('showFish');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(SHOW_SIZE, SHOW_SIZE);
        card.addChild(n);
        n.setPosition(from);
        n.setScale(SHOW_FROM_SCALE, SHOW_FROM_SCALE, 1);

        const sp = n.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;
        loadPlantFrameByName(pick.fishArt, (frame) => {
            if (!frame || !sp.isValid || !n.isValid) return;
            fitBox(n, sp, frame, SHOW_SIZE);
        });

        tween(n)
            .to(SHOW_FLY_SEC, { position: new Vec3(0, 0, 0), scale: new Vec3(1, 1, 1) }, { easing: 'sineOut' })
            .call(() => {
                if (!n.isValid) return;
                const name = this.showFishName(pick, n);
                this.scheduleOnce(() => this.flyShowcaseToBag(n, name), GAME_CONFIG.pondShowcaseSec);
            })
            .start();
    }

    /** 鱼名：图标正下方的小胶囊 */
    private showFishName(pick: WaterAreaDef, icon: Node): Node | null {
        const host = this.host!;
        if (!host.card || !host.card.isValid || !icon.isValid) return null;

        const w = Math.round(22 + textWidth(pick.dropName, fs(18)));
        const h = 40;
        const n = new Node('fishName');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(w, h);
        host.card.addChild(n);

        const iconH = icon.getComponent(UITransform)!.height;
        n.setPosition(0, -iconH / 2 - NAME_GAP - h / 2, 0);

        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('pillBg'), 235);
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf('breakGold'), 230);
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.stroke();
        host.addLabel(n, pick.dropName, 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        n.setScale(0.85, 0.85, 1);
        tween(n).to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
        return n;
    }

    private showMissText() {
        const host = this.host!;
        const root = this.root;
        if (!root || !root.isValid) return;

        const n = new Node('missText');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(240, 40);
        host.card.addChild(n);
        n.setPosition(root.position.x, root.position.y - RIPPLE_SIZE / 2 - 26, 0);
        const label = host.addLabel(n, '鱼儿脱钩了...', 15, colorOf('warn'), 0, 0, 0.5, 0.5, true);
        label.enableOutline = true;
        label.outlineColor = new Color(255, 255, 255, 220);
        label.outlineWidth = 2;

        const op = n.addComponent(UIOpacity);
        op.opacity = 255;
        tween(op)
            .delay(1.0)
            .to(0.3, { opacity: 0 })
            .call(() => { if (n.isValid) n.destroy(); })
            .start();
    }

    /** 展示结束：鱼名淡出，鱼图缩小飞向左下角背包 */
    private flyShowcaseToBag(icon: Node, name: Node | null) {
        const host = this.host!;
        const card = host.card;
        if (!icon || !icon.isValid || !card || !card.isValid) {
            this.finish();
            return;
        }

        if (name && name.isValid) {
            const op = name.addComponent(UIOpacity);
            op.opacity = 255;
            tween(op)
                .to(0.15, { opacity: 0 })
                .call(() => { if (name.isValid) name.destroy(); })
                .start();
        }

        const cardTransform = card.getComponent(UITransform);
        const world = host.bagWorldPos();
        const target = world && cardTransform
            ? cardTransform.convertToNodeSpaceAR(world)
            : new Vec3(-host.bgW / 2, -host.bgH() / 2, 0);

        tween(icon)
            .to(0.27, { position: target, scale: new Vec3(0.5, 0.5, 1) }, { easing: 'quadIn' })
            .call(() => {
                if (icon.isValid) icon.destroy();
                this.finish();
            })
            .start();
    }

    // ------------------------------------------------------------ 收尾

    private finish() {
        this.phase = 'idle';
        this.pulsing = false;
        this.destroyWater();
        if (this.onCastEnabled) this.onCastEnabled(true);
    }

    protected onDestroy() {
        this.unscheduleAllCallbacks();
        const host = this.host;
        if (host && host.card && host.card.isValid) {
            host.card.off(Node.EventType.TOUCH_END, this.onCardTouch, this);
        }
    }
}
