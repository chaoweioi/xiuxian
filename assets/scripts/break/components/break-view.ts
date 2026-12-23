import {
    _decorator, Component, Node, UITransform, Label, Sprite, SpriteFrame, Graphics,
    Layers, resources, view, Color, Vec3, tween, Tween, UIOpacity,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { GAME_CONFIG, fs } from '../../shared/constants/game-config';
import { player, BreakResult } from '../../shared/services/player-state';
import { isBigBreak, REALMS } from '../../shared/constants/realms';
import { addLabel, applyInkOutline } from '../utils/label-factory';
import {
    BAR_W, BAR_H, FORMATION_SIZE, CHAR_W, CHAR_H, WAVE_SIZE, TOP_SHIFT,
} from '../constants/break-layout';
import type { BreakPanel } from './break-panel';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';

/** 突破页的全部节点装配（从 BreakPanel.build() 原样搬出） */
export function buildBreakView(panel: BreakPanel) {
    const vis = view.getVisibleSize();
    const H = vis.height;

    // 全屏背景
    const bg = new Node('bg');
    bg.layer = Layers.Enum.UI_2D;
    bg.addComponent(UITransform).setContentSize(vis.width, H);
    panel.node.addChild(bg);
    bg.setSiblingIndex(0);

    const bgSp = bg.addComponent(Sprite);
    bgSp.sizeMode = Sprite.SizeMode.CUSTOM;
    bgSp.trim = false;
    resources.load('突破背景/spriteFrame', SpriteFrame, (err, frame) => {
        if (err || !frame) {
            console.warn('[BreakPanel] 突破背景加载失败', err);
            return;
        }
        bgSp.spriteFrame = frame;
        // 等比铺满屏幕
        const s0 = frame.originalSize;
        const k = Math.max(vis.width / s0.width, H / s0.height);
        bg.getComponent(UITransform)!.setContentSize(s0.width * k, s0.height * k);
    });

    // 境界名（深青色 + 极轻描边，压在背景亮部也读得清）
    panel.realmLabel = addLabel(panel.node, '', 56, colorOf('inkCyan'), 0, H / 2 - 150 - TOP_SHIFT);
    applyInkOutline(panel.realmLabel, 1, 70);

    // 极宽的修为条
    const barY = H / 2 - 232 - TOP_SHIFT;

    const track = new Node('barTrack');
    track.layer = Layers.Enum.UI_2D;
    track.addComponent(UITransform).setContentSize(BAR_W, BAR_H);
    panel.node.addChild(track);
    track.setPosition(0, barY, 0);
    const tg = track.addComponent(Graphics);
    // 底色：半透明白，压在深色背景上像磨砂玻璃
    tg.fillColor = withAlpha(colorOf('onAccent'), 110);
    tg.roundRect(-BAR_W / 2, -BAR_H / 2, BAR_W, BAR_H, BAR_H / 2);
    tg.fill();

    // 快满时的金色外发光
    const glow = new Node('barGlow');
    glow.layer = Layers.Enum.UI_2D;
    glow.addComponent(UITransform).setContentSize(BAR_W, BAR_H);
    panel.node.addChild(glow);
    glow.setPosition(0, barY, 0);
    glow.active = false;
    panel.expGlow = glow;

    const gg = glow.addComponent(Graphics);
    for (const r of [{ pad: 0, a: 120, w: 2 }, { pad: 4, a: 60, w: 3 }, { pad: 9, a: 26, w: 4 }]) {
        gg.lineWidth = r.w;
        gg.strokeColor = colorOf('barFillGlow', r.a);
        gg.roundRect(-BAR_W / 2 - r.pad, -BAR_H / 2 - r.pad,
            BAR_W + r.pad * 2, BAR_H + r.pad * 2, BAR_H / 2 + r.pad);
        gg.stroke();
    }
    const gop = glow.addComponent(UIOpacity);
    gop.opacity = 255;
    tween(gop)
        .to(0.8, { opacity: 110 }, { easing: 'sineInOut' })
        .to(0.8, { opacity: 255 }, { easing: 'sineInOut' })
        .union()
        .repeatForever()
        .start();

    const fill = new Node('barFill');
    fill.layer = Layers.Enum.UI_2D;
    const ft = fill.addComponent(UITransform);
    ft.setContentSize(BAR_W, BAR_H);
    ft.setAnchorPoint(0, 0.5);
    panel.node.addChild(fill);
    fill.setPosition(-BAR_W / 2, barY, 0);
    panel.expFillG = fill.addComponent(Graphics);

    panel.expNum = addLabel(panel.node, '0 / 0', 15, withAlpha(colorOf('inkCyan'), 235), 0, barY, true);
    applyInkOutline(panel.expNum, 1, 55);

    // 法阵（在人物背后，缓慢旋转）
    const formation = new Node('formation');
    formation.layer = Layers.Enum.UI_2D;
    formation.addComponent(UITransform).setContentSize(FORMATION_SIZE, FORMATION_SIZE);
    panel.node.addChild(formation);
    formation.setPosition(0, -40, 0);
    panel.formation = formation;

    const fsp = formation.addComponent(Sprite);
    fsp.sizeMode = Sprite.SizeMode.CUSTOM;
    fsp.trim = false;
    resources.load('icon/突破法阵/spriteFrame', SpriteFrame, (err, frame) => {
        if (!err && frame) fsp.spriteFrame = frame;
        else console.warn('[BreakPanel] 突破法阵加载失败', err);
    });

    // 脚下阴影：深色椭圆叠三层，边缘自然虚化，看着是「坐」实了
    const charShadow = new Node('charShadow');
    charShadow.layer = Layers.Enum.UI_2D;
    charShadow.addComponent(UITransform).setContentSize(200, 60);
    panel.node.addChild(charShadow);
    charShadow.setPosition(0, -130, 0);
    const shg = charShadow.addComponent(Graphics);
    for (const e of [{ rx: 92, ry: 26, a: 26 }, { rx: 72, ry: 19, a: 38 }, { rx: 50, ry: 12, a: 52 }]) {
        shg.fillColor = withAlpha(colorOf('ink'), e.a);
        shg.ellipse(0, 0, e.rx, e.ry);
        shg.fill();
    }

    // 冲击波容器：法阵中心（小人脚下），垫在人物下面
    const waveRoot = new Node('waveRoot');
    waveRoot.layer = Layers.Enum.UI_2D;
    waveRoot.addComponent(UITransform).setContentSize(WAVE_SIZE, WAVE_SIZE);
    panel.node.addChild(waveRoot);
    waveRoot.setPosition(0, -40, 0);
    panel.waveRoot = waveRoot;

    resources.load('icon/灵气冲击波/spriteFrame', SpriteFrame, (err, frame) => {
        if (!err && frame) panel.waveFrame = frame;
        else console.warn('[BreakPanel] 灵气冲击波加载失败', err);
    });

    // 注意：不要给 Sprite 换自定义材质。3.8 的 Sprite 不会为自定义材质
    // 自动补 USE_TEXTURE 宏 / 绑定 spriteFrame 贴图，采样会退回纯白，
    // ADD 混合后整块变成白色方块（之前冲击波“方形”就是这个原因）。

    // 小人
    const char = new Node('char');
    char.layer = Layers.Enum.UI_2D;
    char.addComponent(UITransform).setContentSize(CHAR_W, CHAR_H);
    panel.node.addChild(char);
    char.setPosition(0, -15, 0);
    panel.charNode = char;

    // 打坐呼吸：极慢的上下浮动，配合法阵旋转显得是活的
    tween(char)
        .to(2.6, { position: new Vec3(0, -23, 0) }, { easing: 'sineInOut' })
        .to(3.0, { position: new Vec3(0, -15, 0) }, { easing: 'sineInOut' })
        .union()
        .repeatForever()
        .start();

    const sp = char.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.trim = false;
    panel.avatarSprite = sp;

    resources.loadDir('frames_avatar', SpriteFrame, (err, frames) => {
        if (err || !frames || frames.length === 0) return;
        frames.sort((a, b) => (a.name < b.name ? -1 : 1));
        panel.frames = frames;
        sp.spriteFrame = frames[0];
        const s = frames[0].originalSize;
        const k = Math.max(CHAR_W / s.width, CHAR_H / s.height);
        char.getComponent(UITransform)!.setContentSize(s.width * k, s.height * k);
    });

    // 突破按钮（金色外发光单独一层，垫在按钮下面）
    const btnY = -H / 2 + 300;

    const btnGlow = new Node('breakBtnGlow');
    btnGlow.layer = Layers.Enum.UI_2D;
    btnGlow.addComponent(UITransform).setContentSize(520, 96);
    panel.node.addChild(btnGlow);
    btnGlow.setPosition(0, btnY, 0);
    btnGlow.active = false;
    panel.btnGlow = btnGlow;

    const bgg = btnGlow.addComponent(Graphics);
    for (const r of [{ pad: 0, a: 110, w: 3 }, { pad: 6, a: 62, w: 4 }, { pad: 14, a: 26, w: 6 }]) {
        bgg.lineWidth = r.w;
        bgg.strokeColor = colorOf('barFillGlow', r.a);
        bgg.roundRect(-260 - r.pad, -48 - r.pad, 520 + r.pad * 2, 96 + r.pad * 2, 48 + r.pad);
        bgg.stroke();
    }
    const bgop = btnGlow.addComponent(UIOpacity);
    bgop.opacity = 255;
    tween(bgop)
        .to(0.9, { opacity: 105 }, { easing: 'sineInOut' })
        .to(0.9, { opacity: 255 }, { easing: 'sineInOut' })
        .union()
        .repeatForever()
        .start();

    const btn = new Node('breakBtn');
    btn.layer = Layers.Enum.UI_2D;
    btn.addComponent(UITransform).setContentSize(520, 96);
    panel.node.addChild(btn);
    btn.setPosition(0, btnY, 0);

    panel.btnNode = btn;

    const btnBg = btn.addComponent(Graphics);
    panel.btnBgG = btnBg;

    const bl = new Node('label');
    bl.layer = Layers.Enum.UI_2D;
    bl.addComponent(UITransform);
    btn.addChild(bl);
    const blab = bl.addComponent(Label);
    blab.string = '突破境界';
    blab.fontSize = fs(32);
    blab.lineHeight = fs(38);
    blab.isBold = true;
    blab.color = colorOf('ink');
    panel.btnLabel = blab;
    panel.paintButton(false);

    btn.on(Node.EventType.TOUCH_END, () => panel.onBreak());

    // 消耗：三个小胶囊标签，放在按钮上方（半透明白底，压云层也读得清）
    const pillRoot = new Node('costPills');
    pillRoot.layer = Layers.Enum.UI_2D;
    pillRoot.addComponent(UITransform);
    panel.node.addChild(pillRoot);
    pillRoot.setPosition(0, btnY + 48 + 11 + 17, 0);
    panel.costPillRoot = pillRoot;

    // 第三颗是破境丹：图标随当前境界变（筑基丹/结金丹…），由 break-panel 在刷新时填
    // 第一颗木材图标由 break-panel 按当前境界动态加载，不在这里预加载固定图
    const PILL_ICONS = ['', '灵石', ''];
    for (let i = 0; i < 3; i += 1) {
        const pill = new Node('pill' + i);
        pill.layer = Layers.Enum.UI_2D;
        pill.addComponent(UITransform).setContentSize(80, 34);
        pillRoot.addChild(pill);
        pill.active = false;

        // 文字前面的小图标（破境丹的图按境界动态换，建节点时先空着）
        const iconNode = new Node('icon');
        iconNode.layer = Layers.Enum.UI_2D;
        iconNode.addComponent(UITransform).setContentSize(26, 26);
        pill.addChild(iconNode);
        iconNode.active = false;
        const isp = iconNode.addComponent(Sprite);
        isp.sizeMode = Sprite.SizeMode.CUSTOM;
        isp.trim = false;
        const iconName = PILL_ICONS[i];
        if (iconName === '青木') {
            // 青木的图在 bundles/plants 里
            isp.trim = true;
            loadPlantFrameByName('青木', (frame) => {
                if (frame && isp.isValid) isp.spriteFrame = frame;
            });
        } else if (iconName) {
            resources.load(`icon/${iconName}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (!err && frame) isp.spriteFrame = frame;
                else console.warn(`[BreakPanel] 消耗图标加载失败：${iconName}`, err);
            });
        }

        const pg = pill.addComponent(Graphics);
        const pl = addLabel(pill, '', 13, colorOf('pillText'), 0, 0, true);
        panel.costPills.push(pill);
        panel.pillGs.push(pg);
        panel.pillLabels.push(pl);
        panel.pillIcons.push(iconNode);
    }
    panel.missLabel = addLabel(panel.node, '', 13, colorOf('warn'), 24, -H / 2 + 196);
    panel.missLabel.node.getComponent(UITransform)!.setAnchorPoint(1, 0.5);
    // 先隐藏底部「缺少材料」提示行，代码保留方便以后恢复
    panel.missLabel.node.active = false;

    // “前往”小链接（独立节点，方便点击）
    const linkNode = new Node('gotoLink');
    linkNode.layer = Layers.Enum.UI_2D;
    linkNode.addComponent(UITransform).setContentSize(120, 30);
    panel.node.addChild(linkNode);
    linkNode.setPosition(34, -H / 2 + 196, 0);
    linkNode.active = false;
    const ll = linkNode.addComponent(Label);
    ll.string = '前往获取 ›';
    ll.fontSize = fs(13);
    ll.lineHeight = fs(17);
    ll.color = colorOf('warn');
    ll.isBold = true;
    ll.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
    panel.missLink = ll;
    linkNode.on(Node.EventType.TOUCH_END, () => {
        const canvas = panel.node.parent;
        if (canvas) canvas.emit('break-goto');
    });
}
