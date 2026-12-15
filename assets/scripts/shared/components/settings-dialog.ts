/**
 * 设置弹框（Canvas 级 overlay，不进页面栈）
 *
 * 结构（从上到下）：
 *   [ 版本 vX.Y.Z ]          [ 更新日志 ]     ← 版本行
 *   ┌──────────────────────────────┐
 *   │ v0.0.15：……                   │     ← 展开后出现在「版本行正下方」
 *   │ v0.0.14：……                   │        最多显示 3 条，超出可滚动
 *   └──────────────────────────────┘
 *   [ 外观 ]                 [ 浅色 ]       ← 展开时被日志顶下去
 *   ──────────────────────────────          ← 分隔线 + 以后放设置项
 *
 * 高度动效统一由 layout(h) 负责：面板重画、日志窗口从 0 长高、外观行及下方内容跟着下移。
 */
import {
    BlockInputEvents, Color, Graphics, Label, Layers, Mask, Node, ScrollView,
    Tween, UITransform, view, tween,
} from 'cc';
import { colorOf, withAlpha } from '../constants/game-colors';
import { fs, GAME_CONFIG } from '../constants/game-config';
import { CHANGELOG } from '../constants/changelog';

/** 日志最多展示多少条（数据再长也只取前 N 条，防止数组无限增长拖慢弹框） */
const MAX_LOG_ENTRIES = 30;
import { theme } from '../services/theme';

/** 面板内边距 */
const PAD = 24;
/** 版本行高度 */
const HEAD_H = 44;
/** 外观行高度 */
const THEME_H = 44;
/** 行与行之间的间距 */
const ROW_GAP = 8;
/** 日志行高 */
const ROW_H = 30;
/** 最多显示几条，超出滚动 */
const VIEW_ROWS = 3;
/** 底部预留区高度（以后放音效/震动等设置项） */
const MORE_H = 40;
/** 区块间距 */
const GAP = 12;
/** 展开/收起时长 */
const ANIM_SEC = 0.25;
/** 面板顶边固定的 y：展开时只向下长，顶边不动 */
const TOP_Y = 200;

/**
 * 打开设置弹框。parent 传 Canvas（TopHud 的 node 就是 Canvas）。
 * 点遮罩关闭；overlay 随 parent 一起销毁。
 */
