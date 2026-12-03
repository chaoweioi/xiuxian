/**
 * 突破页：Label 小工具（描边 / 快捷建 Label）
 */
import { Node, UITransform, Label, Layers, Color } from 'cc';
import { colorOf } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';

/** 深色细描边：深青字压在背景亮部时的可读性兜底 */
export function applyInkOutline(l: Label, width: number, alpha: number) {
    l.enableOutline = true;
    l.outlineColor = colorOf('ink', alpha);
    l.outlineWidth = width;
}

export function addLabel(
    parent: Node, text: string, size: number, color: Color, x: number, y: number, bold = false,
): Label {
    const n = new Node('label');
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform);
    parent.addChild(n);
    n.setPosition(x, y, 0);

    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = fs(size);
    l.lineHeight = Math.round(fs(size) * 1.25);
    l.color = color;
    l.isBold = bold;
    return l;
}
