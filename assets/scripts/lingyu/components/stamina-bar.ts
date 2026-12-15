/**
 * 灵域页：悬浮灵力条
 *
 * 数值 / 回满时间 / 进度条都从 player 现取，主组件每 0.25s 调一次 refresh。
 */
import { Node, UITransform, Label, Graphics, Layers, Color } from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import { STAM_H, STAM_W, STAM_BAR_H } from '../constants/lingyu-layout';
import { AddLabelFn } from '../types/lingyu-types';

/** 「灵力」两个字的宽度（fs18） */
const LABEL_W = 45;
/** 进度条左端离「灵力」字的空隙 */
const LEFT_GAP = 12;

export interface StaminaBarHost {
    page: Node;
    stamY: number;
    /** 灵力条中心的 x（右侧留给页面边距，左侧让给背包按钮） */
    stamX: number;
    addLabel: AddLabelFn;
}

export class StaminaBar {
    private value: Label = null!;
    private barG: Graphics = null!;
    private barW = 0;

    constructor(private host: StaminaBarHost) {}

    build() {
        const bar = new Node('StaminaBar');
        bar.layer = Layers.Enum.UI_2D;
        bar.addComponent(UITransform).setContentSize(STAM_W, STAM_H);
        this.host.page.addChild(bar);
        bar.setPosition(this.host.stamX, this.host.stamY, 0);

        const g = bar.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 228);
        g.roundRect(-STAM_W / 2, -STAM_H / 2, STAM_W, STAM_H, 18);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 22);
        g.roundRect(-STAM_W / 2 + 1, -STAM_H / 2 + 1, STAM_W - 2, STAM_H - 2, 17);
        g.stroke();

        this.host.addLabel(bar, '灵力', 18, colorOf('ink'), -STAM_W / 2 + 28, 0, 0, 0.5, true);
        this.value = this.host.addLabel(bar, '', 18, colorOf('ink'), STAM_W / 2 - 28, 0, 1, 0.5, true);

        const barW = STAM_W - 250;
        this.barW = barW;
        // 贴着左侧「灵力」两字起来，右侧给数值留够空档，整条不是居中
        const barLeft = -STAM_W / 2 + 28 + LABEL_W + LEFT_GAP;
        const track = new Node('stamTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(barW, STAM_BAR_H);
        bar.addChild(track);
        track.setPosition(barLeft + barW / 2, 0, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('stamTrack', 190);
        tg.roundRect(-barW / 2, -STAM_BAR_H / 2, barW, STAM_BAR_H, STAM_BAR_H / 2);
        tg.fill();

        const fill = new Node('stamFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(barW, STAM_BAR_H);
        ft.setAnchorPoint(0, 0.5);
        bar.addChild(fill);
        fill.setPosition(barLeft, 0, 0);
        this.barG = fill.addComponent(Graphics);
    }

    refresh() {
        const st = player.staminaNow();
        const max = player.staminaMax;
        this.value.string = `${st} / ${max}`;

        const ratio = max > 0 ? Math.min(1, st / max) : 0;
        const g = this.barG;
        g.clear();
        if (ratio > 0.005) {
            // 配色跟仙府灵力卡一致：青绿填充 + 上半部一道淡高光
            g.fillColor = colorOf('stamBarFill', ratio >= 0.999 ? 255 : 235);
            g.roundRect(0, -STAM_BAR_H / 2, this.barW * ratio, STAM_BAR_H, STAM_BAR_H / 2);
            g.fill();
            g.fillColor = withAlpha(colorOf('onAccent'), 70);
            g.roundRect(0, 0, this.barW * ratio, STAM_BAR_H * 0.42, STAM_BAR_H * 0.21);
            g.fill();
        }
    }
}
