/**
 * 灵域页：碧水潭（垂钓列表）
 *
 * 布局与青木林一致：一行一种水产（九种见 `water-areas.ts`），左侧「水」字占位图标、
 * 中间标题/产出/进度条/本轮钓获、右 120×60 按钮（境界不足 / 抛竿 / 收杆）。
 * 目前是「抛竿后按节奏自动上鱼」，还没有文档里的浮漂等待与收杆 QTE。
 */
import {
    Node, UITransform, Graphics, Layers, Color, Label, Sprite, UIOpacity, tween,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import { player } from '../../shared/services/player-state';
import { WATER_AREAS, WaterAreaDef } from '../../shared/constants/water-areas';
import { AddLabelFn, ToastFn } from '../types/lingyu-types';
import { itemById } from '../../shared/constants/items';
import { loadPlantFrame, PlantAssetHost } from './plant-assets';

export interface WaterListHost {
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
/** 「钓获：」前面那个小图标的边长 */
const DROP_ICON = 20;
/** 「稀有掉落」小条宽度：放得下最长的「稀有掉落：太阴洗髓水」 */
const CRIT_CHIP_W = 136;
/** 「钓获名」右沿到稀有 chip 左沿的空隙 */
const CRIT_GAP = 20;

/** 粗估一行文字的宽度：中文按字号算，ASCII 按 0.55 字号算（够放 chip，不必等 Label 排完版） */
function textWidth(text: string, size: number): number {
    let w = 0;
    for (const ch of text) w += ch.charCodeAt(0) > 255 ? size : size * 0.55;
    return w;
}


interface RowView {
    def: WaterAreaDef;
    /** 进度条填充节点：只改 scale.x */
    barNode: Node;
    barText: Label;
    subText: Label;
    btnG: Graphics;
    btnLabel: Label;
    wasFishing: boolean;
}

export class WaterList {
    private rows: RowView[] = [];
    /** 水产图走 bundle：自己的缓存 */
    private assets: PlantAssetHost = { bundle: null, plantFrames: {} };

    constructor(private host: WaterListHost) {}

    /** 建整块列表，返回总高度 */
    build(panel: Node): number {
        const root = new Node('waterList');
        root.layer = Layers.Enum.UI_2D;
        const rt = root.addComponent(UITransform);
        rt.setContentSize(this.host.viewW, 0);
        rt.setAnchorPoint(0.5, 1);
        panel.addChild(root);
        root.setPosition(0, 0, 0);
        this.rows = [];

        for (let i = 0; i < WATER_AREAS.length; i++) {
            this.rows.push(this.buildRow(root, WATER_AREAS[i], PAD + i * (ROW_H + ROW_GAP)));
        }

        const h = PAD * 2 + WATER_AREAS.length * ROW_H + (WATER_AREAS.length - 1) * ROW_GAP;
        root.getComponent(UITransform)!.setContentSize(this.host.viewW, h);
        this.refresh();
        return h;
    }

    private buildRow(parent: Node, def: WaterAreaDef, top: number): RowView {
        const rowW = this.host.viewW;
        const row = new Node('water_' + def.id);
        row.layer = Layers.Enum.UI_2D;
        const rtn = row.addComponent(UITransform);
        rtn.setContentSize(rowW, ROW_H);
        rtn.setAnchorPoint(0.5, 1);
        parent.addChild(row);
        row.setPosition(0, -top, 0);

        // 卡片底
        const bg = row.addComponent(Graphics);
        bg.fillColor = withAlpha(Color.WHITE, 215);
        bg.roundRect(-rowW / 2, -ROW_H, rowW, ROW_H, 22);
        bg.fill();
        bg.lineWidth = 1.5;
        bg.strokeColor = colorOf('ink', 16);
        bg.roundRect(-rowW / 2 + 1, -ROW_H + 1, rowW - 2, ROW_H - 2, 21);
        bg.stroke();

        // 左侧水产图（缺图时退回「水」字占位）
        const iconX = -rowW / 2 + PAD + ICON / 2;
        const iconY = -ROW_H / 2;
        const icon = new Node('waterIcon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(ICON, ICON);
        row.addChild(icon);
        icon.setPosition(iconX, iconY, 0);

        const ph = new Node('waterPlaceholder');
        ph.layer = Layers.Enum.UI_2D;
        ph.addComponent(UITransform).setContentSize(ICON, ICON);
        icon.addChild(ph);

        const ig = ph.addComponent(Graphics);
        ig.fillColor = withAlpha(colorOf('barFillCyan'), 40);
        ig.roundRect(-ICON / 2, -ICON / 2, ICON, ICON, 18);
        ig.fill();
        ig.lineWidth = 2;
        ig.strokeColor = withAlpha(colorOf('barFillCyan'), 120);
        ig.roundRect(-ICON / 2, -ICON / 2, ICON, ICON, 18);
        ig.stroke();

        this.host.addLabel(ph, '水', 34, withAlpha(colorOf('barFillCyan'), 220), 0, 0, 0.5, 0.5, true);

        this.buildFishIcon(icon, ph, def.fishArt);

        // 中间信息区
        const midLeft = -rowW / 2 + PAD + ICON + MID_GAP;
        const midW = rowW - PAD * 2 - ICON - MID_GAP * 2 - BTN_W;

        // 标题：水域（境界） · 鱼种
        this.host.addLabel(row, `${def.name}（${def.realmName}） · ${def.fishName}`,
            15, colorOf('ink'), midLeft, -22, 0, 0.5, true);

        // 钓获：单独占一行（钓上来就是这条鱼本身）
        const dropX = midLeft;
        this.host.addLabel(row, '钓获：', 12, withAlpha(colorOf('ink'), 150), dropX, -44, 0, 0.5);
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
        } else {
            // 没图就退回物品自己的占位色
            const dg = dropIcon.addComponent(Graphics);
            dg.fillColor = withAlpha(colorOf(drop && drop.colorKey ? drop.colorKey : 'wood'), 235);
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

        // 稀有掉落：紧跟在钓获名右侧（固定 20px 空隙）
        const chipX = dropNameX + textWidth(def.dropName, fs(12)) + CRIT_GAP + CRIT_CHIP_W / 2;
        this.buildRareChip(row, def, chipX, -44);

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
            def, barNode: fill, barText, subText, btnG, btnLabel,
            wasFishing: false,
        };
    }

    /** 水产图：加载成功就盖掉占位层，失败（缺 .meta / 未勾 bundle）保持占位 */
    private buildFishIcon(icon: Node, placeholder: Node, art: string) {
        const fish = new Node('fish');
        fish.layer = Layers.Enum.UI_2D;
        fish.addComponent(UITransform).setContentSize(ICON, ICON);
        icon.addChild(fish);

        const sp = fish.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        // 512 图四周有透明边，裁掉再铺满 80
        sp.trim = true;
        fish.active = false;

        loadPlantFrame(this.assets, art, (frame) => {
            if (!frame || !fish.isValid) return;
            sp.spriteFrame = frame;
            // 按裁剪后的真实长宽比缩进 80×80，别拉成正方形
            const r = frame.rect;
            if (r.width > 0 && r.height > 0) {
                const k = Math.min(ICON / r.width, ICON / r.height);
                fish.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            }
            fish.active = true;
            if (placeholder.isValid) placeholder.active = false;
        });
    }

    /** 「稀有掉落：X」小条目：点它用小提示报当前掉落几率 */
    private buildRareChip(parent: Node, def: WaterAreaDef, x: number, y: number) {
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
            const root = parent.parent || parent;
            this.showTip(root, parent.position.x + x, parent.position.y + y + 40,
                `掉落几率：${Math.round(def.critRate * 100)}%`);
        });
    }

    /** 浮动小提示：白底圆角，1.6 秒后淡出 */
    private showTip(parent: Node, x: number, y: number, text: string) {
        const w = 168;
        const h = 34;
        const tip = new Node('waterTip');
        tip.layer = Layers.Enum.UI_2D;
        tip.addComponent(UITransform).setContentSize(w, h);
        parent.addChild(tip);
        tip.setPosition(x, y, 0);

        const g = tip.addComponent(Graphics);
        g.fillColor = withAlpha(Color.WHITE, 245);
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

    private onRowClick(def: WaterAreaDef) {
        if (!player.waterUnlocked(def.id)) {
            this.host.toast('境界不足，无法垂钓');
            return;
        }

        if (player.waterFishing(def.id)) {
            player.stopWater(def.id);
            const got = player.waterRound(def.id);
            this.host.toast(`收竿 · 本轮共钓获 ${got} ${def.dropName}`);
        } else {
            if (player.waterBusyByOther(def.id)) {
                this.host.toast('筑基期前只能同时垂钓一处');
                return;
            }
            if (!player.startWater(def.id)) {
                this.host.toast('灵力不足');
                return;
            }
            this.host.toast('抛竿');
        }

        this.refresh();
    }

    /** 每 0.25s 由主组件调用：文字与按钮状态 */
    refresh() {
        for (const row of this.rows) this.refreshRow(row);
        this.tick();
    }

    /** 每帧由主组件调用：结算新钓获并推进进度条 */
    tick() {
        player.settleWaters();
        for (const row of this.rows) {
            const id = row.def.id;
            row.barNode.setScale(player.waterUnlocked(id) ? player.waterItemProgress(id) : 0, 1, 1);
        }
    }

    private refreshRow(row: RowView) {
        const id = row.def.id;
        const unlocked = player.waterUnlocked(id);
        const cap = player.waterCap(id);
        const round = player.waterRound(id);
        const fishing = player.waterFishing(id);
        const roundFull = player.waterRoundFull(id);
        const busy = player.waterBusyByOther(id);
        const per = row.def.secondsPerItem;

        // 进度条内文字
        if (!unlocked) row.barText.string = '尚未解锁';
        else if (roundFull) row.barText.string = '本轮已满';
        else if (fishing) {
            const sec = Math.min(per, Math.ceil(player.waterItemSeconds(id)));
            row.barText.string = `${Math.max(1, sec)}秒 / ${per}秒`;
        } else row.barText.string = '点击右侧抛竿';

        // 本轮钓获：未解锁时不显示（进度条内已有「尚未解锁」）
        row.subText.string = unlocked ? `本轮已钓获：${round} ${row.def.dropName}　上限 ${cap}` : '';

        // 按钮：境界不足 / 抛竿 / 收竿
        let text = '';
        let fill = withAlpha(colorOf('ink'), 30);
        let textColor = withAlpha(colorOf('ink'), 110);
        if (!unlocked) {
            text = '境界不足';
        } else if (fishing) {
            text = '收竿';
            fill = colorOf('chopStop');
            textColor = Color.WHITE;
        } else if (busy) {
            text = '已有垂钓中';
        } else {
            text = '抛竿';
            fill = colorOf('chopStart');
            textColor = Color.WHITE;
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

        row.wasFishing = fishing;
    }
}
