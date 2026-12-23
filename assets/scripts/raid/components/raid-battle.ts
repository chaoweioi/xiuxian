/**
 * 讨伐战斗面板：自动战斗演出 + 奖励入账 + 结算（再次讨伐 / 返回列表）
 */
import {
    Color, EventTouch, Graphics, Label, Layers, Node, Tween, UIOpacity, UITransform, Vec3, tween, view,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { beastById } from '../../shared/constants/beasts';
import {
    RAID_FIGHT_MAX_SEC, RAID_FIGHT_MIN_SEC, RaidReward, RaidTargetDef,
    RAID_QUALITY_COLOR_KEY, raidEliteHp,
} from '../../shared/constants/raid';
import { player } from '../../shared/services/player-state';
import { attachOverlay } from '../../lingyu/components/overlay';
import { raidButton, raidLabel, raidPlaceholderIcon } from './raid-ui';

export interface RaidBattleHost {
    page: Node;
    viewW: number;
    /** 内容区底边（页面节点坐标） */
    contentBottom: number;
    /** 战斗面板高度（约占内容区一半） */
    panelH: number;
    toast: (text: string) => void;
    /** 结算入账后通知列表刷新 */
    onSettled: () => void;
    /** 面板滑出结束、列表可恢复全屏 */
    onClosed: () => void;
    /** 点击「前往万兽栏设置」 */
    onBeastLink: () => void;
}

interface RewardLine {
    id: string;
    name: string;
    count: number;
    colorKey: 'demonCore' | 'breakGold' | 'beastSoul' | 'stone';
    text: string;
}

export class RaidBattle {
    private root: Node | null = null;
    private fightLayer: Node | null = null;
    private resultLayer: Node | null = null;
    private hpFillG: Graphics | null = null;
    private hpLabel: Label | null = null;
    private bossNameLabel: Label | null = null;
    private playerAvatar: Node | null = null;
    private beastAvatar: Node | null = null;
    private floatRoot: Node | null = null;

    private target: RaidTargetDef | null = null;
    private elite = false;
    private mode: 'idle' | 'fighting' | 'settling' | 'result' = 'idle';
    private maxHp = 0;
    private hp = 0;
    private fightSec = 1;
    private elapsed = 0;
    private playerTimer = 0;
    private beastTimer = 0;
    private bossTimer = 0;
    private dmgScale = 1;
    private pendingResult = 0;
    private reward: RaidReward | null = null;

    private finalY = 0;
    private hiddenY = 0;
    private panelW = 660;
    private openTween = false;

    constructor(private host: RaidBattleHost) {}

    /** 开始一场新的讨伐（调用方已完成 raidBegin 校验与扣费） */
    open(target: RaidTargetDef, elite: boolean) {
        this.ensureBuilt();
        this.target = target;
        this.elite = elite;
        this.openTween = false;
        if (this.root) {
            this.root.active = true;
            this.root.setPosition(0, this.hiddenY, 0);
            Tween.stopAllByTarget(this.root);
            tween(this.root)
                .to(0.26, { position: new Vec3(0, this.finalY, 0) }, { easing: 'quadOut' })
                .call(() => { this.openTween = true; })
                .start();
        }
        this.startFight();
    }

    close() {
        if (!this.root || this.mode === 'idle') return;
        this.mode = 'idle';
        Tween.stopAllByTarget(this.root);
        tween(this.root)
            .to(0.22, { position: new Vec3(0, this.hiddenY, 0) }, { easing: 'quadIn' })
            .call(() => {
                if (this.root) this.root.active = false;
                this.host.onClosed();
            })
            .start();
    }

    update(dt: number) {
        if (this.mode === 'fighting') {
            this.tickFight(dt);
        } else if (this.mode === 'settling') {
            this.pendingResult -= dt;
            if (this.pendingResult <= 0) this.showResult();
        }
    }

    // ---------------------------------------------------------------- 构建

    private ensureBuilt() {
        if (this.root) return;
        const H = this.host.panelH;
        const W = this.host.viewW - 20;
        this.panelW = W;
        this.finalY = this.host.contentBottom + H / 2;
        this.hiddenY = this.host.contentBottom - H / 2 - 8;

        const root = new Node('raidBattle');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(W, H);
        this.host.page.addChild(root);
        root.setPosition(0, this.hiddenY, 0);
        root.active = false;
        this.root = root;

        const bg = root.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('cardBg'), 252);
        bg.roundRect(-W / 2, -H / 2, W, H, 24);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 30);
        bg.roundRect(-W / 2, -H / 2, W, H, 24);
        bg.stroke();

        const fight = new Node('fightLayer');
        fight.layer = Layers.Enum.UI_2D;
        fight.addComponent(UITransform).setContentSize(W, H);
        root.addChild(fight);
        this.fightLayer = fight;

        this.bossNameLabel = raidLabel(fight, '', 19, colorOf('ink'), 0, H / 2 - 34, 0.5, 0.5, true);

        // 妖兽大血条
        const barW = W - 96;
        const barH = 20;
        const barY = H / 2 - 70;
        const track = new Node('hpTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(barW, barH);
        fight.addChild(track);
        track.setPosition(0, barY, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('stamTrack', 220);
        tg.roundRect(-barW / 2, -barH / 2, barW, barH, barH / 2);
        tg.fill();
        tg.lineWidth = 1.5;
        tg.strokeColor = withAlpha(colorOf('ink'), 30);
        tg.roundRect(-barW / 2, -barH / 2, barW, barH, barH / 2);
        tg.stroke();

        const fill = new Node('hpFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(barW, barH);
        ft.setAnchorPoint(0, 0.5);
        fight.addChild(fill);
        fill.setPosition(-barW / 2, barY, 0);
        this.hpFillG = fill.addComponent(Graphics);

        this.hpLabel = raidLabel(fight, '0 / 0', 13, withAlpha(colorOf('pillText'), 235), 0, barY - 24, 0.5, 0.5, true);

        // 玩家 / 出战灵兽头像
        const avatarY = 26;
        this.playerAvatar = this.makeAvatar(fight, -150, avatarY, '修', colorOf('stamBarFill'));
        raidLabel(fight, '修士', 14, withAlpha(colorOf('pillText'), 230), -150, avatarY - 56, 0.5, 0.5, true);

        const deployedId = player.deployedBeastId();
        if (deployedId) {
            const def = this.beastDefOf(deployedId);
            this.beastAvatar = this.makeAvatar(fight, 150, avatarY, def ? def.name.charAt(0) : '兽', colorOf('beastRare'));
            raidLabel(fight, def ? def.name : '出战灵兽', 14, withAlpha(colorOf('pillText'), 230), 150, avatarY - 56, 0.5, 0.5, true);
        } else {
            raidLabel(fight, '未设置出战灵兽', 14, withAlpha(colorOf('pillText'), 220), 150, avatarY + 8, 0.5, 0.5);
            const link = raidLabel(fight, '前往万兽栏设置', 14, colorOf('inkCyan'), 150, avatarY - 20, 0.5, 0.5, true);
            const hit = new Node('beastLink');
            hit.layer = Layers.Enum.UI_2D;
            hit.addComponent(UITransform).setContentSize(170, 40);
            fight.addChild(hit);
            hit.setPosition(150, avatarY - 8, 0);
            hit.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                this.host.onBeastLink();
            });
            void link;
        }

        // 伤害飘字区
        const floatRoot = new Node('damageFloat');
        floatRoot.layer = Layers.Enum.UI_2D;
        floatRoot.addComponent(UITransform).setContentSize(W, H);
        fight.addChild(floatRoot);
        this.floatRoot = floatRoot;

        // 结算层（先空着，结算时重建）
        const result = new Node('resultLayer');
        result.layer = Layers.Enum.UI_2D;
        result.addComponent(UITransform).setContentSize(W, H);
        root.addChild(result);
        result.active = false;
        this.resultLayer = result;
    }

    private makeAvatar(parent: Node, x: number, y: number, text: string, fill: Color): Node {
        const n = raidPlaceholderIcon(parent, text, fill, 78, x, y);
        n.addComponent(UIOpacity);
        return n;
    }

    private beastDefOf(id: string) {
        return beastById(id);
    }

    // ---------------------------------------------------------------- 战斗

    private startFight() {
        if (!this.target || !this.fightLayer || !this.resultLayer) return;
        this.fightLayer.active = true;
        this.resultLayer.active = false;
        if (this.floatRoot) {
            for (const c of this.floatRoot.children.slice()) c.destroy();
        }
        this.maxHp = raidEliteHp(this.target);
        this.hp = this.maxHp;
        this.elapsed = 0;
        this.playerTimer = 0.25;
        this.beastTimer = 0.45;
        this.bossTimer = 2.4 + Math.random() * 1.2;
        this.pendingResult = 0;
        this.reward = null;
        this.mode = 'fighting';

        const atkP = player.raidPlayerAttack();
        const atkB = player.raidBeastAttack();
        const dps = atkP / 0.6 + (atkB > 0 ? atkB / 0.9 : 0);
        const sec = Math.max(RAID_FIGHT_MIN_SEC, Math.min(RAID_FIGHT_MAX_SEC, this.maxHp / Math.max(1, dps)));
        this.fightSec = sec;
        this.dmgScale = this.maxHp / Math.max(0.001, dps * sec);

        this.bossNameLabel!.string = `${this.target.name} · ${this.target.quality}${this.elite ? '（精英）' : ''}`;
        this.updateHp();
    }

    private tickFight(dt: number) {
        if (!this.target) return;
        this.elapsed += dt;

        const atkP = player.raidPlayerAttack();
        const atkB = player.raidBeastAttack();
        this.playerTimer -= dt;
        if (this.playerTimer <= 0) {
            this.playerTimer += 0.6;
            this.playerHit(Math.max(1, Math.round(atkP * this.dmgScale * (0.85 + Math.random() * 0.3))), -150, 26, colorOf('ink'));
            this.flash(this.playerAvatar);
        }
        if (atkB > 0) {
            this.beastTimer -= dt;
            if (this.beastTimer <= 0) {
                this.beastTimer += 0.9;
                this.playerHit(Math.max(1, Math.round(atkB * this.dmgScale * (0.85 + Math.random() * 0.3))), 150, 26, colorOf('upGreen'));
                this.flash(this.beastAvatar);
            }
        }

        this.bossTimer -= dt;
        if (this.bossTimer <= 0) {
            this.bossTimer = 2.4 + Math.random() * 1.8;
            this.bossAttack();
        }

        if (this.elapsed >= this.fightSec) {
            this.hp = 0;
            this.updateHp();
            this.finish();
        }
    }

    private playerHit(dmg: number, fromX: number, fromY: number, color: Color) {
        if (this.hp <= 0) return;
        // 最后 0.15 秒才允许打空，避免高攻提前结束导致时长不落在 5~15 秒
        const canKill = this.elapsed >= this.fightSec - 0.16;
        dmg = Math.max(1, Math.min(dmg, canKill ? this.hp : Math.max(1, this.hp - 1)));
        this.hp = Math.max(0, this.hp - dmg);
        this.updateHp();
        this.spawnFloat(`-${dmg}`, fromX + (Math.random() * 50 - 25), fromY + 32, color, 20);
        if (this.hp <= 0) this.finish();
    }

    private bossAttack() {
        if (!this.target) return;
        this.spawnFloat(`反击 -${this.target.attack}`, -150 + (Math.random() * 30 - 15), 70, colorOf('warn'), 16);
        this.flash(this.playerAvatar);
    }

    private flash(node: Node | null) {
        if (!node || !node.isValid) return;
        Tween.stopAllByTarget(node);
        node.setScale(1, 1, 1);
        const op = node.getComponent(UIOpacity);
        if (op) op.opacity = 150;
        tween(node)
            .to(0.07, { scale: new Vec3(1.16, 1.16, 1) })
            .to(0.12, { scale: new Vec3(1, 1, 1) })
            .start();
        if (op) {
            tween(op).to(0.07, { opacity: 255 }).start();
        }
    }

    private spawnFloat(text: string, x: number, y: number, color: Color, size: number) {
        if (!this.floatRoot) return;
        const l = raidLabel(this.floatRoot, text, size, color, x, y, 0.5, 0.5, true);
        l.node.addComponent(UIOpacity);
        const op = l.node.getComponent(UIOpacity)!;
        tween(l.node)
            .by(0.55, { position: new Vec3((Math.random() * 30 - 15), 46, 0) }, { easing: 'quadOut' })
            .start();
        tween(op).delay(0.25).to(0.3, { opacity: 0 }).call(() => { if (l.node.isValid) l.node.destroy(); }).start();
    }

    private updateHp() {
        if (!this.hpFillG || !this.hpLabel) return;
        const barW = this.panelW - 96;
        const barH = 20;
        const ratio = this.maxHp > 0 ? Math.max(0, Math.min(1, this.hp / this.maxHp)) : 0;
        const g = this.hpFillG;
        g.clear();
        if (ratio > 0) {
            g.fillColor = colorOf(this.elite ? 'breakGold' : 'warn', 235);
            g.roundRect(0, -barH / 2, Math.max(barH, barW * ratio), barH, barH / 2);
            g.fill();
        }
        this.hpLabel.string = `${Math.ceil(this.hp)} / ${this.maxHp}`;
    }

    private finish() {
        if (this.mode !== 'fighting' || !this.target) return;
        this.mode = 'settling';
        this.hp = 0;
        this.updateHp();
        const reward = player.raidSettle(this.target, this.elite);
        this.reward = reward;
        this.host.onSettled();
        this.playRewardFly(reward);
        this.pendingResult = 0.62;
    }

    private rewardLines(reward: RaidReward): RewardLine[] {
        return [
            { id: 'demonCore', name: '妖丹', count: reward.demonCore, colorKey: 'demonCore', text: '丹' },
            { id: 'lingshou_mao', name: '灵兽毛', count: reward.fur, colorKey: 'breakGold', text: '毛' },
            { id: 'shouhun', name: '兽魂', count: reward.soul, colorKey: 'beastSoul', text: '魂' },
            { id: 'stone', name: '灵石', count: reward.stone, colorKey: 'stone', text: '石' },
        ];
    }

    /** 奖励从面板飞向屏幕左下（背包）方向 */
    private playRewardFly(reward: RaidReward) {
        if (!this.root) return;
        const lines = this.rewardLines(reward);
        const startY = this.finalY;
        const targetX = -this.host.viewW / 2 + 54;
        const targetY = this.host.contentBottom + 46;
        lines.forEach((line, i) => {
            if (line.count <= 0) return;
            const token = raidPlaceholderIcon(
                this.host.page, line.text, colorOf(line.colorKey), 34,
                (i - 1.5) * 46, startY,
            );
            token.setScale(1.05, 1.05, 1);
            tween(token)
                .delay(0.08 * i)
                .to(0.5, { position: new Vec3(targetX, targetY, 0), scale: new Vec3(0.45, 0.45, 1) }, { easing: 'quadIn' })
                .call(() => { if (token.isValid) token.destroy(); })
                .start();
        });
    }

    private showResult() {
        if (!this.resultLayer || !this.reward || !this.target) return;
        this.mode = 'result';
        if (this.fightLayer) this.fightLayer.active = false;
        const H = this.host.panelH;
        const W = this.panelW;
        const layer = this.resultLayer;
        for (const c of layer.children.slice()) c.destroy();
        layer.active = true;

        raidLabel(layer, '讨伐成功', 26, colorOf('breakGold'), 0, H / 2 - 58, 0.5, 0.5, true);
        raidLabel(layer, `${this.target.name}${this.elite ? ' · 精英' : ''}`, 14, withAlpha(colorOf('pillText'), 220), 0, H / 2 - 94, 0.5, 0.5);

        const lines = this.rewardLines(this.reward);
        const cols = 2;
        const startX = -W / 4;
        const startY = 42;
        lines.forEach((line, i) => {
            const col = i % cols;
            const row = Math.floor(i / cols);
            const x = startX + col * (W / 2);
            const y = startY - row * 64;
            raidPlaceholderIcon(layer, line.text, colorOf(line.colorKey), 38, x - 54, y);
            raidLabel(layer, `${line.name} ×${line.count}`, 17, colorOf('ink'), x - 26, y, 0, 0.5, true);
        });

        const by = -H / 2 + 58;
        const primaryW = 238;
        const secondaryW = 176;
        const gap = 20;
        const totalW = primaryW + gap + secondaryW;
        const leftX = -totalW / 2 + primaryW / 2;
        const rightX = -totalW / 2 + primaryW + gap + secondaryW / 2;
        raidButton(layer, '再次讨伐', primaryW, 58, withAlpha(colorOf('breakGold'), 255), colorOf('ink'),
            leftX, by, () => this.replay(), 29, 18);
        raidButton(layer, '返回列表', secondaryW, 58, withAlpha(colorOf('navBg'), 255), colorOf('ink'),
            rightX, by, () => this.close(), 29, 16);
    }

    private replay() {
        if (!this.target) return;
        const res = player.raidBegin(this.target, this.elite);
        if (res === 'stamina') {
            this.showAdPrompt();
            return;
        }
        if (res === 'elite-limit') {
            this.host.toast('今日精英讨伐次数已用完');
            return;
        }
        if (res === 'locked') {
            this.host.toast('该讨伐目标尚未解锁');
            return;
        }
        this.startFight();
    }

    private showAdPrompt() {
        const vis = view.getVisibleSize();
        const mask = new Node('raidAdMask');
        mask.layer = Layers.Enum.UI_2D;
        mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        attachOverlay(this.host.page, mask);
        const mg = mask.addComponent(Graphics);
        mg.fillColor = new Color(0, 0, 0, 150);
        mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        mg.fill();
        mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

        const cw = 480;
        const ch = 260;
        const card = new Node('adCard');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(cw, ch);
        mask.addChild(card);
        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 252);
        cg.roundRect(-cw / 2, -ch / 2, cw, ch, 24);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = withAlpha(colorOf('ink'), 30);
        cg.roundRect(-cw / 2, -ch / 2, cw, ch, 24);
        cg.stroke();

        raidLabel(card, '灵力不足', 21, colorOf('ink'), 0, 74, 0.5, 0.5, true);
        raidLabel(card, '观看仙缘恢复灵力', 16, withAlpha(colorOf('pillText'), 235), 0, 30, 0.5, 0.5);
        raidButton(card, '取消', 150, 54, withAlpha(colorOf('navBg'), 255), colorOf('ink'), -92, -68, () => {
            if (mask.isValid) mask.destroy();
        }, 27, 16);
        raidButton(card, '观看视频', 190, 54, withAlpha(colorOf('breakGold'), 255), colorOf('ink'), 82, -68, () => {
            if (mask.isValid) mask.destroy();
            this.host.toast('广告功能暂未开放');
        }, 27, 16);
    }
}
