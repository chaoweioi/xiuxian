/**
 * 讨伐页：妖兽竖向滚动列表（卡片内含普通/精英切换）+ 底部背包/灵力条 + 开始讨伐 / 扫荡
 *
 * 卡片只在首次进入时建一次，之后切页/状态变化只做原地字段与颜色刷新，避免整表销毁重建造成卡顿。
 */
import {
    _decorator, Color, Component, EventTouch, Graphics, Label, Layers, Mask, Node, ScrollView,
    Sprite, UIOpacity, UITransform, tween, view,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import {
    RAID_ELITE_DAILY_LIMIT as ELITE_LIMIT, RAID_ELITE_REWARD_MULT, RAID_QUALITY_COLOR_KEY,
    RAID_TARGETS, RaidTargetDef,
} from '../../shared/constants/raid';
import { realmTierLabel, realmAt } from '../../shared/constants/realms';
import { beastById } from '../../shared/constants/beasts';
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
const ICON_SIZE = 84;

interface DiffPillRef {
    node: Node;
    g: Graphics;
    label: Label;
    w: number;
    h: number;
}

interface RaidCardRef {
    target: RaidTargetDef;
    node: Node;
    bgG: Graphics;
    iconPlaceholder: Node;
    iconG: Graphics;
    iconLabel: Label;
    iconSprite: Node;
    iconOpacity: UIOpacity;
    nameLabel: Label;
    tagLabel: Label;
    statusG: Graphics;
    statusLabel: Label;
    dropRoot: Node;
    dropSig: string;
    normalPill: DiffPillRef;
    elitePill: DiffPillRef;
    btnStart: Node;
    btnSweep: Node;
    btnLocked: Node;
}

@ccclass('RaidPanel')
export class RaidPanel extends Component {
    private viewW = 680;
    private stamY = 0;
    private contentTop = 0;
    private contentBottom = 0;
    private contentH = 0;
    private listTop = 0;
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
    private beastBarLabel: Label | null = null;
    private cards: RaidCardRef[] = [];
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
        this.buildBeastBar();
        this.buildStaminaBar();
        this.buildBagButton();
        this.refreshStamina();
        this.refreshBeastBar();
        this.buildCards();

        this.battle = new RaidBattle({
            page: this.node,
            viewW: this.viewW,
            contentBottom: this.contentBottom,
            panelH: this.panelH,
            toast: (text) => raidToast(this.node, text),
            onSettled: () => this.syncAllCards(),
            onClosed: () => {
                this.inBattle = false;
                this.syncAllCards();
                this.animateListHeight(this.listH, this.listFullH);
            },
        });

        this.offStamina = player.onStaminaChange(() => this.refreshStamina());
    }

    onDestroy() {
        if (this.offStamina) this.offStamina();
    }

    onEnable() {
        this.refreshStamina();
        this.refreshBeastBar();
        this.syncAllCards();
    }

    update(dt: number) {
        if (this.battle) this.battle.update(dt);
        this.headerTimer += dt;
        if (this.headerTimer >= 0.25) {
            this.headerTimer = 0;
            this.refreshStamina();
            this.refreshBeastBar();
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
        this.listTop = this.contentTop - 44;
        this.panelH = Math.round(this.contentH * 0.56);
        this.listFullH = this.listTop - this.contentBottom;
        this.listShrinkH = Math.max(140, this.listTop - this.contentBottom - this.panelH - 8);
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

    private buildBeastBar() {
        const barW = this.viewW - 20;
        const bar = new Node('raidBeastBar');
        bar.layer = Layers.Enum.UI_2D;
        bar.addComponent(UITransform).setContentSize(barW, 38);
        this.node.addChild(bar);
        bar.setPosition(0, this.contentTop - 20, 0);
        const g = bar.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 210);
        g.roundRect(-barW / 2, -19, barW, 38, 14);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = withAlpha(colorOf('ink'), 28);
        g.roundRect(-barW / 2, -19, barW, 38, 14);
        g.stroke();
        this.beastBarLabel = raidLabel(bar, '出战灵兽：未设置', 14, withAlpha(colorOf('ink'), 220),
            -barW / 2 + 14, 0, 0, 0.5, true);
        raidButton(bar, '更换', 64, 28, withAlpha(colorOf('navBg'), 255), colorOf('inkCyan'),
            barW / 2 - 46, 0, () => {
                const canvas = this.node.parent;
                if (canvas) canvas.emit('task-goto', 'beast');
            }, 14, 12);
    }

    private refreshBeastBar() {
        if (!this.beastBarLabel) return;
        const id = player.deployedBeastId();
        const def = id ? beastById(id) : null;
        const text = `出战灵兽：${def ? def.name : '未设置'}`;
        if (this.beastBarLabel.string !== text) this.beastBarLabel.string = text;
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
        this.listRoot.setPosition(0, this.listTop - h / 2, 0);
        if (this.listContent) this.listContent.setPosition(0, h / 2, 0);
    }

    private animateListHeight(from: number, to: number) {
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
        const i = RAID_TARGETS.findIndex((t) => t.id === targetId);
        if (i >= 0) this.syncCard(i);
    }

    // ---------------------------------------------------------------- 列表

    private stateKey(): string {
        let cleared = '';
        let diff = '';
        for (const t of RAID_TARGETS) {
            cleared += player.raidTargetCleared(t.id) ? '1' : '0';
            diff += this.isElite(t.id) ? '1' : '0';
        }
        return `${player.realmIndex}|${player.raidEliteLeft()}|${cleared}|${diff}`;
    }

    private refreshListIfChanged() {
        if (this.listAnimating || this.cards.length === 0) return;
        const sig = this.stateKey();
        if (sig !== this.listSig) this.syncAllCards();
    }

    private buildCards() {
        if (!this.listContent) return;
        const n = RAID_TARGETS.length;
        const contentH = n * CARD_H + Math.max(0, n - 1) * CARD_GAP + 8;
        this.listContent.getComponent(UITransform)!.setContentSize(this.viewW, contentH);

        for (let i = 0; i < n; i += 1) {
            const ref = this.buildCardRef(RAID_TARGETS[i]);
            this.cards.push(ref);
            this.listContent.addChild(ref.node);
            ref.node.setPosition(0, -(i * (CARD_H + CARD_GAP) + CARD_H / 2), 0);
        }
        this.syncAllCards();
        if (this.scrollView && this.scrollView.content === this.listContent) {
            this.scrollView.scrollToTop(0.02);
        }
    }

    private buildCardRef(target: RaidTargetDef): RaidCardRef {
        const w = this.viewW - 20;
        const h = CARD_H;
        const card = new Node('raidCard_' + target.id);
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(w, h);
        const bgG = card.addComponent(Graphics);

        // 占位图标 + 真实讨伐对象图（加载失败时继续用占位）
        const iconBox = new Node('targetIcon');
        iconBox.layer = Layers.Enum.UI_2D;
        iconBox.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
        card.addChild(iconBox);
        iconBox.setPosition(-w / 2 + 62, 8, 0);
        const iconPlaceholder = raidPlaceholderIcon(iconBox, target.name.charAt(0), colorOf(RAID_QUALITY_COLOR_KEY[target.quality]), ICON_SIZE, 0, 0);
        const iconG = iconPlaceholder.getComponent(Graphics)!;
        const iconLabel = iconPlaceholder.getComponentInChildren(Label)!;
        const iconSprite = new Node('targetIconSprite');
        iconSprite.layer = Layers.Enum.UI_2D;
        iconSprite.addComponent(UITransform).setContentSize(ICON_SIZE, ICON_SIZE);
        iconBox.addChild(iconSprite);
        iconSprite.active = false;
        const iconOpacity = iconSprite.addComponent(UIOpacity);
        const iconSp = iconSprite.addComponent(Sprite);
        iconSp.sizeMode = Sprite.SizeMode.CUSTOM;
        iconSp.trim = true;
        loadPlantFrameByName(target.art, (frame) => {
            if (!frame || !iconSp.isValid || !iconSprite.isValid) return;
            iconSp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width > 0 && r.height > 0) {
                const k = Math.min(ICON_SIZE / r.width, ICON_SIZE / r.height);
                iconSprite.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            }
            iconSprite.active = true;
            if (iconPlaceholder.isValid) iconPlaceholder.active = false;
            iconOpacity.opacity = player.raidTargetUnlocked(target) ? 255 : 140;
        });

        // 名称 + 境界/品阶标签
        const nameLabel = raidLabel(card, target.name, 20, colorOf('ink'), -w / 2 + 118, h / 2 - 32, 0, 0.5, true);
        const tagLabel = raidLabel(card, `${realmTierLabel(target.tier)} · ${target.quality}`, 13, colorOf('inkCyan'), -w / 2 + 118, h / 2 - 60, 0, 0.5);

        // 状态标签
        const statusNode = new Node('status');
        statusNode.layer = Layers.Enum.UI_2D;
        statusNode.addComponent(UITransform).setContentSize(92, 26);
        card.addChild(statusNode);
        statusNode.setPosition(w / 2 - 62, h / 2 - 30, 0);
        const statusG = statusNode.addComponent(Graphics);
        const statusLabel = raidLabel(statusNode, '', 12, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);

        // 掉落预览容器（内容随难度/解锁变化时才重画）
        const dropRoot = new Node('dropRoot');
        dropRoot.layer = Layers.Enum.UI_2D;
        dropRoot.addComponent(UITransform).setContentSize(w, h);
        card.addChild(dropRoot);
        raidLabel(card, '掉落：', 13, withAlpha(colorOf('pillText'), 225), -w / 2 + 118, -16, 0, 0.5);

        // 卡片内独立难度切换；精英按钮内直接显示今日剩余次数
        const rowY = -64;
        const normalPill = this.createDifficultyPill(card, '普通', 72, -w / 2 + 154, rowY,
            () => this.onDifficultyClick(target, false));
        const elitePill = this.createDifficultyPill(card, '', 104, -w / 2 + 252, rowY,
            () => this.onDifficultyClick(target, true));

        // 按钮（三态节点预建，按解锁/扫荡条件切换 active）
        const btnX = w / 2 - 90;
        const btnStart = raidButton(card, '开始讨伐', 150, 46, withAlpha(colorOf('breakGold'), 255), colorOf('ink'),
            btnX, 20, () => this.onStart(target), 23, 16);
        const btnSweep = raidButton(card, '扫荡', 108, 38, withAlpha(colorOf('navBg'), 255), colorOf('ink'),
            btnX, -34, () => this.onSweep(target), 19, 14);
        const btnLocked = raidButton(card, '未解锁', 150, 46, withAlpha(colorOf('navBg'), 200), withAlpha(colorOf('ink'), 120),
            btnX, 20, () => this.onLockedClick(target), 23, 15);

        return {
            target, node: card, bgG, iconPlaceholder, iconG, iconLabel, iconSprite, iconOpacity,
            nameLabel, tagLabel,
            statusG, statusLabel, dropRoot, dropSig: '',
            normalPill, elitePill, btnStart, btnSweep, btnLocked,
        };
    }

    private onDifficultyClick(target: RaidTargetDef, v: boolean) {
        if (!player.raidTargetUnlocked(target)) {
            raidToast(this.node, `需达到${realmTierLabel(target.tier)}`);
            return;
        }
        this.setElite(target.id, v);
    }

    private onLockedClick(target: RaidTargetDef) {
        raidToast(this.node, `需达到${realmTierLabel(target.tier)}`);
    }

    private syncAllCards() {
        for (let i = 0; i < this.cards.length; i += 1) this.syncCard(i);
        this.listSig = this.stateKey();
    }

    private syncCard(index: number) {
        const ref = this.cards[index];
        if (!ref) return;
        const { target } = ref;
        const w = this.viewW - 20;
        const h = CARD_H;
        const unlocked = player.raidTargetUnlocked(target);
        const cleared = player.raidTargetCleared(target.id);
        const canSweep = player.raidCanSweep(target);
        const elite = this.isElite(target.id);

        // 卡片底
        const bg = ref.bgG;
        bg.clear();
        bg.fillColor = withAlpha(colorOf('cardBg'), unlocked ? 248 : 200);
        bg.roundRect(-w / 2, -h / 2, w, h, 20);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf(unlocked ? 'ink' : 'seedLocked'), 34);
        bg.roundRect(-w / 2, -h / 2, w, h, 20);
        bg.stroke();

        // 占位图标（真图加载成功时隐藏底板）
        if (!ref.iconSprite.active) {
            const ig = ref.iconG;
            ig.clear();
            const iconFill = withAlpha(colorOf(RAID_QUALITY_COLOR_KEY[target.quality]), unlocked ? 255 : 140);
            ig.fillColor = iconFill;
            ig.roundRect(-ICON_SIZE / 2, -ICON_SIZE / 2, ICON_SIZE, ICON_SIZE, ICON_SIZE * 0.28);
            ig.fill();
            ig.lineWidth = 2;
            ig.strokeColor = withAlpha(colorOf('ink'), 40);
            ig.roundRect(-ICON_SIZE / 2, -ICON_SIZE / 2, ICON_SIZE, ICON_SIZE, ICON_SIZE * 0.28);
            ig.stroke();
            ref.iconLabel.color = colorOf('ink');
        } else {
            ref.iconOpacity.opacity = unlocked ? 255 : 140;
        }

        // 名称 / 品阶文字
        ref.nameLabel.color = unlocked ? colorOf('ink') : withAlpha(colorOf('ink'), 130);
        ref.tagLabel.color = unlocked ? colorOf('inkCyan') : withAlpha(colorOf('ink'), 120);

        // 状态标签
        const statusText = !unlocked ? '未解锁' : (cleared ? '已通关' : '可挑战');
        const statusFill = !unlocked ? colorOf('seedLocked') : (cleared ? colorOf('barFillCyan') : colorOf('chopStart'));
        const sg = ref.statusG;
        sg.clear();
        sg.fillColor = withAlpha(statusFill, 235);
        sg.roundRect(-46, -13, 92, 26, 13);
        sg.fill();
        ref.statusLabel.string = statusText;

        // 掉落预览（仅难度切换时重画）
        const dropSig = elite ? '1' : '0';
        if (ref.dropSig !== dropSig) {
            ref.dropSig = dropSig;
            for (const c of ref.dropRoot.children.slice()) c.destroy();
            this.dropPreview(ref.dropRoot, target, elite ? RAID_ELITE_REWARD_MULT : 1, -w / 2 + 156, -16);
        }

        // 难度胶囊
        this.paintDifficultyPill(ref.normalPill, '普通', !elite, !unlocked);
        this.paintDifficultyPill(ref.elitePill, `精英 ${player.raidEliteLeft()}/${ELITE_LIMIT}`, elite, !unlocked);

        // 按钮显隐
        ref.btnStart.active = unlocked;
        ref.btnSweep.active = unlocked && canSweep;
        ref.btnLocked.active = !unlocked;
    }

    private createDifficultyPill(parent: Node, text: string, w: number, x: number, y: number, onClick: () => void): DiffPillRef {
        const h = 34;
        const node = new Node('diff_' + (w > 80 ? 'elite' : 'normal'));
        node.layer = Layers.Enum.UI_2D;
        node.addComponent(UITransform).setContentSize(w, h);
        parent.addChild(node);
        node.setPosition(x, y, 0);
        const g = node.addComponent(Graphics);
        const label = raidLabel(node, text, 13, colorOf('pillText'), 0, 0, 0.5, 0.5);
        node.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            onClick();
        });
        return { node, g, label, w, h };
    }

    private paintDifficultyPill(ref: DiffPillRef, text: string, active: boolean, disabled: boolean) {
        const g = ref.g;
        const w = ref.w;
        const h = ref.h;
        g.clear();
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
        const l = ref.label;
        if (l.string !== text) l.string = text;
        l.color = disabled
            ? withAlpha(colorOf('onAccent'), 225)
            : (active ? colorOf('ink') : withAlpha(colorOf('pillText'), 220));
        l.isBold = active && !disabled;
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
        this.syncAllCards();
    }
}
