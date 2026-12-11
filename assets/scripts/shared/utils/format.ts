/**
 * 显示用的数值格式化
 */

/**
 * 概率（0~1）转成文案：10% 以上取整，10% 以下保留一位小数。
 * 稀有掉落现在按境界递减到 0.1%~0.7%，直接取整会变成 0%。
 */
export function rateText(rate: number): string {
    const pct = rate * 100;
    if (pct >= 10) return `${Math.round(pct)}%`;
    const one = Math.round(pct * 10) / 10;
    return `${one}%`;
}
