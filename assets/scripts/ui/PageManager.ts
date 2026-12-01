import { _decorator, Component, Node, UITransform, Layers } from 'cc';
import { LoadingScreen } from './LoadingScreen';
import { XianfuPanel } from './pages/XianfuPanel';
import { BottomBar } from './BottomBar';
import { buffs } from '../core/Buffs';
import { StubPanel } from './pages/StubPanel';

const { ccclass } = _decorator;

/** 底部栏 key → 页面 key */
const PAGE_OF_BAR: Record<string, string> = {
    xianfu: 'xianfu',
    lingyu: 'lingyu',
    tupo: 'break',
    taofa: 'raid',
};

/** 任务“前往” → 页面 / 底部栏项 */
const TASK_OF_KIND: Record<string, { page: string; bar: string }> = {
    wood: { page: 'lingyu', bar: 'lingyu' },
    plant: { page: 'lingyu', bar: 'lingyu' },
    meditate: { page: 'xianfu', bar: 'xianfu' },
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
        this.node.off('loading-complete', this.onLoaded, this);
    }

    private onLoaded() {
        this.loaded = true;
        this.show(this.current);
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

        const domain = this.makePage('page_lingyu', StubPanel);
        domain.getComponent(StubPanel)!.init('灵域');

        const brk = this.makePage('page_break', StubPanel);
        brk.getComponent(StubPanel)!.init('突破');

        const raid = this.makePage('page_raid', StubPanel);
        raid.getComponent(StubPanel)!.init('讨伐');

        this.pages.lingyu = domain;
        this.pages.break = brk;
        this.pages.raid = raid;

        for (const key of Object.keys(this.pages)) {
            this.pages[key].active = false;
        }
    }

    private makePage(name: string, comp: any): Node {
        const n = new Node(name);
        n.layer = Layers.Enum.UI_2D;
        n.addComponent(UITransform);
        this.node.addChild(n);
        n.addComponent(comp);
        return n;
    }

    private show(key: string) {
        for (const k of Object.keys(this.pages)) {
            this.pages[k].active = k === key;
        }
        this.current = key;
    }
}
