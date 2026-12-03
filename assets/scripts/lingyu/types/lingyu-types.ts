import { Color, Label, Node, SpriteFrame } from 'cc';

/** 田地状态：空闲 / 未解锁 / 肥沃（施肥后出现） */
export type FieldState = 'normal' | 'locked' | 'fertile';

/** 通用弹窗的一个按钮 */
export interface DialogButton {
    text: string;
    primary: boolean;
    cb: () => void;
}

/** 页面内的 Label 工厂（实现留在主组件 LingyuPanel） */
export type AddLabelFn = (
    parent: Node, text: string, size: number, color: Color,
    x: number, y: number, ax?: number, ay?: number, bold?: boolean,
) => Label;

/** 轻提示 */
export type ToastFn = (text: string) => void;

/** 通用弹窗 */
export type ShowDialogFn = (title: string, lines: string[], buttons: DialogButton[]) => void;

/** 从 bundles/plants 下取作物图（带缓存） */
export type LoadPlantFrameFn = (art: string, cb: (frame: SpriteFrame | null) => void) => void;
