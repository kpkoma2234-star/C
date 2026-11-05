/**
 * 防止 CSV/Excel 公式注入：以 = + - @ 或制表符开头的文本前置单引号。
 * 数字类型不处理。
 */
export function escapeFormula(value) {
  if (typeof value !== 'string') return value;
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}
