import {
    _decorator, Component, Node, UITransform, Label, Graphics, Layers,
    view, Color, tween, Tween, UIOpacity, Sprite, SpriteFrame, resources, Mask, Vec3,
    assetManager, AssetManager, director,
} from 'cc';
import { LoadingScreen } from './loading-screen';
import { openSettingsDialog } from './settings-dialog';
import { colorOf, withAlpha } from '../constants/game-colors';
import { GAME_CONFIG, fs } from '../constants/game-config';
import { player } from '../services/player-state';

const { ccclass } = _decorator;

const DAO_NAME = '测试';

// 布局（设计分辨率 720 宽）
const SAFE_TOP = 96;   // 顶部留白，避开微信右上角胶囊
const PAD_X = 20;
const AVATAR = 64;
const ROW1_GAP = 28;   // 第一行中心距安全区
const ROW2_GAP = 104;  // 第二行（境界 + 进度条）
const BAR_H = 16;

/**
 * 顶部信息栏：头像/道号、境界+修为进度条、青木/灵谷/灵石
 */
@ccclass('TopHud')
export class TopHud extends Component {
    private hud: Node | null = null;

    private realmLabel: Label = null!;
    private expNum: Label = null!;
    private stoneValue: Label = null!;
    private woodValue: Label = null!;
    private grainValue: Label = null!;
    private barFill: Node = null!;
    private barFillG: Graphics = null!;
    private barGlow: Node = null!;
    private barW = 0;

    // 头像序列帧
    private avatarSprite: Sprite | null = null;
    private avatarFrames: SpriteFrame[] = [];
    private avatarIdx = 0;
    private avatarTimer = 0;
    private hudTimer = 0;
    private tipNode: Node | null = null;
    /** 首帧只对齐数值、不播放跳动，避免刚进游戏三个数字一起弹 */
    private resPrimed = false;
    /** 上一次刷到的资源值：每帧比对，任何来源改动都能立刻反映了 */
    private lastStone = -1;
    private lastWood = -1;
    private lastGrain = -1;

    onLoad() {
        this.build();
        this.refresh();
        if (this.node.getComponent(LoadingScreen) && this.hud) {
            this.hud.active = false;
            this.node.on('loading-complete', this.reveal, this);
        }
    }

    onDestroy() {
        this.node.off('loading-complete', this.reveal, this);
    }

    private reveal() {
        if (this.hud) this.hud.active = true;
        this.refresh();
    }

    /** 外部控制整条顶部栏显隐（突破页要隐藏它） */
    setVisible(v: boolean) {
        if (this.hud) this.hud.active = v;
    }

    /** 资源刚变动时立刻刷一次，不用等 0.25 秒的定时刷新 */
    refreshNow() {
        this.refresh();
    }

    update(dt: number) {
        // 头像序列帧
        const fps = GAME_CONFIG.avatarFps;
        if (this.avatarSprite && this.avatarFrames.length > 1 && fps > 0) {
            const step = 1 / fps;
            this.avatarTimer += dt;
            if (this.avatarTimer >= step) {
                this.avatarTimer -= step;
                this.avatarIdx = (this.avatarIdx + 1) % this.avatarFrames.length;
                this.avatarSprite.spriteFrame = this.avatarFrames[this.avatarIdx];
            }
        }

        // 资源一变就立刻刷（不依赖 0.25 秒的定时器，避免漏刷）
        const p = player;
        if (p.stone !== this.lastStone || p.wood !== this.lastWood || p.grain !== this.lastGrain) {
            this.refresh();
        }

        // 定时的其余数值（修为进度条等）
        this.hudTimer += dt;
        if (this.hudTimer >= 0.25) {
            this.hudTimer = 0;
            this.refresh();
        }
    }

    // ---------------------------------------------------------------- 构建

