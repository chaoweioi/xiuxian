/**
 * 灵域页：灵脉矿洞列表
 *
 * 两张卡片（聚灵脉 / 回灵脉），显示当前等级、效果、进度条、灵石产出与升级费用。
 * 升级逻辑在 player.upgradeMine()：扣灵石 → lv++ → 刷新卡片；境界上限决定能否继续升级。
 */
import {
    Node, UITransform, Graphics, Layers, EventTouch, Sprite, SpriteFrame,
    resources, Label,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import {
    MINES, MineDef, mineCapOfTier, formatStone,
} from '../../shared/constants/mines';
import { realmTierIndex, realmTierLabel } from '../../shared/constants/realms';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { loadBundleFrame } from '../../shared/services/bundle-frames';

export interface MineListHost {
    viewW: number;
    addLabel: AddLabelFn;
    toast: ToastFn;
}

const CARD_W = 660;
const CARD_H = 220;
const CARD_R = 22;
const CARD_GAP = 16;
const TOP_PAD = 20;
const BOTTOM_PAD = 20;

const INFO_X = -CARD_W / 2 + 120 + 10;      // 中间信息区左边（图标区宽 120）
const BAR_W = 240;
const BAR_H = 14;
const TAG_W = 56;
const TAG_H = 26;

const TITLE_Y = -40;
const EFFECT_Y = -78;
const BAR_Y = -112;
const OUT_Y = -144;
const COST_Y = -172;
const LOCK_Y = -198;
const COST_PREFIX_W = 86;

const BTN_W = 120;
const BTN_H = 56;

interface MineCard {
    def: MineDef;
    title: Label;
    tagNode: Node;
    effect: Label;
    barG: Graphics;
    barText: Label;
    outText: Label;
    costPrefix: Label;
    costIcon: Node;
    costNum: Label;
    lockTip: Label;
    btnG: Graphics;
    btnLabel: Label;
    sig: string;
}

export class MineList {
    private cards: MineCard[] = [];
    private panel: Node | null = null;

    constructor(private host: MineListHost) {}

    build(panel: Node): number {
        this.panel = panel;
        this.cards = [];
        for (let i = 0; i < MINES.length; i++) {
            const card = this.buildCard(panel, MINES[i], i);
            this.cards.push(card);
        }
        this.refresh();
        return TOP_PAD + MINES.length * CARD_H + (MINES.length - 1) * CARD_GAP + BOTTOM_PAD;
    }

    /** 每 0.25s / 升级 / 切回来时调用：等级、境界上限、灵石变化后重画 */
    refresh(force = false) {
        for (const c of this.cards) this.updateCard(c, force);
    }

    private buildCard(parent: Node, def: MineDef, index: number): MineCard {
        const card = new Node('mine_' + def.id);
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setAnchorPoint(0.5, 1);
        ct.setContentSize(CARD_W, CARD_H);
        parent.addChild(card);
        card.setPosition(0, -(TOP_PAD + index * (CARD_H + CARD_GAP)), 0);

        const g = card.addComponent(Graphics);
        // 圆角白底
        g.fillColor = withAlpha(colorOf('cardBg'), 255);
        g.roundRect(-CARD_W / 2, -CARD_H, CARD_W, CARD_H, CARD_R);
        g.fill();
        g.lineWidth = 1.2;
        g.strokeColor = withAlpha(colorOf('ink'), 14);
        g.roundRect(-CARD_W / 2 + 1, -CARD_H + 1, CARD_W - 2, CARD_H - 2, CARD_R - 1);
        g.stroke();

        // 左侧图标区（宽 120，图标 80×80 居中）
        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(80, 80);
        card.addChild(icon);
        icon.setPosition(-CARD_W / 2 + 60, -CARD_H / 2, 0);
        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = true;
        loadBundleFrame(`icons/${def.icon}`, (frame) => {
            if (!frame || !sp.isValid) return;
            sp.spriteFrame = frame;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            // 等比缩进 80×80 框内，不拉伸晶石比例
            const k = Math.min(80 / r.width, 80 / r.height);
            icon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });

        // 中间信息区
        const title = this.host.addLabel(card, '', 20, colorOf('inkCyan'), INFO_X, TITLE_Y, 0, 0.5, true);
        const effect = this.host.addLabel(card, '', 18, colorOf('pillText'), INFO_X, EFFECT_Y, 0, 0.5, true);

        const tagNode = new Node('tag');
        tagNode.layer = Layers.Enum.UI_2D;
        tagNode.addComponent(UITransform).setContentSize(TAG_W, TAG_H);
        card.addChild(tagNode);
        tagNode.setPosition(INFO_X, TITLE_Y, 0);
        const tg = tagNode.addComponent(Graphics);
        tg.fillColor = withAlpha(colorOf('breakGold'), 255);
        tg.roundRect(-TAG_W / 2, -TAG_H / 2, TAG_W, TAG_H, 8);
        tg.fill();
        this.host.addLabel(tagNode, def.tag, 14, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);

        // 进度条
        const bar = new Node('bar');
        bar.layer = Layers.Enum.UI_2D;
        const bt = bar.addComponent(UITransform);
        bt.setAnchorPoint(0, 0.5);
        bt.setContentSize(BAR_W, BAR_H);
        card.addChild(bar);
        bar.setPosition(INFO_X, BAR_Y, 0);
        const barG = bar.addComponent(Graphics);
        const barText = this.host.addLabel(card, '', 12, colorOf('pillText'), INFO_X + BAR_W + 12, BAR_Y, 0, 0.5, true);

        const outText = this.host.addLabel(card, '', 14, colorOf('navLabel'), INFO_X, OUT_Y, 0, 0.5);

        // 升级费用行：升级需：[灵石图标] 1,800
        const costPrefix = this.host.addLabel(card, '升级需：', 14, withAlpha(colorOf('ink'), 170), INFO_X, COST_Y, 0, 0.5);
        const costIcon = new Node('stoneIcon');
        costIcon.layer = Layers.Enum.UI_2D;
        costIcon.addComponent(UITransform).setContentSize(20, 20);
        card.addChild(costIcon);
        costIcon.setPosition(INFO_X + COST_PREFIX_W, COST_Y, 0);
        const cis = costIcon.addComponent(Sprite);
        cis.sizeMode = Sprite.SizeMode.CUSTOM;
        cis.trim = false;
        resources.load('icon/灵石/spriteFrame', SpriteFrame, (err, f) => {
            if (!err && f && costIcon.isValid) cis.spriteFrame = f;
        });
        const costNum = this.host.addLabel(card, '', 14, colorOf('upGreen'),
            INFO_X + COST_PREFIX_W + 24, COST_Y, 0, 0.5, true);

        // 境界上限提示（卡片最下沿）
        const lockTip = this.host.addLabel(card, '', 12, withAlpha(colorOf('seedLocked'), 255),
            INFO_X, LOCK_Y, 0, 0.5);

        // 右侧升级按钮
        const btn = new Node('upgradeBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
        card.addChild(btn);
        btn.setPosition(CARD_W / 2 - 80, -130, 0);
        const btnG = btn.addComponent(Graphics);
        const btnLabel = this.host.addLabel(btn, '升级', 17, colorOf('onAccent'), 0, 0, 0.5, 0.5, true);

        btn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            const res = player.upgradeMine(def.id);
            if (res === 'ok') {
                this.refresh(true);
                return;
            }
            if (res === 'stone') this.host.toast('灵石不足');
            else if (res === 'locked') this.host.toast('境界不足，突破后才能继续升级');
            else if (res === 'max') this.host.toast('已满级');
        });

        return {
            def, title, tagNode, effect, barG, barText, outText,
            costPrefix, costIcon, costNum, lockTip, btnG, btnLabel, sig: '',
        };
    }

    private updateCard(c: MineCard, force: boolean) {
        const { def } = c;
        const lv = player.mineLevel(def.id);
        const maxLv = def.levels.length;
        const tier = realmTierIndex(player.realmIndex);
        const cap = mineCapOfTier(tier);
        const maxed = lv >= maxLv;
        const locked = !maxed && lv >= cap;
        const cost = maxed ? 0 : player.mineUpgradeCost(def.id);
        const enough = !maxed && player.stone >= cost;
        const lvData = lv > 0 && lv <= maxLv ? def.levels[lv - 1] : null;

        const sig = `${lv}|${cap}|${maxed ? 1 : 0}|${locked ? 1 : 0}|${enough ? 1 : 0}`;
        if (!force && sig === c.sig) return;
        c.sig = sig;

        // 标题 + 紧跟标签（0 级 = 未解锁）
        c.title.string = lv === 0 ? `${def.name} · 未解锁` : `${def.name} · Lv.${lv}`;
        c.title.updateRenderData(true);
        const tw = c.title.node.getComponent(UITransform)?.width || 0;
        c.tagNode.setPosition(INFO_X + tw + 8 + TAG_W / 2, TITLE_Y, 0);

        // 效果行
        const pct = Math.round((lvData ? lvData.effect : 0) * 100);
        c.effect.string = `${def.effectName} +${pct}%`;

        // 进度条
        const g = c.barG;
        g.clear();
        g.fillColor = colorOf('statBg');
        g.roundRect(0, -BAR_H / 2, BAR_W, BAR_H, BAR_H / 2);
        g.fill();
        const fw = BAR_W * Math.min(1, lv / maxLv);
        if (fw > 0) {
            const r = Math.min(BAR_H / 2, fw / 2);
            g.fillColor = colorOf('barFillCyan');
            g.roundRect(0, -BAR_H / 2, fw, BAR_H, r);
            g.fill();
        }
        c.barText.string = `${lv} / ${maxLv}`;

        // 矿洞产出
        c.outText.string = `灵石产出：+${lvData ? lvData.stonePerHour : 0} / 小时`;

        // 升级/解锁费用
        c.costPrefix.node.active = !maxed;
        c.costIcon.active = !maxed;
        c.costNum.node.active = !maxed;
        if (!maxed) {
            c.costPrefix.string = lv === 0 ? '解锁需：' : '升级需：';
            c.costNum.string = formatStone(cost);
            c.costNum.color = enough ? colorOf('upGreen') : colorOf('warn');
        }

        // 境界上限提示：常驻卡片最底部；还能再升时补充突破后的上限
        c.lockTip.node.active = true;
        if (cap < maxLv) {
            const nextCap = mineCapOfTier(tier + 1);
            c.lockTip.string =
                `当前境界上限 Lv.${cap}，突破${realmTierLabel(tier + 1)}可升至 Lv.${nextCap}`;
        } else {
            c.lockTip.string = `当前境界上限 Lv.${cap}`;
        }

        // 按钮：可升级用开始砍伐的青绿；灵石不足 / 满级 / 触到境界上限用与「境界不足」一致的灰色
        const canUpgrade = !maxed && !locked && enough;
        const bg = c.btnG;
        bg.clear();
        bg.fillColor = canUpgrade ? colorOf('chopStart') : withAlpha(colorOf('ink'), 30);
        bg.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 40);
        bg.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        bg.stroke();

        if (maxed || locked) {
            c.btnLabel.string = '已满级';
            c.btnLabel.color = withAlpha(colorOf('ink'), 110);
        } else if (enough) {
            c.btnLabel.string = lv === 0 ? '解锁' : '升级';
            c.btnLabel.color = colorOf('onAccent');
        } else {
            c.btnLabel.string = '灵石不足';
            c.btnLabel.color = withAlpha(colorOf('ink'), 110);
        }
    }
}
