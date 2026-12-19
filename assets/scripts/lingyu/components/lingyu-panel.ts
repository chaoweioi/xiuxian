import {
    _decorator, Component, Node, UITransform, Label, Graphics, Layers,
    view, Color, EventTouch, Mask, UIOpacity, tween, ScrollView, Sprite, SpriteFrame, Vec3,
} from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { fs } from '../../shared/constants/game-config';
import {
    TABS, VIEW_INSET, TAB_H, STAM_H, STAM_GAP, BAG_BTN_W,
    DANFANG_BG_ZOOM, DANFANG_FURNACE_X, DANFANG_FURNACE_BOTTOM, DANFANG_FURNACE_SIZE,
} from '../constants/lingyu-layout';
import { DialogButton, AddLabelFn } from '../types/lingyu-types';
import { buildTabs as buildTabBar, applyTabState, buildPlaceholder } from './tab-bar';
import { FieldGrid, HarvestFly } from './field-grid';
import { ForestList } from './forest-list';
import { WaterList } from './water-list';
import { showPondDialog } from './pond-dialog';
import { preloadPondRipple } from './ripple-fx';
import { TopHud } from '../../shared/components/top-hud';
import { StaminaBar } from './stamina-bar';
import { showBagPanel } from './bag-panel';
import { DanfangList } from './danfang-list';
import { MineList } from './mine-list';
import { BeastList } from './beast-list';
import { attachOverlay } from './overlay';
import { BagCategory, itemById } from '../../shared/constants/items';
import { player, HarvestGain } from '../../shared/services/player-state';
import { loadBundleFrame, loadPlantFrameByName } from '../../shared/services/bundle-frames';

const { ccclass } = _decorator;

/** 灵力条上方的按钮行：中离线开关 / 右一键收获（背包与灵力条同一行，见 BAG_BTN_W） */
const HARVEST_ALL_W = 190;
const AUTO_HARVEST_W = 200;
const HARVEST_BTN_H = 56;
const HARVEST_BTN_GAP = 14;
/** 按钮中心相对灵力条中心的纵向偏移 */
const HARVEST_BTN_OFFSET_Y = 40;
/** 灵力条中心 x：左侧让出 背包 + 间距 */
const STAM_X = (BAG_BTN_W + STAM_GAP) / 2;

/** 每个 Tab 打开背包时默认落在哪个分类 */
const BAG_CATEGORY_OF_TAB: Record<string, BagCategory> = {
    百草园: '灵药',
    青木林: '灵木',
    碧水潭: '水产',
    丹房: '丹药',
    灵脉矿洞: '灵矿',
    万兽栏: '灵兽材料',
};

/**
 * 灵域页：顶部沿用共用 TopHud；六个 Tab 切换内容；
 * 内容区垂直滚动；灵力条悬浮在内容与底部栏之间，始终可见。
 */
@ccclass('LingyuPanel')
export class LingyuPanel extends Component {
    private viewW = 0;
    private viewH = 0;
    private baseTopY = 0;
    private tabY = 0;
    private stamY = 0;
    private viewTop = 0;
    private viewBottom = 0;
    private content: Node | null = null;
    private contentH = 0;
    /** 丹房整层：不在外层 ScrollView 里，切 Tab 时靠 active 显隐 */
    private danfangLayer: Node | null = null;
    /** 炼丹炉节点：材料飞进它、丹药从它飞出 */
    private danfangFurnace: Node | null = null;
    /** 丹方列表实例：切到丹房 / 停留时要刷新材料红字与境界门禁 */
    private danfangList: DanfangList | null = null;

    private tabIndex = 0;
    private tabLabels: Label[] = [];
    private tabBars: Node[] = [];

    private panels: Node[] = [];
    private panelHeights: number[] = [];

    private scrollView: ScrollView | null = null;

    private refreshTimer = 0;

    private stamina!: StaminaBar;
    private grid!: FieldGrid;
    private forest!: ForestList;
    private water!: WaterList;
    private mine!: MineList;
    private beast!: BeastList;

    /** 一键收获按钮的绘制对象：随「有没有成熟作物」切换金 / 灰 */
    private harvestAllG: Graphics | null = null;
    private harvestAllLabel: Label | null = null;
    private harvestAllReady = false;
    /** 一键收获按钮节点（只有百草园显示） */
    private harvestAllBtn: Node | null = null;
    /** 碧水潭右下角的快捷抛竿/收竿（与一键收获同款样式，只在碧水潭显示） */
    private waterCastBtn: Node | null = null;
    /** 抛竿弹窗（开着时防止重复打开） */
    private pondDialog: Node | null = null;
    private waterCastG: Graphics | null = null;
    private waterCastLabel: Label | null = null;
    /** 离线自动收获开关（筑基期后才显示） */
    private autoHarvestBtn: Node | null = null;
    /** 左下角的背包入口：收获的作物统一飞向它 */
    private bagBtn: Node | null = null;
    /** 背包打开时把数量同步到界面；关闭后调用会被内部忽略 */
    private bagRefresh: (() => void) | null = null;
    /** player.onStaminaChange 的取消函数 */
    private offStamina: (() => void) | null = null;