    private build() {
        const vis = view.getVisibleSize();
        const W = vis.width;
        const H = vis.height;
        const left = -W / 2 + PAD_X;
        const right = W / 2 - PAD_X;
        const row1 = H / 2 - SAFE_TOP - ROW1_GAP;
        const row2 = H / 2 - SAFE_TOP - ROW2_GAP;

        const hud = new Node('TopHud');
        hud.layer = Layers.Enum.UI_2D;
        hud.addComponent(UITransform).setContentSize(W, H);
        this.node.addChild(hud);
        this.hud = hud;

        this.buildProfile(hud, left, row1);
        this.buildResources(hud, right, row1);
        this.buildRealm(hud, left, right, row2);
        this.buildSettings(hud, left + AVATAR / 2, row1 + AVATAR / 2 + 26);
    }

    // ---------------------------------------------------------------- 设置按钮

    /** 头像正上方的齿轮：点开设置弹框（放左上角是为了避开微信右上角胶囊） */
    private buildSettings(parent: Node, x: number, y: number) {
        const SIZE = 40;
        const btn = new Node('settingsBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(SIZE, SIZE);
        parent.addChild(btn);
        btn.setPosition(x, y, 0);

        const bg = btn.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('cardBg'), 210);
        bg.circle(0, 0, SIZE / 2);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 55);
        bg.circle(0, 0, SIZE / 2);
        bg.stroke();

        // 齿轮：一个圆环 + 8 根向外的短齿（没有美术图，直接画）
        const icon = new Node('gearIcon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(SIZE, SIZE);
        btn.addChild(icon);
        const g = icon.addComponent(Graphics);
        g.lineWidth = 3;
        g.strokeColor = withAlpha(colorOf('ink'), 205);
        g.circle(0, 0, 7);
        g.stroke();
        for (let i = 0; i < 8; i += 1) {
            const a = (i * Math.PI) / 4;
            g.moveTo(Math.cos(a) * 9.5, Math.sin(a) * 9.5);
            g.lineTo(Math.cos(a) * 14, Math.sin(a) * 14);
        }
        g.stroke();

        btn.on(Node.EventType.TOUCH_END, (e: any) => {
            e.propagationStopped = true;
            const scene = director.getScene();
            const canvas = scene ? scene.getChildByName('Canvas') : null;
            openSettingsDialog(canvas || this.node);
        });
    }

    // ---------------------------------------------------------------- 头像 + 道号 + 灵石

    private buildProfile(parent: Node, left: number, y: number) {
        const avatar = new Node('avatar');
        avatar.layer = Layers.Enum.UI_2D;
        avatar.addComponent(UITransform).setContentSize(AVATAR, AVATAR);
        parent.addChild(avatar);
        avatar.setPosition(left + AVATAR / 2, y, 0);

        const g = avatar.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 220);
        g.circle(0, 0, AVATAR / 2);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = colorOf('ink', 70);
        g.circle(0, 0, AVATAR / 2);
        g.stroke();

        // 头像序列帧动画（frames_avatar，帧率见 GAME_CONFIG.avatarFps）
        const anim = new Node('avatarAnim');
        anim.layer = Layers.Enum.UI_2D;
        anim.addComponent(UITransform).setContentSize(AVATAR, AVATAR);
        avatar.addChild(anim);
        const mask = anim.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_ELLIPSE;

        const frameNode = new Node('frame');
        frameNode.layer = Layers.Enum.UI_2D;
        frameNode.addComponent(UITransform).setContentSize(AVATAR, AVATAR);
        anim.addChild(frameNode);

        const sp = frameNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        this.avatarSprite = sp;

        resources.loadDir('frames_avatar', SpriteFrame, (err, frames) => {
            if (err || !frames || frames.length === 0) {
                console.warn('[TopHud] 头像序列帧加载失败', err);
                return;
            }
            frames.sort((a, b) => (a.name < b.name ? -1 : 1));
            this.avatarFrames = frames;
            sp.spriteFrame = frames[0];
            const s = frames[0].originalSize;
            const k = Math.max(AVATAR / s.width, AVATAR / s.height);
            frameNode.getComponent(UITransform)!.setContentSize(s.width * k, s.height * k);
        });

        const textX = left + AVATAR + 12;

