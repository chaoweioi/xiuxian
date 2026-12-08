/**
 * 灵域页：碧水潭「抛竿」弹窗
 *
 * 全屏黑遮罩（与通用弹窗同款）+ 一张水潭背景图（宽度 = 滚动视图宽度，四角 24 圆角），
 * 图片四周有一圈「黑→透明」的渐变贴图，跟遮罩之间不是硬边；图片下沿外侧一颗「收杆」按钮，
 * 点它（或点遮罩）关闭。背景图取自 bundles/plants/水潭背景；没导入（缺 .meta）时画浅底占位。
 */
import {
    Node, UITransform, Graphics, Layers, Color, Sprite, SpriteFrame, Texture2D, ImageAsset,
    Mask, view, EventTouch,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { AddLabelFn } from '../types/lingyu-types';
import { attachOverlay } from './overlay';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';

export interface PondDialogHost {
    page: Node;
    /** 背景图宽度（= 内容区滚动视图宽度） */
    viewW: number;
    addLabel: AddLabelFn;
}

const MASK_ALPHA = 150;
const BTN_W = 190;
const BTN_H = 56;
/** 背景图下沿到按钮的空隙 */
const BTN_GAP = 20;
/** 背景图圆角 */
const RADIUS = 24;
/** 渐隐带：上下各 110、左右各 70 */
const BAND_V = 110;
const BAND_H = 70;
/** 渐隐贴图的采样层数（GPU 插值，实际看不出台阶） */
const FADE_STEPS = 64;

/**
 * 生成一张「四周向内渐黑」的对称渐晕贴图。
 *
 * 逐像素按到四边的最小归一化距离算 alpha，并区分横竖两种带宽（横 70 / 竖 110）。
 * 图形关于中心对称，因此不需要关心纹理是「首行在上还是在下」——这是上一版四个条带
 * 各用一张单向渐变图时出错的根源（方向反了会在条带内沿留一条硬边）。
 */
function makeVignetteFrame(w: number, h: number, maxAlpha: number): SpriteFrame {
    const N = 64;
    const ratioV = BAND_V / h;
    const ratioH = BAND_H / w;
    const data = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y += 1) {
        const dy = Math.min(y, N - 1 - y) / (N - 1);
        const aV = Math.max(0, 1 - dy / ratioV);
        for (let x = 0; x < N; x += 1) {
            const dx = Math.min(x, N - 1 - x) / (N - 1);
            const aH = Math.max(0, 1 - dx / ratioH);
            const i = (y * N + x) * 4;
            data[i] = 0;
            data[i + 1] = 0;
            data[i + 2] = 0;
            data[i + 3] = Math.round(maxAlpha * Math.min(1, Math.max(aV, aH)));
        }
    }
    const img = new ImageAsset({
        _data: data,
        _compressed: false,
        width: N,
        height: N,
        format: Texture2D.PixelFormat.RGBA8888,
    });
    const tex = new Texture2D();
    tex.image = img;
    const sf = new SpriteFrame();
    sf.texture = tex;
    // 运行时用 Uint8Array 生成的贴图没有 HTMLImage 源，进动态图集会在 texSubImage2D 报错
    sf.packable = false;
    return sf;
}

