export const STOCKTAKE_RESULTS = ['PENDING', 'NORMAL', 'MISSING', 'DIFF', 'EXTRA'];

/**
 * 汇总盘点明细。items 需含 result 与 price 字段。
 */
export function summarizeStocktake(items) {
  const counts = { PENDING: 0, NORMAL: 0, MISSING: 0, DIFF: 0, EXTRA: 0 };
  let missingValue = 0;
  let diffValue = 0;
  let normalValue = 0;

  for (const item of items) {
    if (!(item.result in counts)) continue;
    counts[item.result] += 1;
    const price = Number(item.price) || 0;
    if (item.result === 'NORMAL') normalValue += price;
    if (item.result === 'MISSING') missingValue += price;
    if (item.result === 'DIFF') diffValue += price;
  }

  return {
    total: items.length,
    checked: items.length - counts.PENDING,
    ...counts,
    normal_value: normalValue,
    missing_value: missingValue,
    diff_value: diffValue,
  };
}
