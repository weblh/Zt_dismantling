import axios from 'axios';
import { API_BASE_URL } from '@/config/api';
import type { CsMessage, CsSession, CsVisitorAuth } from '@/types/customer-service';

const VISITOR_TOKEN_KEY = 'zt_cs_visitor_token';
const VISITOR_ID_KEY = 'zt_cs_visitor_id';
const VISITOR_NO_KEY = 'zt_cs_visitor_no';
const VISITOR_NICK_KEY = 'zt_cs_visitor_nick';

export function getVisitorToken(): string {
  return localStorage.getItem(VISITOR_TOKEN_KEY) || '';
}

export function getStoredVisitorAuth(): Partial<CsVisitorAuth> | null {
  const token = getVisitorToken();
  const visitorId = Number(localStorage.getItem(VISITOR_ID_KEY) || 0);
  if (!token || !visitorId) return null;
  return {
    token,
    visitorId,
    visitorNo: localStorage.getItem(VISITOR_NO_KEY) || '',
    nickname: localStorage.getItem(VISITOR_NICK_KEY) || '',
  };
}

export function saveVisitorAuth(auth: CsVisitorAuth) {
  localStorage.setItem(VISITOR_TOKEN_KEY, auth.token);
  localStorage.setItem(VISITOR_ID_KEY, String(auth.visitorId));
  localStorage.setItem(VISITOR_NO_KEY, auth.visitorNo);
  localStorage.setItem(VISITOR_NICK_KEY, auth.nickname);
}

export function clearVisitorAuth() {
  localStorage.removeItem(VISITOR_TOKEN_KEY);
  localStorage.removeItem(VISITOR_ID_KEY);
  localStorage.removeItem(VISITOR_NO_KEY);
  localStorage.removeItem(VISITOR_NICK_KEY);
}

interface ApiResult<T> {
  code: number;
  message: string;
  data: T;
}

const visitorHttp = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
});

visitorHttp.interceptors.request.use((config) => {
  const token = getVisitorToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

async function visitorRequest<T>(config: Parameters<typeof visitorHttp.request>[0]): Promise<T> {
  const response = await visitorHttp.request<ApiResult<T>>(config);
  const res = response.data;
  if (res.code !== 0) {
    throw new Error(res.message || '请求失败');
  }
  return res.data;
}

export function registerVisitor(body?: {
  nickname?: string;
  source?: string;
  deviceType?: string;
}) {
  return visitorRequest<CsVisitorAuth>({
    url: '/customer-service/visitor/register',
    method: 'POST',
    data: body || { source: 'WEBSITE', deviceType: 'PC' },
  });
}

export function createVisitorSession(body?: { source?: string; deviceType?: string }) {
  return visitorRequest<CsSession>({
    url: '/customer-service/session/create',
    method: 'POST',
    data: body || { source: 'WEBSITE', deviceType: 'PC' },
  });
}

export function getCurrentVisitorSession() {
  return visitorRequest<CsSession | null>({
    url: '/customer-service/session/current',
    method: 'GET',
  });
}

export function listVisitorMessages(params: {
  sessionId: number;
  beforeId?: number;
  limit?: number;
}) {
  return visitorRequest<CsMessage[]>({
    url: '/customer-service/messages',
    method: 'GET',
    params,
  });
}

export function sendVisitorMessage(body: {
  sessionId: number;
  clientMessageId: string;
  content: string;
}) {
  return visitorRequest<CsMessage>({
    url: '/customer-service/messages/send',
    method: 'POST',
    data: body,
  });
}

export function markVisitorRead(body: { sessionId: number; lastReadMessageId: number }) {
  return visitorRequest<void>({
    url: '/customer-service/messages/read',
    method: 'POST',
    data: body,
  });
}