export function showPondDialog(host: PondDialogHost, onClose?: () => void): Node {
    const vis = view.getVisibleSize();
    const root = new Node('PondDialog');
    root.layer = Layers.Enum.UI_2D;
    root.addComponent(UITransform).setContentSize(vis.width, vis.height);
    attachOverlay(host.page, root);

    const close = () => {
        if (root.isValid) root.destroy();
        if (onClose) onClose();
    };

    // 全屏黑遮罩（与 showDialog 一致）
    const mask = new Node('mask');
    mask.layer = Layers.Enum.UI_2D;
    mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
    root.addChild(mask);
    const mg = mask.addComponent(Graphics);
    mg.fillColor = new Color(0, 0, 0, MASK_ALPHA);
    mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
    mg.fill();
    mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        close();
    });

    const bgW = host.viewW;
    let bgH = bgW;

    const card = new Node('pond');
    card.layer = Layers.Enum.UI_2D;
    card.addComponent(UITransform).setContentSize(bgW, bgW);
    root.addChild(card);

    // 圆角裁剪：先建 Graphics 再挂 Mask，Mask 会复用这个 Graphics 当 stencil
    const clip = new Node('pondClip');
    clip.layer = Layers.Enum.UI_2D;
    clip.addComponent(UITransform).setContentSize(bgW, bgW);
    card.addChild(clip);
    const stencil = clip.addComponent(Graphics);
    const clipMask = clip.addComponent(Mask);
    clipMask.type = Mask.Type.GRAPHICS_STENCIL;

    // 图没加载出来时的兜底底板，加载成功后隐藏
    const fallback = new Node('pondFallback');
    fallback.layer = Layers.Enum.UI_2D;
    fallback.addComponent(UITransform).setContentSize(bgW, bgW);
    clip.addChild(fallback);
    const fg = fallback.addComponent(Graphics);
    fg.fillColor = withAlpha(colorOf('statBg'), 250);
    fg.roundRect(-bgW / 2, -bgW / 2, bgW, bgW, RADIUS);
    fg.fill();
    fg.lineWidth = 1.5;
    fg.strokeColor = withAlpha(colorOf('ink'), 30);
    fg.roundRect(-bgW / 2, -bgW / 2, bgW, bgW, RADIUS);
    fg.stroke();
    host.addLabel(fallback, '水潭', 24, withAlpha(colorOf('barFillCyan'), 200), 0, 0, 0.5, 0.5, true);

    const img = new Node('pondImg');
    img.layer = Layers.Enum.UI_2D;
    img.addComponent(UITransform).setContentSize(bgW, bgW);
    clip.addChild(img);
    const sp = img.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.trim = false;

    // 四边渐隐：一整张对称渐晕贴图盖在图片上（单张纹理，没有拼缝，也不受纹理翻转影响）
    const fadeAlpha = MASK_ALPHA * 0.98;
    const vignette = new Node('pondVignette');
    vignette.layer = Layers.Enum.UI_2D;
    vignette.addComponent(UITransform).setContentSize(bgW, bgW);
    clip.addChild(vignette);
    const vignetteSp = vignette.addComponent(Sprite);
    vignetteSp.sizeMode = Sprite.SizeMode.CUSTOM;
    vignetteSp.trim = false;
    let vignetteH = -1;
    function rebuildVignette() {
        if (Math.abs(vignetteH - bgH) < 0.5) return;
        vignetteH = bgH;
        vignetteSp.spriteFrame = makeVignetteFrame(bgW, bgH, fadeAlpha);
        vignette.getComponent(UITransform)!.setContentSize(bgW, bgH);
    }

    /** 画圆角裁剪形状（Mask 的 stencil 只认路径，颜色给白更保险） */
    function drawStencil() {
        if (!stencil.isValid) return;
        stencil.clear();
        stencil.fillColor = Color.WHITE;
        stencil.roundRect(-bgW / 2, -bgH / 2, bgW, bgH, RADIUS);
        stencil.fill();
    }

    /** 图高变了要同步：卡片 / 裁剪框 / 贴图 / 渐隐带 / 按钮位置 */
    function relayout() {
        card.getComponent(UITransform)!.setContentSize(bgW, bgH);
        clip.getComponent(UITransform)!.setContentSize(bgW, bgH);
        img.getComponent(UITransform)!.setContentSize(bgW, bgH);
        fallback.getComponent(UITransform)!.setContentSize(bgW, bgH);

        rebuildVignette();

        drawStencil();

        const totalH = bgH + BTN_GAP + BTN_H;
        card.setPosition(0, totalH / 2 - bgH / 2, 0);
        btn.setPosition(0, -totalH / 2 + BTN_H / 2, 0);
    }

    // 图下沿外侧的「收杆」
    const btn = new Node('reelIn');
    btn.layer = Layers.Enum.UI_2D;
    btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
    root.addChild(btn);
    const bgl = btn.addComponent(Graphics);
    bgl.fillColor = withAlpha(colorOf('breakGold'), 245);
    bgl.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
    bgl.fill();
    bgl.lineWidth = 1.5;
    bgl.strokeColor = withAlpha(colorOf('ink'), 40);
    bgl.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
    bgl.stroke();
    host.addLabel(btn, '收杆', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
    btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        close();
    });

    relayout();
    // Mask 的 onLoad 会把 stencilStage 写到这个 Graphics 上，等一帧再补画一次更稳
    setTimeout(() => { if (root.isValid) drawStencil(); }, 0);

    // 放到最后：命中缓存时 loadPlantFrameByName 会同步回调，此时上面的节点才都已就绪
    loadPlantFrameByName('水潭背景', (frame) => {
        if (!frame || !card.isValid || !fallback.isValid || !btn.isValid) return;
        sp.spriteFrame = frame;
        fallback.active = false;
        const r = frame.rect;
        if (r.width > 0 && r.height > 0) {
            bgH = bgW * (r.height / r.width);
            relayout();
        }
    });

    return root;
}
