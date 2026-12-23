import { _decorator, Component, Node, UITransform, Layers } from 'cc';
import { LoadingScreen } from './loading-screen';
import { XianfuPanel } from '../../xianfu/components/xianfu-panel';
import { BottomBar } from './bottom-bar';
import { TopHud } from './top-hud';
import { SideBar } from './sidebar';
import { BreakPanel } from '../../break/components/break-panel';
import { buffs } from '../services/buffs';
import { RaidPanel } from '../../raid/components/raid-panel';
import { LingyuPanel } from '../../lingyu/components/lingyu-panel';
import { player } from '../services/player-state';
import { showOfflineReport } from './offline-report-dialog';

const { ccclass } = _decorator;

/** 底部栏 key → 页面 key */
const PAGE_OF_BAR: Record<string, string> = {
    xianfu: 'xianfu',
    lingyu: 'lingyu',
    tupo: 'break',
    taofa: 'raid',
};

/** 任务“前往” → 页面 / 底部栏项 */
const TASK_OF_KIND: Record<string, { page: string; bar: string; tab?: string }> = {
    // 伐木去青木林、种植去百草园，都是灵域下的 Tab
    wood: { page: 'lingyu', bar: 'lingyu', tab: '青木林' },
    plant: { page: 'lingyu', bar: 'lingyu', tab: '百草园' },
    meditate: { page: 'xianfu', bar: 'xianfu' },
    beast: { page: 'lingyu', bar: 'lingyu', tab: '万兽栏' },
};

const DEFAULT_PAGE = 'xianfu';

/**
 * 页面管理：四个核心页面（仙府/灵域/突破/讨伐）放在同一个场景里，
 * 用 active 切换，不切场景。
 */
@ccclass('PageManager')
export class PageManager extends Component {
    private pages: Record<string, Node> = {};
    private current = DEFAULT_PAGE;
    private loaded = false;

    onLoad() {
        buffs.ensureDaily();
        this.buildPages();
        this.node.on('bar-select', this.onBarSelect, this);
        this.node.on('task-goto', this.onTaskGoto, this);
        this.node.on('news-goto', this.onNewsGoto, this);
        this.node.on('break-goto', this.onBreakGoto, this);

        // 等加载页收尾后再显示当前页
        if (this.node.getComponent(LoadingScreen)) {
            this.node.on('loading-complete', this.onLoaded, this);
        } else {
            this.onLoaded();
        }
    }

    onDestroy() {
        this.node.off('bar-select', this.onBarSelect, this);
        this.node.off('task-goto', this.onTaskGoto, this);
        this.node.off('news-goto', this.onNewsGoto, this);
        this.node.off('break-goto', this.onBreakGoto, this);
        this.node.off('loading-complete', this.onLoaded, this);
    }

    private onLoaded() {
        this.loaded = true;
        this.show(this.current);
        // 冷启动离线报告：加载页收尾、页面亮出来后弹一次
        const report = player.takeOfflineReport();
        if (report) showOfflineReport(this.node, report);
    }

    private onBarSelect(key: string) {
        const page = PAGE_OF_BAR[key];
        if (!page) return;
        this.current = page;
        if (this.loaded) this.show(page);
    }

    /** 任务行点「前往」：跳到对应页面，并同步底部栏选中 */
    private onTaskGoto(kind: string) {
        const target = TASK_OF_KIND[kind];
        if (!target) return;

        this.current = target.page;
        if (this.loaded) this.show(target.page);

        const bar = this.node.getComponent(BottomBar);
        if (bar) bar.selectByKey(target.bar);

        // 灵域内部还要切到对应 Tab
        if (target.tab) {
            const page = this.pages[target.page];
            const panel = page ? page.getComponent(LingyuPanel) : null;
            if (panel) panel.selectTabByName(target.tab);
        }
    }

    /** 点九州逸闻里带跳转的条目 */
    private onNewsGoto(key: string) {
        // 传进来的可能是底部栏 key（tupo/taofa），也可能是页面 key（break/raid）
        const pageKey = PAGE_OF_BAR[key] || key;
        if (!this.pages[pageKey]) return;

        const barKey = Object.keys(PAGE_OF_BAR).find((k) => PAGE_OF_BAR[k] === pageKey) || pageKey;

        this.current = pageKey;
        if (this.loaded) this.show(pageKey);

        const bar = this.node.getComponent(BottomBar);
        if (bar) bar.selectByKey(barKey);
    }

    private buildPages() {
        this.pages.xianfu = this.makePage('page_xianfu', XianfuPanel);

        const domain = this.makePage('page_lingyu', LingyuPanel);

        const brk = this.makePage('page_break', BreakPanel);

        const raid = this.makePage('page_raid', RaidPanel);

        this.pages.lingyu = domain;
        this.pages.break = brk;
        this.pages.raid = raid;

        for (const key of Object.keys(this.pages)) {
            this.pages[key].active = false;
        }

        // 页面节点是后加的，会盖住底部栏/顶部栏/侧边栏；把常驻 UI 提到最上层
        this.raisePersistentUi();
    }

    private makePage(name: string, comp: any): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform);
        this.node.addChild(n);
        n.addComponent(comp);
        return n;
    }

    /** 常驻 UI 置顶：页面（含突破页全屏背景）永远在它们下面 */
    private raisePersistentUi() {
        for (const name of ['BottomBar', 'TopHud', 'SideBar', 'SideBarToggle']) {
            const n = this.node.getChildByName(name);
            if (n) n.setSiblingIndex(this.node.children.length - 1);
        }
    }

    /** 突破页有自己的顶部，别的页用共用顶部栏 */
    private show(key: string) {
        for (const k of Object.keys(this.pages)) {
            this.pages[k].active = k === key;
        }
        this.current = key;

        const topHud = this.node.getComponent(TopHud);
        if (topHud) topHud.setVisible(key !== 'break');

        // 突破页有自己的版式，右侧竖排栏也一起收起来
        const sideBar = this.node.getComponent(SideBar);
        if (sideBar) sideBar.setVisible(key !== 'break');

        // 底部四个核在突破页也保留，但压暗，不跟中间法阵抢焦点
        const bottomBar = this.node.getComponent(BottomBar);
        if (bottomBar) bottomBar.setFaded(key === 'break');
    }

    /** 突破页材料不足时点“前往获取”：去灵域 */
    private onBreakGoto() {
        this.onBarSelect('lingyu');
    }
}
