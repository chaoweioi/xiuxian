import {
    _decorator, Component, Node, UITransform, Label, Graphics, Layers, view, Color,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';

const { ccclass } = _decorator;

const CARD_W = 660;
const CARD_H = 300;

/**
 * 占位页：还没做的功能先用它撑住页面
 */
@ccclass('StubPanel')
export class StubPanel extends Component {
    private built = false;

    /** 由 PageManager 调用，传入页面标题 */
    init(title: string) {
        if (this.built) return;
        this.built = true;

        const vis = view.getVisibleSize();
        const topY = vis.height / 2 - 240;
        const bottomY = -vis.height / 2 + 160;

        const card = new Node('stubCard');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(CARD_W, CARD_H);
        this.node.addChild(card);
        card.setPosition(0, (topY + bottomY) / 2, 0);

        const g = card.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 215);
        g.roundRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 26);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 18);
        g.roundRect(-CARD_W / 2 + 1, -CARD_H / 2 + 1, CARD_W - 2, CARD_H - 2, 25);
        g.stroke();

        const titleNode = new Node('title');
        titleNode.layer = Layers.Enum.UI_2D;
        titleNode.addComponent(UITransform);
        card.addChild(titleNode);
        titleNode.setPosition(0, 40, 0);
        const tl = titleNode.addComponent(Label);
        tl.string = title;
        tl.fontSize = fs(30);
        tl.lineHeight = 36;
        tl.isBold = true;
        tl.color = colorOf('ink');

        const sub = new Node('sub');
        sub.layer = Layers.Enum.UI_2D;
        sub.addComponent(UITransform);
        card.addChild(sub);
        sub.setPosition(0, -30, 0);
        const sl = sub.addComponent(Label);
        sl.string = '开发中';
        sl.fontSize = fs(16);
        sl.lineHeight = 20;
        sl.color = withAlpha(colorOf('ink'), 140);
    }
}
