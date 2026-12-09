import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Modal, Select, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useParams } from 'react-router-dom';
import {
  acceptCsSession,
  agentHeartbeat,
  agentOffline,
  agentOnline,
  closeCsSession,
  getCsSession,
  listAdminMessages,
  listCsAgents,
  markAdminRead,
  sendAdminMessage,
  transferCsSession,
} from '@/api/customer-service/admin';
import { getStoredUser } from '@/config/apps';
import { getToken } from '@/utils/authStorage';
import { withH5Prefix } from '@/utils/h5Path';
import { CsWebSocketClient, type CsWsStatus } from '@/services/customer-service/websocket';
import type { CsAgent, CsMessage, CsSession, CsWsEvent } from '@/types/customer-service';
import './chat.css';

function resolveCanManageOthers(agent?: CsAgent | null) {
  if (agent?.canManageOthers != null) return !!agent.canManageOthers;
  const user = getStoredUser();
  return user.role === 'SUPER_ADMIN' || (user.nickname || '').trim() === '郭文杰';
}

const QUICK_REPLIES = [
  '您好，请问有什么可以帮您？',
  '您好，报废车回收可电话或在线咨询评估。',
  '配件与再生材料需求请说明型号/数量，我们尽快回复。',
  '感谢咨询，如需留下联系方式，我们会主动回电。',
];

