/**
 * 全局参数（数值类配置，颜色见 GameColors.ts）
 * 改这里影响全局，不用去各个脚本里翻硬编码
 */
export const GAME_CONFIG = {
    /** 头像序列帧帧率（帧/秒）；素材命名是 0.5 秒一帧，即 2fps */
    avatarFps: 10,

    /** 挂机收益封顶时长（小时） */
    idleCapHours: 8,
    /** 挂机每小时产出修为 */
    idleExpPerHour: 90,
    /** 挂机每小时产出灵石 */
    idleStonePerHour: 10,

    /** 灵力基础恢复：每小时 12 点（= 每 5 分钟 1 点） */
    staminaRegenPerHour: 12,
    /** 签到奖励：修为（修为满了就不发） */
    signRewardExp: 50,
    /** 签到奖励：灵石 */
    signRewardStone: 10,
    /** 签到奖励：灵木 */
    signRewardWood: 5,
    /** 伐木任务：需要次数 */
    woodNeed: 10,
    /** 种植任务：需要次数 */
    plantNeed: 5,
    /** 打坐任务：需要修为 */
    meditateNeed: 300,

    /** 砍树消耗灵力 */
    chopCost: 5,
    /** 种田消耗灵力 */
    plantCost: 10,
};
