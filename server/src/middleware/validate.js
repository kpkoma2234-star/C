import { HttpError } from '../lib/httpError.js';

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      throw new HttpError(422, '参数校验失败', details);
    }
    // Express 5 的 req.query 是只读 getter，校验结果单独存放
    if (source === 'body') req.body = result.data;
    else if (source === 'query') req.validatedQuery = result.data;
    else if (source === 'params') req.validatedParams = result.data;
    else req[source] = result.data;
    next();
  };
}
