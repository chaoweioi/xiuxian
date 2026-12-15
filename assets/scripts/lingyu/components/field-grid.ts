/**
 * 灵域页：百草园田块
 *
 * 负责土块网格的布局 / 状态、种子背包入口、播种与收获；作物的外观在 crop-view.ts，
 * 种子弹窗在 seed-bag.ts。高度变化等需要主组件配合的能力通过 FieldGridHost 显式传入。
 */
import {
    Node, UITransform, Sprite, SpriteFrame, Layers, Color, resources, AssetManager, Vec3,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { SEEDS } from '../../shared/constants/seeds';
import { player, HarvestGain } from '../../shared/services/player-state';
import {
    FieldState, AddLabelFn, ToastFn, ShowDialogFn, LoadPlantFrameFn,
} from '../types/lingyu-types';
import {
    loadSoilFrame, loadPlantFrame as loadPlantFrameFromBundle,
} from './plant-assets';
import { loadPlantFrameByName } from '../../shared/services/bundle-frames';
import { showSeedPanel } from './seed-bag';
import { refreshCrops as refreshCropViews, syncCrop as syncCropView, stageOf } from './crop-view';

export interface FieldGridHost {
    page: Node;
    viewW: number;
    addLabel: AddLabelFn;
    toast: ToastFn;
    showDialog: ShowDialogFn;
    /** 行数变化后由主组件同步面板 / 内容区高度 */
    onGridHeight: (h: number) => void;
    /** 收获入账后的飞入动画（单株和一键收获共用），每株带上自己的作物图 */
    flyGrain: (items: HarvestFly[], gains: HarvestGain[], prefix?: string) => void;
}

/** 一株要飞向顶栏的作物 */
export interface HarvestFly {
    pos: Vec3;
    /** bundles/plants 下的作物图名 */
    art: string;
}

export class FieldGrid {
    readonly page: Node;
    readonly addLabel: AddLabelFn;
    readonly loadPlantFrame: LoadPlantFrameFn =
        (art, cb) => loadPlantFrameFromBundle(this, art, cb);

    fieldSprites: Sprite[] = [];
    fieldActions: Node[] = [];
    fieldRoot: Node | null = null;
    /** 每个田格的节点 / 作物节点 / 上次渲染的阶段 / 格子边长 */
    fieldCells: Node[] = [];
    cropNodes: (Node | null)[] = [];
    cropStage: string[] = [];
    /** 成熟光圈等特效节点（独立于作物，避免盖在作物上面） */
    cropFx: (Node | null)[] = [];
    /** 土块底部的作物信息块 */
    cropInfo: (Node | null)[] = [];
    cellSize = 0;

    /** bundles 缓存 + 作物图缓存 */
    bundle: AssetManager.Bundle | null = null;
    plantFrames: Record<string, SpriteFrame> = {};
    /** 上次渲染时的大境界序号：突破了大境界就重建（解锁门槛文案要跟着变） */
    private lastTier = -1;

    constructor(private host: FieldGridHost) {
        this.page = host.page;
        this.addLabel = host.addLabel;
    }

    /** 田地状态存在 GameState 里（player.fields），末尾始终跟一块未解锁 */
    private get fieldStates(): string[] {
        return player.fields;
    }

    /** 百草园：两列网格，数量随解锁增长；背景用 bundles/plants 下的土块 */
    build(panel: Node): number {
        const root = new Node('fieldGrid');
        root.layer = Layers.Enum.UI_2D;
        const rt = root.addComponent(UITransform);
        rt.setContentSize(this.host.viewW, 0);
        rt.setAnchorPoint(0.5, 1);
        panel.addChild(root);
        root.setPosition(0, 0, 0);
        this.fieldRoot = root;
        return this.layout();
    }

    /** 按 fieldStates 重排田块（解锁后调用），返回整块区域高度 */
    layout(): number {
        const root = this.fieldRoot;
        if (!root) return 0;

        for (const child of root.children.slice()) child.destroy();
        this.fieldSprites = [];
        this.fieldActions = [];
        this.fieldCells = [];
        this.cropNodes = [];
        this.cropStage = [];
        this.cropFx = [];
        this.cropInfo = [];

        const PAD = 30;
        const GAP = 24;      // 左右列间距
        const V_GAP = 10;   // 上下行间距（土块裁掉透明边后按真实像素算）
        const COLS = 2;
        // 田块边长 = 两列等分的 CELL_SCALE 倍；左右两列的外缘仍然贴住内容区左右边距，
        // 缩小省下来的宽度全加到中间列间距，所以列间距和上下行距不必一致
        const CELL_SCALE = 0.9;
        const cellW = ((this.host.viewW - PAD * 2 - GAP) / COLS) * CELL_SCALE;
        const cellH = cellW;   // 土块是正方形
        const colSpan = this.host.viewW - PAD * 2 - cellW;   // 两列中心点之间的距离
        this.cellSize = cellH;
        const sprites: Sprite[] = [];

        for (let i = 0; i < this.fieldStates.length; i++) {
            const r = Math.floor(i / COLS);
            const c = i % COLS;
            const cell = new Node(`field_${i}`);
            cell.layer = Layers.Enum.UI_2D;
            cell.addComponent(UITransform).setContentSize(cellW, cellH);
            cell.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
            root.addChild(cell);
            cell.setPosition((c - (COLS - 1) / 2) * colSpan,
                -(PAD + r * (cellH + V_GAP)), 0);

            const bg = new Node('soil');
            bg.layer = Layers.Enum.UI_2D;
            bg.addComponent(UITransform).setContentSize(cellW, cellH);
            cell.addChild(bg);
            bg.setPosition(0, -cellH / 2, 0);
            const sp = bg.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            // 土块 PNG 四周有约 33px 透明边，必须用裁剪后的 rect，否则视觉间距会被这圈透明撑大
            sp.trim = true;
            sprites.push(sp);

            // 操作层：空闲放“+”按钮、未解锁放锁 + 文案
            const action = new Node('action');
            action.layer = Layers.Enum.UI_2D;
            action.addComponent(UITransform).setContentSize(cellW, cellH);
            cell.addChild(action);
            action.setPosition(0, -cellH / 2, 0);
            this.fieldActions.push(action);
            this.fieldCells.push(cell);
        }
        this.fieldSprites = sprites;

        loadSoilFrame(this, (frame) => {
            if (!frame) return;
            for (const sp of sprites) {
                if (sp.isValid) sp.spriteFrame = frame;
            }
        });

        for (let i = 0; i < this.fieldStates.length; i++) {
            this.applyFieldState(i, this.fieldStates[i] as FieldState);
        }
        for (let i = 0; i < this.fieldStates.length; i++) {
            syncCropView(this, i, (idx) => this.harvestField(idx));
        }

        const rows = Math.ceil(this.fieldStates.length / COLS);
        const h = PAD * 2 + rows * cellH + Math.max(0, rows - 1) * V_GAP;
        root.getComponent(UITransform)!.setContentSize(this.host.viewW, h);
        // 记录这次渲染时的大境界，免得首帧就被 refreshCrops 判成「有变化」而重建 + 滚到底
        this.lastTier = player.realmTier();
        return h;
    }

    /** 解锁后重建田块，并把面板/内容区高度同步到新行数 */
    rebuild() {
        if (!this.fieldRoot) return;
        const h = this.layout();
        this.host.onGridHeight(h);
        this.lastTier = player.realmTier();
    }

    /** 按状态渲染一块田地 */
    applyFieldState(i: number, state: FieldState) {
        const sp = this.fieldSprites[i];
        if (!sp || !sp.isValid) return;
        this.fieldStates[i] = state;

        if (state === 'locked') {
            // 干旱/未解锁：代码把 Sprite 调灰
            sp.color = new Color(150, 150, 150, 255);
        } else if (state === 'fertile') {
            // 肥沃：Sprite.color 加金黄暖色调（施肥后出现）
            sp.color = colorOf('breakGold');
        } else {
            // 空闲：原色
            sp.color = colorOf('onAccent');
        }

        const action = this.fieldActions[i];
        if (action && action.isValid) {
            action.removeAllChildren();
            action.off(Node.EventType.TOUCH_END);
            if (state === 'normal' && !player.crops[String(i)]) this.buildPlusButton(action, i);
            else if (state === 'locked') this.buildLockHint(action, i);
        }
    }

    /** 空闲田地：正中的播种图标，点击弹出种子选择面板 */
    private buildPlusButton(action: Node, i: number) {
        const S = 84;
        const btn = new Node('seedBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(S, S);
        action.addChild(btn);
        btn.setPosition(0, 0, 0);

        const sp = btn.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        resources.load('icon/播种/spriteFrame', SpriteFrame, (err, frame) => {
            if (!err && frame && btn.isValid) {
                sp.spriteFrame = frame;
                // 按比例缩放到不超过 S×S
                const sz = frame.originalSize;
                const k = Math.min(S / sz.width, S / sz.height);
                btn.getComponent(UITransform)!.setContentSize(sz.width * k, sz.height * k);
            } else {
                console.warn('[LingyuPanel] 播种图标加载失败', err);
            }
        });

        // 不要吞掉冒泡：ScrollView 需要收到同一次触摸的 END 才能正常收尾
        btn.on(Node.EventType.TOUCH_END, () => showSeedPanel(this, i, (idx, seedId) => this.plantSeed(idx, seedId)));
    }

    /** 未解锁田地：锁图标 + 解锁文案 */
    private buildLockHint(action: Node, i: number) {
        const icon = new Node('lock');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(64, 64);
        action.addChild(icon);
        icon.setPosition(0, 20, 0);
        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        resources.load('icon/锁/spriteFrame', SpriteFrame, (err, frame) => {
            if (!err && frame && icon.isValid) sp.spriteFrame = frame;
            else console.warn('[LingyuPanel] 锁图标加载失败', err);
        });

        // 解锁消耗：青木图标 + 亮白数字（压在土块上也看得清，加一层暗描边）
        // 被大境界卡住时，这块改显示「需突破至 X」，不给可点的价格
        if (player.canUnlockField()) {
            const costRow = new Node('cost');
            costRow.layer = Layers.Enum.UI_2D;
            costRow.addComponent(UITransform).setContentSize(180, 34);
            action.addChild(costRow);
            costRow.setPosition(0, -38, 0);

            const woodIcon = new Node('woodIcon');
            woodIcon.layer = Layers.Enum.UI_2D;
            woodIcon.addComponent(UITransform).setContentSize(30, 30);
            costRow.addChild(woodIcon);
            woodIcon.setPosition(-26, 0, 0);
            const wis = woodIcon.addComponent(Sprite);
            wis.sizeMode = Sprite.SizeMode.CUSTOM;
            // 青木的图在 bundles/plants 里，四周透明边一并裁掉
            wis.trim = true;
            loadPlantFrameByName('青木', (frame) => {
                if (frame && woodIcon.isValid) wis.spriteFrame = frame;
            });

            const costNum = this.addLabel(costRow, `${player.unlockFieldCost()}`, 17, colorOf('onAccent'), 2, 0, 0, 0.5, true);
            costNum.enableOutline = true;
            costNum.outlineColor = withAlpha(colorOf('ink'), 170);
            costNum.outlineWidth = 2;
        } else {
            const req = this.addLabel(action, player.fieldUnlockRequirement(), 13,
                colorOf('onAccent'), 0, -38, 0.5, 0.5, true);
            req.enableOutline = true;
            req.outlineColor = withAlpha(colorOf('ink'), 180);
            req.outlineWidth = 2;
        }

        action.on(Node.EventType.TOUCH_END, () => this.showUnlockConfirm(i));
    }

    /** 解锁确认弹窗 */
    private showUnlockConfirm(index: number) {
        if (!player.canUnlockField()) {
            this.host.toast(player.fieldUnlockRequirement());
            return;
        }
        this.host.showDialog('解锁土地', [`消耗 ${player.unlockFieldCost()} 木材解锁这块土地？`], [
            { text: '取消', primary: false, cb: () => {} },
            {
                text: '确认解锁', primary: true, cb: () => {
                    const cost = player.unlockFieldCost();
                    if (!player.consumeWood(cost)) {
                        this.host.toast('木材不足');
                        return;
                    }
                    // 这块变已解锁，末尾再追加一块新的未解锁土地，一起写进存档
                    this.fieldStates[index] = 'normal';
                    this.fieldStates.push('locked');
                    player.save();
                    this.rebuild();
                    this.host.toast('解锁成功');
                },
            },
        ]);
    }

    /** 每 0.25s 扫一遍：作物换阶段；顺带盯一眼大境界，突破后重建田块（解锁门槛文案要更新） */
    refreshCrops() {
        if (player.realmTier() !== this.lastTier) {
            this.rebuild();
        }
        refreshCropViews(this, (i) => this.harvestField(i));
    }

    /** 种子面板里的 toast（沿用主组件的轻提示） */
    toast(text: string) {
        this.host.toast(text);
    }

    /** 种下：扣种子、写存档、刷新这一格 */
    plantSeed(i: number, seedId: string) {
        const res = player.plantCrop(i, seedId);
        if (res === 'locked') {
            this.host.toast('种子未解锁');
            return;
        }
        if (res === 'no-seed') {
            this.host.toast('种子不足');
            return;
        }
        if (res === 'no-stamina') {
            this.host.toast('灵力不足');
            return;
        }
        this.refreshField(i);
        this.host.toast('已种下');
    }

    /** 收成熟作物 → 按作物配置产出进包，并让这一株飞向左下角背包 */
    harvestField(i: number) {
        const data = player.crops[String(i)];
        if (!data) return;
        if (stageOf(data.plantedAt, data.seed) !== 'ripe') {
            this.host.toast('还没成熟');
            return;
        }

        // 刷新会销毁作物节点，先把飞入起点换算到页面坐标系
        const from = this.harvestOrigin(i);
        const art = this.artOf(data.seed);

        const res = player.harvestCrop(i);
        this.refreshField(i);
        if (!res) return;

        this.host.flyGrain(from ? [{ pos: from, art }] : [], res.gains, '收获');
    }

    /** 某种子对应的作物图（bundles/plants 下的名字） */
    private artOf(seedId: string): string {
        const seed = SEEDS.find((s) => s.id === seedId);
        return seed ? seed.crop : '灵谷';
    }

    /** 该格作物在页面节点坐标系里的位置；作物节点没了就退回土块中心 */
    private harvestOrigin(i: number): Vec3 | null {
        const pageUT = this.host.page.getComponent(UITransform);
        if (!pageUT) return null;
        const crop = this.cropNodes[i];
        const node = crop && crop.isValid ? crop : this.fieldCells[i];
        if (!node || !node.isValid) return null;
        return pageUT.convertToNodeSpaceAR(node.getWorldPosition());
    }

    /** 是否至少有一株成熟可收（一键收获按钮的亮暗跟它走） */
    hasRipe(): boolean {
        for (const key of Object.keys(player.crops)) {
            const c = player.crops[key];
            if (c && stageOf(c.plantedAt, c.seed) === 'ripe') return true;
        }
        return false;
    }

    /** 一键收走所有成熟作物；没有成熟作物返回 null */
    harvestAll(): { items: HarvestFly[]; gains: HarvestGain[] } | null {
        const pageUT = this.host.page.getComponent(UITransform);
        const items: HarvestFly[] = [];
        const all: HarvestGain[] = [];
        let count = 0;

        for (let i = 0; i < this.fieldCells.length; i += 1) {
            const data = player.crops[String(i)];
            if (!data || stageOf(data.plantedAt, data.seed) !== 'ripe') continue;

            const crop = this.cropNodes[i];
            if (crop && crop.isValid && pageUT) {
                items.push({
                    pos: pageUT.convertToNodeSpaceAR(crop.getWorldPosition()),
                    art: this.artOf(data.seed),
                });
            }
            const res = player.harvestCrop(i);
            this.refreshField(i);
            if (res) all.push(...res.gains);
            count += 1;
        }

        if (count === 0) return null;
        player.save();
        // 同种物品合成一行提示（几株同作物就是 灵谷×6 这种）
        return { items, gains: player.mergeGains(all) };
    }

    /** 只刷新一格：状态 + 作物 */
    private refreshField(i: number) {
        this.applyFieldState(i, this.fieldStates[i] as FieldState);
        syncCropView(this, i, (idx) => this.harvestField(idx));
    }
}
