/**
 * 灵域页：百草园作物渲染
 *
 * 只负责“田块里的作物长什么样”：阶段计算、换图、呼吸 / 跳跃 / 金圈 / 收取提示。
 * 田块布局与种收逻辑在 field-grid.ts，点击作物通过回调交回去。
 */
import {
    Node, UITransform, Sprite, Layers, Color, Graphics, UIOpacity, tween, Tween, Vec3,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { GAME_CONFIG } from '../../shared/constants/game-config';
import { player } from '../../shared/services/player-state';
import { SEEDS } from '../../shared/constants/seeds';
import { AddLabelFn, LoadPlantFrameFn } from '../types/lingyu-types';

export interface CropViewHost {
    fieldCells: Node[];
    cropNodes: (Node | null)[];
    cropStage: string[];
    cropFx: (Node | null)[];
    cellSize: number;
    addLabel: AddLabelFn;
    loadPlantFrame: LoadPlantFrameFn;
}

/** 当前阶段：嫩芽 → 生长中 → 成熟，按种下时间现算 */
export function stageOf(plantedAt: number): 'sprout' | 'growing' | 'ripe' {
    const el = (Date.now() - plantedAt) / 1000;
    if (el < GAME_CONFIG.cropSproutSec) return 'sprout';
    if (el < GAME_CONFIG.cropSproutSec + GAME_CONFIG.cropGrowSec) return 'growing';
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
        host.cropNodes[i] = null;
        host.cropStage[i] = '';
        return;
    }

    const stage = stageOf(data.plantedAt);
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
    const art = seed ? seed.crop : '灵麦';

    if (stage === 'sprout') {
        // 嫩芽：所有作物同一张图，小尺寸 + 呼吸
        applyCropFrame(host, sp, crop, '嫩芽', 52);
        breathe(crop);
    } else if (stage === 'growing') {
        // 生长中：换成作物图，但压成偏灰暗的绿 + 略透明，继续呼吸
        applyCropFrame(host, sp, crop, art, 84);
        sp.color = new Color(150, 172, 140, 255);
        crop.addComponent(UIOpacity).opacity = 210;
        breathe(crop);
    } else {
        // 成熟：放大到 124、恢复鲜亮，跳跃 + 金圈 + “收取”
        applyCropFrame(host, sp, crop, art, 124);
        sp.color = Color.WHITE;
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
