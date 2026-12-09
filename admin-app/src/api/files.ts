import axios from 'axios';
import { message } from 'antd';
import { API_BASE_URL } from '@/config/api';
import { clearAuth, getToken } from '@/utils/authStorage';

type UploadResult = { code: number; message: string; data?: { urls?: string[] } };

/** 上传业务图片到服务器 /images 目录，返回可持久化 URL 列表（不使用 COS） */
export async function uploadBizImages(files: File[]): Promise<string[]> {
  if (!files.length) return [];
  const form = new FormData();
  files.forEach((f) => form.append('files', f, f.name || 'image.jpg'));
  const token = getToken();
  try {
    const response = await axios.post<UploadResult>(`${API_BASE_URL}/files/images`, form, {
      timeout: 120000,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      // 不要手动设 multipart Content-Type，否则缺少 boundary
    });
    const res = response.data;
    if (res.code !== 0) {
      message.error(res.message || '图片上传失败');
      throw new Error(res.message || '图片上传失败');
    }
    const urls = res.data?.urls || [];
    if (!urls.length) {
      throw new Error('图片上传未返回地址');
    }
    return urls;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 401) {
      clearAuth();
      if (!window.location.pathname.includes('/login')) {
        const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
        window.location.href = `${base}/login`;
      }
    }
    throw err;
  }
}
