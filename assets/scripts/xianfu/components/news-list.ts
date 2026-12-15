import { Node, UITransform, Graphics, Sprite, SpriteFrame, Layers, resources, Color } from 'cc';
import { colorOf, withAlpha } from '../../shared/constants/game-colors';
import { NEWS, NewsItem } from '../../shared/constants/news-data';
import { buffs } from '../../shared/services/buffs';
import {
    CARD_W, CARD_H, CARD2_H, CARD3_H, CARD4_H, CARD_GAP,
    NEWS_ROWS, NEWS_ROW_H, NEWS_ICON,
} from '../constants/xianfu-layout';
import { addLabel, addWrapped } from './ui-kit';

/**
 * 九州逸闻列表：今日活动置顶，其余随机 4 条
 */
export class NewsList {
    build(parent: Node) {
        const card = new Node('NewsCard');
        card.layer = Layers.Enum.UI_2D;
        const ct = card.addComponent(UITransform);
        ct.setContentSize(CARD_W, CARD4_H);
        ct.setAnchorPoint(0.5, 1);
        parent.addChild(card);
        card.setPosition(0, -(CARD_H + CARD_GAP + CARD2_H + CARD_GAP + CARD3_H + CARD_GAP), 0);

        const cg = card.addComponent(Graphics);
        cg.fillColor = withAlpha(colorOf('cardBg'), 215);
        cg.roundRect(-CARD_W / 2, -CARD4_H, CARD_W, CARD4_H, 26);
        cg.fill();
        cg.lineWidth = 1.5;
        cg.strokeColor = colorOf('ink', 18);
        cg.roundRect(-CARD_W / 2 + 1, -CARD4_H + 1, CARD_W - 2, CARD4_H - 2, 25);
        cg.stroke();

        addLabel(card, '九州逸闻', 26, colorOf('ink'), -CARD_W / 2 + 28, -38, 0, 0.5, true);
        addLabel(card, '修仙界日报', 13, withAlpha(colorOf('ink'), 140), CARD_W / 2 - 28, -38, 1, 0.5);

        // 今日世界事件置顶，其余随机
        const daily = buffs.dailyEvent();
        const rest = this.pickNews(daily ? NEWS_ROWS - 1 : NEWS_ROWS, daily ? [daily.id] : []);
        const picks = daily ? [daily, ...rest] : rest;

        for (let i = 0; i < picks.length; i++) {
            this.buildNewsRow(card, picks[i], -(64 + NEWS_ROW_H / 2 + i * NEWS_ROW_H));
        }
    }

    private buildNewsRow(card: Node, item: NewsItem, y: number) {
        const row = new Node('news_' + item.id);
        row.layer = Layers.Enum.UI_2D;
        row.addComponent(UITransform).setContentSize(CARD_W - 24, NEWS_ROW_H);
        card.addChild(row);
        row.setPosition(0, y, 0);

        const hit = row.addComponent(Graphics);
        hit.fillColor = new Color(0, 0, 0, 2);
        hit.rect(-(CARD_W - 24) / 2, -NEWS_ROW_H / 2, CARD_W - 24, NEWS_ROW_H);
        hit.fill();

        const icon = new Node('icon');
        icon.layer = Layers.Enum.UI_2D;
        icon.addComponent(UITransform).setContentSize(NEWS_ICON, NEWS_ICON);
        row.addChild(icon);
        icon.setPosition(-CARD_W / 2 + 22 + NEWS_ICON / 2, 0, 0);

        const sp = icon.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.trim = false;
        resources.load(`icon/${item.icon}/spriteFrame`, SpriteFrame, (err, frame) => {
            if (!err && frame) sp.spriteFrame = frame;
        });

        const textX = -CARD_W / 2 + 90;
        addLabel(row, item.time, 11, withAlpha(colorOf('ink'), 130), textX, 26, 0, 0.5);
        if (item.buff) {
            addLabel(row, '今日活动', 10, colorOf('navActive'), textX + 90, 26, 0, 0.5, true);
        }
        addLabel(row, item.title, 15, colorOf('ink'), textX, 4, 0, 0.5, true);

        const content = item.buff
            ? item.content.replace(/\{buffPct\}/g, String(Math.round(item.buff.value * 100)))
            : item.content;
        addWrapped(row, content, 12, withAlpha(colorOf('ink'), 190), textX, -14, 520);

        // 点击跳转暂时关闭：link 数据保留，以后要做时把下面这段加回来
        // row.on(Node.EventType.TOUCH_END, () => {
        //     if (this.dragMoved > 10) return;
        //     if (!item.link) return;
        //     const canvas = this.node.parent;
        //     if (canvas) canvas.emit('news-goto', item.link.page);
        // });
    }

    /** 随机取 n 条不重复新闻 */
    private pickNews(n: number, excludeIds: string[] = []): NewsItem[] {
        const pool = NEWS.filter((x) => excludeIds.indexOf(x.id) < 0);
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        return pool.slice(0, Math.min(n, pool.length));
    }
}
