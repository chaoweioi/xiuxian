/**
 * 讨伐战斗面板：顶部目标信息 / 中间左右交锋区 / 底部操作与结算区
 * 自动战斗演出 + 奖励入账 + 结算（再次讨伐 / 返回列表）
 */
import {
    Color, EventTouch, Graphics, Label, Layers, Node, Sprite, SpriteFrame, Tween, UIOpacity, UITransform, Vec3, tween, view,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { beastById } from '../../shared/constants/beasts';
import {
    RAID_FIGHT_MAX_SEC, RAID_FIGHT_MIN_SEC, RaidReward, RaidTargetDef,
    RAID_QUALITY_COLOR_KEY, raidEliteHp,
} from '../../shared/constants/raid';
import { player } from '../../shared/services/player-state';
import { loadPlantFrameByName, loadSpriteSheetFrames } from '../../shared/services/bundle-frames';
import { attachOverlay } from '../../lingyu/components/overlay';
import { raidButton, raidLabel, raidPlaceholderIcon } from './raid-ui';

export interface RaidBattleHost {
    page: Node;
    viewW: number;
    /** 内容区底边（页面节点坐标） */
    contentBottom: number;
    /** 战斗面板高度（约占内容区 56%） */
    panelH: number;
    toast: (text: string) => void;
    /** 结算入账后通知列表刷新 */
    onSettled: () => void;
    /** 面板滑出结束、列表可恢复全屏 */
    onClosed: () => void;
}

interface RewardLine {
    name: string;
    count: number;
    colorKey: 'demonCore' | 'breakGold' | 'beastSoul' | 'stone';
    text: string;
}

const AVATAR_SIZE = 100;
const BOSS_AVATAR_SIZE = 130;
const FX_X = 80;
const FX_SHEET = 'frame/攻击特效02/sprite-sheet';
const FX_FRAME_W = 80;
const FX_FRAME_H = 64;
const FX_COLS = 8;
const FX_ROWS = 2;
const FX_COUNT = 10;
const FX_FRAME_SEC = 0.065;
const FX_DISPLAY_SCALE = 4;

export class RaidBattle {
    private root: Node | null = null;
    private fightBtn: Node | null = null;
    private resultLayer: Node | null = null;
    private floatRoot: Node | null = null;
    private hpFillG: Graphics | null = null;
    private hpFillNode: Node | null = null;
    private hpTrack: Node | null = null;
    private hpLabel: Label | null = null;
    private defeatedLabel: Label | null = null;
    private hpBarW = 540;
    private bossNameLabel: Label | null = null;
    private bossTopIcon: Node | null = null;
    private bossAvatar: Node | null = null;
    private bossAvatarOp: UIOpacity | null = null;
    private playerAvatar: Node | null = null;
    private playerStatusLabel: Label | null = null;
    private beastSlot: Node | null = null;
    private attackFx: Node | null = null;
    private attackFxSprite: Sprite | null = null;
    private fxFrames: SpriteFrame[] = [];
    private fxIndex = 0;
    private fxTimer = 0;
    private fxPlaying = false;
    private bossShakeDelay = 0;
    private bossShakeTime = 0;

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
    private panelH = 460;
    private leftX = -170;
    private rightX = 170;
    private avatarY = 36;

    constructor(private host: RaidBattleHost) {}

    /** 开始一场新的讨伐（调用方已完成 raidBegin 校验与扣费） */
    open(target: RaidTargetDef, elite: boolean) {
        this.ensureBuilt();
        this.target = target;
        this.elite = elite;
        if (this.root) {
            this.root.active = true;
            this.root.setPosition(0, this.hiddenY, 0);
            Tween.stopAllByTarget(this.root);
            tween(this.root)
                .to(0.26, { position: new Vec3(0, this.finalY, 0) }, { easing: 'quadOut' })
                .start();
        }
        this.startFight();
    }

    close() {
        if (!this.root || this.mode === 'idle') return;
        this.mode = 'idle';
        this.stopAttackFx();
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
        this.tickAttackFx(dt);
        this.tickBossShake(dt);
        if (this.mode === 'fighting') {
            this.tickFight(dt);
        } else if (this.mode === 'settling') {
            this.pendingResult -= dt;
            if (this.pendingResult <= 0) this.showResult();
        }
    }

    private playAttackFx() {
        if (this.fxFrames.length === 0 || !this.attackFx || !this.attackFxSprite) return;
        this.fxIndex = 0;
        this.fxTimer = 0;
        this.fxPlaying = true;
        this.attackFx.active = true;
        this.attackFxSprite.spriteFrame = this.fxFrames[0];
        this.bossShakeDelay = 0.15;
        this.bossShakeTime = 0;
    }

    private tickBossShake(dt: number) {
        if (!this.bossAvatar) return;
        if (this.bossShakeDelay > 0) {
            this.bossShakeDelay -= dt;
            if (this.bossShakeDelay <= 0) this.bossShakeTime = 0.4;
            return;
        }
        if (this.bossShakeTime <= 0) return;
        this.bossShakeTime -= dt;
        const total = 0.4;
        if (this.bossShakeTime <= 0) {
            this.bossAvatar.setPosition(this.rightX, this.avatarY, 0);
            return;
        }
        const amp = 6 * Math.max(0, this.bossShakeTime / total);
        const elapsed = total - this.bossShakeTime;
        const ox = Math.sin(elapsed * 90) * amp;
        const oy = Math.sin(elapsed * 70) * amp * 0.5;
        this.bossAvatar.setPosition(this.rightX + ox, this.avatarY + oy, 0);
    }

    private tickAttackFx(dt: number) {
        if (!this.fxPlaying || !this.attackFxSprite) return;
        this.fxTimer += dt;
        const step = FX_FRAME_SEC;
        while (this.fxTimer >= step) {
            this.fxTimer -= step;
            this.fxIndex += 1;
            if (this.fxIndex >= this.fxFrames.length) {
                this.stopAttackFx();
                return;
            }
            this.attackFxSprite.spriteFrame = this.fxFrames[this.fxIndex];
        }
    }

    private stopAttackFx() {
        this.fxPlaying = false;
        this.fxTimer = 0;
        this.fxIndex = 0;
        if (this.attackFx) this.attackFx.active = false;
        this.bossShakeDelay = 0;
        this.bossShakeTime = 0;
        if (this.bossAvatar) this.bossAvatar.setPosition(this.rightX, this.avatarY, 0);
    }

    // ---------------------------------------------------------------- 构建

    private ensureBuilt() {
        if (this.root) return;
        const H = this.host.panelH;
        const W = this.host.viewW - 20;
        this.panelW = W;
        this.panelH = H;
        this.leftX = -Math.min(150, W / 2 - 110);
        this.rightX = Math.min(150, W / 2 - 110);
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

        // ---------------- 顶部：目标信息
        const topIcon = new Node('bossTopIcon');
        topIcon.layer = Layers.Enum.UI_2D;
        topIcon.addComponent(UITransform).setContentSize(44, 44);
        root.addChild(topIcon);
        topIcon.setPosition(-W / 2 + 46, H / 2 - 28, 0);
        this.bossTopIcon = topIcon;

        this.bossNameLabel = raidLabel(root, '', 18, colorOf('ink'), -W / 2 + 76, H / 2 - 28, 0, 0.5, true);

        const barW = W - 96;
        this.hpBarW = barW;
        const barH = 20;
        const barY = H / 2 - 64;
        const track = new Node('hpTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(barW, barH);
        root.addChild(track);
        track.setPosition(0, barY, 0);
        this.hpTrack = track;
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
        root.addChild(fill);
        fill.setPosition(-barW / 2, barY, 0);
        this.hpFillNode = fill;
        this.hpFillG = fill.addComponent(Graphics);

        this.hpLabel = raidLabel(root, '0 / 0', 13, colorOf('ink'), 0, barY, 0.5, 0.5, true);
        this.defeatedLabel = raidLabel(root, '已击败', 22, colorOf('breakGold'), 0, barY, 0.5, 0.5, true);
        this.defeatedLabel.node.active = false;

        // ---------------- 中间：交锋区
        const midTop = H / 2 - 104;
        const bottomTop = -H / 2 + 136;
        const centerY = (midTop + bottomTop) / 2;
        this.avatarY = centerY + 18;

        this.playerAvatar = raidPlaceholderIcon(root, '修', colorOf('stamBarFill'), AVATAR_SIZE, this.leftX, this.avatarY);
        this.playerAvatar.addComponent(UIOpacity);
        raidLabel(root, '修士', 14, colorOf('ink'), this.leftX, this.avatarY - 66, 0.5, 0.5, true);
        this.playerStatusLabel = raidLabel(root, '未携灵兽', 11, withAlpha(colorOf('pillText'), 190), this.leftX + 84, this.avatarY - 66, 0.5, 0.5);

        const bossAvatar = new Node('bossAvatar');
        bossAvatar.layer = Layers.Enum.UI_2D;
        bossAvatar.addComponent(UITransform).setContentSize(BOSS_AVATAR_SIZE, BOSS_AVATAR_SIZE);
        root.addChild(bossAvatar);
        bossAvatar.setPosition(this.rightX, this.avatarY, 0);
        this.bossAvatar = bossAvatar;
        this.bossAvatarOp = bossAvatar.addComponent(UIOpacity);
        const bossName = raidLabel(root, '', 14, colorOf('ink'), this.rightX, this.avatarY - BOSS_AVATAR_SIZE / 2 - 22, 0.5, 0.5, true);
        bossName.node.name = 'bossAvatarName';
        this.bossAvatarName = bossName;

        const beastSlot = new Node('beastSlot');
        beastSlot.layer = Layers.Enum.UI_2D;
        beastSlot.addComponent(UITransform).setContentSize(60, 60);
        root.addChild(beastSlot);
        beastSlot.setPosition(this.leftX + 84, this.avatarY - 20, 0);
        this.beastSlot = beastSlot;

        // 攻击帧动画（玩家每次出手时播放；放在头像之上、飘字之下）
        const fx = new Node('attackFx');
        fx.layer = Layers.Enum.UI_2D;
        fx.addComponent(UITransform).setContentSize(FX_FRAME_W * FX_DISPLAY_SCALE, FX_FRAME_H * FX_DISPLAY_SCALE);
        root.addChild(fx);
        fx.setPosition(FX_X, this.avatarY + 6, 0);
        const fxSp = fx.addComponent(Sprite);
        fxSp.sizeMode = Sprite.SizeMode.CUSTOM;
        fxSp.trim = false;
        fx.active = false;
        this.attackFx = fx;
        this.attackFxSprite = fxSp;
        loadSpriteSheetFrames(FX_SHEET, FX_FRAME_W, FX_FRAME_H, FX_COLS, FX_ROWS, FX_COUNT, (frames) => {
            this.fxFrames = frames || [];
        });

        // 飘字区
        const floatRoot = new Node('damageFloat');
        floatRoot.layer = Layers.Enum.UI_2D;
        floatRoot.addComponent(UITransform).setContentSize(W, H);
        root.addChild(floatRoot);
        this.floatRoot = floatRoot;

        // ---------------- 底部：操作区（战斗中）
        const btn = new Node('fightingBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(240, 52);
        root.addChild(btn);
        btn.setPosition(0, -H / 2 + 52, 0);
        const bgG = btn.addComponent(Graphics);
        bgG.fillColor = withAlpha(colorOf('seedLocked'), 180);
        bgG.roundRect(-120, -26, 240, 52, 26);
        bgG.fill();
        bgG.lineWidth = 1.5;
        bgG.strokeColor = withAlpha(colorOf('ink'), 30);
        bgG.roundRect(-120, -26, 240, 52, 26);
        bgG.stroke();
        raidLabel(btn, '讨伐中...', 17, withAlpha(colorOf('onAccent'), 235), 0, 0, 0.5, 0.5, true);
        this.fightBtn = btn;

        // ---------------- 底部：结算区（完成时显示）
        const result = new Node('resultLayer');
        result.layer = Layers.Enum.UI_2D;
        result.addComponent(UITransform).setContentSize(W, H);
        root.addChild(result);
        result.active = false;
        this.resultLayer = result;
    }

    private bossAvatarName: Label | null = null;

    private rebuildTargetIcons(target: RaidTargetDef) {
        // 顶部小头像
        const top = this.bossTopIcon;
        if (top) {
            for (const c of top.children.slice()) c.destroy();
            raidPlaceholderIcon(top, target.name.charAt(0), colorOf(RAID_QUALITY_COLOR_KEY[target.quality]), 40, 0, 0);
            const spNode = new Node('bossTopSprite');
            spNode.layer = Layers.Enum.UI_2D;
            spNode.addComponent(UITransform).setContentSize(40, 40);
            top.addChild(spNode);
            const sp = spNode.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadPlantFrameByName(target.art, (frame) => {
                if (!frame || !sp.isValid || !spNode.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width > 0 && r.height > 0) {
                    const k = Math.min(40 / r.width, 40 / r.height);
                    spNode.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                }
                for (const c of top.children.slice()) {
                    if (c !== spNode && c.isValid) c.active = false;
                }
            });
        }
        // 交锋区头像
        const av = this.bossAvatar;
        if (av) {
            for (const c of av.children.slice()) c.destroy();
            raidPlaceholderIcon(av, target.name.charAt(0), colorOf(RAID_QUALITY_COLOR_KEY[target.quality]), BOSS_AVATAR_SIZE, 0, 0);
            const spNode = new Node('bossAvatarSprite');
            spNode.layer = Layers.Enum.UI_2D;
            spNode.addComponent(UITransform).setContentSize(BOSS_AVATAR_SIZE, BOSS_AVATAR_SIZE);
            av.addChild(spNode);
            const sp = spNode.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadPlantFrameByName(target.art, (frame) => {
                if (!frame || !sp.isValid || !spNode.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width > 0 && r.height > 0) {
                    const k = Math.min(BOSS_AVATAR_SIZE / r.width, BOSS_AVATAR_SIZE / r.height);
                    spNode.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                }
                for (const c of av.children.slice()) {
                    if (c !== spNode && c.isValid) c.active = false;
                }
            });
        }
    }

    private rebuildBeastSlot() {
        const slot = this.beastSlot;
        if (!slot) return;
        for (const c of slot.children.slice()) c.destroy();
        const deployedId = player.deployedBeastId();
        const def = deployedId ? beastById(deployedId) : null;
        if (def) {
            const iconBox = raidPlaceholderIcon(slot, def.name.charAt(0), colorOf('beastRare'), 44, 0, 0);
            const spNode = new Node('beastSprite');
            spNode.layer = Layers.Enum.UI_2D;
            spNode.addComponent(UITransform).setContentSize(44, 44);
            iconBox.addChild(spNode);
            const sp = spNode.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadPlantFrameByName(def.icon, (frame) => {
                if (!frame || !sp.isValid || !spNode.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width > 0 && r.height > 0) {
                    const k = Math.min(44 / r.width, 44 / r.height);
                    spNode.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                }
                for (const c of iconBox.children.slice()) {
                    if (c !== spNode && c.isValid) c.active = false;
                }
            });
        } else {
            const empty = new Node('emptyBeast');
            empty.layer = Layers.Enum.UI_2D;
            empty.addComponent(UITransform).setContentSize(40, 40);
            slot.addChild(empty);
            empty.setPosition(0, 0, 0);
            const g = empty.addComponent(Graphics);
            g.fillColor = withAlpha(colorOf('seedLocked'), 160);
            g.circle(0, 0, 18);
            g.fill();
            g.lineWidth = 1.5;
            g.strokeColor = withAlpha(colorOf('seedLocked'), 235);
            g.circle(0, 0, 18);
            g.stroke();
        }
    }

    /** 结算时隐藏血条并显示金色「已击败」；重开时恢复 */
    private setDefeated(v: boolean) {
        if (this.hpTrack) this.hpTrack.active = !v;
        if (this.hpFillNode) this.hpFillNode.active = !v;
        if (this.hpLabel) this.hpLabel.node.active = !v;
        if (this.defeatedLabel) this.defeatedLabel.node.active = v;
        this.setBossGray(v);
    }

    /** 击败后讨伐对象置灰；重开时恢复 */
    private setBossGray(v: boolean) {
        const gray = new Color(120, 120, 120, 255);
        const white = new Color(255, 255, 255, 255);
        const mark = (node: Node | null) => {
            if (!node) return;
            const sp = node.getComponent(Sprite);
            if (sp) sp.color = v ? gray : white;
            const lb = node.getComponent(Label);
            if (lb) lb.color = v ? colorOf('seedLocked') : colorOf('ink');
            for (const c of node.children) mark(c);
        };
        mark(this.bossAvatar);
        mark(this.bossTopIcon);
        if (this.bossAvatarName) {
            this.bossAvatarName.color = v ? colorOf('seedLocked') : colorOf('ink');
        }
        if (this.bossNameLabel) {
            this.bossNameLabel.color = v ? withAlpha(colorOf('ink'), 120) : colorOf('ink');
        }
    }

    // ---------------------------------------------------------------- 战斗

    private startFight() {
        if (!this.target || !this.resultLayer) return;
        this.resultLayer.active = false;
        if (this.fightBtn) this.fightBtn.active = true;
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
        this.stopAttackFx();

        const atkP = player.raidPlayerAttack();
        const atkB = player.raidBeastAttack();
        const dps = atkP / 0.6 + (atkB > 0 ? atkB / 0.9 : 0);
        const sec = Math.max(RAID_FIGHT_MIN_SEC, Math.min(RAID_FIGHT_MAX_SEC, this.maxHp / Math.max(1, dps)));
        this.fightSec = sec;
        this.dmgScale = this.maxHp / Math.max(0.001, dps * sec);

        if (this.bossNameLabel) {
            this.bossNameLabel.string = `${this.target.name} · ${this.target.quality}${this.elite ? ' · 精英' : ''}`;
        }
        const deployedId = player.deployedBeastId();
        const deployedDef = deployedId ? beastById(deployedId) : null;
        if (this.playerStatusLabel) {
            this.playerStatusLabel.string = deployedDef ? `${deployedDef.name} · 助战中` : '未携灵兽';
            this.playerStatusLabel.color = deployedDef
                ? colorOf('upGreen') : withAlpha(colorOf('pillText'), 190);
        }
        if (this.bossAvatarName) this.bossAvatarName.string = this.target.name;
        this.rebuildTargetIcons(this.target);
        this.rebuildBeastSlot();
        this.setDefeated(false);
        if (this.bossAvatarOp) this.bossAvatarOp.opacity = 255;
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
            this.playAttackFx();
            this.playerHit(Math.max(1, Math.round(atkP * this.dmgScale * (0.85 + Math.random() * 0.3))), false);
            this.flash(this.playerAvatar);
        }
        if (atkB > 0) {
            this.beastTimer -= dt;
            if (this.beastTimer <= 0) {
                this.beastTimer += 0.9;
                this.playerHit(Math.max(1, Math.round(atkB * this.dmgScale * (0.85 + Math.random() * 0.3))), true);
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

    private playerHit(dmg: number, byBeast: boolean) {
        if (this.hp <= 0) return;
        // 最后 0.16 秒才允许打空，避免高攻提前结束导致时长不落在 5~15 秒
        const canKill = this.elapsed >= this.fightSec - 0.16;
        dmg = Math.max(1, Math.min(dmg, canKill ? this.hp : Math.max(1, this.hp - 1)));
        this.hp = Math.max(0, this.hp - dmg);
        this.updateHp();
        if (byBeast) {
            this.spawnFloat(`灵兽 -${dmg}`, this.rightX - 30, this.avatarY + BOSS_AVATAR_SIZE / 2 + 4, -8, 72, colorOf('warn'), 18);
        } else {
            this.spawnFloat(`-${dmg}`, this.rightX + 20, this.avatarY + BOSS_AVATAR_SIZE / 2 + 4, 8, 72, colorOf('breakGold'), 22);
        }
        if (this.hp <= 0) this.finish();
    }

    private bossAttack() {
        if (!this.target) return;
        this.spawnFloat(`-${this.target.attack}`, this.leftX, this.avatarY + AVATAR_SIZE / 2 + 4, 0, 62, colorOf('warn'), 17);
        this.flash(this.playerAvatar);
        this.flash(this.bossAvatar);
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

    private spawnFloat(text: string, startX: number, startY: number, dx: number, dy: number, color: Color, size: number) {
        if (!this.floatRoot) return;
        const l = raidLabel(this.floatRoot, text, size, color, startX, startY, 0.5, 0.5, true);
        l.node.addComponent(UIOpacity);
        const op = l.node.getComponent(UIOpacity)!;
        tween(l.node)
            .by(0.55, { position: new Vec3(dx, dy, 0) }, { easing: 'quadOut' })
            .start();
        tween(op).delay(0.25).to(0.3, { opacity: 0 }).call(() => { if (l.node.isValid) l.node.destroy(); }).start();
    }

    private updateHp() {
        if (!this.hpFillG || !this.hpLabel) return;
        const barW = this.hpBarW;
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
        this.setDefeated(true);
        this.stopAttackFx();
        const reward = player.raidSettle(this.target, this.elite);
        this.reward = reward;
        this.host.onSettled();
        this.playRewardFly(reward);
        this.pendingResult = 0.62;
    }

    private rewardLines(reward: RaidReward): RewardLine[] {
        return [
            { name: '妖丹', count: reward.demonCore, colorKey: 'demonCore', text: '丹' },
            { name: '灵兽毛', count: reward.fur, colorKey: 'breakGold', text: '毛' },
            { name: '兽魂', count: reward.soul, colorKey: 'beastSoul', text: '魂' },
            { name: '灵石', count: reward.stone, colorKey: 'stone', text: '石' },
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
        if (this.fightBtn) this.fightBtn.active = false;
        const H = this.panelH;
        const W = this.panelW;
        const layer = this.resultLayer;
        for (const c of layer.children.slice()) c.destroy();
        layer.active = true;

        raidLabel(layer, '讨伐成功', 25, colorOf('breakGold'), 0, -H / 2 + 128, 0.5, 0.5, true);

        const lines = this.rewardLines(this.reward);
        const cols = 4;
        const cellW = 146;
        const startX = -((cols - 1) * cellW) / 2;
        lines.forEach((line, i) => {
            const x = startX + i * cellW;
            const y = -H / 2 + 84;
            raidPlaceholderIcon(layer, line.text, colorOf(line.colorKey), 32, x - 46, y);
            raidLabel(layer, `${line.name}×${line.count}`, 16, colorOf('ink'), x - 26, y, 0, 0.5, true);
        });

        const by = -H / 2 + 30;
        const primaryW = 226;
        const secondaryW = 168;
        const gap = 18;
        const totalW = primaryW + gap + secondaryW;
        const leftBtnX = -totalW / 2 + primaryW / 2;
        const rightBtnX = -totalW / 2 + primaryW + gap + secondaryW / 2;
        raidButton(layer, '再次讨伐', primaryW, 46, withAlpha(colorOf('breakGold'), 255), colorOf('ink'),
            leftBtnX, by, () => this.replay(), 23, 18);
        raidButton(layer, '返回列表', secondaryW, 46, withAlpha(colorOf('navBg'), 255), colorOf('ink'),
            rightBtnX, by, () => this.close(), 23, 16);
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
