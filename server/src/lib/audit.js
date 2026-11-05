/**
 * 写入资产变更审计日志。conn 传入事务连接时与业务变更同事务。
 */
export async function logAssetChange(conn, { assetId, userId, action, before = null, after = null }) {
  await conn.query(
    `INSERT INTO asset_logs (asset_id, user_id, action, before_json, after_json)
     VALUES (?, ?, ?, ?, ?)`,
    [
      assetId,
      userId ?? null,
      action,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
    ],
  );
}
