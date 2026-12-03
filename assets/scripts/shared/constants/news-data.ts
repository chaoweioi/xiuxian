/**
 * 九州逸闻数据
 * 文案和玩家状态分开：这里只有静态内容，已读/已领状态放 GameState
 */
export type NewsCategory = 'gossip' | 'resource' | 'sect' | 'weather' | 'system';

export interface NewsItem {
    id: string;
    category: NewsCategory;
    /** 图标文件名（resources/icon 下） */
    icon: string;
    time: string;
    title: string;
    content: string;
    /** 点击跳转到对应核心页 */
    link?: { page: string };
    /** 世界事件增益：带此字段的新闻会参与每日事件抽取 */
    buff?: { key: string; value: number };
}

export const NEWS: NewsItem[] = [
    {
        id: 'g01', category: 'gossip', icon: '奇闻八卦', time: '今日辰时',
        title: '天玄宗掌门渡劫失败',
        content: '【天玄宗】掌门昨日渡劫，因忘记带避雷针，不慎被劈焦了胡子，目前正在闭关养伤。',
    },
    {
        id: 'g02', category: 'gossip', icon: '奇闻八卦', time: '今日巳时',
        title: '合欢宗圣女公开招亲',
        content: '据说【合欢宗】圣女正在公开招亲，要求对方至少筑基期，且每天能提供 100 斤灵谷。',
    },
    {
        id: 'g03', category: 'gossip', icon: '奇闻八卦', time: '昨日酉时',
        title: '东海钓上百年老王八',
        content: '近日有散修在东海钓上一只百年老王八，结果发现龟壳上刻着“放我回去”四个大字。',
    },
    {
        id: 'g04', category: 'gossip', icon: '奇闻八卦', time: '今日午时',
        title: '青木峰弟子误食野果',
        content: '【青木峰】弟子在试炼中误食不知名野果，狂笑三天三夜，逢人便说自己是神仙。',
    },
    {
        id: 'g05', category: 'gossip', icon: '奇闻八卦', time: '今日未时',
        title: '万剑宗大师兄御剑超速',
        content: '【万剑宗】大师兄昨夜御剑飞行时超速，被天机阁交警扣留了飞剑，罚款 50 枚灵石。',
    },
    {
        id: 'g06', category: 'gossip', icon: '奇闻八卦', time: '今日申时',
        title: '极品灵狐现身坊市',
        content: '一只罕见的极品灵狐现身【坊市】，因长得太可爱，被一群女修强行抱走，至今下落不明。',
    },

    {
        id: 'r01', category: 'resource', icon: '资源提示', time: '今日辰时',
        title: '灵域挖出极品矿脉',
        content: '【灵域】近日灵气充沛，有道友挖出了极品灵石矿脉，引来众人围观。今日灵石产出提升 {buffPct}%。',
        link: { page: 'lingyu' },
        buff: { key: 'stoneBonus', value: 0.2 },
    },
    {
        id: 'r02', category: 'resource', icon: '资源提示', time: '今日巳时',
        title: '野猪林出现狂暴猪王',
        content: '【讨伐】前线战报：近期妖兽活跃，野猪林里出现了一只体长三丈的狂暴猪王，请各位道友结伴而行。今日妖兽掉落提升 {buffPct}%。',
        link: { page: 'taofa' },
        buff: { key: 'dropBonus', value: 0.2 },
    },
    {
        id: 'r03', category: 'resource', icon: '资源提示', time: '今日午时',
        title: '坊市高价收购灵草',
        content: '【坊市】近期收购灵草，出价极高，手头有存货的道友可以前往换取灵石。',
    },
    {
        id: 'r04', category: 'resource', icon: '资源提示', time: '今日未时',
        title: '灵田产量暴增',
        content: '【灵域】的灵田不知为何产量暴增，据说是因为夜间有人在偷偷施肥。',
        link: { page: 'lingyu' },
    },
    {
        id: 'r05', category: 'resource', icon: '资源提示', time: '昨日亥时',
        title: '仙府深处藏有宝藏',
        content: '有传言称，在【仙府】深处埋藏着古代大能的宝藏，但需要极高的修为才能发掘。',
        link: { page: 'xianfu' },
    },
    {
        id: 'r06', category: 'resource', icon: '资源提示', time: '今日辰时',
        title: '天机阁悬赏雷击木',
        content: '今日【天机阁】发布悬赏：谁能砍伐一棵百年雷击木，赏赐下品灵石 500 枚。',
        link: { page: 'lingyu' },
    },

    {
        id: 's01', category: 'sect', icon: '宗门修士动态', time: '今日巳时',
        title: '有道友突破筑基期',
        content: '道友【青木散人】刚刚突破了筑基期，天降祥瑞，引得数百只飞鸟盘旋。',
        link: { page: 'tupo' },
    },
    {
        id: 's02', category: 'sect', icon: '宗门修士动态', time: '昨日戌时',
        title: '坊市有人卖假药跑路',
        content: '某散修在【坊市】摆摊卖假药，被群众举报后连夜卷铺盖跑路。',
    },
    {
        id: 's03', category: 'sect', icon: '宗门修士动态', time: '今日午时',
        title: '两大宗门争抢一块灵田',
        content: '太虚宗和凌霄阁因为争抢一块灵田，双方长老在云海之上大打出手，据说只是因为那块地种出来的瓜比较甜。',
    },
    {
        id: 's04', category: 'sect', icon: '宗门修士动态', time: '今日未时',
        title: '灵域种出七色仙草',
        content: '有道友在【灵域】种植出了罕见的七色仙草，已被宗门高价回收。',
        link: { page: 'lingyu' },
    },
    {
        id: 's05', category: 'sect', icon: '宗门修士动态', time: '今日申时',
        title: '单挑百年树妖成功',
        content: '恭喜道友【青木散人】在【讨伐】中单挑击败了百年树妖，获得了“伐木工之王”的称号。',
        link: { page: 'taofa' },
    },
    {
        id: 's06', category: 'sect', icon: '宗门修士动态', time: '今日酉时',
        title: '打坐走火入魔',
        content: '某道友在【仙府】打坐时走火入魔，醒来后逢人便问“今天你砍树了吗？”。',
        link: { page: 'xianfu' },
    },

    {
        id: 'w01', category: 'weather', icon: '天气与异象', time: '今日辰时',
        title: '九州降下罕见灵雨',
        content: '九州大陆今日降下罕见的“灵雨”，所有灵植生长速度提升 {buffPct}%。',
        buff: { key: 'plantSpeed', value: 0.2 },
    },
    {
        id: 'w02', category: 'weather', icon: '天气与异象', time: '今日巳时',
        title: '南方天空现彩虹桥',
        content: '天现异象，南方的天空出现了一道长达万里的彩虹桥，疑有大能出世。',
    },
    {
        id: 'w03', category: 'weather', icon: '天气与异象', time: '昨日子时',
        title: '紫微星暗淡',
        content: '近日夜观星象，紫微星暗淡，各位道友晚上出门收菜时请小心黑风寨的贼人。',
    },
    {
        id: 'w04', category: 'weather', icon: '天气与异象', time: '今日午时',
        title: '北冥海面忽然结冰',
        content: '北冥海面忽然结冰，无数灵鱼被冻结在冰层中，引来众多散修凿冰捕鱼。',
    },
    {
        id: 'w05', category: 'weather', icon: '天气与异象', time: '今日未时',
        title: '今日晴空万里',
        content: '今日晴空万里，适合在【仙府】打坐，不建议出门，因为外面风太大容易把假发吹掉。',
        link: { page: 'xianfu' },
    },

    {
        id: 'y01', category: 'system', icon: '系统公告', time: '今日辰时',
        title: '万宝楼拍卖会预告',
        content: '【天机阁】预告：三日后将开启“万宝楼”拍卖会，届时会有绝世神兵现世。',
    },
    {
        id: 'y02', category: 'system', icon: '系统公告', time: '今日巳时',
        title: '仙盟告示：网络灵气波动',
        content: '仙盟告示：近期网络灵气波动，如有道友发现物品丢失，请速与【天机阁】联系。',
    },
    {
        id: 'y03', category: 'system', icon: '系统公告', time: '今日午时',
        title: '警告：有人用自动砍树挂',
        content: '警告：发现部分修士偷偷使用“自动砍树挂”，天道循环，请好自为之。',
    },
    {
        id: 'y04', category: 'system', icon: '系统公告', time: '今日未时',
        title: '每日须完成 3 次伐木',
        content: '修仙界日报头版：为了提升整体修士体质，宗门决定强制要求每人每天完成 3 次伐木任务。今日伐木效率提升 {buffPct}%。',
        link: { page: 'lingyu' },
        buff: { key: 'woodSpeed', value: 0.15 },
    },
    {
        id: 'y05', category: 'system', icon: '系统公告', time: '今日申时',
        title: '仙府管理处提醒',
        content: '【仙府】管理处提醒：由于近期垃圾（旧法器）乱丢，请各位道友注意环保。',
    },
];
