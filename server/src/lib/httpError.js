export class HttpError extends Error {
  constructor(status, message, details = null, code = status) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details = null) => new HttpError(400, message, details);
export const unauthorized = (message = '请先登录') => new HttpError(401, message);
export const forbidden = (message = '没有操作权限') => new HttpError(403, message);
export const notFound = (message = '资源不存在') => new HttpError(404, message);
export const conflict = (message, details = null) => new HttpError(409, message, details);
export const unprocessable = (message, details = null) => new HttpError(422, message, details);
