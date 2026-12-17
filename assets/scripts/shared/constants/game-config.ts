/**
 * 全局参数（数值类配置，颜色见 GameColors.ts）
 * 改这里影响全局，不用去各个脚本里翻硬编码
 */
export const GAME_CONFIG = {
    /**
     * 开发调试模式：true 时下面所有调试开关才生效，并且不会扣任何物资。
     * 打包（测试包 / 正式包）必须保持 false。
     */
    devMode: false,

    /**
     * 微信云开发环境 ID（云存档用）。
     * 留空 = 不启用云存档；devMode 打开时也默认不连云（调试状态会被云档覆盖）。
     * 正式包填形如 'prod-xxxxxxxx' 的环境 ID，并在云开发控制台建好 saves / saves_bak 集合。
     */
    cloudEnv: 'cloud1-d0g5sqs0w459f6dbb',

    /**
     * 开发期联调云存档：devMode 打开时，只有把这里也打开才会连云。
     * 打开后本地调试状态可能被云档覆盖，测完记得关。
     */
    debugCloud: true,

    /**
     * 调试开关：固定「默认境界（炼气一层）+ 修为满 + 材料足」，方便反复测突破演出
     * 只在 devMode 打开时生效
     */
    debugBreakTest: false,

    /** 突破成功后是否弹「突破成功 + 属性对比」结算面板；false 则只放演出不弹窗 */
    showBreakResultPanel: true,

    /** 游戏版本号（设置弹框显示用；发版时手改，和 changelog.ts 的编号对齐） */
    version: '0.0.28',

    /**
     * 开发模式：不消耗任何物资（突破材料/解锁木材/种子/炼丹材料）
     * 只在 devMode 打开时生效；灵力另有 devNoStamina 单独控制
     */
    devNoCost: false,

    /**
     * 开发期：灵力是否也免扣（物资由 devNoCost 管）。
     * 默认 false —— devMode 下灵力也真实扣，方便验证消耗与灵力条；
     * 嫌测试麻烦时再临时打开。
     */
    devNoStamina: false,

    /** 全局字号缩放：所有 UI 文字统一乘这个数 */
    fontScale: 1.25,
    /** 头像序列帧帧率（帧/秒）；素材命名是 0.5 秒一帧，即 2fps */
    avatarFps: 10,
    /** 碧水潭「挥竿一试」：抛竿后到咬钩的等待时长区间（秒），随机取一个 */
    pondWaitMinSec: 3,
    pondWaitMaxSec: 6,
    /** 咬钩后给玩家点击提竿的判定窗口（秒），超时就算脱钩 */
    pondJudgeSec: 1.5,
    /** 等待阶段的水波帧率；咬钩阶段 = 这个值 × pondRippleBiteMultiplier（水波明显变急） */
    pondRippleFps: 15,
    pondRippleBiteMultiplier: 2,
    /** 钓到后鱼图在弹窗正中展示多久（秒），展示完才飞进背包 */
    pondShowcaseSec: 1.5,

    /** 挂机收益封顶时长（小时） */
    idleCapHours: 8,
    // 挂机修为速度按境界走：realms.ts 的 cultivateSpeed（每秒涨多少点修为）
    // 挂机灵石基础产出也按境界走：realms.ts 的 stonePerHour（每小时）

    /** 突破赏赐：青木基础值 + 每境界增量 */
    breakRewardWoodBase: 30,
    breakRewardWoodPerRealm: 35,
    /** 突破赏赐：灵石基础值 + 每境界增量 */
    breakRewardStoneBase: 30,
    breakRewardStonePerRealm: 35,

    /** 灵力基础恢复：每小时 12 点（= 每 5 分钟 1 点） */
    // 灵力恢复速度按境界走：realms.ts 的 recovery（每秒多少点），这里不再放全局值
    /** 签到奖励：修为（修为满了就不发） */
    signRewardExp: 50,
    /** 签到奖励：灵石 */
    signRewardStone: 10,
    /** 签到奖励：青木 */
    signRewardWood: 5,
    /** 小境界突破：青木（默认兜底；实际以 tuning.ts 的 BREAK_COSTS 为准） */
    breakWoodSmall: 50,
    /** 小境界突破：灵石（默认兜底；实际以 tuning.ts 的 BREAK_COSTS 为准） */
    breakStoneSmall: 30,
    /** 大境界突破：青木（默认兜底；实际以 tuning.ts 的 BREAK_COSTS 为准） */
    breakWoodBig: 100,
    /** 大境界突破：灵石（默认兜底；实际以 tuning.ts 的 BREAK_COSTS 为准） */
    breakStoneBig: 60,
    // 大境界突破额外还要 1 颗对应破境丹，见 breakthrough-pills.ts（不再用妖丹）

    /** 伐木任务：需要次数 */
    woodNeed: 10,
    /** 种植任务：需要次数 */
    plantNeed: 5,
    /** 打坐任务：需要修为 */
    meditateNeed: 300,

    /** 活跃任务奖励：伐木 → 当前大境界的木材（数量） */
    taskRewardWood: 20,
    /** 活跃任务奖励：种植 → 当前大境界每种作物各给这么多 */
    taskCropReward: 5,
    /** 活跃任务奖励：打坐 → 灵石 */
    taskRewardStone: 20,

    // 灵力消耗按各自配置表来：种植看 crops.ts 的 plantStamina、砍伐看 forest-areas 的 startStamina、
    // 垂钓看 water-areas 的 startStamina、炼丹看丹方的 craftStamina。这里不再放统一单价。
    /** 灵域·百草园：嫩芽阶段时长（秒） */
    cropSproutSec: 60,
    /** 灵域·百草园：生长中阶段时长（秒），过后成熟 */
    cropGrowSec: 120,
    // 收获产出不再写死「一株 +10 灵谷」，统一按 crops.ts 的 outputItemId / outputMin~Max 结算

    /** 开发模式下作物成熟时长（秒）：devMode 打开时所有作物都按这个速度长，方便测试 */
    devCropRipeSec: 20,

    /** 灵域·百草园：第一块追加土地的解锁木材消耗 */
    unlockFieldWoodBase: 500,
    /** 之后每多解锁一块，消耗按这个倍率上涨（500 → 800 → 1280 …） */
    unlockFieldWoodGrowth: 1.6,

    /** 离线自动收获：达到这个境界（REALMS 下标）才显示开关、才生效。10 = 筑基初期 */
    autoHarvestUnlockRealmIndex: 10,
};

/** 字号统一缩放 */
export function fs(size: number): number {
    return Math.round(size * GAME_CONFIG.fontScale);
}

/** 调试开关统一收口：只有 devMode 打开时，debugBreakTest / devNoCost 这类开关才真正生效 */
export function debugOn(flag: boolean): boolean {
    return GAME_CONFIG.devMode && flag;
}