export function openSettingsDialog(parent: Node): void {
    // 已经开着就别再建一层（连点齿轮）
    if (parent.getChildByName('settingsDialog')) return;

    const vis = view.getVisibleSize();
    const W = Math.min(560, vis.width - 64);

    // ---------------------------------------------------------------- 遮罩
    const overlay = new Node('settingsDialog');
    overlay.layer = Layers.Enum.UI_2D;
    overlay.addComponent(UITransform).setContentSize(vis.width, vis.height);
    parent.addChild(overlay);

    const dim = overlay.addComponent(Graphics);
    dim.fillColor = new Color(0, 0, 0, 120);
    dim.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
    dim.fill();
    overlay.addComponent(BlockInputEvents);

    // ---------------------------------------------------------------- 面板
    const panel = new Node('panel');
    panel.layer = Layers.Enum.UI_2D;
    const put = panel.addComponent(UITransform);
    put.setContentSize(W, 100);
    overlay.addChild(panel);
    // 位置由 layout(h) 按「顶边固定」反推，这里不写死

    const panelG = panel.addComponent(Graphics);

    // 版本行：左边「版本 vX.Y.Z」
    const verLabel = addLabel(panel, '', fs(16), colorOf('ink'), -W / 2 + PAD, 0, 0, 0.5, true);
    verLabel.string = `版本 v${GAME_CONFIG.version}`;

    // 版本行右侧：更新日志按钮（宽 104）
    const BTN_W = 104;
    const BTN_H = 34;
    const btn = new Node('logBtn');
    btn.layer = Layers.Enum.UI_2D;
    btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
    panel.addChild(btn);
    btn.setPosition(W / 2 - PAD - BTN_W / 2, 0, 0);
    const btnG = btn.addComponent(Graphics);
    const btnLabel = addLabel(btn, '', fs(13), colorOf('ink'), 0, 0, 0.5, 0.5, true);

    const paintBtn = (open: boolean) => {
        btnG.clear();
        btnG.fillColor = open ? withAlpha(colorOf('barFillGlow'), 240) : withAlpha(colorOf('ink'), 22);
        btnG.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        btnG.fill();
        btnLabel.string = open ? '收起' : '更新日志';
    };
    paintBtn(false);

    // ---------------------------------------------------------------- 外观行
    const themeLabel = addLabel(panel, '外观', fs(15), colorOf('ink'), -W / 2 + PAD, 0, 0, 0.5);
    const themeBtn = new Node('themeBtn');
    themeBtn.layer = Layers.Enum.UI_2D;
    themeBtn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
    panel.addChild(themeBtn);
    const themeG = themeBtn.addComponent(Graphics);
    const themeBtnLabel = addLabel(themeBtn, '', fs(13), colorOf('ink'), 0, 0, 0.5, 0.5, true);

    const paintTheme = () => {
        themeG.clear();
        themeG.fillColor = withAlpha(colorOf('ink'), 22);
        themeG.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        themeG.fill();
        themeBtnLabel.string = theme.label();
    };
    paintTheme();
    themeBtn.on(Node.EventType.TOUCH_END, (e: any) => {
        e.propagationStopped = true;
        // 先立刻改文案给反馈，再切主题（成功的话场景会重载，弹框随之重建）
        const next = theme.next();
        themeBtnLabel.string = theme.label(next);
        theme.apply(next);
    });

    // ---------------------------------------------------------------- 日志滚动窗口
    const logRoot = new Node('logRoot');
    logRoot.layer = Layers.Enum.UI_2D;
    const logUT = logRoot.addComponent(UITransform);
    logUT.setContentSize(W - PAD * 2, 0);
    panel.addChild(logRoot);
    logRoot.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;

    const content = new Node('logContent');
    content.layer = Layers.Enum.UI_2D;
    const contentUT = content.addComponent(UITransform);
    contentUT.setAnchorPoint(0.5, 1);
    logRoot.addChild(content);

    const rowW = W - PAD * 2;
    const rowH = ROW_H;
    // 最多取前 30 条：数据涨到几百条也不会把弹框拖慢
    const entries = CHANGELOG.slice(0, MAX_LOG_ENTRIES);
    entries.forEach((entry, i) => {
        const row = new Node('log' + i);
        row.layer = Layers.Enum.UI_2D;
        row.addComponent(UITransform).setContentSize(rowW, rowH);
        content.addChild(row);
        row.setPosition(0, -i * rowH - rowH / 2, 0);

        // 版本号（深色）+ 正文（浅色）
        const v = addLabel(row, entry.version, fs(12), colorOf('ink'), -rowW / 2, 0, 0, 0.5, true);
        v.node.getComponent(UITransform)!.setContentSize(86, rowH);
        v.overflow = Label.Overflow.CLAMP;
        const t = addLabel(row, `：${entry.text}`, fs(12), withAlpha(colorOf('ink'), 170), -rowW / 2 + 62, 0, 0, 0.5);
        t.node.getComponent(UITransform)!.setContentSize(rowW - 62, rowH);
        t.overflow = Label.Overflow.CLAMP;
        t.color = withAlpha(colorOf('ink'), 170);
    });
    contentUT.setContentSize(rowW, Math.max(1, entries.length * rowH));

    const sv = logRoot.addComponent(ScrollView);
    sv.content = content;
    sv.vertical = true;
    sv.horizontal = false;
    sv.inertia = true;
    sv.bounceDuration = 0.2;

    // 分隔线 + 下方预留区（以后放设置项，展开时会跟着下移）
    const more = new Node('settingsMore');
    more.layer = Layers.Enum.UI_2D;
    more.addComponent(UITransform).setContentSize(rowW, MORE_H);
    panel.addChild(more);
    const moreG = more.addComponent(Graphics);
    moreG.fillColor = withAlpha(colorOf('ink'), 40);
    moreG.rect(-rowW / 2, MORE_H / 2 - 1, rowW, 1);
    moreG.fill();
    addLabel(more, '更多设置敬请期待', fs(11), withAlpha(colorOf('ink'), 110), 0, -6, 0.5, 0.5);

    // ---------------------------------------------------------------- 布局 + 动效
    const rowsShown = Math.min(VIEW_ROWS, entries.length);
    const logH = rowsShown * rowH;
    // 顺序：版本行 → (日志区，收起时 0 高) → 外观行 → 间距 → 更多设置
    const collapsedH = PAD * 2 + HEAD_H + GAP + THEME_H + GAP + GAP + MORE_H;
    const expandedH = collapsedH + logH;

    let expanded = false;
    let busy = false;

    /** 按当前面板高度重排：面板重画、版本行/按钮、日志窗口、下方预留区 */
    const layout = (h: number) => {
        // 弹框可能在动画途中被关掉，别再去动已销毁的节点
        if (!panel.isValid || !put.isValid) return;
        put.setContentSize(W, h);
        // 顶边固定在 TOP_Y：高度变化时只有下边界移动（展开往下长，收起往上收）
        panel.setPosition(0, TOP_Y - h / 2, 0);

        panelG.clear();
        panelG.fillColor = withAlpha(colorOf('cardBg'), 248);
        panelG.roundRect(-W / 2, -h / 2, W, h, 22);
        panelG.fill();
        panelG.lineWidth = 1.5;
        panelG.strokeColor = withAlpha(colorOf('ink'), 30);
        panelG.roundRect(-W / 2, -h / 2, W, h, 22);
        panelG.stroke();

        const headY = h / 2 - PAD - HEAD_H / 2;
        verLabel.node.setPosition(-W / 2 + PAD, headY, 0);
        btn.setPosition(W / 2 - PAD - BTN_W / 2, headY, 0);

        // 日志窗口：紧贴在「版本行」正下方，高度从 0 长到 logH
        const logTop = headY - HEAD_H / 2 - GAP;
        const realViewH = Math.max(0, Math.min(logH, h - collapsedH));
        logUT.setContentSize(W - PAD * 2, realViewH);
        logRoot.setPosition(0, logTop - realViewH / 2, 0);
        content.setPosition(0, realViewH / 2, 0);
        logRoot.active = realViewH > 0.5;
        sv.enabled = realViewH > 0.5 && entries.length > VIEW_ROWS;

        // 外观行：被日志区顶下去（收起时紧贴版本行下方）
        const themeY = logTop - realViewH - GAP - THEME_H / 2;
        themeLabel.node.setPosition(-W / 2 + PAD, themeY, 0);
        themeBtn.setPosition(W / 2 - PAD - BTN_W / 2, themeY, 0);

        // 下方预留区：贴着面板底部
        more.setPosition(0, -h / 2 + PAD + MORE_H / 2, 0);
    };

    const anim = { h: collapsedH };
    const runLayout = () => layout(anim.h);

    const toggle = () => {
        if (busy) return;
        busy = true;
        expanded = !expanded;
        paintBtn(expanded);
        Tween.stopAllByTarget(anim);
        tween(anim)
            .to(ANIM_SEC, { h: expanded ? expandedH : collapsedH }, { easing: 'quadOut', onUpdate: runLayout })
            .call(() => { busy = false; })
            .start();
    };

    btn.on(Node.EventType.TOUCH_END, (e: any) => {
        e.propagationStopped = true;
        toggle();
    });

    // 点面板本身不关闭（只有遮罩才关）
    panel.on(Node.EventType.TOUCH_END, (e: any) => {
        e.propagationStopped = true;
    });

    // 点遮罩关闭
    overlay.on(Node.EventType.TOUCH_END, () => {
        if (overlay.isValid) overlay.destroy();
    });
    overlay.on(Node.EventType.NODE_DESTROYED, () => Tween.stopAllByTarget(anim));

    layout(collapsedH);
}

/** 建一个左上对齐的 Label 并返回 */
function addLabel(
    parent: Node, text: string, size: number, color: Color,
    x: number, y: number, ax: number, ay: number, bold = false,
): Label {
    const n = new Node('label');
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setAnchorPoint(ax, ay);
    parent.addChild(n);
    n.setPosition(x, y, 0);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = Math.round(size * 1.2);
    l.color = color;
    l.isBold = bold;
    l.horizontalAlign = Label.HorizontalAlign.LEFT;
    l.verticalAlign = Label.VerticalAlign.CENTER;
    return l;
}
