import {
    _decorator, Component, Node, UITransform, Label, Sprite, SpriteFrame, Graphics,
    Layers, resources, view, Color, Vec3, tween, Tween, UIOpacity,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { GAME_CONFIG, fs } from '../../shared/constants/game-config';
import { player, BreakResult } from '../../shared/services/player-state';
import { REALMS } from '../../shared/constants/realms';
import { breakCostAt } from '../../shared/constants/tuning';
import { BreakPillDef } from '../../shared/constants/breakthrough-pills';
import { loadBundleFrame, loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { itemById } from '../../shared/constants/items';
import { cloudSave } from '../../shared/services/cloud-save';
import {
    BAR_W, BAR_H, FORMATION_SIZE, CHAR_W, CHAR_H, SPIN_DEG_PER_SEC, WAVE_SIZE, TOP_SHIFT,
} from '../constants/break-layout';
import { playBreakFx as runBreakFx } from './break-fx';
import { BreakResultView } from './break-result-view';
import { addLabel, applyInkOutline } from '../utils/label-factory';
import { buildBreakView } from './break-view';

const { ccclass } = _decorator;

/**
 * 突破页：自己的顶部（境界 + 修为条）+ 旋转法阵 + 小人 + 突破按钮
 */
@ccclass('BreakPanel')
export class BreakPanel extends Component {
    realmLabel: Label = null!;
    expNum: Label = null!;
    expFillG: Graphics = null!;
    expGlow: Node | null = null;

    formation: Node | null = null;
    charNode: Node | null = null;
    /** 冲击波的容器：挂在法阵中心，垫在小人下面 */
    waveRoot: Node | null = null;
    waveFrame: SpriteFrame | null = null;
    /** 结算面板（懒建：构造时传入宿主节点与回调） */
    resultView: BreakResultView | null = null;

    costPillRoot: Node | null = null;
    costPills: Node[] = [];
    pillGs: Graphics[] = [];
    pillLabels: Label[] = [];
    pillIcons: Node[] = [];
    pillSig = '';
    /** 第三颗胶囊（破境丹）当前显示的图名，用来避免重复加载 */
    pillIconKey = '';
    /** 第一颗胶囊（木材）当前显示的图名，用来避免重复加载 */
    woodIconKey = '';
    missLabel: Label = null!;
    missLink: Label = null!;

    btnBgG: Graphics = null!;
    btnLabel: Label = null!;
    btnGlow: Node | null = null;
    btnNode: Node | null = null;
    btnFull = false;
    /** 突破演出进行中：挡住重复点击 */
    busy = false;

    frames: SpriteFrame[] = [];
    frameIdx = 0;
    frameTimer = 0;
    refreshTimer = 0;
    avatarSprite: Sprite | null = null;

    onLoad() {
        this.build();
        this.refresh();
    }

    onEnable() {
        this.refresh();
    }

    update(dt: number) {
        // 法阵缓慢旋转：15 度/秒
        if (this.formation) this.formation.angle -= SPIN_DEG_PER_SEC * dt;

        // 小人序列帧
        const fps = GAME_CONFIG.avatarFps;
        if (this.avatarSprite && this.frames.length > 1 && fps > 0) {
            const step = 1 / fps;
            this.frameTimer += dt;
            if (this.frameTimer >= step) {
                this.frameTimer -= step;
                this.frameIdx = (this.frameIdx + 1) % this.frames.length;
                this.avatarSprite.spriteFrame = this.frames[this.frameIdx];
            }
        }

        this.refreshTimer += dt;
        if (this.refreshTimer >= 0.2) {
            this.refreshTimer = 0;
            this.refresh();
        }
    }

    // ---------------------------------------------------------------- 构建

    private build() {
        buildBreakView(this);
    }

    // ---------------------------------------------------------------- 交互

    onBreak() {
        if (this.busy) return;

        if (player.realmIndex >= REALMS.length - 1) {
            this.toast('已是当前版本的最高境界');
            return;
        }
        if (this.shortage().any) {
            this.toast('突破材料不足');
            this.pulseCost();
            return;
        }
        if (player.exp < player.need) {
            this.toast('修为未满，先去打坐或收取挂机修为');
            this.pulseCost();
            return;
        }

        const res = player.breakthrough();
        if (!res) {
            this.toast('突破失败');
            return;
        }
        // 关键节点：立刻云端备份一次（不等合并窗口）
        cloudSave.push('break', true);

        this.busy = true;
        this.playBreakFx(res);
    }

    // ---------------------------------------------------------------- 突破演出

    private playBreakFx(res: BreakResult) {
        runBreakFx({
            page: this.node,
            formation: this.formation,
            waveRoot: this.waveRoot,
            getWaveFrame: () => this.waveFrame,
            schedule: (cb, delay) => this.scheduleOnce(cb, delay),
            showResult: (r) => this.showResult(r),
            onDone: () => {
                this.busy = false;
                this.refresh();
            },
        }, res);
    }

    /** 结算面板：委托给 BreakResultView */
    private showResult(res: BreakResult) {
        this.getResultView().show(res);
    }

    private getResultView(): BreakResultView {
        if (!this.resultView) {
            this.resultView = new BreakResultView(
                this.node,
                (text) => this.toast(text),
                () => {
                    this.busy = false;
                    this.refresh();
                },
            );
        }
        return this.resultView;
    }

    /** 本次突破需要的材料：按境界从 tuning.ts 的 BREAK_COSTS 取，丹药走 player.breakPillNeed */
    private cost() {
        const c = breakCostAt(player.realmIndex);
        return {
            wood: c.wood,
            woodItem: c.woodItem || 'wood',
            stone: c.stone,
            pill: player.breakPillNeed,
        };
    }

    /** 材料缺口 */
    private shortage() {
        const c = this.cost();
        const wood = Math.max(0, c.wood - player.itemCount(c.woodItem));
        const stone = Math.max(0, c.stone - player.stone);
        const pill = c.pill ? Math.max(0, c.pill.need - c.pill.have) : 0;
        return { wood, stone, pill, any: wood > 0 || stone > 0 || pill > 0 };
    }

    private pulseCost() {
        Tween.stopAllByTarget(this.missLabel.node);
        this.missLabel.node.setScale(1, 1, 1);
        tween(this.missLabel.node)
            .to(0.1, { scale: new Vec3(1.12, 1.12, 1) })
            .to(0.18, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
            .start();
    }

    private toast(text: string) {
        const vis = view.getVisibleSize();
        const n = new Node('toast');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(420, 64);
        this.node.addChild(n);
        n.setPosition(0, vis.height * 0.12, 0);

        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 245);
        g.roundRect(-210, -32, 420, 64, 16);
        g.fill();

        const tn = new Node('text');
        tn.layer = Layers.Enum.UI_2D;
        tn.addComponent(UITransform);
        n.addChild(tn);
        const tl = tn.addComponent(Label);
        tl.string = text;
        tl.fontSize = fs(16);
        tl.lineHeight = fs(20);
        tl.isBold = true;
        tl.color = colorOf('ink');

        const op = n.addComponent(UIOpacity);
        op.opacity = 0;
        tween(op).to(0.15, { opacity: 255 }).delay(1.4).to(0.3, { opacity: 0 })
            .call(() => { if (n.isValid) n.destroy(); }).start();
    }

    // ---------------------------------------------------------------- 刷新

    private refresh() {
        if (!this.realmLabel) return;

        const need = Math.max(1, player.need);
        const ratio = Math.max(0, Math.min(1, player.exp / need));

        this.realmLabel.string = player.realm;
        // 修为数值以当前境界突破上限为准，超出部分不显示
        this.expNum.string = `${Math.min(player.exp, player.need)} / ${player.need}`;

        // 只有修为真正顶到上限才算满：条转金 + 外发光 + 按钮点亮
        const full = ratio >= 1;
        if (this.expGlow) this.expGlow.active = full;
        if (full !== this.btnFull) {
            this.btnFull = full;
            this.paintButton(full);
        }

        const g = this.expFillG;
        g.clear();
        if (ratio > 0.005) {
            const w = BAR_W * ratio;
            // 填充：未满青绿，刚好满转高亮金
            g.fillColor = colorOf(full ? 'barFillGlow' : 'barFillCyan');
            g.roundRect(0, -BAR_H / 2, w, BAR_H, BAR_H / 2);
            g.fill();

            // 顶部一道高光，让色块看起来是发光的而不是纯色块
            if (w > 12) {
                g.fillColor = withAlpha(colorOf('onAccent'), 90);
                g.roundRect(6, -BAR_H / 2 + 3, w - 12, BAR_H * 0.34, BAR_H * 0.17);
                g.fill();
            }
        }

        // 消耗 / 缺口
        const cost = this.cost();
        const s = this.shortage();

        this.updateCostPills(cost, s);
        // 底部「缺少材料」提示行暂时隐藏（节点仍保留），材料不足只靠胶囊转红 + toast 反馈

    }

    // ---------------------------------------------------------------- 工具

    /** 消耗胶囊：按内容算宽度、居中排一行；只有文本或缺口状态变化时才重画 */
    private updateCostPills(cost: { wood: number; woodItem: string; stone: number; pill: { def: BreakPillDef; need: number; have: number } | null }, s: { wood: number; stone: number; pill: number }) {
        if (!this.costPillRoot) return;

        const woodDef = itemById(cost.woodItem);
        const woodName = woodDef ? woodDef.name : '青木';
        const items: { text: string; icon: boolean; short: boolean }[] = [];
        if (cost.wood > 0) items.push({ text: `${cost.wood} ${woodName}`, icon: true, short: s.wood > 0 });
        if (cost.stone > 0) items.push({ text: `${cost.stone} 灵石`, icon: true, short: s.stone > 0 });
        // 破境丹：丹药按「颗」数，写成「筑基丹 ×1」更好读
        if (cost.pill) items.push({ text: `${cost.pill.def.name} ×${cost.pill.need}`, icon: true, short: s.pill > 0 });
        if (cost.wood > 0) this.ensureWoodIcon(cost.woodItem, woodName);
        if (cost.pill) this.ensurePillIcon(cost.pill.def);

        const sig = `${items.map((it) => `${it.text}:${it.short ? 1 : 0}`).join('|')}`;
        if (sig === this.pillSig) return;
        this.pillSig = sig;

        const PILL_H = 34;
        const PAD_X = 14;
        const ICON = 26;
        const ICON_GAP = 6;
        const GAP = 10;
        const size = fs(13);

        const widths: number[] = [];
        let total = 0;
        for (const it of items) {
            const iconW = it.icon ? ICON + ICON_GAP : 0;
            const w = Math.round(PAD_X * 2 + iconW + this.textWidth(it.text, size));
            widths.push(w);
            total += w;
        }
        if (items.length > 1) total += GAP * (items.length - 1);

        let x = -total / 2;
        for (let i = 0; i < this.costPills.length; i += 1) {
            const pill = this.costPills[i];
            if (i >= items.length) {
                pill.active = false;
                continue;
            }

            const it = items[i];
            const w = widths[i];
            const g = this.pillGs[i];
            const label = this.pillLabels[i];
            const icon = this.pillIcons[i];
            const labelNode = label.node;

            pill.active = true;

            g.clear();
            // 正常：极浅米黄底 + 深灰字；材料不足：整颗转红
            g.fillColor = it.short ? withAlpha(colorOf('warn'), 235) : colorOf('pillBg', 242);
            g.roundRect(-w / 2, -PILL_H / 2, w, PILL_H, PILL_H / 2);
            g.fill();
            g.lineWidth = 1;
            g.strokeColor = it.short ? withAlpha(colorOf('onAccent'), 70) : withAlpha(colorOf('pillText'), 30);
            g.roundRect(-w / 2, -PILL_H / 2, w, PILL_H, PILL_H / 2);
            g.stroke();

            label.string = it.text;
            label.color = it.short ? colorOf('onAccent') : colorOf('pillText');

            if (it.icon) {
                icon.active = true;
                icon.setPosition(-w / 2 + PAD_X + ICON / 2, 0, 0);
                labelNode.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
                labelNode.setPosition(-w / 2 + PAD_X + ICON + ICON_GAP, 0, 0);
            } else {
                icon.active = false;
                labelNode.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
                labelNode.setPosition(0, 0, 0);
            }

            pill.setPosition(x + w / 2, 0, 0);
            x += w + GAP;
        }
    }

    /** 第一颗胶囊的图标：木材图随境界变（青木 → 铁木 → …），换境界时重载一次 */
    private ensureWoodIcon(woodItem: string, fallbackName: string) {
        const iconNode = this.pillIcons[0];
        if (!iconNode) return;
        const def = itemById(woodItem);
        const art = (def && (def.plant || def.icon)) || fallbackName;
        if (this.woodIconKey === art) return;
        this.woodIconKey = art;
        const sp = iconNode.getComponent(Sprite);
        if (!sp) return;
        sp.trim = true;
        sp.spriteFrame = null;
        loadPlantFrameByName(art, (frame) => {
            if (frame && sp.isValid && this.woodIconKey === art) sp.spriteFrame = frame;
        });
    }

    /** 第三颗胶囊的图标：破境丹的图随境界变（筑基丹 → 结金丹 …），换境界时重载一次 */
    private ensurePillIcon(def: BreakPillDef) {
        const iconNode = this.pillIcons[2];
        if (!iconNode) return;
        if (this.pillIconKey === def.icon) return;
        this.pillIconKey = def.icon;
        const sp = iconNode.getComponent(Sprite);
        if (!sp) return;
        sp.trim = true;
        sp.spriteFrame = null;
        loadBundleFrame(`icons/${def.icon}`, (frame) => {
            if (frame && sp.isValid && this.pillIconKey === def.icon) sp.spriteFrame = frame;
        });
    }

    /** 粗算一行文本宽度：中文按 1 个字宽，数字 0.56，空格 0.34 */
    private textWidth(s: string, size: number): number {
        let w = 0;
        for (let i = 0; i < s.length; i += 1) {
            const c = s.charCodeAt(i);
            if (c === 32) w += size * 0.34;
            else if (c >= 48 && c <= 57) w += size * 0.56;
            else w += size;
        }
        return w;
    }

    /** 按钮：修为满时点亮成高亮金，未满时半透明白 */
    paintButton(full: boolean) {
        if (!this.btnBgG || !this.btnLabel) return;
        const g = this.btnBgG;
        g.clear();
        g.fillColor = full ? withAlpha(colorOf('barFillGlow'), 255) : withAlpha(colorOf('onAccent'), 170);
        g.roundRect(-260, -48, 520, 96, 48);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = full ? withAlpha(colorOf('ink'), 40) : withAlpha(colorOf('inkCyan'), 55);
        g.roundRect(-260, -48, 520, 96, 48);
        g.stroke();
        this.btnLabel.color = full ? colorOf('ink') : withAlpha(colorOf('inkCyan'), 190);
        if (this.btnGlow) this.btnGlow.active = full;
        this.playButtonPulse(full);
    }

    /** 修为满时的金色心跳：按钮轻轻放大回落，配合外发光一起呼吸 */
    private playButtonPulse(full: boolean) {
        const n = this.btnNode;
        if (!n) return;
        Tween.stopAllByTarget(n);
        n.setScale(1, 1, 1);
        if (!full) return;
        tween(n)
            .to(0.14, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'sineOut' })
            .to(0.16, { scale: new Vec3(1, 1, 1) }, { easing: 'sineIn' })
            .delay(0.85)
            .union()
            .repeatForever()
            .start();
    }
}
