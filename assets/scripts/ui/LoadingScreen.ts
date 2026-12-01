import {
    _decorator, Component, Node, Sprite, SpriteFrame, UITransform, Label, Graphics,
    Color, UIOpacity, Layers, resources, view, tween, ResolutionPolicy,
} from 'cc';

const { ccclass, property } = _decorator;

/**
 * 加载页：铺满屏幕展示封面图 + 进度条
 * 资源加载完成后，封面和进度条一起淡出并隐藏
 */
@ccclass('LoadingScreen')
export class LoadingScreen extends Component {
    @property({ type: Node, tooltip: '封面图节点：把场景里那张封面 Sprite 拖到这里。留空则自动找场景里第一张 Sprite' })
    coverNode: Node | null = null;

    @property({ tooltip: '最少展示时长（秒），防止进度条一闪而过' })
    minDuration = 0.8;

    private root: Node = null!;              // 进度条层
    private barFill: Node = null!;           // 进度条填充
    private barFillG: Graphics = null!;
    private barW = 400;
    private barH = 10;
    private percent: Label = null!;
    private cover: Node | null = null;

    private progress = 0;                    // 当前显示进度
    private target = 0;                      // 目标进度
    private loaded = false;                  // 资源是否加载完
    private elapsed = 0;
    private done = false;

    onLoad() {
        // 竖版：设计分辨率 720x1280，宽度铺满
        view.setDesignResolutionSize(720, 1280, ResolutionPolicy.FIXED_WIDTH);

        this.setupCover();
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

        if (this.loaded && this.progress >= 0.995 && this.elapsed >= this.minDuration) {
            this.done = true;
            this.finish();
        }
    }

    // ---------------------------------------------------------------- 封面

    private setupCover() {
        let cover = this.coverNode;

        // 没指定就自动找场景里带图的 Sprite
        if (!cover) {
            for (const child of this.node.children) {
                const sp = child.getComponent(Sprite);
                if (sp && sp.spriteFrame) {
                    cover = child;
                    break;
                }
            }
        }

        // 场景里也没有，就从 resources 里加载一张铺满
        if (!cover) {
            const n = new Node('Cover');
            n.layer = Layers.Enum.UI_2D;
            const t = n.addComponent(UITransform);
            this.node.addChild(n);
            n.setSiblingIndex(0);
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = false;

            resources.load('hero/spriteFrame', SpriteFrame, (err, frame) => {
                if (err || !frame) {
                    console.warn('[LoadingScreen] 封面加载失败', err);
                    return;
                }
                sp.spriteFrame = frame;
                const vis = view.getVisibleSize();
                const s = frame.originalSize;
                const k = Math.max(vis.width / s.width, vis.height / s.height);
                t.setContentSize(s.width * k, s.height * k);
            });
            cover = n;
        }

        this.cover = cover;
    }

    // ---------------------------------------------------------------- 进度条

    private buildBar() {
        const vis = view.getVisibleSize();
        const w = Math.min(vis.width * 0.6, 420);
        const h = this.barH;
        const y = -vis.height / 2 + Math.max(110, vis.height * 0.14);
        this.barW = w;

        const root = new Node('LoadingUI');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform);
        this.node.addChild(root);
        this.root = root;

        // 轨道
        const track = new Node('barTrack');
        track.layer = Layers.Enum.UI_2D;
        const tt = track.addComponent(UITransform);
        tt.setContentSize(w, h);
        root.addChild(track);
        track.setPosition(0, y, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = new Color(255, 255, 255, 70);
        tg.roundRect(-w / 2, -h / 2, w, h, h / 2);
        tg.fill();

        // 填充（锚点在左边，宽度随进度变）
        const fill = new Node('barFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(w, h);
        ft.setAnchorPoint(0, 0.5);
        root.addChild(fill);
        fill.setPosition(-w / 2, y, 0);
        this.barFill = fill;
        this.barFillG = fill.addComponent(Graphics);

        // 百分比
        const pn = new Node('percent');
        pn.layer = Layers.Enum.UI_2D;
        pn.addComponent(UITransform);
        root.addChild(pn);
        pn.setPosition(0, y + 34, 0);
        const pl = pn.addComponent(Label);
        pl.string = '0%';
        pl.fontSize = 22;
        pl.lineHeight = 26;
        pl.color = new Color(247, 243, 232, 235);
        this.percent = pl;

        this.drawBar();
    }

    private drawBar() {
        const w = this.barW * this.progress;
        const h = this.barH;
        const g = this.barFillG;
        g.clear();
        if (w > 1) {
            g.fillColor = new Color(247, 243, 232, 255);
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
        const cover = this.cover;
        const root = this.root;

        const covers: Node[] = [];
        if (cover) covers.push(cover);
        if (root) covers.push(root);

        let left = covers.length;
        const onOne = () => {
            left--;
            if (left > 0) return;
            if (cover) cover.active = false;
            if (root) root.destroy();
            this.node.emit('loading-complete');
        };

        for (const n of covers) {
            const op = n.getComponent(UIOpacity) || n.addComponent(UIOpacity);
            tween(op).to(0.35, { opacity: 0 }).call(onOne).start();
        }

        if (covers.length === 0) {
            this.node.emit('loading-complete');
        }
    }
}
