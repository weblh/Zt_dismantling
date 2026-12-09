export type CsSessionStatus = 'WAITING' | 'ACTIVE' | 'CLOSED';
export type CsSenderType = 'VISITOR' | 'AGENT' | 'SYSTEM';
export type CsMessageType = 'TEXT' | 'SYSTEM';

export interface CsSession {
  id: number;
  sessionNo: string;
  status: CsSessionStatus;
  source?: string;
  deviceType?: string;
  visitorId: number;
  visitorNickname?: string;
  visitorNo?: string;
  agentId?: number | null;
  agentNickname?: string;
  lastMessagePreview?: string;
  lastMessageAt?: string;
  unreadCount?: number;
  createdAt?: string;
  closedAt?: string;
}

export interface CsMessage {
  id: number;
  messageId: string;
  clientMessageId: string;
  sessionId: number;
  senderType: CsSenderType;
  senderId?: number | null;
  messageType: CsMessageType;
  content: string;
  createdAt?: string;
}

export interface CsVisitor {
  id: number;
  visitorNo: string;
  nickname?: string;
  source?: string;
  deviceType?: string;
  clientIp?: string;
  lastActiveAt?: string;
  historySessionCount?: number;
  createdAt?: string;
}

export interface CsAgent {
  id: number;
  userId: number;
  nickname?: string;
  status: 'ONLINE' | 'OFFLINE';
  maxSessions?: number;
  enabled?: number;
  activeSessionCount?: number;
  lastHeartbeatAt?: string;
  /** 超管或郭文杰：可转接接入/关闭他人会话 */
  canManageOthers?: boolean;
}

export interface CsVisitorAuth {
  visitorId: number;
  visitorNo: string;
  nickname: string;
  token: string;
}

export interface CsWsEvent {
  event: string;
  data: unknown;
}
