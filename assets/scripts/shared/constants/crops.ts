/**
 * 作物配置表
 * 一行 = 一种作物；种植玩法、种子商店、背包展示都读这里，不在脚本里写死数值。
 * totalSeconds 只做校验用，必须等于 seedlingSeconds + growingSeconds + matureSeconds。
 */
import { BagCategory } from './items';
import { GAME_CONFIG } from './game-config';

/** 品阶：凡品 / 灵品 / 宝品 / 珍品 / 仙品 */
export type CropGrade = 'fan' | 'ling' | 'bao' | 'zhen' | 'xian';

export interface CropConfig {
    /** 作物 ID */
    cropId: string;
    cropName: string;
    grade: CropGrade;
    /** 解锁等级 */
    unlockLevel: number;
    /** 排序权重，越大越靠前 */
    sortWeight: number;
    /** 是否上架（false 时列表不展示、不可种植） */
    isOnline: boolean;
    /** 配置版本号，改数值时 +1 */
    configVersion: number;

    /** 物品分类（背包 Tab）：灵药 / 灵木 / 水产 / 灵食 / 灵矿 / 灵兽 */
    itemCategory: BagCategory;
    /** 产自哪个建筑 */
    module: string;
    /** 物品类型，如 材料 */
    itemType: string;
    /** 图鉴/详情用的文案 */
    description: string;

    /** 种子物品 ID */
    seedItemId: string;
    /** 种子价格（灵石） */
    seedPrice: number;
    /** 种子获取途径，如 shop / harvest_drop */
    seedSources: string[];

    /** 幼苗期秒数 */
    seedlingSeconds: number;
    /** 生长期秒数 */
    growingSeconds: number;
    /** 成熟期秒数 */
    matureSeconds: number;
    /** 总时长（校验用） */
    totalSeconds: number;

    /** 生长阶段数 */
    stageCount: number;
    /** 各阶段图标资源名，长度应等于 stageCount */
    stageIcons: string[];

    /** 特殊环境类型，'none' 表示无要求 */
    specialEnv: string;
    /** 环境图标资源名，无要求时为空串 */
    envIcon: string;

    /** 离线是否继续生长 */
    offlineGrow: boolean;
    /** 成熟后多久枯萎（秒），0 表示不枯萎 */
    witherSeconds: number;

    /** 浇水影响（预留） */
    waterEffect: string;
    /** 除虫影响（预留） */
    pestEffect: string;

    /** 产出物品 ID */
    outputItemId: string;
    /** 产出数量下限 */
    outputMin: number;
    /** 产出数量上限 */
    outputMax: number;

    /** 是否掉落种子 */
    dropSeed: boolean;
    /** 种子掉落概率 0~1 */
    seedDropRate: number;

    /** 品质概率分布（珍品以上）：品阶 → 概率 0~1 */
    qualityDistribution: Partial<Record<CropGrade, number>>;
}

