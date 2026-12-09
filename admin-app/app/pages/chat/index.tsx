import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Input, Segmented, Spin, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  agentHeartbeat,
  agentOffline,
  agentOnline,
  listCsSessions,
} from '@/api/customer-service/admin';
import { getToken } from '@/utils/authStorage';
import { withH5Prefix } from '@/utils/h5Path';
import { CsWebSocketClient, type CsWsStatus } from '@/services/customer-service/websocket';
import type { CsMessage, CsSession, CsWsEvent } from '@/types/customer-service';
import './chat.css';

type StatusTab = 'ALL' | 'WAITING' | 'ACTIVE' | 'CLOSED';

function statusTag(status?: string) {
  if (status === 'WAITING') return <Tag color="orange">等待中</Tag>;
  if (status === 'ACTIVE') return <Tag color="green">接待中</Tag>;
  if (status === 'CLOSED') return <Tag>已结束</Tag>;
  return null;
}

export default function H5ChatPage() {
  const navigate = useNavigate();
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [keyword, setKeyword] = useState('');
  const [sessions, setSessions] = useState<CsSession[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [wsStatus, setWsStatus] = useState<CsWsStatus>('disconnected');
  const [agentOnlineState, setAgentOnlineState] = useState(false);
  const wsRef = useRef<CsWebSocketClient | null>(null);

  const upsertSession = useCallback((session: CsSession) => {
    setSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === session.id);
      const next = idx >= 0 ? [...prev] : [session, ...prev];
      if (idx >= 0) next[idx] = { ...next[idx], ...session };
      next.sort((a, b) => {
        const ta = a.lastMessageAt || a.createdAt || '';
        const tb = b.lastMessageAt || b.createdAt || '';
        return tb.localeCompare(ta);
      });
      return next;
    });
  }, []);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCsSessions({
        status: statusTab === 'ALL' ? undefined : statusTab,
        keyword: keyword.trim() || undefined,
        pageNo: 1,
        pageSize: 100,
      });
      setSessions(res.data?.records || []);
      setTotal(res.data?.total || 0);
    } finally {
      setLoading(false);
    }
  }, [statusTab, keyword]);

  const handleWsEvent = useCallback(
    (event: CsWsEvent) => {
      const data = event.data as CsSession & CsMessage;
      if (event.event === 'chat.message' || event.event === 'chat.message.ack') {
        if (!data?.sessionId) return;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === data.sessionId
              ? {
                  ...s,
                  lastMessagePreview: data.content,
                  lastMessageAt: data.createdAt,
                  unreadCount:
                    data.senderType === 'AGENT'
                      ? s.unreadCount || 0
                      : (s.unreadCount || 0) + 1,
                }
              : s,
          ),
        );
        return;
      }
      if (
        event.event === 'session.created' ||
        event.event === 'session.assigned' ||
        event.event === 'session.closed'
      ) {
        if (data?.id) upsertSession(data as CsSession);
        void loadSessions();
      }
    },
    [loadSessions, upsertSession],
  );

  useEffect(() => {
    let heartbeatTimer: number | undefined;
    let cancelled = false;
    const boot = async () => {
      try {
        await agentOnline();
        if (cancelled) return;
        setAgentOnlineState(true);
        const token = getToken();
        if (token) {
          const ws = new CsWebSocketClient();
          wsRef.current = ws;
          ws.connect({
            token,
            subscribeAgentTopic: true,
            onEvent: handleWsEvent,
            onStatus: setWsStatus,
          });
        }
        heartbeatTimer = window.setInterval(() => {
          void agentHeartbeat();
        }, 30000);
      } catch {
        setAgentOnlineState(false);
      }
    };
    void boot();
    return () => {
      cancelled = true;
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      wsRef.current?.disconnect();
      wsRef.current = null;
      void agentOffline();
      setAgentOnlineState(false);
    };
  }, [handleWsEvent]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  return (
    <div className="h5-page h5-chat">
      <div className="h5-chat__toolbar">
        <div className="h5-chat__meta">
          <span className="h5-chat__online">
            <span className={`h5-chat__dot${agentOnlineState ? ' is-on' : ''}`} />
            {agentOnlineState ? '坐席在线' : '坐席离线'} · WS {wsStatus} · {total} 会话
          </span>
          <button
            type="button"
            className="h5-chat__chip"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--h5-color-primary)',
              padding: 4,
              fontSize: 16,
            }}
            aria-label="刷新"
            onClick={() => void loadSessions()}
          >
            <ReloadOutlined spin={loading} />
          </button>
        </div>
        <Input.Search
          allowClear
          placeholder="搜索客户或会话"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onSearch={() => void loadSessions()}
        />
        <Segmented
          block
          value={statusTab}
          onChange={(v) => setStatusTab(v as StatusTab)}
          options={[
            { label: '全部', value: 'ALL' },
            { label: '等待', value: 'WAITING' },
            { label: '接待', value: 'ACTIVE' },
            { label: '结束', value: 'CLOSED' },
          ]}
        />
      </div>

      <div className="h5-chat__list">
        <Spin spinning={loading}>
          {sessions.length === 0 ? (
            <div className="h5-chat__empty">暂无会话</div>
          ) : (
            sessions.map((item) => (
              <button
                key={item.id}
                type="button"
                className="h5-chat__item"
                onClick={() =>
                  navigate(withH5Prefix(`/chat/session/${item.id}`), {
                    state: { tabTitle: item.visitorNickname || item.visitorNo || '聊天' },
                  })
                }
              >
                <div className="h5-chat__avatar">
                  {(item.visitorNickname || item.visitorNo || '访').slice(0, 1)}
                </div>
                <div className="h5-chat__item-body">
                  <div className="h5-chat__item-top">
                    <span className="h5-chat__name">
                      {item.visitorNickname || item.visitorNo || '访客'}
                    </span>
                    <span className="h5-chat__time">
                      {item.lastMessageAt ? dayjs(item.lastMessageAt).format('HH:mm') : ''}
                    </span>
                  </div>
                  <div className="h5-chat__preview">{item.lastMessagePreview || '暂无消息'}</div>
                  <div className="h5-chat__item-foot">
                    {statusTag(item.status)}
                    {item.status === 'ACTIVE' && item.agentNickname ? (
                      <span className="h5-chat__agent">{item.agentNickname}</span>
                    ) : null}
                    {(item.unreadCount || 0) > 0 ? <Badge count={item.unreadCount} /> : null}
                  </div>
                </div>
              </button>
            ))
          )}
        </Spin>
      </div>
    </div>
  );
}
