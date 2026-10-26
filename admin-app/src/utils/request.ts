import axios, { type AxiosRequestConfig } from 'axios';
import { message } from 'antd';
import { API_BASE_URL } from '@/config/api';
import { clearAuth, getToken } from '@/utils/authStorage';

export interface ApiResult<T> {
  code: number;
  message: string;
  data: T;
}

/** silent: 失败时不弹全局 toast（调用方自行兜底） */
export type RequestConfig = AxiosRequestConfig & { silent?: boolean };

const instance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

instance.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

instance.interceptors.response.use((response) => {
  const res = response.data as ApiResult<unknown>;
  if (res.code !== 0) {
    const silent = (response.config as RequestConfig).silent;
    if (!silent) {
      message.error(res.message || '请求失败');
    }
    return Promise.reject(new Error(res.message));
  }
  return response;
});

instance.interceptors.response.use(undefined, (error) => {
  if (error.response?.status === 401) {
    clearAuth();
    if (!window.location.pathname.includes('/login')) {
      const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
      window.location.href = `${base}/login`;
    }
    return Promise.reject(error);
  }
  const silent = (error.config as RequestConfig | undefined)?.silent;
  if (!silent) {
    const msg = error.code === 'ECONNABORTED'
      ? '请求超时，数据量较大请稍候再试'
      : (error.response?.data?.message || error.message || '网络错误');
    message.error(msg);
  }
  return Promise.reject(error);
});

export default async function request<T>(config: RequestConfig): Promise<ApiResult<T>> {
  const response = await instance.request<ApiResult<T>>(config);
  return response.data;
}
