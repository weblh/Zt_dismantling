import request from '@/utils/request';
import type { CsAgent, CsMessage, CsSession, CsVisitor } from '@/types/customer-service';

export function agentOnline() {
  return request<CsAgent>({ url: '/admin/customer-service/agent/online', method: 'POST' });
}

export function agentOffline() {
  return request<CsAgent>({ url: '/admin/customer-service/agent/offline', method: 'POST', silent: true });
}

export function agentHeartbeat() {
  return request<CsAgent>({ url: '/admin/customer-service/agent/heartbeat', method: 'POST', silent: true });
}

export function listCsSessions(params: {
  status?: string;
  keyword?: string;
  pageNo?: number;
  pageSize?: number;
}) {
  return request<{ total: number; records: CsSession[] }>({
    url: '/admin/customer-service/sessions',
    method: 'GET',
    params,
  });
}

export function getCsSession(id: number) {
  return request<CsSession>({ url: `/admin/customer-service/sessions/${id}`, method: 'GET' });
}

export function acceptCsSession(id: number) {
  return request<CsSession>({ url: `/admin/customer-service/sessions/${id}/accept`, method: 'POST' });
}

export function transferCsSession(id: number, targetAgentId: number) {
  return request<CsSession>({
    url: `/admin/customer-service/sessions/${id}/transfer`,
    method: 'POST',
    data: { targetAgentId },
  });
}

export function closeCsSession(id: number) {
  return request<CsSession>({ url: `/admin/customer-service/sessions/${id}/close`, method: 'POST' });
}

export function listCsAgents() {
  return request<CsAgent[]>({ url: '/admin/customer-service/agents', method: 'GET' });
}

export function listAdminMessages(params: {
  sessionId: number;
  beforeId?: number;
  limit?: number;
}) {
  return request<CsMessage[]>({
    url: '/admin/customer-service/messages',
    method: 'GET',
    params,
  });
}

export function sendAdminMessage(body: {
  sessionId: number;
  clientMessageId: string;
  content: string;
}) {
  return request<CsMessage>({
    url: '/admin/customer-service/messages/send',
    method: 'POST',
    data: body,
  });
}

export function markAdminRead(body: { sessionId: number; lastReadMessageId: number }) {
  return request<void>({
    url: '/admin/customer-service/messages/read',
    method: 'POST',
    data: body,
    silent: true,
  });
}

export function getCsVisitor(id: number) {
  return request<CsVisitor>({ url: `/admin/customer-service/visitors/${id}`, method: 'GET' });
}