        const name = new Node('daoName');
        name.layer = Layers.Enum.UI_2D;
        name.addComponent(UITransform);
        parent.addChild(name);
        name.setPosition(textX, y + 11, 0);
        name.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        const nl = name.addComponent(Label);
        nl.string = DAO_NAME;
        nl.fontSize = fs(20);
        nl.lineHeight = fs(24);
        nl.color = colorOf('ink');
        nl.horizontalAlign = Label.HorizontalAlign.LEFT;

        // 灵石：图标 + 数量，整块可点；图标左沿与道号左沿对齐
        const STONE_ICON = 30;
        const STONE_HIT_W = STONE_ICON + 110;
        const STONE_GAP = 6;          // 图标与数字之间
        const stoneY = y - 19;        // 图标变大后整行下移一点，避免压到道号

        const stone = new Node('stone');
        stone.layer = Layers.Enum.UI_2D;
        stone.addComponent(UITransform).setContentSize(STONE_HIT_W, STONE_ICON + 10);
        stone.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        parent.addChild(stone);
        stone.setPosition(textX, stoneY, 0);

        const hitS = stone.addComponent(Graphics);
        hitS.fillColor = new Color(0, 0, 0, 2);
        hitS.rect(0, -(STONE_ICON + 10) / 2, STONE_HIT_W, STONE_ICON + 10);
        hitS.fill();

        const si = new Node('stoneIcon');
        si.layer = Layers.Enum.UI_2D;
        si.addComponent(UITransform).setContentSize(STONE_ICON, STONE_ICON);
        stone.addChild(si);
        si.setPosition(STONE_ICON / 2, 0, 0);

        const sip = si.addComponent(Sprite);
        sip.sizeMode = Sprite.SizeMode.CUSTOM;
        sip.trim = false;
        resources.load('icon/灵石/spriteFrame', SpriteFrame, (err, frame) => {
            if (!err && frame) sip.spriteFrame = frame;
            else console.warn('[TopHud] 灵石图标加载失败', err);
        });

        const sv = new Node('stoneValue');
        sv.layer = Layers.Enum.UI_2D;
        sv.addComponent(UITransform);
        stone.addChild(sv);
        sv.setPosition(STONE_ICON + STONE_GAP, 0, 0);
        sv.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        const sl = sv.addComponent(Label);
        sl.string = '0';
        sl.fontSize = fs(18);
        sl.lineHeight = fs(22);
        sl.color = colorOf('ink', 190);
        this.stoneValue = sl;

