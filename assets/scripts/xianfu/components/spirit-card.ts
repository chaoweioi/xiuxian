import { Node, UITransform, Label, Graphics, Sprite, SpriteFrame, Layers, resources, Color } from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { GAME_CONFIG } from '../../shared/constants/game-config';
import { player } from '../../shared/services/player-state';
import { CARD_W, CARD_H, CARD2_H, CARD_GAP, BAR_W, BAR_H_BIG } from '../constants/xianfu-layout';
import { addLabel } from './ui-kit';

/**
 * 灵力卡：数值 / 每小时回复 / 回满倒计时 / 进度条
 */
export class SpiritCard {
    private stamValue: Label = null!;
    private stamRate: Label = null!;
    private stamTime: Label = null!;
    private stamBarG: Graphics = null!;

    build(parent: Node) {
        const card = new Node('StaminaCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD2_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP), 0);

        // 灵力背景图（660×190，正好铺满卡片，四角已切圆角）
        const bg = new Node('stamBg');
        bg.layer = Layers.Enum.UI_2D;
        bg.addComponent(UITransform).setContentSize(CARD_W, CARD2_H);
        card.addChild(bg);
        bg.setPosition(0, -CARD2_H / 2, 0);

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
        cg.fillColor = withAlpha(Color.WHITE, 66);
        cg.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-CARD_W / 2, -CARD2_H / 2, CARD_W, CARD2_H, 26);
        cg.stroke();

        addLabel(card, '灵力', 26, colorOf('ink'), -CARD_W / 2 + 28, -34, 0, 0.5, true);
        this.stamRate = addLabel(card, '', 14, withAlpha(colorOf('ink'), 140), CARD_W / 2 - 28, -34, 1, 0.5);

        this.stamValue = addLabel(card, '', 30, colorOf('ink'), 0, -74, 0.5, 0.5, true);
        addLabel(card,
            `每 5 分钟 +1`,
            13, withAlpha(colorOf('ink'), 150), 0, -104);

        const track = new Node('stamTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(BAR_W, BAR_H_BIG);
        card.addChild(track);
        track.setPosition(0, -132, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('ink', 26);
        tg.roundRect(-BAR_W / 2, -BAR_H_BIG / 2, BAR_W, BAR_H_BIG, BAR_H_BIG / 2);
        tg.fill();

        const fill = new Node('stamFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(BAR_W, BAR_H_BIG);
        ft.setAnchorPoint(0, 0.5);
        card.addChild(fill);
        fill.setPosition(-BAR_W / 2, -132, 0);
        this.stamBarG = fill.addComponent(Graphics);

        this.stamTime = addLabel(card, '', 13, colorOf('ink'), 0, -132);
        this.stamTime.enableOutline = true;
        this.stamTime.outlineColor = withAlpha(Color.WHITE, 120);
        this.stamTime.outlineWidth = 2;
        addLabel(card,
            `砍树 -${GAME_CONFIG.chopCost}　种田 -${GAME_CONFIG.plantCost}`,
            13, withAlpha(colorOf('ink'), 120), 0, -168);
    }

    refresh() {
        const st = player.staminaNow();
        const stMax = player.staminaMax;
        this.stamValue.string = `${st} / ${stMax}`;
        this.stamRate.string = `+${player.regenPerHour()} / 时`;
        const left = player.secondsToFull();
        if (left <= 0) {
            this.stamTime.string = '灵力已满';
        } else {
            const lh = Math.floor(left / 3600);
            const lm = Math.ceil((left % 3600) / 60);
            this.stamTime.string = `约 ${lh > 0 ? lh + ' 时 ' : ''}${lm} 分回满`;
        }
        const stRatio = stMax > 0 ? Math.min(1, st / stMax) : 0;
        const sg = this.stamBarG;
        sg.clear();
        if (stRatio > 0.005) {
            sg.fillColor = colorOf(stRatio >= 0.999 ? 'barFillFull' : 'barFill');
            sg.roundRect(0, -BAR_H_BIG / 2, BAR_W * stRatio, BAR_H_BIG, BAR_H_BIG / 2);
            sg.fill();
        }
    }
}