function newClientMessageId() {
  return `c_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function H5ChatSessionPage() {
  const { id } = useParams<{ id: string }>();
  const sessionId = Number(id);
  const navigate = useNavigate();
  const [session, setSession] = useState<CsSession | null>(null);
  const [messages, setMessages] = useState<CsMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [wsStatus, setWsStatus] = useState<CsWsStatus>('disconnected');
  const [agentOnlineState, setAgentOnlineState] = useState(false);
  const [myAgent, setMyAgent] = useState<CsAgent | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferAgents, setTransferAgents] = useState<CsAgent[]>([]);
  const [transferTargetId, setTransferTargetId] = useState<number | undefined>();
  const [transferring, setTransferring] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<CsWebSocketClient | null>(null);
  const sessionIdRef = useRef(sessionId);

  const canManageOthers = useMemo(() => resolveCanManageOthers(myAgent), [myAgent]);
  const isMine = !!session?.agentId && session.agentId === myAgent?.id;
  const canAcceptWaiting = session?.status === 'WAITING';
  const canTakeover =
    canManageOthers && session?.status === 'ACTIVE' && !!session.agentId && !isMine;
  const canCloseSession =
    !!session &&
    session.status !== 'CLOSED' &&
    (session.status === 'WAITING' || isMine || canManageOthers);
  const canTransfer =
    canManageOthers &&
    !!session &&
    (session.status === 'WAITING' || session.status === 'ACTIVE');

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  const mergeMessage = useCallback((msg: CsMessage) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId)) {
        return prev.map((m) =>
          m.id === msg.id || m.clientMessageId === msg.clientMessageId ? { ...m, ...msg } : m,
        );
      }
      return [...prev, msg];
    });
  }, []);

  const handleWsEvent = useCallback(
    (event: CsWsEvent) => {
      if (event.event === 'chat.message' || event.event === 'chat.message.ack') {
        const msg = event.data as CsMessage;
        if (!msg?.sessionId || msg.sessionId !== sessionIdRef.current) return;
        mergeMessage(msg);
        if (msg.senderType !== 'AGENT' && msg.id) {
          void markAdminRead({ sessionId: msg.sessionId, lastReadMessageId: msg.id });
        }
        return;
      }
      if (
        event.event === 'session.assigned' ||
        event.event === 'session.closed' ||
        event.event === 'session.created'
      ) {
        const next = event.data as CsSession;
        if (next?.id && next.id === sessionIdRef.current) {
          setSession((prev) => (prev ? { ...prev, ...next } : next));
        }
      }
    },
    [mergeMessage],
  );

  useEffect(() => {
    if (!Number.isFinite(sessionId) || sessionId <= 0) {
      navigate(withH5Prefix('/chat'), { replace: true });
      return;
    }

    let heartbeatTimer: number | undefined;
    let cancelled = false;

    const boot = async () => {
      setLoading(true);
      try {
        const onlineRes = await agentOnline();
        if (cancelled) return;
        setMyAgent(onlineRes.data || null);
        setAgentOnlineState(true);

        const [sessionRes, msgRes] = await Promise.all([
          getCsSession(sessionId),
          listAdminMessages({ sessionId, limit: 100 }),
        ]);
        if (cancelled) return;
        setSession(sessionRes.data || null);
        const rows = msgRes.data || [];
        setMessages(rows);
        const last = rows[rows.length - 1];
        if (last) {
          await markAdminRead({ sessionId, lastReadMessageId: last.id });
        }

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
        message.error('加载会话失败');
      } finally {
        if (!cancelled) setLoading(false);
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
  }, [sessionId, handleWsEvent, navigate]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, loading]);

  const onAccept = async () => {
    if (!sessionId) return;
    try {
      const res = await acceptCsSession(sessionId);
      setSession(res.data);
      message.success(canTakeover ? '已转接接入' : '已接入会话');
    } catch (e) {
      message.error(e instanceof Error ? e.message : '接入失败');
    }
  };

  const onClose = async () => {
    if (!sessionId) return;
    try {
      const res = await closeCsSession(sessionId);
      setSession(res.data);
      message.success('会话已结束');
    } catch (e) {
      message.error(e instanceof Error ? e.message : '结束失败');
    }
  };

  const openTransferModal = async () => {
    if (!canTransfer) return;
    try {
      const res = await listCsAgents();
      setTransferAgents((res.data || []).filter((a) => a.enabled !== 0));
      setTransferTargetId(undefined);
      setTransferOpen(true);
    } catch {
      message.error('加载客服列表失败');
    }
  };

  const onConfirmTransfer = async () => {
    if (!sessionId || !transferTargetId) {
      message.warning('请选择转接客服');
      return;
    }
    setTransferring(true);
    try {
      const res = await transferCsSession(sessionId, transferTargetId);
      setSession(res.data);
      setTransferOpen(false);
      message.success('已转接');
    } catch (e) {
      message.error(e instanceof Error ? e.message : '转接失败');
    } finally {
      setTransferring(false);
    }
  };

  const onSend = async (text?: string) => {
    const content = (text ?? draft).trim();
    if (!sessionId || !content || sending) return;
    if (session?.status === 'CLOSED') {
      message.warning('会话已结束');
      return;
    }
    if (session?.status === 'WAITING') {
      message.warning('请先接入会话');
      return;
    }
    if (!isMine) {
      message.warning(canManageOthers ? '请先点击「转接接入」后再回复' : '仅接待客服可回复');
      return;
    }
    setSending(true);
    try {
      const res = await sendAdminMessage({
        sessionId,
        clientMessageId: newClientMessageId(),
        content,
      });
      mergeMessage(res.data);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const canCompose = session?.status === 'ACTIVE' && isMine;
  const canSend = canCompose && !sending;

  const statusText =
    session?.status === 'WAITING'
      ? '等待接入'
      : session?.status === 'CLOSED'
        ? '已结束'
        : isMine
          ? '我在接待'
          : session?.agentNickname
            ? `${session.agentNickname}接待中`
            : agentOnlineState
              ? '接待中'
              : '离线';

  return (
    <div className="h5-page h5-chat-session">
      <div className="h5-chat-session__status">
        <div className="h5-chat-session__status-main">
          <span>
            <span className={`h5-chat__dot${agentOnlineState && wsStatus === 'connected' ? ' is-on' : ''}`} />{' '}
            {statusText}
            {session?.source ? ` · ${session.source}` : ''}
          </span>
        </div>
        <div className="h5-chat-session__actions">
          {canAcceptWaiting ? (
            <Button type="primary" size="small" onClick={() => void onAccept()}>
              接入
            </Button>
          ) : null}
          {canTakeover ? (
            <Button type="primary" size="small" onClick={() => void onAccept()}>
              转接接入
            </Button>
          ) : null}
          {canTransfer ? (
            <Button size="small" onClick={() => void openTransferModal()}>
              转接给…
            </Button>
          ) : null}
          {canCloseSession ? (
            <Button danger size="small" onClick={() => void onClose()}>
              结束
            </Button>
          ) : null}
        </div>
      </div>

      <div className="h5-chat-session__messages" ref={listRef}>
        {loading ? <div className="h5-chat-session__sys">加载中…</div> : null}
        {!loading && messages.length === 0 ? (
          <div className="h5-chat-session__sys">暂无消息，接入后可开始回复</div>
        ) : null}
        {messages.map((msg) => {
          if (msg.senderType === 'SYSTEM') {
            return (
              <div key={msg.messageId || msg.id} className="h5-chat-session__row is-sys">
                <div className="h5-chat-session__bubble is-sys">{msg.content}</div>
              </div>
            );
          }
          const mine = msg.senderType === 'AGENT';
          return (
            <div
              key={msg.messageId || msg.id}
              className={`h5-chat-session__row${mine ? ' is-mine' : ''}`}
            >
              <div className={`h5-chat-session__bubble${mine ? ' is-mine' : ''}`}>
                <div>{msg.content}</div>
                <div className="h5-chat-session__msg-time">
                  {msg.createdAt ? dayjs(msg.createdAt).format('HH:mm') : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="h5-chat-session__composer">
        {canCompose ? (
          <div className="h5-chat-session__quick">
            {QUICK_REPLIES.map((text) => (
              <button
                key={text}
                type="button"
                className="h5-chat-session__chip"
                onClick={() => void onSend(text)}
              >
                {text}
              </button>
            ))}
          </div>
        ) : null}
        <div className="h5-chat-session__input-row">
          <textarea
            className="h5-chat-session__input"
            value={draft}
            rows={1}
            placeholder={
              session?.status === 'WAITING'
                ? '请先接入后再回复'
                : session?.status === 'CLOSED'
                  ? '会话已结束'
                  : canTakeover
                    ? '点击上方「转接接入」后可回复'
                    : isMine
                      ? '请输入消息...'
                      : '仅接待客服可回复'
            }
            disabled={!canCompose}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void onSend();
              }
            }}
          />
          <button
            type="button"
            className="h5-chat-session__send"
            disabled={!canSend || !draft.trim()}
            onClick={() => void onSend()}
          >
            发送
          </button>
        </div>
      </div>

      <Modal
        title="转接会话"
        open={transferOpen}
        onCancel={() => setTransferOpen(false)}
        onOk={() => void onConfirmTransfer()}
        confirmLoading={transferring}
        okText="确认转接"
        destroyOnClose
        centered
      >
        <div style={{ marginBottom: 8 }}>选择要转接的客服：</div>
        <Select
          style={{ width: '100%' }}
          placeholder="选择客服"
          value={transferTargetId}
          onChange={(v) => setTransferTargetId(v)}
          options={transferAgents.map((a) => ({
            value: a.id,
            label: `${a.nickname || '客服'}${a.status === 'ONLINE' ? '（在线）' : '（离线）'}`,
            disabled: a.id === myAgent?.id,
          }))}
        />
      </Modal>
    </div>
  );
}
