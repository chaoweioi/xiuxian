/**
 * 灵域页：青木林（伐木列表）
 *
 * 一行一棵树（九棵树见 `forest-areas.ts`）：左树木图（`treeArt`，缺图退回「林」字占位）、
 * 中间标题/掉落/进度条/本轮收获、右 120×60 三态按钮（境界不足 / 开始砍伐 / 停止）。
 * 产出一份立刻入账到背包或顶栏资源，所以没有「收取」这一步。
 */
import {
    Node, UITransform, Graphics, Layers, Color, Sprite, SpriteFrame, resources,
    Label, tween, Tween, UIOpacity,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import { player } from '../../shared/services/player-state';
import { FOREST_AREAS, ForestAreaDef } from '../../shared/constants/forest-areas';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { loadPlantFrame, PlantAssetHost } from './plant-assets';
import { itemById } from '../../shared/constants/items';
import { rateText } from '../../shared/utils/format';

export interface ForestListHost {
    viewW: number;
    addLabel: AddLabelFn;
    toast: ToastFn;
}

const ROW_H = 110;
const ROW_GAP = 16;
const PAD = 16;
const ICON = 80;
const BTN_W = 120;
const BTN_H = 60;
const BAR_H = 14;
const MID_GAP = 12;
const AXE_SIZE = 44;
/** 「掉落：」前面那个小图标的边长 */
const DROP_ICON = 20;
/** 「稀有掉落」小条宽度：放得下最长的「稀有掉落：太阴洗髓水」 */
const CRIT_CHIP_W = 136;
/** 「掉落名」右沿到稀有 chip 左沿的空隙 */
const CRIT_GAP = 20;

/** 粗估一行文字的宽度：中文按字号算，ASCII 按 0.55 字号算（够放 chip，不必等 Label 排完版） */
function textWidth(text: string, size: number): number {
    let w = 0;
    for (const ch of text) w += ch.charCodeAt(0) > 255 ? size : size * 0.55;
    return w;
}


interface RowView {
    def: ForestAreaDef;
    axe: Node;
    /** 进度条填充节点：只改 scale.x */
    barNode: Node;
    barText: Label;
    subText: Label;
    btnG: Graphics;
    btnLabel: Label;
    /** 上一帧的砍伐态，用来决定摇晃/斧头动画要不要重开 */
    wasChopping: boolean;
}

export class ForestList {
    private rows: RowView[] = [];
    /** 树木图走 bundle：自己的缓存，和百草园的作物图分开 */
    private assets: PlantAssetHost = { bundle: null, plantFrames: {} };

    constructor(private host: ForestListHost) {}

    /** 建整块列表，返回总高度 */
    build(panel: Node): number {
        const root = new Node('forestList');
        root.layer = Layers.Enum.UI_2D;
        const rt = root.addComponent(UITransform);
        rt.setContentSize(this.host.viewW, 0);
        rt.setAnchorPoint(0.5, 1);
        panel.addChild(root);
        root.setPosition(0, 0, 0);
        this.rows = [];

        for (let i = 0; i < FOREST_AREAS.length; i++) {
            this.rows.push(this.buildRow(root, FOREST_AREAS[i], PAD + i * (ROW_H + ROW_GAP)));
        }

        const h = PAD * 2 + FOREST_AREAS.length * ROW_H + (FOREST_AREAS.length - 1) * ROW_GAP;
        root.getComponent(UITransform)!.setContentSize(this.host.viewW, h);
        this.refresh();
        return h;
    }

    private buildRow(parent: Node, def: ForestAreaDef, top: number): RowView {
        const rowW = this.host.viewW;
        const row = new Node('forest_' + def.id);
        row.layer = Layers.Enum.UI_2D;
        const rtn = row.addComponent(UITransform);
        rtn.setContentSize(rowW, ROW_H);
        rtn.setAnchorPoint(0.5, 1);
        parent.addChild(row);
        row.setPosition(0, -top, 0);

        // 卡片底
        const bg = row.addComponent(Graphics);
        bg.fillColor = withAlpha(colorOf('cardBg'), 215);
        bg.roundRect(-rowW / 2, -ROW_H, rowW, ROW_H, 22);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = colorOf('ink', 16);
        bg.roundRect(-rowW / 2 + 1, -ROW_H + 1, rowW - 2, ROW_H - 2, 21);
        bg.stroke();

        // 左侧树木图标（缺图时退回「林」字占位）
        const iconX = -rowW / 2 + PAD + ICON / 2;
        const iconY = -ROW_H / 2;
        const icon = new Node('treeIcon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(ICON, ICON);
        row.addChild(icon);
        icon.setPosition(iconX, iconY, 0);

        const ph = new Node('treePlaceholder');
        ph.layer = Layers.Enum.UI_2D;
        ph.addComponent(UITransform).setContentSize(ICON, ICON);
        icon.addChild(ph);

        const ig = ph.addComponent(Graphics);
        ig.fillColor = withAlpha(colorOf('barFill'), 40);
        ig.roundRect(-ICON / 2, -ICON / 2, ICON, ICON, 18);
        ig.fill();
        ig.lineWidth = 2;
        ig.strokeColor = withAlpha(colorOf('barFill'), 120);
        ig.roundRect(-ICON / 2, -ICON / 2, ICON, ICON, 18);
        ig.stroke();

        this.host.addLabel(ph, '林', 34, withAlpha(colorOf('barFill'), 220), 0, 0, 0.5, 0.5, true);

        if (def.treeArt) this.buildTreeIcon(icon, ph, def.treeArt);

        // 斧头（砍伐中在图标右上角来回劈）
        const axe = new Node('axe');
        axe.layer = Layers.Enum.UI_2D;
        axe.addComponent(UITransform).setContentSize(AXE_SIZE, AXE_SIZE);
        row.addChild(axe);
        axe.setPosition(iconX + 24, iconY + 26, 0);
        const axeSp = axe.addComponent(Sprite);
        axeSp.sizeMode = Sprite.SizeMode.CUSTOM;
        axeSp.trim = false;
        resources.load('icon/伐木斧头/spriteFrame', SpriteFrame, (err, frame) => {
            if (!err && frame && axeSp.isValid) axeSp.spriteFrame = frame;
        });
        axe.active = false;

        // 中间信息区
        const midLeft = -rowW / 2 + PAD + ICON + MID_GAP;
        const midW = rowW - PAD * 2 - ICON - MID_GAP * 2 - BTN_W;

        // 标题：区域（境界） · 树木
        this.host.addLabel(row, `${def.name}（${def.realmName}） · ${def.treeName}`,
            15, colorOf('ink'), midLeft, -22, 0, 0.5, true);

        // 掉落：单独占一行，图标右沿 + 8px 再写名字，避免叠在一起
        const dropX = midLeft;
        this.host.addLabel(row, '掉落：', 12, withAlpha(colorOf('ink'), 150), dropX, -44, 0, 0.5);
        const dropIcon = new Node('dropIcon');
        dropIcon.layer = Layers.Enum.UI_2D;
        dropIcon.addComponent(UITransform).setContentSize(20, 20);
        row.addChild(dropIcon);
        dropIcon.setPosition(dropX + 50, -44, 0);
        const drop = itemById(def.dropItemId);
        if (drop && drop.plant) {
            const dSp = dropIcon.addComponent(Sprite);
            dSp.sizeMode = Sprite.SizeMode.CUSTOM;
            dSp.trim = true;
            loadPlantFrame(this.assets, drop.plant, (frame) => {
                if (!frame || !dSp.isValid) return;
                dSp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width > 0 && r.height > 0) {
                    const k = Math.min(DROP_ICON / r.width, DROP_ICON / r.height);
                    dropIcon.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                }
            });
        } else if (drop && drop.icon) {
            const dSp = dropIcon.addComponent(Sprite);
            dSp.sizeMode = Sprite.SizeMode.CUSTOM;
            dSp.trim = false;
            resources.load(`icon/${drop.icon}/spriteFrame`, SpriteFrame, (err, frame) => {
                if (!err && frame && dSp.isValid) dSp.spriteFrame = frame;
            });
        } else {
            // 既没专属图也没图标：纯色圆占位
            const dg = dropIcon.addComponent(Graphics);
            dg.fillColor = colorOf('wood');
            dg.circle(0, 0, 9);
            dg.fill();
        }

        const dropNameX = dropX + 68;
        this.host.addLabel(row, def.dropName, 12, withAlpha(colorOf('ink'), 170), dropNameX, -44, 0, 0.5);

        // 进度条：整条画满一次，之后只改 scale.x
        const barY = -66;
        const track = new Node('barTrack');
        track.layer = Layers.Enum.UI_2D;
        track.addComponent(UITransform).setContentSize(midW, BAR_H);
        row.addChild(track);
        track.setPosition(midLeft + midW / 2, barY, 0);
        const tg = track.addComponent(Graphics);
        tg.fillColor = colorOf('ink', 22);
        tg.roundRect(-midW / 2, -BAR_H / 2, midW, BAR_H, BAR_H / 2);
        tg.fill();

        const fill = new Node('barFill');
        fill.layer = Layers.Enum.UI_2D;
        const ft = fill.addComponent(UITransform);
        ft.setContentSize(midW, BAR_H);
        ft.setAnchorPoint(0, 0.5);
        row.addChild(fill);
        fill.setPosition(midLeft, barY, 0);
        const barG = fill.addComponent(Graphics);
        barG.fillColor = colorOf('barFillCyan', 235);
        barG.roundRect(0, -BAR_H / 2, midW, BAR_H, BAR_H / 2);
        barG.fill();

        const barText = this.host.addLabel(row, '', 10, colorOf('ink'), midLeft + midW / 2, barY, 0.5, 0.5, true);

        const subText = this.host.addLabel(row, '', 12, withAlpha(colorOf('ink'), 165), midLeft, -88, 0, 0.5);

        // 稀有掉落：紧跟在掉落名右侧（固定 20px 空隙），点了弹一个浮动小提示
        const chipX = dropNameX + textWidth(def.dropName, fs(12)) + CRIT_GAP + CRIT_CHIP_W / 2;
        this.buildCritChip(row, def, chipX, -44);


        // 右侧按钮
        const btnX = rowW / 2 - PAD - BTN_W / 2;
        const btn = new Node('btn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(BTN_W, BTN_H);
        row.addChild(btn);
        btn.setPosition(btnX, -ROW_H / 2, 0);
        const btnG = btn.addComponent(Graphics);
        const btnLabel = this.host.addLabel(btn, '', 17, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        btn.on(Node.EventType.TOUCH_END, () => this.onRowClick(def));

        return {
            def, axe, barNode: fill, barText, subText, btnG, btnLabel,
            wasChopping: false,
        };
    }

    /** 树木图：加载成功就盖掉占位层，失败（缺 .meta / 未勾 bundle）保持占位 */
    private buildTreeIcon(icon: Node, placeholder: Node, art: string) {
        const tree = new Node('tree');
        tree.layer = Layers.Enum.UI_2D;
        tree.addComponent(UITransform).setContentSize(ICON, ICON);
        icon.addChild(tree);

        const sp = tree.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        // 512 图四周有透明边，裁掉再铺满 80，否则树会缩在中间
        sp.trim = true;
        tree.active = false;

        loadPlantFrame(this.assets, art, (frame) => {
            if (!frame || !tree.isValid) return;
            sp.spriteFrame = frame;
            // 按裁剪后的真实长宽比缩进 80×80，别拉成正方形
            const r = frame.rect;
            if (r.width > 0 && r.height > 0) {
                const k = Math.min(ICON / r.width, ICON / r.height);
                tree.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            }
            tree.active = true;
            if (placeholder.isValid) placeholder.active = false;
        });
    }

    /** 「稀有掉落：X」小条目：点它用小提示报当前掉落几率 */
    private buildCritChip(parent: Node, def: ForestAreaDef, x: number, y: number) {
        const w = CRIT_CHIP_W;
        const chip = new Node('rareChip');
        chip.layer = Layers.Enum.UI_2D;
        chip.addComponent(UITransform).setContentSize(w, 26);
        parent.addChild(chip);
        chip.setPosition(x, y, 0);

        const hit = chip.addComponent(Graphics);
        hit.fillColor = new Color(0, 0, 0, 2);
        hit.roundRect(-w / 2, -13, w, 26, 13);
        hit.fill();

        // 名字长短不一，右对齐到条内，避免长名（太阴洗髓水）顶出底色
        this.host.addLabel(chip, `稀有掉落：${def.rareName}`, 10,
            withAlpha(colorOf('breakGold'), 225), w / 2 - 8, 0, 1, 0.5, true);

        chip.on(Node.EventType.TOUCH_END, () => {
            const rowNode = parent;
            const root = rowNode.parent || rowNode;
            // 挂在列表根节点上，保证浮在其它行之上；位置换算成根节点坐标
            this.showTip(root, rowNode.position.x + x, rowNode.position.y + y + 40,
                `掉落几率：${rateText(def.critRate)}`);
        });
    }

    /** 浮动小提示（跟顶栏资源说明同款）：白底圆角，1.6 秒后淡出 */
    private showTip(parent: Node, x: number, y: number, text: string) {
        const w = 168;
        const h = 34;
        const tip = new Node('forestTip');
        tip.layer = Layers.Enum.UI_2D;
        tip.addComponent(UITransform).setContentSize(w, h);
        parent.addChild(tip);
        tip.setPosition(x, y, 0);

        const g = tip.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 245);
        g.roundRect(-w / 2, -h / 2, w, h, 10);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 38);
        g.roundRect(-w / 2, -h / 2, w, h, 10);
        g.stroke();

        this.host.addLabel(tip, text, 12, colorOf('ink'), 0, 0, 0.5, 0.5, true);

        const op = tip.addComponent(UIOpacity);
        op.opacity = 255;
        tween(op)
            .delay(1.2)
            .to(0.4, { opacity: 0 })
            .call(() => { if (tip.isValid) tip.destroy(); })
            .start();
    }

    private onRowClick(def: ForestAreaDef) {
        if (!player.forestUnlocked(def.id)) {
            this.host.toast('境界不足，无法采伐');
            return;
        }

        if (player.forestChopping(def.id)) {
            player.stopForest(def.id);
            const got = player.forestRound(def.id);
            this.host.toast(`本轮结束 · 共砍伐 ${got} ${def.dropName}`);
        } else {
            if (player.forestBusyByOther(def.id)) {
                this.host.toast('同一时间只能砍伐一处');
                return;
            }
            if (!player.startForest(def.id)) {
                this.host.toast('灵力不足');
                return;
            }
            this.host.toast('开始砍伐');
        }

        this.refresh();
    }

    /** 每 0.25s 由主组件调用：文字与按钮状态 */
    refresh() {
        for (const row of this.rows) this.refreshRow(row);
        this.tick();
    }

    /**
     * 每帧由主组件调用：结算新产出的掉落（自动入账）并推进进度条。
     */
    tick() {
        player.settleForests();
        for (const row of this.rows) {
            const id = row.def.id;
            row.barNode.setScale(player.forestUnlocked(id) ? player.forestItemProgress(id) : 0, 1, 1);
        }
    }

    private refreshRow(row: RowView) {
        const id = row.def.id;
        const unlocked = player.forestUnlocked(id);
        const cap = player.forestCap(id);
        const round = player.forestRound(id);
        const chopping = player.forestChopping(id);
        const roundFull = player.forestRoundFull(id);
        const busy = player.forestBusyByOther(id);
        const per = row.def.secondsPerItem;

        // 进度条内文字
        if (!unlocked) row.barText.string = '尚未解锁';
        else if (roundFull) row.barText.string = '本轮已满';
        else if (chopping) {
            const sec = Math.min(per, Math.ceil(player.forestItemSeconds(id)));
            row.barText.string = `${Math.max(1, sec)}秒 / ${per}秒`;
        } else row.barText.string = '点击右侧开始';

        // 本轮收获
        // 本轮收获：未解锁时不显示（进度条内已有「尚未解锁」）
        row.subText.string = unlocked ? `本轮已砍伐：${round} ${row.def.dropName}　上限 ${cap}` : '';

        // 按钮：境界不足 / 开始砍伐 / 停止
        let text = '';
        let fill = withAlpha(colorOf('ink'), 30);
        let textColor = withAlpha(colorOf('ink'), 110);
        if (!unlocked) {
            text = '境界不足';
        } else if (chopping) {
            text = '停止';
            fill = colorOf('chopStop');
            textColor = colorOf('onAccent');
        } else if (busy) {
            text = '已有伐木中';
        } else {
            text = '开始砍伐';
            fill = colorOf('chopStart');
            textColor = colorOf('onAccent');
        }

        const bg = row.btnG;
        bg.clear();
        bg.fillColor = fill;
        bg.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = withAlpha(colorOf('ink'), 40);
        bg.roundRect(-BTN_W / 2, -BTN_H / 2, BTN_W, BTN_H, BTN_H / 2);
        bg.stroke();

        row.btnLabel.string = text;
        row.btnLabel.color = textColor;

        // 砍伐中的动效：图标轻晃 + 斧头循环劈
        if (chopping !== row.wasChopping) {
            row.wasChopping = chopping;
            if (chopping) this.startChopFx(row);
            else this.stopChopFx(row);
        }
    }

    private startChopFx(row: RowView) {
        // 树本身保持静止，只有斧头在劈
        row.axe.active = true;
        Tween.stopAllByTarget(row.axe);
        row.axe.angle = -35;
        tween(row.axe)
            .to(0.25, { angle: 10 })
            .to(0.35, { angle: -35 })
            .union()
            .repeatForever()
            .start();
    }

    private stopChopFx(row: RowView) {
        Tween.stopAllByTarget(row.axe);
        row.axe.angle = -35;
        row.axe.active = false;
    }
}
