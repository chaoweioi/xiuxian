/**
 * 讨伐页通用小工具：标签 / 按钮 / toast / 占位图标
 */
import {
    Color, EventTouch, Graphics, Label, Layers, Node, UIOpacity, UITransform, tween, view,
} from 'cc';
import { fs } from '../../shared/constants/game-config';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { attachOverlay } from '../../lingyu/components/overlay';

export function raidLabel(
    parent: Node, text: string, size: number, color: Color,
    x: number, y: number, ax = 0.5, ay = 0.5, bold = false,
): Label {
    const n = new Node('label');
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform);
    parent.addChild(n);
    n.setPosition(x, y, 0);
    n.getComponent(UITransform)!.setAnchorPoint(ax, ay);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = fs(size);
    l.lineHeight = Math.round(fs(size) * 1.25);
    l.color = color;
    l.isBold = bold;
    l.horizontalAlign = ax === 0 ? Label.HorizontalAlign.LEFT
        : (ax === 1 ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER);
    return l;
}

export function raidToast(page: Node, text: string) {
    const vis = view.getVisibleSize();
    const n = new Node('toast');
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setContentSize(420, 64);
    attachOverlay(page, n);
    n.setPosition(0, vis.height * 0.12, 0);
    const g = n.addComponent(Graphics);
    g.fillColor = withAlpha(colorOf('cardBg'), 245);
    g.roundRect(-210, -32, 420, 64, 16);
    g.fill();
    raidLabel(n, text, 16, colorOf('ink'), 0, 0, 0.5, 0.5, true);
    const op = n.addComponent(UIOpacity);
    op.opacity = 0;
    tween(op).to(0.15, { opacity: 255 }).delay(1.4).to(0.3, { opacity: 0 })
        .call(() => { if (n.isValid) n.destroy(); }).start();
}

export function raidButton(
    parent: Node, text: string, w: number, h: number, fill: Color, textColor: Color,
    x: number, y: number, onClick: () => void, radius = 16, fontSize = 16,
): Node {
    const btn = new Node('btn');
    btn.layer = Layers.Enum.UI_2D;
    btn.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(btn);
    btn.setPosition(x, y, 0);
    const g = btn.addComponent(Graphics);
    g.fillColor = fill;
    g.roundRect(-w / 2, -h / 2, w, h, radius);
    g.fill();
    g.lineWidth = 1.5;
    g.strokeColor = withAlpha(colorOf('ink'), 34);
    g.roundRect(-w / 2, -h / 2, w, h, radius);
    g.stroke();
    raidLabel(btn, text, fontSize, textColor, 0, 0, 0.5, 0.5, true);
    btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        e.propagationStopped = true;
        onClick();
    });
    return btn;
}

/** 没有美术时的占位图标：圆角色块 + 首字 */
export function raidPlaceholderIcon(
    parent: Node, text: string, fill: Color, size: number, x: number, y: number,
): Node {
    const n = new Node('phIcon');
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setContentSize(size, size);
    parent.addChild(n);
    n.setPosition(x, y, 0);
    const g = n.addComponent(Graphics);
    g.fillColor = fill;
    g.roundRect(-size / 2, -size / 2, size, size, size * 0.28);
    g.fill();
    g.lineWidth = 2;
    g.strokeColor = withAlpha(colorOf('ink'), 40);
    g.roundRect(-size / 2, -size / 2, size, size, size * 0.28);
    g.stroke();
    raidLabel(n, text, Math.round(size * 0.42), colorOf('ink'), 0, 0, 0.5, 0.5, true);
    return n;
}
