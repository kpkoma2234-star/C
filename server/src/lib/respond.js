export function ok(res, data = null, message = 'ok') {
  return res.json({ code: 0, message, data });
}
