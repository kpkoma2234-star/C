import http from './http.js';

export const authApi = {
  login: (data) => http.post('/auth/login', data),
  logout: () => http.post('/auth/logout', {}),
  me: () => http.get('/auth/me'),
  changePassword: (data) => http.post('/auth/password', data),
};

export const systemApi = {
  meta: () => http.get('/meta'),
};

export const userApi = {
  list: (params) => http.get('/users', { params }),
  options: () => http.get('/users/options'),
  create: (data) => http.post('/users', data),
  update: (id, data) => http.put(`/users/${id}`, data),
  disable: (id) => http.delete(`/users/${id}`),
  resetPassword: (id) => http.post(`/users/${id}/reset-password`, {}),
};

export const departmentApi = {
  list: () => http.get('/departments'),
  create: (data) => http.post('/departments', data),
  update: (id, data) => http.put(`/departments/${id}`, data),
  remove: (id, targetId) =>
    http.delete(`/departments/${id}`, {
      params: targetId ? { target_id: targetId } : undefined,
    }),
};

export const categoryApi = {
  list: () => http.get('/categories'),
  create: (data) => http.post('/categories', data),
  update: (id, data) => http.put(`/categories/${id}`, data),
  remove: (id, targetId) =>
    http.delete(`/categories/${id}`, {
      params: targetId ? { target_id: targetId } : undefined,
    }),
};

export const assetApi = {
  list: (params) => http.get('/assets', { params }),
  get: (id) => http.get(`/assets/${id}`),
  scan: (token) => http.get(`/assets/scan/${token}`),
  create: (data) => http.post('/assets', data),
  update: (id, data) => http.put(`/assets/${id}`, data),
  remove: (id) => http.delete(`/assets/${id}`),
  restore: (id) => http.post(`/assets/${id}/restore`, {}),
  template: () => http.get('/assets/template', { responseType: 'blob' }).then((response) => response.data),
  previewImport: (file) => {
    const form = new FormData();
    form.append('file', file);
    return http.post('/assets/import/preview', form);
  },
  commitImport: (file) => {
    const form = new FormData();
    form.append('file', file);
    return http.post('/assets/import/commit', form);
  },
};

export const stocktakeApi = {
  list: (params) => http.get('/stocktakes', { params }),
  create: (data) => http.post('/stocktakes', data),
  get: (id, params) => http.get(`/stocktakes/${id}`, { params }),
  updateItem: (id, itemId, data) => http.put(`/stocktakes/${id}/items/${itemId}`, data),
  addExtra: (id, data) => http.post(`/stocktakes/${id}/items`, data),
  finish: (id, data) => http.post(`/stocktakes/${id}/finish`, data),
  report: (id) => http.get(`/stocktakes/${id}/report`),
  remove: (id) => http.delete(`/stocktakes/${id}`),
};

export const statsApi = {
  overview: () => http.get('/stats/overview'),
  byDept: () => http.get('/stats/by-dept'),
  byCategory: () => http.get('/stats/by-category'),
  byStatus: () => http.get('/stats/by-status'),
  depreciation: () => http.get('/stats/depreciation'),
  recent: () => http.get('/stats/recent'),
};
