/**
 * 讨伐页：妖兽竖向滚动列表（卡片内含普通/精英切换）+ 底部背包/灵力条 + 开始讨伐 / 扫荡
 */
import {
    _decorator, Color, Component, EventTouch, Graphics, Label, Layers, Mask, Node, ScrollView,
    UITransform, Vec3, tween, view,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import {
    RAID_ELITE_DAILY_LIMIT as ELITE_LIMIT, RAID_ELITE_REWARD_MULT, RAID_QUALITY_COLOR_KEY,
    RAID_TARGETS, RaidTargetDef,
} from '../../shared/constants/raid';
import { realmTierLabel } from '../../shared/constants/realms';
import { BAG_BTN_W, STAM_GAP, STAM_H } from '../../lingyu/constants/lingyu-layout';
import { StaminaBar } from '../../lingyu/components/stamina-bar';
import { showBagPanel } from '../../lingyu/components/bag-panel';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { player } from '../../shared/services/player-state';
import { RaidBattle } from './raid-battle';
import { raidButton, raidLabel, raidPlaceholderIcon, raidToast } from './raid-ui';

const { ccclass } = _decorator;

const CARD_H = 196;
const CARD_GAP = 14;

@ccclass('RaidPanel')
export class RaidPanel extends Component {
    private viewW = 680;
    private stamY = 0;
    private contentTop = 0;
    private contentBottom = 0;
    private contentH = 0;
    private panelH = 0;
    private listFullH = 0;
    private listShrinkH = 0;
    private listH = 0;
    private listRoot: Node | null = null;
    private listContent: Node | null = null;
    private scrollView: ScrollView | null = null;
    private stamina: StaminaBar | null = null;
    private offStamina: (() => void) | null = null;
    private battle: RaidBattle | null = null;
    /** 每张讨伐卡片独立选择的难度：targetId → 是否精英 */
    private cardElite: Record<string, boolean> = {};
    private inBattle = false;
    private listSig = '';
    private headerTimer = 0;
    private listAnimating = false;

    private readonly addLabelFn = (
        parent: Node, text: string, size: number, color: Color,
        x: number, y: number, ax = 0.5, ay = 0.5, bold = false,
    ): Label => raidLabel(parent, text, size, color, x, y, ax, ay, bold);

    onLoad() {
        this.build();
        this.buildStaminaBar();
        this.buildBagButton();
        this.refreshStamina();
        this.rebuildList(true);

        this.battle = new RaidBattle({
            page: this.node,
            viewW: this.viewW,
            contentBottom: this.contentBottom,
            panelH: this.panelH,
            toast: (text) => raidToast(this.node, text),
            onSettled: () => this.rebuildList(true),
            onClosed: () => {
                this.inBattle = false;
                this.rebuildList(true);
                this.animateListHeight(this.listH, this.listFullH, false);
            },
            onBeastLink: () => {
                const canvas = this.node.parent;
                if (canvas) canvas.emit('task-goto', 'beast');
            },
        });

        this.offStamina = player.onStaminaChange(() => this.refreshStamina());
    }

    onDestroy() {
        if (this.offStamina) this.offStamina();
    }

    onEnable() {
        this.refreshStamina();
        this.rebuildList(true);
    }

    update(dt: number) {
        if (this.battle) this.battle.update(dt);
        this.headerTimer += dt;
        if (this.headerTimer >= 0.25) {
            this.headerTimer = 0;
            this.refreshStamina();
            if (!this.inBattle) this.refreshListIfChanged();
        }
    }

    // ---------------------------------------------------------------- 构建

    private build() {
        const vis = view.getVisibleSize();
        const H = vis.height;
        this.viewW = vis.width - 40;
        this.stamY = -H / 2 + 188;
        this.contentTop = H / 2 - 228;
        this.contentBottom = this.stamY + STAM_H / 2 + 12;
        this.contentH = this.contentTop - this.contentBottom;
        this.panelH = Math.round(this.contentH * 0.5);
        this.listFullH = this.contentH;
        this.listShrinkH = Math.max(140, this.contentH - this.panelH - 8);
        this.listH = this.listFullH;

        // 滚动列表
        const listRoot = new Node('raidListRoot');
        listRoot.layer = Layers.Enum.UI_2D;
        listRoot.addComponent(UITransform).setContentSize(this.viewW, this.listH);
        const mask = listRoot.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;
        this.node.addChild(listRoot);
        this.listRoot = listRoot;
        this.applyListHeight(this.listH);

        const content = new Node('raidListContent');
        content.layer = Layers.Enum.UI_2D;
        const ct = content.addComponent(UITransform);
        ct.setContentSize(this.viewW, 0);
        ct.setAnchorPoint(0.5, 1);
        listRoot.addChild(content);
        content.setPosition(0, this.listH / 2, 0);
        this.listContent = content;

        const sv = listRoot.addComponent(ScrollView);
        sv.content = content;
        sv.vertical = true;
        sv.horizontal = false;
        sv.inertia = true;
        sv.bounceDuration = 0.25;
        this.scrollView = sv;
    }

    private buildStaminaBar() {
        this.stamina = new StaminaBar({
            page: this.node,
            stamY: this.stamY,
            stamX: (BAG_BTN_W + STAM_GAP) / 2,
            addLabel: this.addLabelFn,
        });
        this.stamina.build();
    }

    private buildBagButton() {
        const bw = BAG_BTN_W;
        const bh = 56;
        const btn = new Node('bagBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(bw, bh);
        this.node.addChild(btn);
        btn.setPosition(-this.viewW / 2 + bw / 2, this.stamY, 0);

        const g = btn.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 240);
        g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 70);
        g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        g.stroke();
        raidLabel(btn, '背包', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            showBagPanel({
                page: this.node,
                addLabel: this.addLabelFn,
                loadPlantFrame: loadPlantFrameByName,
                toast: (text) => raidToast(this.node, text),
            }, '灵兽材料');
        });
    }

    private refreshStamina() {
        if (this.stamina) this.stamina.refresh();
    }

    private applyListHeight(h: number) {
        this.listH = h;
        if (!this.listRoot) return;
        this.listRoot.getComponent(UITransform)!.setContentSize(this.viewW, h);
        this.listRoot.setPosition(0, this.contentTop - h / 2, 0);
        if (this.listContent) this.listContent.setPosition(0, h / 2, 0);
    }

    private animateListHeight(from: number, to: number, refreshAfter = false) {
        if (this.listAnimating) return;
        this.listAnimating = true;
        const state = { h: from };
        this.applyListHeight(from);
        tween(state)
            .to(0.24, { h: to }, {
                easing: 'quadOut',
                onUpdate: () => this.applyListHeight(state.h),
            })
            .call(() => {
                this.listAnimating = false;
                this.applyListHeight(to);
                if (refreshAfter) this.rebuildList(true);
            })
            .start();
    }

    // ---------------------------------------------------------------- 难度

    private isElite(targetId: string): boolean {
        return this.cardElite[targetId] === true;
    }

    private setElite(targetId: string, v: boolean) {
        if (this.inBattle || this.isElite(targetId) === v) return;
        this.cardElite[targetId] = v;
        this.rebuildList(true);
    }

    // ---------------------------------------------------------------- 列表

    private listSignature(): string {
        return JSON.stringify({
            tier: player.realmIndex,
            cleared: player.raidCleared,
            diff: this.cardElite,
            eliteLeft: player.raidEliteLeft(),
            atk: player.raidTotalAttack(),
        });
    }

    private refreshListIfChanged() {
        if (this.listAnimating) return;
        const sig = this.listSignature();
        if (sig !== this.listSig) this.rebuildList(true);
    }

    private rebuildList(force = false) {
        if (!this.listContent) return;
        const sig = this.listSignature();
        if (!force && sig === this.listSig) return;
        this.listSig = sig;

        for (const c of this.listContent.children.slice()) c.destroy();
        const n = RAID_TARGETS.length;
        const contentH = n * CARD_H + Math.max(0, n - 1) * CARD_GAP + 8;
        this.listContent.getComponent(UITransform)!.setContentSize(this.viewW, contentH);

        for (let i = 0; i < n; i += 1) {
            const card = this.buildCard(RAID_TARGETS[i]);
            this.listContent.addChild(card);
            card.setPosition(0, -(i * (CARD_H + CARD_GAP) + CARD_H / 2), 0);
        }
        if (this.scrollView && this.scrollView.content === this.listContent) {
            this.scrollView.scrollToTop(0.02);
        }
    }

    private buildCard(target: RaidTargetDef): Node {
        const w = this.viewW - 20;
        const h = CARD_H;
        const card = new Node('raidCard_' + target.id);
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(w, h);
        const unlocked = player.raidTargetUnlocked(target);
        const cleared = player.raidTargetCleared(target.id);
        const canSweep = player.raidCanSweep(target);

        const g = card.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), unlocked ? 248 : 200);
        g.roundRect(-w / 2, -h / 2, w, h, 20);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf(unlocked ? 'ink' : 'seedLocked'), 34);
        g.roundRect(-w / 2, -h / 2, w, h, 20);
        g.stroke();

        // 占位图标
        const iconFill = withAlpha(colorOf(RAID_QUALITY_COLOR_KEY[target.quality]), unlocked ? 255 : 140);
        raidPlaceholderIcon(card, target.name.charAt(0), iconFill, 84, -w / 2 + 62, 8);

        // 名称 + 境界/品阶标签
        const nameColor = unlocked ? colorOf('ink') : withAlpha(colorOf('ink'), 130);
        raidLabel(card, target.name, 20, nameColor, -w / 2 + 118, h / 2 - 32, 0, 0.5, true);
        raidLabel(card, `${realmTierLabel(target.tier)} · ${target.quality}`, 13, unlocked ? colorOf('inkCyan') : withAlpha(colorOf('ink'), 120), -w / 2 + 118, h / 2 - 60, 0, 0.5);

        // 状态标签
        const statusText = !unlocked ? '未解锁' : (cleared ? '已通关' : '可挑战');
        const statusFill = !unlocked ? colorOf('seedLocked') : (cleared ? colorOf('barFillCyan') : colorOf('chopStart'));
        this.statusChip(card, statusText, statusFill, w / 2 - 62, h / 2 - 30);

        // 掉落预览
        const elite = this.isElite(target.id);
        const mult = elite ? RAID_ELITE_REWARD_MULT : 1;
        raidLabel(card, '掉落：', 13, withAlpha(colorOf('pillText'), 225), -w / 2 + 118, -16, 0, 0.5);
        this.dropPreview(card, target, mult, -w / 2 + 156, -16);

        // 卡片内独立难度切换；精英按钮内直接显示今日剩余次数
        const rowY = -64;
        const lockedTip = () => raidToast(this.node, `需达到${realmTierLabel(target.tier)}`);
        this.makeDifficultyPill(card, '普通', !elite, 72, -w / 2 + 154, rowY,
            unlocked ? () => this.setElite(target.id, false) : lockedTip, !unlocked);
        this.makeDifficultyPill(card, `精英 ${player.raidEliteLeft()}/${ELITE_LIMIT}`, elite, 104, -w / 2 + 252, rowY,
            unlocked ? () => this.setElite(target.id, true) : lockedTip, !unlocked);

        // 按钮
        const btnX = w / 2 - 90;
        if (unlocked) {
            raidButton(card, '开始讨伐', 150, 46, withAlpha(colorOf('breakGold'), 255), colorOf('ink'),
                btnX, 20, () => this.onStart(target), 23, 16);
            if (canSweep) {
                raidButton(card, '扫荡', 108, 38, withAlpha(colorOf('navBg'), 255), colorOf('ink'),
                    btnX, -34, () => this.onSweep(target), 19, 14);
            }
        } else {
            raidButton(card, '未解锁', 150, 46, withAlpha(colorOf('navBg'), 200), withAlpha(colorOf('ink'), 120),
                btnX, 20, () => raidToast(this.node, `需达到${realmTierLabel(target.tier)}`), 23, 15);
        }

        return card;
    }

    private makeDifficultyPill(parent: Node, text: string, active: boolean, w: number, x: number, y: number, onClick: () => void, disabled = false) {
        const h = 34;
        const n = new Node('diff_' + text);
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(w, h);
        parent.addChild(n);
        n.setPosition(x, y, 0);
        const g = n.addComponent(Graphics);
        g.fillColor = disabled
            ? withAlpha(colorOf('seedLocked'), 170)
            : withAlpha(colorOf(active ? 'breakGold' : 'navBg'), active ? 245 : 220);
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = disabled
            ? withAlpha(colorOf('seedLocked'), 120)
            : (active ? colorOf('breakGold') : withAlpha(colorOf('ink'), 25));
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.stroke();
        const textColor = disabled
            ? withAlpha(colorOf('onAccent'), 225)
            : (active ? colorOf('ink') : withAlpha(colorOf('pillText'), 220));
        raidLabel(n, text, 13, textColor, 0, 0, 0.5, 0.5, active && !disabled);
        n.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            onClick();
        });
    }

    private statusChip(parent: Node, text: string, fill: Color, x: number, y: number) {
        const n = new Node('status');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(92, 26);
        parent.addChild(n);
        n.setPosition(x, y, 0);
        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(fill, 235);
        g.roundRect(-46, -13, 92, 26, 13);
        g.fill();
        raidLabel(n, text, 12, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);
    }

    private dropPreview(parent: Node, target: RaidTargetDef, mult: number, x: number, y: number) {
        const parts: Array<{ name: string; colorKey: 'demonCore' | 'breakGold' | 'beastSoul'; min: number; max: number }> = [
            { name: '妖丹', colorKey: 'demonCore', ...target.rewards.demonCore },
            { name: '灵兽毛', colorKey: 'breakGold', ...target.rewards.fur },
            { name: '兽魂', colorKey: 'beastSoul', ...target.rewards.soul },
        ];
        let cx = x;
        for (const p of parts) {
            const dot = new Node('dropDot');
            dot.layer = Layers.Enum.UI_2D;
            dot.addComponent(UITransform).setContentSize(18, 18);
            parent.addChild(dot);
            dot.setPosition(cx + 9, y, 0);
            const g = dot.addComponent(Graphics);
            g.fillColor = colorOf(p.colorKey);
            g.circle(0, 0, 8);
            g.fill();
            g.lineWidth = 1.5;
            g.strokeColor = withAlpha(colorOf('ink'), 45);
            g.circle(0, 0, 8);
            g.stroke();
            const range = p.min === p.max ? `×${p.min * mult}` : `×${p.min * mult}~${p.max * mult}`;
            const label = `${p.name}${range}`;
            raidLabel(parent, label, 12, withAlpha(colorOf('pillText'), 235), cx + 22, y, 0, 0.5);
            cx += 22 + this.textW(label, 12) + 12;
        }
    }

    private textW(text: string, size: number): number {
        let w = 0;
        for (let i = 0; i < text.length; i += 1) {
            const c = text.charCodeAt(i);
            w += (c >= 48 && c <= 57) ? size * 0.56 : size;
        }
        return w;
    }

    // ---------------------------------------------------------------- 交互

    private onStart(target: RaidTargetDef) {
        if (this.inBattle) return;
        const elite = this.isElite(target.id);
        const res = player.raidBegin(target, elite);
        if (res === 'locked') { raidToast(this.node, '该讨伐目标尚未解锁'); return; }
        if (res === 'stamina') { raidToast(this.node, '灵力不足'); return; }
        if (res === 'elite-limit') { raidToast(this.node, '今日精英讨伐次数已用完'); return; }
        this.refreshStamina();
        this.inBattle = true;
        this.animateListHeight(this.listH, this.listShrinkH);
        if (this.battle) this.battle.open(target, elite);
    }

    private onSweep(target: RaidTargetDef) {
        if (this.inBattle) return;
        const res = player.raidSweep(target);
        if (!res.ok) {
            if (res.reason === 'stamina') raidToast(this.node, '灵力不足');
            else if (res.reason === 'unavailable') raidToast(this.node, '需高出目标一个大境界才能扫荡');
            else raidToast(this.node, '该讨伐目标尚未解锁');
            return;
        }
        this.refreshStamina();
        raidToast(this.node, '扫荡成功，奖励已入包');
        this.rebuildList(true);
    }
}
