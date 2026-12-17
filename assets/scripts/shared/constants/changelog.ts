/**
 * 更新日志数据（设置弹框里展示）
 *
 * 新版本往数组最前面插一条即可；弹框默认只显示 3 条，超出后窗口内可滚动。
 * 弹框最多取前 30 条（settings-dialog.ts 的 MAX_LOG_ENTRIES），再往前的历史自动不显示。
 * 每行是「版本号 + 一句话」，正文控制在 28 个字以内（超出会被裁掉）。
 * 版本号与 game-config.ts 的 version 保持同一套编号。
 */
export interface ChangelogEntry {
    /** 版本号，如 'v0.0.15' */
    version: string;
    /** 一句话更新内容（≤28 字） */
    text: string;
}

/** 新 → 旧 */
export const CHANGELOG: ChangelogEntry[] = [
    { version: 'v0.0.28', text: '挂机灵石基础产出改由境界表配置' },
    { version: 'v0.0.27', text: '矿洞去锁图标、按钮左移；修为按小时显示' },
    { version: 'v0.0.26', text: '矿洞图标比例、字号与去色带阴影' },
    { version: 'v0.0.25', text: '矿洞上限提示、按钮配色与圆角统一' },
    { version: 'v0.0.24', text: '突破材料不足时逐项标红' },
    { version: 'v0.0.23', text: '新增灵脉矿洞玩法，两条灵脉可升级' },
    { version: 'v0.0.22', text: '调整灵力，暂时隐藏部分精进类丹药' }, 
    { version: 'v0.0.21', text: '新增回灵丹药资源，重写回灵丹逻辑' }, 
    { version: 'v0.0.20', text: '调整突破后的弹窗信息展示，新增境界徽章' }, 
    { version: 'v0.0.19', text: '调整修为、灵力数值' }, 
    { version: 'v0.0.18', text: '重做种子背包，当播种种子不够时添加一个快捷购买' }, 
    { version: 'v0.0.17', text: '修复灵域内活动不消耗灵的bug、重新设计境界所需修为和灵力' },
    { version: 'v0.0.16', text: '增加设置功能，展示版本详情信息，增加外观切换' },
    { version: 'v0.0.15', text: '云存档上线，换机不丢档；丹方按境界重排' },
    { version: 'v0.0.14', text: '百草园重做 16 种作物，按境界解锁' },
    { version: 'v0.0.13', text: '炼丹改为进度条，破境丹换专属图标' },
    { version: 'v0.0.12', text: '丹房丹方列表上线，材料不足标红' },
];