    /** 传给子视图的 addLabel：保持 this 绑定 */
    private readonly addLabelFn: AddLabelFn = (parent, text, size, color, x, y, ax, ay, bold) =>
        this.addLabel(parent, text, size, color, x, y, ax, ay, bold);

    onLoad() {
        this.build();
        this.stamina.refresh();
        // 灵力一扣（种植/砍伐/垂钓/炼丹）立刻刷新左下角灵力条，不等 0.25 秒轮询
        this.offStamina = player.onStaminaChange(() => this.stamina.refresh());
    }

    onDestroy() {
        if (this.offStamina) this.offStamina();
    }

    onEnable() {
        this.refreshHarvestAllState();
        this.refreshAutoHarvestVisibility();
    }

    update(dt: number) {
        // 青木林进度条要逐帧匀速推进，不能等 0.25 秒一跳
        if (this.tabIndex === 1) this.forest.tick();
        if (this.tabIndex === 2) this.water.tick();
        // 丹房炼制进度条同理，要逐帧走
        if (this.tabIndex === 3 && this.danfangList) this.danfangList.tick();

        this.refreshTimer += dt;
        if (this.refreshTimer >= 0.25) {
            this.refreshTimer = 0;
            this.stamina.refresh();
            this.grid.refreshCrops();
            this.forest.refresh();
            this.water.refresh();
            if (this.bagRefresh) this.bagRefresh();
            // 丹房开着时材料数量会随挂机/收获变，红字要跟着走
            if (this.tabIndex === 3 && this.danfangList) this.danfangList.refresh();
            // 灵脉矿洞：境界突破 / 灵石变化后刷新卡片
            if (this.tabIndex === 4) this.mine.refresh();
            // 万兽栏：境界解锁 / 喂食 / 出战状态变化后刷新
            if (this.tabIndex === 5) this.beast.refresh();
            this.refreshHarvestAllState();
            this.refreshAutoHarvestVisibility();
        }
    }

    private build() {
        const vis = view.getVisibleSize();
        const H = vis.height;
        this.viewW = vis.width - VIEW_INSET * 2;

        // FIXED_WIDTH 下可见高度可能大于 1280，跟着顶栏/底栏算才不会飘
        this.tabY = H / 2 - 264;                 // 境界条下方约 24px
        this.viewTop = this.tabY - TAB_H / 2 - 16;
        this.stamY = -H / 2 + 188;               // 底部栏上方约 12px
        this.viewBottom = this.stamY + STAM_H / 2 + 12;
        this.viewH = this.viewTop - this.viewBottom;
        this.baseTopY = this.viewH / 2;

        this.grid = new FieldGrid({
            page: this.node,
            viewW: this.viewW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
            showDialog: (title, lines, buttons) => this.showDialog(title, lines, buttons),
            onGridHeight: (h) => this.onGridHeight(h),
            flyGrain: (items, gains, prefix) => this.flyGrain(items, gains, prefix),
        });

        this.forest = new ForestList({
            viewW: this.viewW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
        });
        this.water = new WaterList({
            viewW: this.viewW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
        });
        this.mine = new MineList({
            viewW: this.viewW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
        });
        this.beast = new BeastList({
            page: this.node,
            viewW: this.viewW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
            onHeight: (h) => this.onBeastHeight(h),
        });
        this.buildTabs();
        this.buildScrollView();
        this.buildDanfangLayer();
        this.buildStaminaBar();
        this.buildHarvestAll();
        this.buildWaterCast();
        this.buildAutoHarvestToggle();
        this.buildBagButton();
    }

    /** 背包默认落在哪一页：跟当前 Tab 的产地对应 */
    private bagCategoryOfCurrentTab(): BagCategory {
        return BAG_CATEGORY_OF_TAB[TABS[this.tabIndex]] || '灵药';
    }

    /** 灵力条同一行最左侧：打开背包（和灵力条等高居中对齐） */
    private buildBagButton() {
        const bw = BAG_BTN_W;
        const bh = HARVEST_BTN_H;
        const btn = new Node('bagBtn');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(bw, bh);
        this.node.addChild(btn);
        btn.setPosition(-this.viewW / 2 + bw / 2, this.stamY, 0);

        // 常驻入口用白底描边，不跟金 / 灰的行动按钮抢注意力
        const g = btn.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 240);
        g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = colorOf('ink', 70);
        g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
        g.stroke();

        this.addLabelFn(btn, '背包', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        this.bagBtn = btn;

        btn.on(Node.EventType.TOUCH_END, () => {
            this.bagRefresh = showBagPanel({
                page: this.node,
                addLabel: this.addLabelFn,
                loadPlantFrame: this.grid.loadPlantFrame,
                toast: (text) => this.toast(text),
            }, this.bagCategoryOfCurrentTab()).refresh;
        });
    }

