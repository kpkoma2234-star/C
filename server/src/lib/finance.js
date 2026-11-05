/**
 * 直线法残值估算：按月份计算，最低不低于残值。
 * 仅用于看板参考，不作为财务口径。
 */
export function straightLineNetValue(asset, today = new Date()) {
  const price = Number(asset.price) || 0;
  if (price <= 0) return 0;
  if (!asset.purchase_date) return price;

  const years = Math.max(1, Number(asset.default_years) || 1);
  const residualRate = Math.max(0, Math.min(1, Number(asset.residual_rate) || 0));
  const residual = price * residualRate;

  const start = new Date(`${asset.purchase_date}T00:00:00`);
  if (Number.isNaN(start.getTime())) return price;

  const months =
    (today.getFullYear() - start.getFullYear()) * 12 +
    (today.getMonth() - start.getMonth());
  if (months <= 0) return price;

  const depreciable = price - residual;
  const monthly = depreciable / (years * 12);
  return Math.max(residual, price - monthly * months);
}

export function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}
