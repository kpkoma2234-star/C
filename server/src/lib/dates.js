const pad = (value) => String(value).padStart(2, '0');

function formatDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromExcelSerial(serial) {
  const days = Math.round(serial);
  const utc = Date.UTC(1899, 11, 30) + days * 86400000;
  const date = new Date(utc);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * 解析 Excel / 表单中的日期，统一返回 YYYY-MM-DD。
 * 返回 { value } 或 { error }。
 */
export function parseFlexibleDate(input) {
  if (input === null || input === undefined || input === '') {
    return { value: null };
  }
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return { error: '日期无效' };
    return { value: formatDate(input) };
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    if (input < 1 || input > 2958465) return { error: '日期超出范围' };
    return { value: fromExcelSerial(input) };
  }
  if (typeof input === 'string') {
    const text = input.trim();
    if (!text) return { value: null };
    const match = text.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/);
    if (!match) return { error: `日期格式应为 YYYY-MM-DD：${text}` };
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return { error: `日期不存在：${text}` };
    }
    return { value: formatDate(date) };
  }
  return { error: '无法识别的日期格式' };
}

export function todayString() {
  return formatDate(new Date());
}
