import axios from 'axios';

const http = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 30000,
});

function redirectToLogin() {
  if (location.pathname.startsWith('/login')) return;
  const redirect = encodeURIComponent(location.pathname + location.search);
  location.href = `/login?redirect=${redirect}`;
}

http.interceptors.response.use(
  (response) => {
    if (response.config.responseType === 'blob') return response;

    const payload = response.data;
    if (payload && payload.code === 0) return payload.data;

    const error = new Error(payload?.message || '请求失败');
    error.status = response.status;
    error.code = payload?.code;
    error.details = payload?.details;
    return Promise.reject(error);
  },
  (error) => {
    const status = error.response?.status;
    const payload = error.response?.data;

    if (status === 401) redirectToLogin();
    if (
      payload?.code === 'PASSWORD_CHANGE_REQUIRED' &&
      location.pathname !== '/profile'
    ) {
      location.href = '/profile';
    }

    const wrapped = new Error(payload?.message || error.message || '网络异常，请稍后重试');
    wrapped.status = status;
    wrapped.code = payload?.code;
    wrapped.details = payload?.details;
    return Promise.reject(wrapped);
  },
);

export async function downloadBlob(url, filename, params) {
  const response = await http.get(url, { params, responseType: 'blob' });
  const contentType = response.headers['content-type'] || '';

  if (contentType.includes('application/json')) {
    const text = await response.data.text();
    let message = '下载失败';
    try {
      message = JSON.parse(text)?.message || message;
    } catch {
      // 忽略解析失败
    }
    throw new Error(message);
  }

  const blob = new Blob([response.data], { type: contentType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = String(filename).replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export default http;
