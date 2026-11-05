import { HttpError } from '../lib/httpError.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ code: 404, message: '接口不存在', data: null });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = 500;
  let code = 500;
  let message = '服务器内部错误';
  let details = null;

  if (err instanceof HttpError) {
    status = err.status;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 400;
    message = '请求体不是合法的 JSON';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 413;
    message = '请求内容过大';
  } else if (err?.code === 'LIMIT_FILE_SIZE') {
    status = 413;
    code = 413;
    message = '上传文件不能超过 5MB';
  } else if (err?.name === 'MulterError') {
    status = 400;
    code = 400;
    message = '文件上传失败，请确认只上传一个 .xlsx 文件';
  } else if (err?.code === 'ER_DUP_ENTRY') {
    status = 409;
    code = 409;
    message = '数据已存在，请检查编号或名称是否重复';
  } else if (
    err?.code === 'ER_NO_REFERENCED_ROW_2' ||
    err?.code === 'ER_ROW_IS_REFERENCED_2'
  ) {
    status = 409;
    code = 409;
    message = '数据存在关联引用，操作失败，请刷新后重试';
  }

  if (status >= 500) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  }

  const body = { code, message, data: null };
  if (details) body.details = details;
  res.status(status).json(body);
}
