// 灵域页布局常量（设计分辨率 720 宽）

/** 六个 Tab 的名字，顺序与内容面板一一对应 */
export const TABS = ['百草园', '青木林', '碧水潭', '丹房', '灵脉矿洞', '万兽栏'];

export const VIEW_INSET = 20;      // 内容区左右留白
export const TAB_H = 64;
export const STAM_H = 64;
/** 灵力条右移让出左侧的背包按钮：680 - 96 - 12 */
export const STAM_W = 572;
export const STAM_BAR_H = 18;
/** 背包按钮宽度与它和灵力条之间的间距 */
export const BAG_BTN_W = 96;
export const STAM_GAP = 12;

export const CARD_H = 220;
export const CARD_GAP = 16;
export const CARD_PAD = 24;

/**
 * 丹房背景的「cover」缩放系数：1 = 短边刚好铺满可视区、另一方向溢出裁掉；
 * 想放大（裁掉更多）就调大，想露出更多就调小（<1 会留边）。
 * 可视区尺寸本身随屏幕比例变，不在这里写死。
 */
export const DANFANG_BG_ZOOM = 1;

/**
 * 丹房里的炼丹炉：底边定位——离可视区下沿多远（px）、横向偏移（+ 向右）、边长。
 * 屏幕比例变化时它跟着地面走，不会上下浮动。微调只改这三个数。
 */
export const DANFANG_FURNACE_X = 0;
export const DANFANG_FURNACE_BOTTOM = 90;
export const DANFANG_FURNACE_SIZE = 330;
