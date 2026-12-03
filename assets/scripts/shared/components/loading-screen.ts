import {
    _decorator, Component, Node, UITransform, Label, Graphics,
    UIOpacity, Layers, view, tween, ResolutionPolicy, resources,
} from 'cc';
import { colorOf } from '../constants/game-colors';
import { fs } from '../constants/game-config';

const { ccclass, property } = _decorator;

/**
 * 加载页：只展示进度条，不展示封面图。
 * 资源加载完成后进度条淡出并隐藏，然后 emit loading-complete。
 */
@ccclass('LoadingScreen')
export class LoadingScreen extends Component {
    // 场景里旧的封面节点引用，保留字段避免反序列化警告；不再使用
    @property({ type: Node, tooltip: '（已弃用，封面已去掉）' })
    coverNode: Node | null = null;

    @property({ tooltip: '最少展示时长（秒），防止进度条一闪而过' })
    minDuration = 0.8;

    private root: Node = null!;              // 进度条层
    private barFill: Node = null!;           // 进度条填充
    private barFillG: Graphics = null!;
    private barW = 400;
    private barH = 10;
    private percent: Label = null!;
    private dots: Node[] = [];               // “正在加载”后面的三个点
    private dotStep = 1;                     // 当前亮起的点数（0~3 循环）
    private dotTimer = 0;

    private progress = 0;                    // 当前显示进度
    private target = 0;                      // 目标进度
    private loaded = false;                  // 资源是否加载完
    private elapsed = 0;
    private done = false;

    onLoad() {
        // 竖版：设计分辨率 720x1280，宽度铺满
        view.setDesignResolutionSize(720, 1280, ResolutionPolicy.FIXED_WIDTH);

        this.buildBar();
    }

    start() {
        this.preload();
    }

    update(dt: number) {
        if (this.done) return;
        this.elapsed += dt;

        if (this.progress < this.target) {
            this.progress = Math.min(this.target, this.progress + dt * 1.2);
        }
        this.drawBar();
        this.updateDots(dt);

        if (this.loaded && this.progress >= 0.995 && this.elapsed >= this.minDuration) {
            this.done = true;
            this.finish();
        }
    }

    // ---------------------------------------------------------------- 进度条

    private buildBar() {
        const vis = view.getVisibleSize();
        const w = Math.min(vis.width * 0.6, 420);
        const h = this.barH;
        const y = 0;                        // 屏幕正中
        this.barW = w;

        const root = new Node('LoadingUI');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform);
        this.node.addChild(root);
        this.root = root;

        // 轨道：深青绿半透明，压在浅绿底色上
        const track = new Node('barTrack');
        track.layer = Layers.Enum.UI_2D;
        const tt = track.addComponent(UITransform);
        tt.setContentSize(w, h);
        root.addChild(track);
        track.setPosition(0, y, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('inkCyan', 45);
        tg.roundRect(-w / 2, -h / 2, w, h, h / 2);
        tg.fill();

        // 填充（锚点在左边，宽度随进度变）：青绿
        const fill = new Node('barFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(w, h);
        ft.setAnchorPoint(0, 0.5);
        root.addChild(fill);
        fill.setPosition(-w / 2, y, 0);
        this.barFill = fill;
        this.barFillG = fill.addComponent(Graphics);

        // 百分比：深青色，浅底上清晰
        const pn = new Node('percent');
        pn.layer = Layers.Enum.UI_2D;
        pn.addComponent(UITransform);
        root.addChild(pn);
        pn.setPosition(0, y - 34, 0);
        const pl = pn.addComponent(Label);
        pl.string = '0%';
        pl.fontSize = fs(18);
        pl.lineHeight = fs(22);
        pl.color = colorOf('inkCyan');
        this.percent = pl;

        // “正在加载” + 三个循环变化的点，整行居中在进度条上方
        this.buildLoadingText(root, y + 48);

        this.drawBar();
    }

    /** 进度条上方的文案，三个点轮流亮起（1 → 2 → 3 → 0 循环） */
    private buildLoadingText(root: Node, y: number) {
        const text = '正在加载';
        const fontSize = fs(22);
        const charW = fontSize;              // 中文字宽约等于字号
        const dotW = fontSize * 0.4;
        const dotGap = fontSize * 0.3;
        const between = fontSize * 0.25;     // 文字与点之间的间隔
        const totalW = text.length * charW + between + 3 * dotW + 2 * dotGap;
        const left = -totalW / 2;

        const label = new Node('LoadingText');
        label.layer = Layers.Enum.UI_2D;
        label.addComponent(UITransform);
        root.addChild(label);
        label.setPosition(left + (text.length * charW) / 2, y, 0);
        const ll = label.addComponent(Label);
        ll.string = text;
        ll.fontSize = fontSize;
        ll.lineHeight = fontSize + 4;
        ll.color = colorOf('inkCyan');

        let dx = left + text.length * charW + between + dotW / 2;
        for (let i = 0; i < 3; i++) {
            const dn = new Node('dot' + i);
            dn.layer = Layers.Enum.UI_2D;
            dn.addComponent(UITransform);
            root.addChild(dn);
            dn.setPosition(dx + i * (dotW + dotGap), y, 0);
            const dl = dn.addComponent(Label);
            dl.string = '.';
            dl.fontSize = fontSize;
            dl.lineHeight = fontSize + 4;
            dl.color = colorOf('barFillCyan');
            const op = dn.addComponent(UIOpacity);
            op.opacity = i < this.dotStep ? 255 : 70;
            this.dots.push(dn);
        }
    }

    private updateDots(dt: number) {
        this.dotTimer += dt;
        if (this.dotTimer < 0.35) return;
        this.dotTimer -= 0.35;
        this.dotStep = (this.dotStep + 1) % 4;
        for (let i = 0; i < this.dots.length; i++) {
            const op = this.dots[i].getComponent(UIOpacity);
            if (op) op.opacity = i < this.dotStep ? 255 : 70;
        }
    }

    private drawBar() {
        const w = this.barW * this.progress;
        const h = this.barH;
        const g = this.barFillG;
        g.clear();
        if (w > 1) {
            g.fillColor = colorOf('barFillCyan');
            g.roundRect(0, -h / 2, w, h, h / 2);
            g.fill();
        }
        this.percent.string = Math.round(this.progress * 100) + '%';
    }

    // ---------------------------------------------------------------- 资源加载

    private preload() {
        this.target = 0.06;
        try {
            resources.preloadDir(
                '',
                (finished: number, total: number) => {
                    const t = Math.max(1, total);
                    this.target = Math.min(0.95, 0.06 + (finished / t) * 0.89);
                },
                (err) => {
                    if (err) console.warn('[LoadingScreen] 资源加载失败', err);
                    this.loaded = true;
                    this.target = 1;
                },
            );
        } catch (e) {
            console.warn('[LoadingScreen] 预加载异常', e);
            this.loaded = true;
            this.target = 1;
        }
    }

    // ---------------------------------------------------------------- 收尾

    private finish() {
        const root = this.root;
        if (!root) {
            this.node.emit('loading-complete');
            return;
        }
        const op = root.getComponent(UIOpacity) || root.addComponent(UIOpacity);
        tween(op).to(0.35, { opacity: 0 }).call(() => {
            root.destroy();
            this.node.emit('loading-complete');
        }).start();
    }
}
