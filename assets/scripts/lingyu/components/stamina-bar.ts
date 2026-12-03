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

export interface StaminaBarHost {
    page: Node;
    stamY: number;
    addLabel: AddLabelFn;
}

export class StaminaBar {
    private value: Label = null!;
    private time: Label = null!;
    private barG: Graphics = null!;
    private barW = 0;

    constructor(private host: StaminaBarHost) {}

    build() {
        const bar = new Node('StaminaBar');
        bar.layer = Layers.Enum.UI_2D;
        bar.addComponent(UITransform).setContentSize(STAM_W, STAM_H);
        this.host.page.addChild(bar);
        bar.setPosition(0, this.host.stamY, 0);

        const g = bar.addComponent(Graphics);
        g.fillColor = withAlpha(Color.WHITE, 228);
        g.roundRect(-STAM_W / 2, -STAM_H / 2, STAM_W, STAM_H, 18);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 22);
        g.roundRect(-STAM_W / 2 + 1, -STAM_H / 2 + 1, STAM_W - 2, STAM_H - 2, 17);
        g.stroke();

        this.host.addLabel(bar, '灵力', 18, colorOf('ink'), -STAM_W / 2 + 28, 12, 0, 0.5, true);
        this.time = this.host.addLabel(bar, '', 12, withAlpha(colorOf('ink'), 140), -STAM_W / 2 + 28, -14, 0, 0.5);
        this.value = this.host.addLabel(bar, '', 18, colorOf('ink'), STAM_W / 2 - 28, 0, 1, 0.5, true);

        const barW = STAM_W - 240;
        this.barW = barW;
        const track = new Node('stamTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(barW, STAM_BAR_H);
        bar.addChild(track);
        track.setPosition(0, 0, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('ink', 30);
        tg.roundRect(-barW / 2, -STAM_BAR_H / 2, barW, STAM_BAR_H, STAM_BAR_H / 2);
        tg.fill();

        const fill = new Node('stamFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(barW, STAM_BAR_H);
        ft.setAnchorPoint(0, 0.5);
        bar.addChild(fill);
        fill.setPosition(-barW / 2, 0, 0);
        this.barG = fill.addComponent(Graphics);
    }

    refresh() {
        const st = player.staminaNow();
        const max = player.staminaMax;
        this.value.string = `${st} / ${max}`;

        const left = player.secondsToFull();
        this.time.string = left <= 0 ? '灵力已满' : `约 ${Math.ceil(left / 60)} 分回满`;

        const ratio = max > 0 ? Math.min(1, st / max) : 0;
        const g = this.barG;
        g.clear();
        if (ratio > 0.005) {
            g.fillColor = colorOf(ratio >= 0.999 ? 'barFillFull' : 'barFill');
            g.roundRect(0, -STAM_BAR_H / 2, this.barW * ratio, STAM_BAR_H, STAM_BAR_H / 2);
            g.fill();
        }
    }
}
