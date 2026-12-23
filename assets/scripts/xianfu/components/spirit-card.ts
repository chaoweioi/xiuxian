import { Node, UITransform, Label, Graphics, Sprite, SpriteFrame, Mask, Layers, resources, Color, tween, UIOpacity } from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import { CARD_W, CARD_H, CARD2_H, CARD_GAP, BAR_W, BAR_H_BIG } from '../constants/xianfu-layout';
import { addLabel } from './ui-kit';

/**
 * 灵力卡：数值 / 每秒回复 / 回满倒计时 / 进度条
 */
export class SpiritCard {
    private stamValue: Label = null!;
    /** 灵力值下方那行「每秒 +N」 */
    private stamRegen: Label = null!;
    private stamTime: Label = null!;
    private stamBarG: Graphics = null!;
    /** 满灵力时的柔光层 */
    private stamGlow: Node | null = null;

    build(parent: Node) {
        const card = new Node('StaminaCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD2_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP), 0);

        // 圆角裁剪：先建 Graphics 再挂 Mask，Mask 复用这个 Graphics 当 stencil
        const clip = new Node('stamClip');
        clip.layer = Layers.Enum.UI_2D;
        clip.addComponent(UITransform).setContentSize(CARD_W, CARD2_H);
        card.addChild(clip);
        clip.setPosition(0, -CARD2_H / 2, 0);
        const stencil = clip.addComponent(Graphics);
        const clipMask = clip.addComponent(Mask);
        clipMask.type = Mask.Type.GRAPHICS_STENCIL;
        const drawStencil = () => {
            if (!clip.isValid || !stencil.isValid) return;
            stencil.clear();
            stencil.fillColor = colorOf('onAccent');
            stencil.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
            stencil.fill();
        };
        drawStencil();
        setTimeout(drawStencil, 0);

        // 灵力背景图（660×190，正好铺满卡片）
        const bg = new Node('stamBg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform).setContentSize(CARD_W, CARD2_H);
        clip.addChild(bg);
        bg.setPosition(0, 0, 0);

        const bgSp = bg.addComponent(Sprite);
        bgSp.sizeMode = Sprite.SizeMode.CUSTOM;
        bgSp.trim = false;
        resources.load('灵力背景/spriteFrame', SpriteFrame, (err, frame) => {
            if (err || !frame) {
                console.warn('[XianfuPanel] 灵力背景加载失败', err);
                return;
            }
            bgSp.spriteFrame = frame;
        });

        // 薄白遮罩 + 圆角描边
        const veil = new Node('stamVeil');
        veil.layer = Layers.Enum.UI_2D;
        veil.addComponent(UITransform).setContentSize(CARD_W, CARD2_H);
        card.addChild(veil);
        veil.setPosition(0, -CARD2_H / 2, 0);
        const cg = veil.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('veil'), 66);
        cg.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
        cg.stroke();

        addLabel(card, '灵力', 26, colorOf('ink'), -CARD_W / 2 + 28, -34, 0, 0.5, true);

        this.stamValue = addLabel(card, '', 30, colorOf('stamText'), 0, -68, 0.5, 0.5, true);
        // 真实恢复速度：每秒 +N（按当前境界，refresh 里填）
        this.stamRegen = addLabel(card, '', 13, withAlpha(colorOf('ink'), 150), 0, -106);

        // 满灵力时的柔光：几层青绿描边在条外，呼吸式明暗（不用 customMaterial，避免白方块）
        const glow = new Node('stamGlow');
        glow.layer = Layers.Enum.UI_2D;
        glow.addComponent(UITransform).setContentSize(BAR_W, BAR_H_BIG);
        card.addChild(glow);
        glow.setPosition(0, -154, 0);
        glow.active = false;
        this.stamGlow = glow;

        const gg = glow.addComponent(Graphics);
        const rings = [
            { pad: 2, alpha: 110, width: 2 },
            { pad: 5, alpha: 60, width: 3 },
            { pad: 9, alpha: 26, width: 4 },
        ];
        for (const r of rings) {
            gg.lineWidth = r.width;
            gg.strokeColor = colorOf('stamBarFill', r.alpha);
            gg.roundRect(-BAR_W / 2 - r.pad, -BAR_H_BIG / 2 - r.pad,
                BAR_W + r.pad * 2, BAR_H_BIG + r.pad * 2, BAR_H_BIG / 2 + r.pad);
            gg.stroke();
        }
        const gop = glow.addComponent(UIOpacity);
        gop.opacity = 255;
        tween(gop)
            .to(0.9, { opacity: 120 }, { easing: 'sineInOut' })
            .to(0.9, { opacity: 255 }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();

        const track = new Node('stamTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(BAR_W, BAR_H_BIG);
        card.addChild(track);
        track.setPosition(0, -154, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('stamTrack', 190);
        tg.roundRect(-BAR_W / 2, -BAR_H_BIG / 2, BAR_W, BAR_H_BIG, BAR_H_BIG / 2);
        tg.fill();

        const fill = new Node('stamFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(BAR_W, BAR_H_BIG);
        ft.setAnchorPoint(0, 0.5);
        card.addChild(fill);
        fill.setPosition(-BAR_W / 2, -154, 0);
        this.stamBarG = fill.addComponent(Graphics);

        this.stamTime = addLabel(card, '', 13, colorOf('ink'), 0, -154);
        this.stamTime.enableOutline = true;
        this.stamTime.outlineColor = withAlpha(colorOf('onAccent'), 120);
        this.stamTime.outlineWidth = 2;
    }

    refresh() {
        const st = player.staminaNow();
        const stMax = player.staminaMax;
        this.stamValue.string = `${st} / ${stMax}`;
        const perSec = player.regenPerSecond();
        this.stamRegen.string = `每秒 +${String(Number(perSec.toFixed(3)))}`;
        const left = player.secondsToFull();
        if (left <= 0) {
            this.stamTime.string = '灵力已满';
        } else {
            const lh = Math.floor(left / 3600);
            const lm = Math.ceil((left % 3600) / 60);
            this.stamTime.string = `约 ${lh > 0 ? lh + ' 时 ' : ''}${lm} 分回满`;
        }
        const stRatio = stMax > 0 ? Math.min(1, st / stMax) : 0;
        const full = stRatio >= 0.999;
        const sg = this.stamBarG;
        sg.clear();
        if (stRatio > 0.005) {
            sg.fillColor = colorOf('stamBarFill', full ? 255 : 235);
            sg.roundRect(0, -BAR_H_BIG / 2, BAR_W * stRatio, BAR_H_BIG, BAR_H_BIG / 2);
            sg.fill();
            // 上半部一道淡高光，让填充看起来是通透的果冻感而不是实心色块
            sg.fillColor = withAlpha(colorOf('onAccent'), 70);
            sg.roundRect(0, 0, BAR_W * stRatio, BAR_H_BIG * 0.42, BAR_H_BIG * 0.21);
            sg.fill();
        }
        if (this.stamGlow && this.stamGlow.isValid) this.stamGlow.active = full;
    }
}
