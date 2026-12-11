/**
 * 波纹序列帧播放（碧水潭「抛竿」弹窗中央的水波）
 *
 * 一个极小的 Component：play() 给帧数组和帧率，update 里按 dt 累加推进，到尾回到第 0 帧循环。
 * 帧是异步加载的，所以先挂组件、拿到帧再 play；节点销毁时组件一起没了，不用手动清计时器。
 */
import { _decorator, Component, Sprite, SpriteFrame } from 'cc';
import { loadFramesInDir } from '../../shared/services/bundle-frames';

const { ccclass } = _decorator;

/** 波纹序列帧目录（bundles 下），文件名 00_0.25s ~ 19_5s，字典序即帧序 */
export const RIPPLE_FRAME_DIR = 'frame/波纹';

/** dt 异常大时最多补几帧，别在一次 update 里连切几十张 */
const MAX_CATCH_UP = 4;

@ccclass('RippleFx')
export class RippleFx extends Component {
    private sprite: Sprite | null = null;
    private frames: SpriteFrame[] = [];
    /** 每帧时长（秒）；<= 0 表示不播 */
    private step = 0;
    private acc = 0;
    private idx = 0;

    play(sprite: Sprite, frames: SpriteFrame[], fps: number) {
        this.sprite = sprite;
        this.frames = frames;
        this.step = fps > 0 ? 1 / fps : 0;
        this.acc = 0;
        this.idx = 0;
        if (frames.length > 0) sprite.spriteFrame = frames[0];
    }

    /** 运行中改帧率（咬钩时提速用）：只改每帧时长，不重置当前帧序 */
    setFps(fps: number) {
        this.step = fps > 0 ? 1 / fps : 0;
        this.acc = 0;
    }

    update(dt: number) {
        if (!this.sprite || !this.sprite.isValid) return;
        if (this.frames.length < 2 || this.step <= 0) return;

        this.acc += dt;
        let guard = 0;
        while (this.acc >= this.step && guard < MAX_CATCH_UP) {
            this.acc -= this.step;
            guard += 1;
            this.idx = (this.idx + 1) % this.frames.length;
            this.sprite.spriteFrame = this.frames[this.idx];
        }
        if (this.acc >= this.step) this.acc = 0;
    }
}

/** 预热：切到碧水潭 Tab 时先把 20 帧解码掉，第一次点「抛竿」不用等 */
export function preloadPondRipple() {
    loadFramesInDir(RIPPLE_FRAME_DIR, () => {});
}
