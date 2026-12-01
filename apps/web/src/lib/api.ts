import axios from 'axios';

export const TOKEN_KEY = 'pr-sentinel-token';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api',
  timeout: 45_000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function getApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (Array.isArray(message)) return message.join('；');
    if (typeof message === 'string') return message;
    if (error.code === 'ECONNABORTED') return '请求超时，请稍后再试。';
    if (!error.response) return '无法连接 API，请确认后端服务已启动。';
  }
  return '操作失败，请稍后重试。';
}