export const CROPS: CropConfig[] = [    {
        cropId: 'crop_linggu',
        cropName: '灵谷',
        grade: 'fan',
        unlockLevel: 1,
        sortWeight: 10,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的基础灵植，可用于仙膳坊烹饪。',

        seedItemId: 'seed_linggu',
        seedPrice: 10,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 60,
        growingSeconds: 120,
        matureSeconds: 120,
        totalSeconds: 300,

        stageCount: 3,
        stageIcons: ['linggu_stage1', 'linggu_stage2', 'linggu_stage3'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_linggu',
        outputMin: 2,
        outputMax: 4,

        dropSeed: true,
        seedDropRate: 0.3,

        qualityDistribution: {},
    },
    {
        cropId: 'crop_lushui_bohe',
        cropName: '露水薄荷',
        grade: 'fan',
        unlockLevel: 2,
        sortWeight: 20,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的清凉灵植，可用于仙膳坊烹饪。',

        seedItemId: 'seed_lushui_bohe',
        seedPrice: 16,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 96,
        growingSeconds: 192,
        matureSeconds: 192,
        totalSeconds: 480,

        stageCount: 1,
        stageIcons: ['露水薄荷'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_lushui_bohe',
        outputMin: 2,
        outputMax: 4,

        dropSeed: true,
        seedDropRate: 0.3,

        qualityDistribution: {},
    },
    {
        cropId: 'crop_lingyu_luobo',
        cropName: '灵玉萝卜',
        grade: 'fan',
        unlockLevel: 3,
        sortWeight: 30,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的根茎类灵植，可用于仙膳坊烹饪。',

        seedItemId: 'seed_lingyu_luobo',
        seedPrice: 20,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 120,
        growingSeconds: 240,
        matureSeconds: 240,
        totalSeconds: 600,

        stageCount: 1,
        stageIcons: ['灵玉萝卜'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_lingyu_luobo',
        outputMin: 2,
        outputMax: 5,

        dropSeed: true,
        seedDropRate: 0.3,

        qualityDistribution: {},
    },
    {
        cropId: 'crop_chixia_cao',
        cropName: '赤霞草',
        grade: 'ling',
        unlockLevel: 5,
        sortWeight: 40,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的赤色灵草，可用于仙膳坊烹饪。',

        seedItemId: 'seed_chixia_cao',
        seedPrice: 30,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 180,
        growingSeconds: 360,
        matureSeconds: 360,
        totalSeconds: 900,

        stageCount: 1,
        stageIcons: ['赤霞草'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_chixia_cao',
        outputMin: 3,
        outputMax: 5,

        dropSeed: true,
        seedDropRate: 0.25,

        qualityDistribution: {},
    },
    {
        cropId: 'crop_shiwen_tudou',
        cropName: '石纹土豆',
        grade: 'ling',
        unlockLevel: 7,
        sortWeight: 50,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的块茎灵植，可用于仙膳坊烹饪。',

        seedItemId: 'seed_shiwen_tudou',
        seedPrice: 40,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 240,
        growingSeconds: 480,
        matureSeconds: 480,
        totalSeconds: 1200,

        stageCount: 1,
        stageIcons: ['石纹土豆'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_shiwen_tudou',
        outputMin: 3,
        outputMax: 6,

        dropSeed: true,
        seedDropRate: 0.25,

        qualityDistribution: {},
    },
    {
        cropId: 'crop_yuehua_dao',
        cropName: '月华稻',
        grade: 'bao',
        unlockLevel: 9,
        sortWeight: 60,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的高阶灵稻，可用于仙膳坊烹饪。',

        seedItemId: 'seed_yuehua_dao',
        seedPrice: 60,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 360,
        growingSeconds: 720,
        matureSeconds: 720,
        totalSeconds: 1800,

        stageCount: 1,
        stageIcons: ['月华稻'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_yuehua_dao',
        outputMin: 4,
        outputMax: 7,

        dropSeed: true,
        seedDropRate: 0.2,

        qualityDistribution: {},
    },
    {
        cropId: 'crop_huozao',
        cropName: '火枣',
        grade: 'zhen',
        unlockLevel: 12,
        sortWeight: 70,
        isOnline: true,
        configVersion: 1,

        itemCategory: '灵药',
        module: '百草园',
        itemType: '材料',
        description: '百草园种植的珍品灵果，可用于仙膳坊烹饪。',

        seedItemId: 'seed_huozao',
        seedPrice: 90,
        seedSources: ['shop', 'harvest_drop'],

        seedlingSeconds: 540,
        growingSeconds: 1080,
        matureSeconds: 1080,
        totalSeconds: 2700,

        stageCount: 1,
        stageIcons: ['火枣'],

        specialEnv: 'none',
        envIcon: '',

        offlineGrow: true,
        witherSeconds: 3600,

        waterEffect: 'reduce_total_10pct',
        pestEffect: 'prevent_yield_loss_20pct',

        outputItemId: 'item_huozao',
        outputMin: 5,
        outputMax: 9,

        dropSeed: true,
        seedDropRate: 0.15,

        qualityDistribution: {},
    },
];

/** 按种子 id 找作物配置（约定 cropId = 'crop_' + seedId） */
export function cropOfSeed(seedId: string): CropConfig | null {
    for (const c of CROPS) {
        if (c.cropId === 'crop_' + seedId) return c;
    }
    return null;
}

/** 从种下到可以收取的秒数（= 总时长）；开发模式下一律压到 devCropRipeSec */
export function cropRipeSec(seedId: string): number {
    if (GAME_CONFIG.devMode) return GAME_CONFIG.devCropRipeSec;
    const c = cropOfSeed(seedId);
    if (c && c.totalSeconds > 0) return c.totalSeconds;
    return GAME_CONFIG.cropSproutSec + GAME_CONFIG.cropGrowSec;
}

/** 嫩芽期持续秒数；开发模式下取成熟时长的 30% */
export function cropSproutSec(seedId: string): number {
    if (GAME_CONFIG.devMode) return Math.max(1, Math.round(GAME_CONFIG.devCropRipeSec * 0.3));
    const c = cropOfSeed(seedId);
    if (c && c.seedlingSeconds > 0) return c.seedlingSeconds;
    return GAME_CONFIG.cropSproutSec;
}

