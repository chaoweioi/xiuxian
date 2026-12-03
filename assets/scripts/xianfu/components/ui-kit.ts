import { Node, UITransform, Label, Layers, Color } from 'cc';
import { fs } from '../../shared/constants/game-config';

/** 建一个带 Label 的子节点（页面内共用） */
export function addLabel(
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

/** 自动换行的文本（宽度固定，高度自适应） */
export function addWrapped(
    parent: Node, text: string, size: number, color: Color, x: number, y: number, width: number,
): Label {
    const n = new Node('text');
    n.layer = Layers.Enum.UI_2D;
    const t = n.addComponent(UITransform);
    t.setContentSize(width, 0);
    t.setAnchorPoint(0, 1);
    parent.addChild(n);
    n.setPosition(x, y, 0);

    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = fs(size);
    l.lineHeight = Math.round(fs(size) * 1.35);
    l.color = color;
    l.overflow = Label.Overflow.RESIZE_HEIGHT;
    l.enableWrapText = true;
    l.horizontalAlign = Label.HorizontalAlign.LEFT;
    return l;
}
