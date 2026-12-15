import { Node, UITransform, Graphics, Label, Sprite, SpriteFrame, Layers, resources, Color } from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { GAME_CONFIG, fs } from '../../shared/constants/game-config';
import { player, TaskRewardItem } from '../../shared/services/player-state';
import {
    CARD_W, CARD_H, CARD2_H, CARD3_H, CARD_GAP, TASK_ROW_H, TASK_ICON, TASK_PAD,
} from '../constants/xianfu-layout';
import { addLabel } from './ui-kit';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';

export type TaskKind = 'sign' | 'wood' | 'plant' | 'meditate';

/** 任务按钮点击上抛给页面（页面负责领取反馈 / 跳转） */
export interface TaskCardHost {
    onTask(kind: TaskKind): void;
}

/**
 * 任务卡：签到 / 伐木 / 种植 / 打坐 四行与领取按钮
 */
export class TaskCard {
    private taskRows: {
        bg: Graphics;
        label: Label;
        text: Label;
        kind: TaskKind;
        rewardRoot: Node | null;
        rewardSig: string;
    }[] = [];

    build(parent: Node, host: TaskCardHost) {
        const card = new Node('TaskCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD3_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP + CARD2_H + CARD_GAP), 0);

        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 215);
        cg.roundRect(-CARD_W / 2, -CARD3_H, CARD_W, CARD3_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 18);
        cg.roundRect(-CARD_W / 2 + 1, -CARD3_H + 1, CARD_W - 2, CARD3_H - 2, 25);
        cg.stroke();

        const defs = [
            { icon: '签到', kind: 'sign' as const },
            { icon: '伐木斧头', kind: 'wood' as const },
            { icon: '种植', kind: 'plant' as const },
            { icon: '打坐', kind: 'meditate' as const },
        ];

        for (let i = 0; i < defs.length; i++) {
            const def = defs[i];
            const rowY = -(TASK_PAD + TASK_ROW_H / 2 + i * TASK_ROW_H);

            const icon = new Node('taskIcon');
            icon.layer = Layers.Enum.UI_2D;
            icon.addComponent(UITransform).setContentSize(TASK_ICON, TASK_ICON);
            card.addChild(icon);
            icon.setPosition(-CARD_W / 2 + 20 + TASK_ICON / 2, rowY, 0);

            const sp = icon.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = false;
            resources.load(`icon/${def.icon}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (err || !frame) {
                    console.warn(`[XianfuPanel] 任务图标加载失败：${def.icon}`, err);
                    return;
                }
                sp.spriteFrame = frame;
            });

            // 任务行占两行：上面是进度，下面是完成奖励（签到只有一行，保持居中）
            const hasReward = def.kind !== 'sign';
            const textY = hasReward ? rowY + 11 : rowY;
            const textX = -CARD_W / 2 + 20 + TASK_ICON + 16;

            const text = addLabel(card, '', 16, colorOf('ink'), textX, textY, 0, 0.5);

            let rewardRoot: Node | null = null;
            if (hasReward) {
                rewardRoot = new Node('taskReward');
                rewardRoot.layer = Layers.Enum.UI_2D;
                const rut = rewardRoot.addComponent(UITransform);
                rut.setContentSize(CARD_W - 200, 24);
                rut.setAnchorPoint(0, 0.5);
                card.addChild(rewardRoot);
                rewardRoot.setPosition(textX, rowY - 16, 0);
            }

            const btn = new Node('taskBtn');
            btn.layer = Layers.Enum.UI_2D;
            btn.addComponent(UITransform).setContentSize(116, 52);
            card.addChild(btn);
            btn.setPosition(CARD_W / 2 - 20 - 58, rowY, 0);

            const bg = btn.addComponent(Graphics);
            const lab = addLabel(btn, '领取', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);

            btn.on(Node.EventType.TOUCH_END, () => host.onTask(def.kind));

            this.taskRows.push({ bg, label: lab, text, kind: def.kind, rewardRoot, rewardSig: '' });
        }
    }

    /** 重建某行的「完成奖励」内容：图标 + 名称 x数量 */
    private paintReward(root: Node, items: TaskRewardItem[]) {
        for (const child of root.children.slice()) {
            child.removeFromParent();
            child.destroy();
        }
        let x = 0;
        const head = addLabel(root, '完成奖励', 13, withAlpha(colorOf('ink'), 145), 0, 0, 0, 0.5);
        head.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
        x += 68;

        for (const item of items) {
            const icon = new Node('rewardIcon');
            icon.layer = Layers.Enum.UI_2D;
            icon.addComponent(UITransform).setContentSize(16, 16);
            root.addChild(icon);
            icon.setPosition(x + 8, 0, 0);
            if (item.art) {
                const sp = icon.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = true;
                loadPlantFrameByName(item.art, (frame) => {
                    if (frame && sp.isValid) sp.spriteFrame = frame;
                });
            } else if (item.resourceIcon) {
                const sp = icon.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = false;
                resources.load(`icon/${item.resourceIcon}/spriteFrame`, SpriteFrame, (err, frame) => {
                    if (!err && frame && sp.isValid) sp.spriteFrame = frame;
                });
            }

            const text = `${item.name} x${item.count}`;
            const label = addLabel(root, text, 13, withAlpha(colorOf('ink'), 175), x + 19, 0, 0, 0.5);
            label.node.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
            x += 19 + this.textW(text, fs(13)) + 12;
        }
    }

    /** 粗估一行文字宽度：中文按一个字号宽，数字 / 字母按 0.56 字号宽 */
    private textW(text: string, size: number): number {
        let w = 0;
        for (let i = 0; i < text.length; i += 1) {
            const c = text.charCodeAt(i);
            w += c > 255 ? size : size * 0.56;
        }
        return w;
    }

    refresh() {
        for (const r of this.taskRows) {
            let text = '';
            let btnText = '领取';
            let enabled = false;

            let grayText = false;

            if (r.kind === 'sign') {
                text = '今日签到';
                const signed = player.hasSignedToday();
                btnText = signed ? '已签到' : '签到';
                enabled = !signed;
                grayText = signed;
            } else {
                let cur = 0;
                let max = 0;
                if (r.kind === 'wood') { cur = player.woodTimes; max = GAME_CONFIG.woodNeed; }
                else if (r.kind === 'plant') { cur = player.plantTimes; max = GAME_CONFIG.plantNeed; }
                else { cur = player.meditateExp; max = GAME_CONFIG.meditateNeed; }

                // 领完后继续累计也不超过上限，数字停在达标那一刻
                const shown = Math.min(cur, max);
                if (r.kind === 'wood') text = `伐木　${shown} / ${max} 次`;
                else if (r.kind === 'plant') text = `种植　${shown} / ${max} 次`;
                else text = `打坐修为　${shown} / ${max}`;

                if (player.isTaskDone(r.kind)) {
                    // 今天已经领过：按钮固定灰「已完成」，次日刷新才恢复
                    btnText = '已完成';
                    enabled = false;
                    grayText = true;
                } else {
                    enabled = player.canClaim(r.kind);
                    btnText = enabled ? '领取' : '前往';
                }

                // 奖励内容随境界变化：签名变了才重建，避免 0.25 秒轮询反复销毁节点
                if (r.rewardRoot && r.rewardRoot.isValid) {
                    const items = player.taskReward(r.kind as 'wood' | 'plant' | 'meditate');
                    const sig = items.map((it) => `${it.id}:${it.count}`).join('|');
                    if (sig !== r.rewardSig) {
                        r.rewardSig = sig;
                        this.paintReward(r.rewardRoot, items);
                    }
                }
            }

            r.text.string = text;
            r.label.string = btnText;
            r.label.color = grayText ? withAlpha(colorOf('ink'), 110)
                : (enabled ? colorOf('ink') : withAlpha(colorOf('ink'), 200));

            r.bg.clear();
            r.bg.fillColor = enabled ? colorOf('navActive') : withAlpha(colorOf('ink'), 22);
            r.bg.roundRect(-58, -26, 116, 52, 16);
            r.bg.fill();
        }
    }
}