    /** 灵力条上方的「一键收获」：有成熟作物才是金色，否则和离线开关的关闭态一样 */
    private buildHarvestAll() {
        const bw = HARVEST_ALL_W;
        const bh = HARVEST_BTN_H;
        const btn = new Node('harvestAll');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(bw, bh);
        this.node.addChild(btn);
        // 灵力条上边、靠右，少挡田块
        btn.setPosition(this.viewW / 2 - bw / 2, this.stamY + STAM_H / 2 + HARVEST_BTN_OFFSET_Y, 0);

        const g = btn.addComponent(Graphics);
        const label = this.addLabelFn(btn, '一键收获', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        this.harvestAllG = g;
        this.harvestAllLabel = label;
        this.harvestAllBtn = btn;
        this.harvestAllReady = this.grid.hasRipe();
        this.paintPill(g, label, bw, bh, this.harvestAllReady);

        btn.on(Node.EventType.TOUCH_END, () => {
            const res = this.grid.harvestAll();
            if (!res) {
                this.toast('还没有成熟的作物');
                return;
            }
            this.flyGrain(res.items, res.gains);
        });
    }

    /** 一键收获的亮 / 暗只跟「有没有成熟作物」走，状态没变就不重画 */
    private refreshHarvestAllState() {
        const ready = this.grid.hasRipe();
        if (ready === this.harvestAllReady) return;
        this.harvestAllReady = ready;
        if (this.harvestAllG && this.harvestAllLabel) {
            this.paintPill(this.harvestAllG, this.harvestAllLabel,
                HARVEST_ALL_W, HARVEST_BTN_H, ready);
        }
    }

    /** 胶囊按钮的两种状态：可用（金）/ 不可用（灰），两颗按钮共用同一套配色 */
    private paintPill(g: Graphics, label: Label, w: number, h: number, on: boolean) {
        g.clear();
        g.fillColor = on ? withAlpha(colorOf('breakGold'), 245) : withAlpha(colorOf('ink'), 52);
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeColor = on ? withAlpha(colorOf('ink'), 40) : withAlpha(colorOf('ink'), 96);
        g.roundRect(-w / 2, -h / 2, w, h, h / 2);
        g.stroke();
        label.color = on ? colorOf('ink') : withAlpha(colorOf('ink'), 185);
    }

    // ---------------------------------------------------------------- 碧水潭快捷按钮

    /** 碧水潭右下角：与「一键收获」同款同位的「抛竿」按钮（行为待定，先只摆着） */
    private buildWaterCast() {
        const bw = HARVEST_ALL_W;
        const bh = HARVEST_BTN_H;
        const btn = new Node('waterCast');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(bw, bh);
        this.node.addChild(btn);
        btn.setPosition(this.viewW / 2 - bw / 2, this.stamY + STAM_H / 2 + HARVEST_BTN_OFFSET_Y, 0);

        const g = btn.addComponent(Graphics);
        const label = this.addLabelFn(btn, '挥竿一试', 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        this.waterCastG = g;
        this.waterCastLabel = label;
        this.waterCastBtn = btn;
        this.paintPill(g, label, bw, bh, true);
        btn.active = this.tabIndex === 2;

        btn.on(Node.EventType.TOUCH_END, () => this.openPondDialog());
    }

    /** 抛竿弹窗：水潭背景 + 收杆关闭；开着的时候不重复弹 */
    private openPondDialog() {
        if (this.pondDialog && this.pondDialog.isValid) return;
        this.pondDialog = showPondDialog(
            {
                page: this.node,
                viewW: this.viewW,
                addLabel: this.addLabelFn,
                // 钓到的鱼要飞向左下角背包，落点交给弹窗换算
                bagWorldPos: () => (this.bagBtn && this.bagBtn.isValid ? this.bagBtn.worldPosition.clone() : null),
            },
            () => { this.pondDialog = null; },
        );
    }

    /** 「一键收获」左边的「离线·自动收获」开关：开启后离线期间成熟的作物进游戏时直接入账 */
    private buildAutoHarvestToggle() {
        const bw = AUTO_HARVEST_W;
        const bh = HARVEST_BTN_H;
        const btn = new Node('autoHarvestToggle');
        btn.layer = Layers.Enum.UI_2D;
        btn.addComponent(UITransform).setContentSize(bw, bh);
        this.node.addChild(btn);
        btn.setPosition(
            this.viewW / 2 - HARVEST_ALL_W - HARVEST_BTN_GAP - bw / 2,
            this.stamY + STAM_H / 2 + HARVEST_BTN_OFFSET_Y, 0,
        );

        const g = btn.addComponent(Graphics);
        const label = this.addLabelFn(btn, '离线·自动收获', 15, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        const paint = () => this.paintPill(g, label, bw, bh, player.offlineAutoHarvest);
        paint();

        this.autoHarvestBtn = btn;
        btn.active = this.tabIndex === 0 && player.autoHarvestUnlocked;

        btn.on(Node.EventType.TOUCH_END, () => {
            player.setOfflineAutoHarvest(!player.offlineAutoHarvest);
            paint();
            // this.toast(player.offlineAutoHarvest ? '已开启：离线时成熟作物自动收取' : '已开启：离线时成熟作物自动收取');
        });
    }

    /** 离线自动收获只属于百草园：别的 Tab 不显示，境界没到筑基期也不显示 */
    private refreshAutoHarvestVisibility() {
        const btn = this.autoHarvestBtn;
        if (!btn || !btn.isValid) return;
        const show = this.tabIndex === 0 && player.autoHarvestUnlocked;
        if (btn.active !== show) btn.active = show;
    }

    /** 收获提示文案：「灵谷×6、露水薄荷×2」 */
    private gainText(gains: HarvestGain[]): string {
        const parts = gains.filter((g) => g.count > 0).map((g) => `${g.name}×${g.count}`);
        return parts.length > 0 ? '+' + parts.join('、') : '';
    }

    /** 收获的作物飞向左下角背包：单株和一键共用，每株用自己那张图 */
    private flyGrain(items: HarvestFly[], gains: HarvestGain[], prefix = '一键收获') {
        // 落点就是背包按钮的位置（同属页面节点，坐标可直接用）
        let target = new Vec3(-this.viewW / 2 + BAG_BTN_W / 2, this.stamY, 0);
        if (this.bagBtn && this.bagBtn.isValid) target = this.bagBtn.position.clone();

        items.forEach((item, i) => {
            this.scheduleOnce(() => {
                const n = new Node('flyGrain');
                n.layer = Layers.Enum.UI_2D;
                n.addComponent(UITransform).setContentSize(48, 48);
                this.node.addChild(n);
                n.setPosition(item.pos);

                const sp = n.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = true;
                const applyFrame = (frame: SpriteFrame | null) => {
                    if (!frame || !n.isValid) return;
                    sp.spriteFrame = frame;
                    const r = frame.rect;
                    if (r.width <= 0 || r.height <= 0) return;
                    const k = Math.min(48 / r.width, 48 / r.height);
                    n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                };
                this.grid.loadPlantFrame(item.art, applyFrame);

                // 前段边飞边缓慢放大，后段收进背包时缩小
                const start = item.pos.clone();
                const mid = new Vec3((start.x + target.x) / 2, (start.y + target.y) / 2, 0);
                tween(n)
                    .to(0.28, { position: mid, scale: new Vec3(1.35, 1.35, 1) }, { easing: 'sineOut' })
                    .to(0.27, { position: target, scale: new Vec3(0.5, 0.5, 1) }, { easing: 'quadIn' })
                    .call(() => { if (n.isValid) n.destroy(); })
                    .start();
            }, i * 0.05);
        });

        if (prefix === '收获') {
            const parts = gains.filter((g) => g.count > 0).map((g) => `${g.name}×${g.count}`);
            if (parts.length > 0) this.toast(`获得${parts.join('、')}`);
        } else {
            this.toast(`${prefix} · ${this.gainText(gains)}`);
        }

        // 收进背包的同时把顶栏数字刷一遍，不等 0.25 秒的定时刷新
        const hud = this.findTopHud();
        if (hud) hud.refreshNow();
    }

    /** 炉心在页面坐标系里的位置（炉子锚点在底边，往上抬到炉身中部）；炉子还没建好就退回页面中心 */
    private furnacePos(): Vec3 {
        const ut = this.node.getComponent(UITransform);
        if (this.danfangFurnace && this.danfangFurnace.isValid && ut) {
            const p = ut.convertToNodeSpaceAR(this.danfangFurnace.getWorldPosition());
            const fut = this.danfangFurnace.getComponent(UITransform);
            const h = fut ? fut.height : DANFANG_FURNACE_SIZE;
            // 0.5 是锚点高 0，所以往上抬半个身位还要多一点，落在炉膛位置
            return new Vec3(p.x, p.y + h * 0.45, 0);
        }
        return new Vec3(0, 0, 0);
    }

    /** 物品 id → 它的图：先用 bundles/icons 的丹药图，再用 bundles/plants 的作物图 */
    private loadItemArt(id: string, cb: (frame: SpriteFrame | null) => void) {
        // 灵谷在物品表里是 linggu，但扣料/库存用的是 grain
        const it = itemById(id) || (id === 'grain' ? itemById('linggu') : null);
        if (it && it.bundleIcon) {
            loadBundleFrame(`icons/${it.bundleIcon}`, cb);
            return;
        }
        if (it && it.plant) {
            loadPlantFrameByName(it.plant, cb);
            return;
        }
        cb(null);
    }

    /** 左下角背包按钮在页面坐标系里的位置（没有按钮时按常量退回） */
    private bagButtonPos(): Vec3 {
        if (this.bagBtn && this.bagBtn.isValid) return this.bagBtn.position.clone();
        return new Vec3(-this.viewW / 2 + BAG_BTN_W / 2, this.stamY, 0);
    }

    /**
     * 材料飞行演出：
     *   back = false（开炉）：从背包飞进炉心，到炉心后缩小淡出，像被炉火吞掉；
     *   back = true（停止退还）：从炉心飞回背包，落袋时缩小，不淡出。
     * ids 是物品 id（配方 + 丹薪）。
     */
    private flyMaterials(ids: string[], back = false) {
        if (ids.length === 0) return;

        const bag = this.bagButtonPos();
        const furnace = this.furnacePos();
        const from = back ? furnace : bag;
        const to = back ? bag : furnace;

        const SIZE = 44;
        ids.forEach((id, i) => {
            this.scheduleOnce(() => {
                const n = new Node('flyMat');
                n.layer = Layers.Enum.UI_2D;
                n.addComponent(UITransform).setContentSize(SIZE, SIZE);
                this.node.addChild(n);
                n.setPosition(from);

                const op = n.addComponent(UIOpacity);
                op.opacity = 255;
                const sp = n.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.trim = true;
                this.loadItemArt(id, (frame) => {
                    if (!frame || !n.isValid) {
                        // 没有美术就直接跳过这一颗，不影响别的
                        if (n.isValid) n.destroy();
                        return;
                    }
                    sp.spriteFrame = frame;
                    const r = frame.rect;
                    if (r.width <= 0 || r.height <= 0) return;
                    const k = Math.min(SIZE / r.width, SIZE / r.height);
                    n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
                });

                if (back) {
                    // 退还：飞回背包 + 落袋缩小，材料是真的还在，不做淡出
                    tween(n)
                        .to(0.32, { position: to.clone(), scale: new Vec3(0.7, 0.7, 1) }, { easing: 'sineIn' })
                        .call(() => { if (n.isValid) n.destroy(); })
                        .start();
                } else {
                    // 投料：飞到炉心 → 放大一点 → 缩小，同时淡出
                    tween(n)
                        .to(0.35, { position: to.clone(), scale: new Vec3(1.2, 1.2, 1) }, { easing: 'sineOut' })
                        .to(0.12, { scale: new Vec3(0.5, 0.5, 1) })
                        .call(() => { if (n.isValid) n.destroy(); })
                        .start();
                    tween(op).delay(0.35).to(0.12, { opacity: 0 }).start();
                }
            }, i * 0.06);
        });
    }

    /** 炼成演出：丹药从炼丹炉中心飞向左下角背包，末段缩小落袋 */
    private flyPill(icon: string | null, name: string, count: number) {
        let target = new Vec3(-this.viewW / 2 + BAG_BTN_W / 2, this.stamY, 0);
        if (this.bagBtn && this.bagBtn.isValid) target = this.bagBtn.position.clone();
        const start = this.furnacePos();

        const SIZE = 56;
        const n = new Node('flyPill');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(SIZE, SIZE);
        this.node.addChild(n);
        n.setPosition(start);

        if (icon) {
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.trim = true;
            loadBundleFrame(`icons/${icon}`, (frame) => {
                if (!frame || !n.isValid) return;
                sp.spriteFrame = frame;
                const r = frame.rect;
                if (r.width <= 0 || r.height <= 0) return;
                const k = Math.min(SIZE / r.width, SIZE / r.height);
                n.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
            });
        } else {
            // 没有专属图：用一颗金色圆点占位（跟背包里的占位圆一致）
            const g = n.addComponent(Graphics);
            g.fillColor = colorOf('breakGold');
            g.circle(0, 0, SIZE / 2 - 4);
            g.fill();
            g.lineWidth = 3;
            g.strokeColor = withAlpha(colorOf('ink'), 90);
            g.circle(0, 0, SIZE / 2 - 4);
            g.stroke();
        }

        const mid = new Vec3((start.x + target.x) / 2, (start.y + target.y) / 2, 0);
        tween(n)
            .to(0.28, { position: mid, scale: new Vec3(1.35, 1.35, 1) }, { easing: 'sineOut' })
            .to(0.27, { position: target, scale: new Vec3(0.5, 0.5, 1) }, { easing: 'quadIn' })
            .call(() => { if (n.isValid) n.destroy(); })
            .start();

        this.toast(`炼制完成 · ${name}x${count}`);
    }

    /** 顶栏挂在 Canvas 上，页面节点只是它的兄弟，所以要往上找 */
    private findTopHud(): TopHud | null {
        let n: Node | null = this.node;
        while (n) {
            const c = n.getComponent(TopHud);
            if (c) return c;
            n = n.parent;
        }
        return null;
    }

    private buildStaminaBar() {
        this.stamina = new StaminaBar({
            page: this.node, stamY: this.stamY, stamX: STAM_X, addLabel: this.addLabelFn,
        });
        this.stamina.build();
    }

    // ---------------------------------------------------------------- Tab 栏

    private buildTabs() {
        buildTabBar({
            page: this.node,
            viewW: this.viewW,
            tabY: this.tabY,
            tabIndex: this.tabIndex,
            tabLabels: this.tabLabels,
            tabBars: this.tabBars,
            addLabel: this.addLabelFn,
            selectTab: (i) => this.selectTab(i),
        });
    }

    // ---------------------------------------------------------------- 可滚动内容

    private buildScrollView() {
        const root = new Node('ScrollView');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(this.viewW, this.viewH);
        this.node.addChild(root);
        root.setPosition(0, (this.viewTop + this.viewBottom) / 2, 0);

        const mask = root.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;

        const content = new Node('Content');
        content.layer = Layers.Enum.UI_2D;
        const ct = content.addComponent(UITransform);
        ct.setContentSize(this.viewW, 0);
        ct.setAnchorPoint(0.5, 1);
        root.addChild(content);
        content.setPosition(0, this.baseTopY, 0);
        this.content = content;

        for (let i = 0; i < TABS.length; i++) {
            this.panels.push(this.buildTabPanel(content, i));
        }
        this.selectTabContent(0);

        // 原生 ScrollView：田块/卡片总高超出可视区时自动垂直滚动（带惯性 + 回弹）
        const sv = root.addComponent(ScrollView);
        sv.content = content;
        sv.vertical = true;
        sv.horizontal = false;
        sv.inertia = true;
        sv.bounceDuration = 0.25;
        this.scrollView = sv;
    }

    /** 百草园 = 田地网格；青木林 = 伐木列表；其它 Tab 暂用占位卡片 */
    private buildTabPanel(parent: Node, index: number): Node {
        const panel = new Node('panel_' + TABS[index]);
        panel.layer = Layers.Enum.UI_2D;
        const pt = panel.addComponent(UITransform);
        pt.setContentSize(this.viewW, 0);
        pt.setAnchorPoint(0.5, 1);
        parent.addChild(panel);
        panel.setPosition(0, 0, 0);

        let h = 0;
        if (index === 0) h = this.grid.build(panel);
        else if (index === 1) h = this.forest.build(panel);
        else if (index === 2) h = this.water.build(panel);
        // index === 3（丹房）不走这里：整层由 buildDanfangLayer() 直接挂在页面上，面板留空
        else if (index === 4) h = this.mine.build(panel);
        else if (index === 5) h = this.beast.build(panel);
        else if (index > 5) h = buildPlaceholder({ viewW: this.viewW, addLabel: this.addLabelFn }, panel, index);

        pt.setContentSize(this.viewW, h);
        this.panelHeights[index] = h;
        return panel;
    }

    /**
     * 丹房整层：（房间背景 + 炼丹炉 + 丹方列表）。
     *
     * 直接挂在页面上、**不进外层 ScrollView**：丹房本来就不需要整页滚动，
     * 列表又自带滚动窗口，嵌两层 Mask 容易出现「内容溢出滚动区」的问题。
     * 背景按「cover + 底部对齐」，底边固定，多出来的从上方/左右溢出，由这一层自己的 Mask 裁。
     */
    private buildDanfangLayer() {
        const boxW = this.viewW;
        const boxH = this.viewH;

        const layer = new Node('danfangLayer');
        layer.layer = Layers.Enum.UI_2D;
        layer.addComponent(UITransform).setContentSize(boxW, boxH);
        const mask = layer.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_RECT;
        this.node.addChild(layer);
        layer.setPosition(0, (this.viewTop + this.viewBottom) / 2, 0);
        layer.active = false;
        this.danfangLayer = layer;

        // 图还没导入（缺 .meta）时先显示一块浅底，免得整块空白看不出是没加载
        const fallback = new Node('danfangFallback');
        fallback.layer = Layers.Enum.UI_2D;
        const ft = fallback.addComponent(UITransform);
        ft.setAnchorPoint(0.5, 1);
        ft.setContentSize(boxW, boxH);
        layer.addChild(fallback);
        fallback.setPosition(0, boxH / 2, 0);
        const fg = fallback.addComponent(Graphics);
        fg.fillColor = withAlpha(colorOf('statBg'), 250);
        fg.roundRect(-boxW / 2, -boxH, boxW, boxH, 24);
        fg.fill();
        fg.lineWidth = 1.5;
        fg.strokeColor = withAlpha(colorOf('ink'), 30);
        fg.roundRect(-boxW / 2, -boxH, boxW, boxH, 24);
        fg.stroke();
        this.addLabelFn(fallback, '炼丹房', 24, withAlpha(colorOf('barFillCyan'), 200), 0, -boxH / 2, 0.5, 0.5, true);

        // 背景节点用「底边中点」锚点，贴在可视区下沿：放多大都只往上/左右溢出
        const node = new Node('danfangBg');
        node.layer = Layers.Enum.UI_2D;
        const t = node.addComponent(UITransform);
        t.setAnchorPoint(0.5, 0);
        t.setContentSize(boxW, boxH);
        layer.addChild(node);
        node.setPosition(0, -boxH / 2, 0);

        const sp = node.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;

        loadBundleFrame('炼丹房', (frame) => {
            if (!frame || !sp.isValid || !node.isValid) return;
            sp.spriteFrame = frame;
            if (fallback.isValid) fallback.active = false;
            const r = frame.rect;
            if (r.width <= 0 || r.height <= 0) return;
            // cover：等比放大到两个方向都不小于可视区，底边保持不动，多出的交给 Mask 裁
            const k = Math.max(boxW / r.width, boxH / r.height) * DANFANG_BG_ZOOM;
            node.getComponent(UITransform)!.setContentSize(r.width * k, r.height * k);
        });

        // 炼丹炉：底边定位，离可视区下沿固定高度，任何屏幕都站在同一块地板上（位置见 lingyu-layout.ts）
        const furnace = new Node('danfangFurnace');
        furnace.layer = Layers.Enum.UI_2D;
        const fs2 = furnace.addComponent(UITransform);
        fs2.setAnchorPoint(0.5, 0);
        fs2.setContentSize(DANFANG_FURNACE_SIZE, DANFANG_FURNACE_SIZE);
        layer.addChild(furnace);
        furnace.setPosition(DANFANG_FURNACE_X, -boxH / 2 + DANFANG_FURNACE_BOTTOM, 0);
        const fsp = furnace.addComponent(Sprite);
        fsp.sizeMode = Sprite.SizeMode.CUSTOM;
        fsp.trim = true;
        loadBundleFrame('icons/炼丹炉', (frame) => {
            if (!frame || !fsp.isValid || !furnace.isValid) return;
            fsp.spriteFrame = frame;
        });
        this.danfangFurnace = furnace;

        // 丹方列表：占这一层最上面一块（高度 330），盖在背景之上
        const listHost = new Node('danfangListHost');
        listHost.layer = Layers.Enum.UI_2D;
        const lht = listHost.addComponent(UITransform);
        lht.setAnchorPoint(0.5, 1);
        lht.setContentSize(boxW, 0);
        layer.addChild(listHost);
        listHost.setPosition(0, boxH / 2, 0);
        this.danfangList = new DanfangList({
            viewW: boxW,
            addLabel: this.addLabelFn,
            toast: (text) => this.toast(text),
            flyMaterials: (ids, back) => this.flyMaterials(ids, back),
            flyPill: (icon, name, count) => this.flyPill(icon, name, count),
        });
        this.danfangList.build(listHost);
    }

    /** 田地行数变化后，把面板 / 内容区高度同步到新行数 */
    private onGridHeight(h: number) {
        const panel = this.panels[0];
        const prevH = this.panelHeights[0] || 0;
        if (panel && panel.isValid) panel.getComponent(UITransform)!.setContentSize(this.viewW, h);
        this.panelHeights[0] = h;

        if (this.tabIndex === 0 && this.content) {
            this.contentH = h;
            this.content.getComponent(UITransform)!.setContentSize(this.viewW, h);
            this.content.setPosition(0, this.baseTopY, 0);
            // 只有真的解锁了新地、网格变高且已经超出可视区时，才把视线停到最底部；
            // 内容还没满一屏时调 scrollToBottom 会把内容按底对齐、顶部反而空出一截
            if (h > prevH && h > this.viewH && this.scrollView) this.scrollView.scrollToBottom(0);
        }
    }

    /** 万兽栏可见栏位数随境界变化后，同步面板与滚动内容高度（不滚动位置） */
    private onBeastHeight(h: number) {
        const panel = this.panels[5];
        if (panel && panel.isValid) panel.getComponent(UITransform)!.setContentSize(this.viewW, h);
        this.panelHeights[5] = h;
        if (this.tabIndex === 5 && this.content) {
            this.contentH = h;
            this.content.getComponent(UITransform)!.setContentSize(this.viewW, h);
            this.content.setPosition(0, this.baseTopY, 0);
        }
    }

    /** 外部跳转用：按 Tab 名切换（找不到就忽略） */
    selectTabByName(name: string) {
        const i = TABS.indexOf(name);
        if (i >= 0) this.selectTab(i);
    }

    private selectTab(index: number) {
        if (index === this.tabIndex) return;
        this.tabIndex = index;
        applyTabState(this.tabLabels, this.tabBars, this.tabIndex);
        this.selectTabContent(index);
    }

    private selectTabContent(index: number) {
        for (let i = 0; i < this.panels.length; i++) {
            this.panels[i].active = i === index;
        }
        if (this.content) {
            this.contentH = this.panelHeights[index] || 0;
            this.content.getComponent(UITransform)!.setContentSize(this.viewW, this.contentH);
            this.content.setPosition(0, this.baseTopY, 0);
        }
        if (this.scrollView) {
            // 丹房有自己的整层（含内部滚动列表），外层就不滚也不显示内容
            this.scrollView.enabled = index !== 3;
            this.scrollView.scrollToTop(0);
        }
        if (this.danfangLayer && this.danfangLayer.isValid) {
            this.danfangLayer.active = index === 3;
        }
        // 进丹房立刻按当前库存刷一次材料红字 / 境界门禁，不等 0.25 秒节流
        if (index === 3 && this.danfangList) this.danfangList.refresh();
        // 进灵脉矿洞立刻刷新一次等级 / 境界上限 / 费用状态
        if (index === 4) this.mine.refresh(true);
        // 进万兽栏立刻刷新一次解锁 / 等级 / 成长状态
        if (index === 5) this.beast.refresh(true);
        // 一键收获只属于百草园，快捷抛竿只属于碧水潭
        if (this.harvestAllBtn && this.harvestAllBtn.isValid) {
            this.harvestAllBtn.active = index === 0;
        }
        if (this.waterCastBtn && this.waterCastBtn.isValid) {
            this.waterCastBtn.active = index === 2;
        }
        // 离线·自动收获只在百草园出现（切 Tab 立刻收放，不等 0.25s 轮询）
        this.refreshAutoHarvestVisibility();
        // 进碧水潭就把抛竿弹窗要用的 20 帧波纹先解码，第一次点「抛竿」不卡
        if (index === 2) preloadPondRipple();
    }

    /** 通用弹窗：全屏遮罩 + 居中卡片 + 横排按钮 */
    private showDialog(title: string, lines: string[], buttons: DialogButton[]) {
        const vis = view.getVisibleSize();
        const root = new Node('Dialog');
        root.layer = Layers.Enum.UI_2D;
        root.addComponent(UITransform).setContentSize(vis.width, vis.height);
        attachOverlay(this.node, root);

        const mask = new Node('mask');
        mask.layer = Layers.Enum.UI_2D;
        mask.addComponent(UITransform).setContentSize(vis.width, vis.height);
        root.addChild(mask);
        const mg = mask.addComponent(Graphics);
        mg.fillColor = new Color(0, 0, 0, 150);
        mg.rect(-vis.width / 2, -vis.height / 2, vis.width, vis.height);
        mg.fill();
        mask.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; });

        const cardW = 520;
        const cardH = 240;
        const card = new Node('card');
        card.layer = Layers.Enum.UI_2D;
        card.addComponent(UITransform).setContentSize(cardW, cardH);
        root.addChild(card);
        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 250);
        cg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 24);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 20);
        cg.roundRect(-cardW / 2 + 1, -cardH / 2 + 1, cardW - 2, cardH - 2, 23);
        cg.stroke();

        this.addLabel(card, title, 24, colorOf('ink'), 0, cardH / 2 - 46, 0.5, 0.5, true);
        for (let i = 0; i < lines.length; i++) {
            this.addLabel(card, lines[i], 16, withAlpha(colorOf('ink'), 180), 0, 28 - i * 34);
        }

        const bw = 180;
        const bh = 60;
        const gap = 20;
        const totalW = buttons.length * bw + (buttons.length - 1) * gap;
        for (let i = 0; i < buttons.length; i++) {
            const b = buttons[i];
            const bn = new Node('btn_' + i);
            bn.layer = Layers.Enum.UI_2D;
            bn.addComponent(UITransform).setContentSize(bw, bh);
            card.addChild(bn);
            bn.setPosition(-totalW / 2 + bw / 2 + i * (bw + gap), -cardH / 2 + 52, 0);
            const bg = bn.addComponent(Graphics);
            bg.fillColor = b.primary ? withAlpha(colorOf('breakGold'), 255) : withAlpha(colorOf('navBg'), 255);
            bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
            bg.fill();
            bg.lineWidth = 1.5;
            bg.strokeColor = colorOf('ink', 30);
            bg.roundRect(-bw / 2, -bh / 2, bw, bh, 16);
            bg.stroke();
            this.addLabel(bn, b.text, 18, colorOf('ink'), 0, 0, 0.5, 0.5, true);
            bn.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
                e.propagationStopped = true;
                root.destroy();
                b.cb();
            });
        }
    }

    private toast(text: string) {
        const vis = view.getVisibleSize();
        const n = new Node('toast');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform).setContentSize(420, 64);
        attachOverlay(this.node, n);
        n.setPosition(0, vis.height * 0.12, 0);
        const g = n.addComponent(Graphics);
        g.fillColor = withAlpha(colorOf('cardBg'), 245);
        g.roundRect(-210, -32, 420, 64, 16);
        g.fill();
        this.addLabel(n, text, 16, colorOf('ink'), 0, 0, 0.5, 0.5, true);
        const op = n.addComponent(UIOpacity);
        op.opacity = 0;
        tween(op).to(0.15, { opacity: 255 }).delay(1.4).to(0.3, { opacity: 0 })
            .call(() => { if (n.isValid) n.destroy(); }).start();
    }

    // ---------------------------------------------------------------- 工具

    private addLabel(
        parent: Node, text: string, size: number, color: Color,
        x: number, y: number, ax = 0.5, ay = 0.5, bold = false,
    ): Label {
        const n = new Node('label');
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform);
        parent.addChild(n);
        n.setPosition(x, y, 0);
        n.getComponent(UITransform)!.setAnchorPoint(ax, ay);
        const l = n.addComponent(Label);
        l.string = text;
        l.fontSize = fs(size);
        l.lineHeight = Math.round(fs(size) * 1.25);
        l.color = color;
        l.isBold = bold;
        l.horizontalAlign = ax === 0 ? Label.HorizontalAlign.LEFT
            : (ax === 1 ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER);
        return l;
    }
}
