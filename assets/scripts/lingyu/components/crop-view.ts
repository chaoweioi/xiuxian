/**
 * 灵域页：百草园作物渲染
 *
 * 只负责“田块里的作物长什么样”：阶段计算、换图、呼吸 / 跳跃 / 金圈 / 收取提示。
 * 田块布局与种收逻辑在 field-grid.ts，点击作物通过回调交回去。
 */
import {
    Node, UITransform, Sprite, Layers, Color, Graphics, UIOpacity, tween, Tween, Vec3, Label,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { player } from '../../shared/services/player-state';
import { SEEDS } from '../../shared/constants/seeds';
import { cropRipeSec, cropSproutSec } from '../../shared/constants/crops';
import { AddLabelFn, LoadPlantFrameFn } from '../types/lingyu-types';

export interface CropViewHost {
    fieldCells: Node[];
    cropNodes: (Node | null)[];
    cropStage: string[];
    cropFx: (Node | null)[];
    /** 土块底部的信息块（作物名 / 阶段 / 剩余时间） */
    cropInfo: (Node | null)[];
    cellSize: number;
    addLabel: AddLabelFn;
    loadPlantFrame: LoadPlantFrameFn;
}

/** 当前阶段：嫩芽 → 生长中 → 成熟，按种下时间现算（时长读作物配置表） */
export function stageOf(plantedAt: number, seedId: string): 'sprout' | 'growing' | 'ripe' {
    const el = (Date.now() - plantedAt) / 1000;
    if (el < cropSproutSec(seedId)) return 'sprout';
    if (el < cropRipeSec(seedId)) return 'growing';
    return 'ripe';
}

/** 重新渲染一块田的作物；阶段没变就什么都不做 */
export function syncCrop(host: CropViewHost, i: number, onHarvest: (i: number) => void) {
    const cell = host.fieldCells[i];
    if (!cell || !cell.isValid) return;

    const data = player.crops[String(i)];
    let node = host.cropNodes[i] || null;

    if (!data) {
        if (node && node.isValid) {
            Tween.stopAllByTarget(node);
            node.destroy();
        }
        clearCropFx(host, i);
        clearCropInfo(host, i);
        host.cropNodes[i] = null;
        host.cropStage[i] = '';
        return;
    }

    // 名称/阶段/倒计时每帧都要重算，放在「阶段没变就返回」之前
    updateCropInfo(host, i, data);

    const stage = stageOf(data.plantedAt, data.seed);
    if (node && node.isValid && host.cropStage[i] === stage) return;

    if (node && node.isValid) {
        Tween.stopAllByTarget(node);
        node.destroy();
    }
    clearCropFx(host, i);

    const crop = new Node('crop');
    crop.layer = Layers.Enum.UI_2D;
    crop.addComponent(UITransform).setContentSize(52, 52);
    cell.addChild(crop);
    crop.setPosition(0, -host.cellSize / 2, 0);
    host.cropNodes[i] = crop;
    host.cropStage[i] = stage;

    const sp = crop.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.trim = true;

    const seed = SEEDS.find((sd) => sd.id === data.seed);
    const art = seed ? seed.crop : '灵谷';

    if (stage === 'sprout') {
        // 嫩芽：所有作物同一张图，小尺寸 + 呼吸
        applyCropFrame(host, sp, crop, '嫩芽', 52);
        breathe(crop);
    } else if (stage === 'growing') {
        // 生长中：作物图放大到 84，保持原色，只做呼吸
        applyCropFrame(host, sp, crop, art, 84);
        breathe(crop);
    } else {
        // 成熟：放大到 124、恢复鲜亮，跳跃 + 金圈 + “收取”
        applyCropFrame(host, sp, crop, art, 124);
        sp.color = colorOf('onAccent');
        addRipeRing(host, i, cell);
        addRipeHint(host, crop);
        jump(crop, -host.cellSize / 2);
    }

    crop.on(Node.EventType.TOUCH_END, () => onHarvest(i));
}

/** 加载作物图并按比例塞进 size×size */
function applyCropFrame(host: CropViewHost, sp: Sprite, node: Node, art: string, size: number) {
    host.loadPlantFrame(art, (frame) => {
        if (!frame || !sp.isValid || !node.isValid) return;
        sp.spriteFrame = frame;
        const r = frame.rect;
        if (r.width <= 0 || r.height <= 0) return;
        const k = Math.min(size / r.width, size / r.height);
        node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
    });
}

/** 微弱的呼吸缩放 */
function breathe(n: Node) {
    n.setScale(1, 1, 1);
    tween(n)
        .to(0.9, { scale: new Vec3(1.06, 1.06, 1) }, { easing: 'sineInOut' })
        .to(0.9, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
        .union()
        .repeatForever()
        .start();
}

/** 成熟：上下跳 */
function jump(n: Node, baseY: number) {
    n.setPosition(0, baseY, 0);
    tween(n)
        .to(0.28, { position: new Vec3(0, baseY + 10, 0) }, { easing: 'quadOut' })
        .to(0.32, { position: new Vec3(0, baseY, 0) }, { easing: 'quadIn' })
        .delay(0.4)
        .union()
        .repeatForever()
        .start();
}

/** 成熟：脚下金色光圈，独立节点垫在土块与作物之间（呼吸透明度） */
function addRipeRing(host: CropViewHost, i: number, cell: Node) {
    const ring = new Node('ripeRing');
    ring.layer = Layers.Enum.UI_2D;
    ring.addComponent(UITransform).setContentSize(150, 150);
    cell.addChild(ring);
    ring.setSiblingIndex(1);            // bg(0) → 光圈(1) → action(2) → 作物(3)
    ring.setPosition(0, -host.cellSize / 2, 0);

    const g = ring.addComponent(Graphics);
    for (const r of [{ r: 54, a: 130, w: 4 }, { r: 64, a: 55, w: 6 }]) {
        g.lineWidth = r.w;
        g.strokeColor = withAlpha(colorOf('breakGold'), r.a);
        g.circle(0, 0, r.r);
        g.stroke();
    }
    const op = ring.addComponent(UIOpacity);
    op.opacity = 220;
    tween(op)
        .to(0.8, { opacity: 110 }, { easing: 'sineInOut' })
        .to(0.8, { opacity: 220 }, { easing: 'sineInOut' })
        .union()
        .repeatForever()
        .start();

    host.cropFx[i] = ring;
}

function clearCropFx(host: CropViewHost, i: number) {
    const fx = host.cropFx[i];
    if (fx && fx.isValid) fx.destroy();
    host.cropFx[i] = null;
}

/** 土块底部的信息块：作物名 + 当前阶段 + 距成熟的分钟数 */
function updateCropInfo(host: CropViewHost, i: number, data: { seed: string; plantedAt: number }) {
    const cell = host.fieldCells[i];
    if (!cell || !cell.isValid) return;

    let info = host.cropInfo[i];
    if (!info || !info.isValid) {
        info = new Node('cropInfo');
        info.layer = Layers.Enum.UI_2D;
        info.addComponent(UITransform).setContentSize(host.cellSize, 44);
        cell.addChild(info);
        // 贴住土块底部内侧：名称在上，阶段/倒计时在下
        info.setPosition(0, -host.cellSize + 40, 0);

        info.addComponent(Graphics);
        host.addLabel(info, '', 12, colorOf('ink'), 0, 10, 0.5, 0.5, true);
        host.addLabel(info, '', 11, withAlpha(colorOf('ink'), 200), 0, -9, 0.5, 0.5);

        host.cropInfo[i] = info;
    }

    const labels = info.getComponentsInChildren(Label);
    if (labels.length < 2) return;

    const seed = SEEDS.find((sd) => sd.id === data.seed);
    const cropName = seed ? seed.name.replace('种子', '') : '作物';

    const el = (Date.now() - data.plantedAt) / 1000;
    let stageText = '';
    let leftSec = 0;
    if (el < cropSproutSec(data.seed)) {
        stageText = '嫩芽期';
        leftSec = cropRipeSec(data.seed) - el;
    } else if (el < cropRipeSec(data.seed)) {
        stageText = '生长期';
        leftSec = cropRipeSec(data.seed) - el;
    } else {
        stageText = '已成熟';
    }

    // 只精确到分钟；不到一分钟就说「不足 1 分钟」，别显示成 0 或虚高的 1
    const leftText = stageText === '已成熟'
        ? '可收取'
        : (leftSec <= 60 ? '距离成熟不足 1 分钟' : `距离成熟 ${Math.ceil(leftSec / 60)} 分钟`);

    const nameStr = cropName;
    const lineStr = `${stageText} · ${leftText}`;
    // 文字没变就不重排、不重画底板（倒计时一分钟才变一次）
    if (labels[0].string === nameStr && labels[1].string === lineStr) return;

    labels[0].string = nameStr;
    labels[1].string = lineStr;
    paintInfoBox(host, info, labels);
}

/** 圆角底板按两行文字的实际宽度来，左右各留 12px */
function paintInfoBox(host: CropViewHost, info: Node, labels: Label[]) {
    for (const l of labels) l.updateRenderData(true);
    const ut0 = labels[0].node.getComponent(UITransform);
    const ut1 = labels[1].node.getComponent(UITransform);
    const textW = Math.max(ut0 ? ut0.width : 0, ut1 ? ut1.width : 0);
    const boxW = Math.min(host.cellSize - 20, Math.max(76, Math.ceil(textW) + 24));
    const boxH = 46;

    const g = info.getComponent(Graphics);
    if (!g) return;
    g.clear();
    g.fillColor = withAlpha(colorOf('cardBg'), 205);
    g.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 12);
    g.fill();
    g.lineWidth = 1.2;
    g.strokeColor = withAlpha(colorOf('ink'), 26);
    g.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 12);
    g.stroke();
}

function clearCropInfo(host: CropViewHost, i: number) {
    const info = host.cropInfo[i];
    if (info && info.isValid) info.destroy();
    host.cropInfo[i] = null;
}

/** 成熟：头顶「收取」提示 */
function addRipeHint(host: CropViewHost, crop: Node) {
    const tip = host.addLabel(crop, '收取', 13, colorOf('breakGold'), 0, 64, 0.5, 0.5, true);
    tip.enableOutline = true;
    tip.outlineColor = withAlpha(colorOf('ink'), 160);
    tip.outlineWidth = 2;
}

/** 每 0.25s 扫一遍，让作物到点自动换阶段 */
export function refreshCrops(host: CropViewHost, onHarvest: (i: number) => void) {
    for (let i = 0; i < host.fieldCells.length; i++) {
        if (player.crops[String(i)]) syncCrop(host, i, onHarvest);
    }
}
