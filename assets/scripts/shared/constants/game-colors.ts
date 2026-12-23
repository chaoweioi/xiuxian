import { Color } from 'cc';

/**
 * 全局颜色配置
 * 以后新增颜色都加在这里，脚本里统一从这里取
 */
export const COLOR_HEX = {
    /** 全屏底色（最底层） */
    bg: '#E8F0EA',
    /** 底部导航栏底色 */
    navBg: '#F4F7F5',
    /** 导航栏文字（未选中，灰青） */
    navLabel: '#7A8B8B',
    /** 导航栏文字（选中，暖金；想换朱砂红可改为 #E07A5F） */
    navActive: '#D4A373',
    /** 警示红（材料不足等） */
    warn: '#C0392B',
    /** 主文字色 */
    ink: '#1E2A2F',
    /** 修为进度条填充 */
    barFill: '#6F9E86',
    /** 修为进度条填充（快满/已满时） */
    barFillFull: '#D4A373',
    /** 深青色：标题与关键数值（压在背景亮部比纯墨色更醒目） */
    inkCyan: '#0E5B5B',
    /** 修为进度条填充（未满，青绿） */
    barFillCyan: '#2FB394',
    /** 修为进度条填充（刚好满，高亮金） */
    barFillGlow: '#F5C45E',
    /** 消耗胶囊：极浅米黄底 */
    pillBg: '#FBF4E4',
    /** 消耗胶囊：深灰字 */
    pillText: '#4A4F52',
    /** 突破结算：标题金 */
    breakGold: '#E7A93B',
    /** 突破结算：属性提升绿 */
    upGreen: '#2F9E63',
    /** 突破结算：属性块浅灰绿底 */
    statBg: '#EEF5EA',
    /** 木材图标 */
    wood: '#8A5A3B',
    /** 灵谷图标 */
    grain: '#D9A441',
    /** 灵石图标 */
    stone: '#A8C3D4',
    /** 妖丹（暂无美术，背包里用这个色画占位圆） */
    demonCore: '#8E6BAF',
    /** 灵力条填充：通透青绿 */
    stamBarFill: '#6FBF73',
    /** 灵力条底槽：浅灰绿（比底色略深一档，条形轮廓更清楚） */
    stamTrack: '#D2DFD6',
    /** 灵力数值文字：深青 */
    stamText: '#2F4F4F',
    /** 青木林：开始砍伐按钮（青绿） */
    chopStart: '#2FB394',
    /** 青木林：停止按钮（橙） */
    chopStop: '#E0893C',
    /** 种子背包：未解锁种子的灰色 */
    seedLocked: '#9AA0A3',
    /** 卡片 / 面板底（浅色=白，暗色=深灰蓝）；半透明感由调用处的 alpha 决定 */
    cardBg: '#FFFFFF',
    /** 按钮底（浅色=白，暗色=低饱和灰蓝） */
    btnBg: '#FFFFFF',
    /** 彩色强调底上的文字/图标（两种模式都保持白） */
    onAccent: '#FFFFFF',
    /** 打坐底图遮罩（浅色=薄白提亮，暗色=深蓝压夜景） */
    veil: '#FFFFFF',
    /** 万兽栏：灵兽品质色（浅灰 / 浅绿 / 浅蓝 / 浅金） */
    beastCommon: '#D9DEE2',
    beastSpirit: '#BFE6C8',
    beastRare: '#BFE0F2',
    beastImmortal: '#F0D79A',
    /** 兽魂（讨伐掉落，暂无美术用占位色） */
    beastSoul: '#5B7FD6',
};

/** '#RRGGBB' → cc.Color */
export function hexToColor(hex: string, alpha = 255): Color {
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return new Color(r, g, b, alpha);
}

/** 按名字取颜色 */
export function colorOf(key: keyof typeof COLOR_HEX, alpha = 255): Color {
    return hexToColor(COLOR_HEX[key], alpha);
}

/** 给颜色换透明度 */
export function withAlpha(c: Color, a: number): Color {
    return new Color(c.r, c.g, c.b, a);
}