        stone.on(Node.EventType.TOUCH_END, () => this.showResTip('stone', textX + 40, stoneY));
    }

    // ---------------------------------------------------------------- 青木 / 灵谷

    private buildResources(parent: Node, right: number, y: number) {
        const CAPSULE_CLEAR = 200;
        const grainX = right - CAPSULE_CLEAR - 50;
        const woodX = grainX - 110;

        this.woodValue = this.buildResCell(parent, woodX, y, 'wood');
        this.grainValue = this.buildResCell(parent, grainX, y, 'grain');
    }

    private buildResCell(parent: Node, x: number, y: number, kind: 'wood' | 'grain'): Label {        const cell = new Node('res_' + kind);
        cell.layer = Layers.Enum.UI_2D;
        cell.addComponent(UITransform).setContentSize(100, 44);
        parent.addChild(cell);
        cell.setPosition(x, y, 0);

        // 近乎透明的命中层，保证点图标或数字都能响应
        const hit = cell.addComponent(Graphics);
        hit.fillColor = new Color(0, 0, 0, 2);
        hit.rect(-50, -22, 100, 44);
        hit.fill();

        cell.on(Node.EventType.TOUCH_END, () => this.showResTip(kind, x, y));

        // 图标
        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(30, 30);
        cell.addChild(icon);
        icon.setPosition(-34, 0, 0);

        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        if (kind === 'grain') {
            // 灵谷用 bundles/plants 下的作物图，和百草园里长的是同一张
            sp.trim = true;
            this.loadBundleFrame('炼气期种植物-灵谷', (frame) => {
                if (!frame || !sp.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width <= 0 || r.height <= 0) return;
                const k = Math.min(30 / r.width, 30 / r.height);
                icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            });
        } else {
            // 青木的图也在 bundles/plants 里
            sp.trim = true;
            this.loadBundleFrame('青木', (frame) => {
                if (!frame || !sp.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width <= 0 || r.height <= 0) return;
                const k = Math.min(30 / r.width, 30 / r.height);
                icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            });
        }

        const num = new Node('value');
        num.layer = Layers.Enum.UI_2D;
        num.addComponent(UITransform);
        cell.addChild(num);
        num.setPosition(-12, 0, 0);
        num.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        const l = num.addComponent(Label);
        l.string = '0';
        l.fontSize = fs(20);
        l.lineHeight = fs(24);
        l.isBold = true;
        l.color = colorOf('ink');
        return l;
    }

    /** 从 bundles/plants 取一张作物图（顶栏灵谷图标用） */
    private loadBundleFrame(art: string, cb: (frame: SpriteFrame | null) => void) {
        assetManager.loadBundle('bundles', (err, bundle: AssetManager.Bundle) => {
            if (err || !bundle) {
                console.warn('[TopHud] bundles 加载失败', err);
                cb(null);
                return;
            }
            bundle.load(`plants/${art}/spriteFrame`, SpriteFrame, (e, frame) => {
                if (e || !frame) {
                    console.warn(`[TopHud] 作物图加载失败：${art}`, e);
                    cb(null);
                    return;
                }
                cb(frame);
            });
        });
    }

    // ---------------------------------------------------------------- 境界 + 进度条

    private buildRealm(parent: Node, left: number, right: number, y: number) {        const name = new Node('realm');
        name.layer = Layers.Enum.UI_2D;
        name.addComponent(UITransform);
        parent.addChild(name);
        name.setPosition(left, y, 0);
        name.getComponent(UITransform)!.setAnchorPoint(0, 0.5);

        const nl = name.addComponent(Label);
        nl.string = player.realm;
        nl.fontSize = fs(26);
        nl.lineHeight = fs(32);
        nl.isBold = true;
        nl.color = colorOf('ink');
        nl.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.realmLabel = nl;

        const barX = left + 142;
        const barW = right - barX;
        this.barW = barW;

        // 快满时的动态发光：外圈几层金色描边，呼吸式明暗
        const glow = new Node('barGlow');
        glow.layer = Layers.Enum.UI_2D;
        glow.addComponent(UITransform).setContentSize(barW, BAR_H);
        parent.addChild(glow);
        glow.setPosition(barX + barW / 2, y, 0);
        glow.active = false;
        this.barGlow = glow;

        const gg = glow.addComponent(Graphics);
        const rings = [
            { pad: 0, alpha: 110, width: 2 },
            { pad: 3, alpha: 60, width: 3 },
            { pad: 7, alpha: 26, width: 4 },
        ];
        for (const r of rings) {
            gg.lineWidth = r.width;
            gg.strokeColor = colorOf('barFillFull', r.alpha);
            gg.roundRect(-barW / 2 - r.pad, -BAR_H / 2 - r.pad,
                barW + r.pad * 2, BAR_H + r.pad * 2, BAR_H / 2 + r.pad);
            gg.stroke();
        }
        const op = glow.addComponent(UIOpacity);
        op.opacity = 255;
        tween(op)
            .to(0.85, { opacity: 120 }, { easing: 'sineInOut' })
            .to(0.85, { opacity: 255 }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();

        const track = new Node('barTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(barW, BAR_H);
        parent.addChild(track);
        track.setPosition(barX + barW / 2, y, 0);

        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('ink', 34);
        tg.roundRect(-barW / 2, -BAR_H / 2, barW, BAR_H, BAR_H / 2);
        tg.fill();

        const fill = new Node('barFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(barW, BAR_H);
        ft.setAnchorPoint(0, 0.5);
        parent.addChild(fill);
        fill.setPosition(barX, y, 0);
        this.barFill = fill;
        this.barFillG = fill.addComponent(Graphics);

        // 条内数字
        const num = new Node('barNum');
        num.layer = Layers.Enum.UI_2D;
        num.addComponent(UITransform);
        parent.addChild(num);
        num.setPosition(barX + barW / 2, y, 0);

        const nb = num.addComponent(Label);
        nb.string = '0 / 0';
        nb.fontSize = fs(13);
        nb.lineHeight = fs(16);
        nb.isBold = true;
        nb.color = withAlpha(colorOf('ink'), 220);
        nb.enableOutline = true;
        nb.outlineColor = withAlpha(colorOf('onAccent'), 90);
        nb.outlineWidth = 1;
        this.expNum = nb;
    }

    // ---------------------------------------------------------------- 资源说明

    private showResTip(kind: 'wood' | 'grain' | 'stone', x: number, y: number) {
        if (!this.hud) return;
        if (this.tipNode && this.tipNode.isValid) this.tipNode.destroy();

        const text = kind === 'wood' ? '青木 · 伐木可得的材料'
            : kind === 'grain' ? '灵谷 · 耕种收获的粮食'
                : '灵石 · 修仙界的通用货币';

        const tip = new Node('resTip');
        tip.layer = Layers.Enum.UI_2D;
        tip.addComponent(UITransform).setContentSize(212, 42);
        this.hud.addChild(tip);
        tip.setPosition(x, y - 46, 0);
        this.tipNode = tip;

        const g = tip.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 242);
        g.roundRect(-106, -21, 212, 42, 12);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 40);
        g.roundRect(-106, -21, 212, 42, 12);
        g.stroke();

        const ln = new Node('text');
        ln.layer = Layers.Enum.UI_2D;
        ln.addComponent(UITransform);
        tip.addChild(ln);
        const lb = ln.addComponent(Label);
        lb.string = text;
        lb.fontSize = fs(13);
        lb.lineHeight = fs(17);
        lb.color = colorOf('ink');

        const op = tip.addComponent(UIOpacity);
        op.opacity = 255;
        tween(op)
            .delay(1.6)
            .to(0.4, { opacity: 0 })
            .call(() => { if (tip.isValid) tip.destroy(); })
            .start();
    }

    // ---------------------------------------------------------------- 刷新

    private refresh() {
        if (!this.realmLabel) return;

        const p = player;
        const need = Math.max(1, p.need);
        const ratio = Math.max(0, Math.min(1, p.exp / need));

        this.realmLabel.string = p.realm;
        this.expNum.string = `${Math.min(p.exp, p.need)} / ${p.need}`;
        this.applyResValue(this.stoneValue, p.stone);
        this.applyResValue(this.woodValue, p.wood);
        this.applyResValue(this.grainValue, p.grain);
        this.lastStone = p.stone;
        this.lastWood = p.wood;
        this.lastGrain = p.grain;
        this.resPrimed = true;

        const full = ratio >= 0.9;
        this.barGlow.active = full;

        const g = this.barFillG;
        g.clear();
        if (ratio > 0.005) {
            g.fillColor = colorOf(full ? 'barFillFull' : 'barFill');
            g.roundRect(0, -BAR_H / 2, this.barW * ratio, BAR_H, BAR_H / 2);
            g.fill();
        }
        void this.barFill;
    }

    /** 资源数字变化时弹一下：瞬间放大 1.3，0.2 秒 backOut 回弹到 1，像心跳一样提醒「数字变了」 */
    private applyResValue(label: Label, value: number) {
        const text = String(value);
        if (label.string === text) return;

        const first = !this.resPrimed;
        label.string = text;
        if (first) return;

        const n = label.node;
        // 连续变动时不要叠加缩放，重开一次
        Tween.stopAllByTarget(n);
        n.setScale(1.3, 1.3, 1);
        tween(n).to(0.2, { scale: new Vec3(1, 1, 1) }, { easing: 'backOut' }).start();
    }
}
