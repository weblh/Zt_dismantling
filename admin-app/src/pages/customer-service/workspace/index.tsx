import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge,
  Button,
  Dropdown,
  Input,
  Modal,
  Segmented,
  Select,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ReloadOutlined,
  SendOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  acceptCsSession,
  agentHeartbeat,
  agentOffline,
  agentOnline,
  closeCsSession,
  getCsVisitor,
  listAdminMessages,
  listCsAgents,
  listCsSessions,
  markAdminRead,
  sendAdminMessage,
  transferCsSession,
} from '@/api/customer-service/admin';
import { getStoredUser } from '@/config/apps';
import { getToken } from '@/utils/authStorage';
import { CsWebSocketClient, type CsWsStatus } from '@/services/customer-service/websocket';
import type { CsAgent, CsMessage, CsSession, CsVisitor, CsWsEvent } from '@/types/customer-service';
import styles from './workspace.module.css';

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

type StatusTab = 'ALL' | 'WAITING' | 'ACTIVE' | 'CLOSED';

function newClientMessageId() {
  return `c_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function statusTag(status?: string) {
  if (status === 'WAITING') return <Tag color="orange">等待中</Tag>;
  if (status === 'ACTIVE') return <Tag color="green">接待中</Tag>;
  if (status === 'CLOSED') return <Tag>已结束</Tag>;
  return null;
}

export default function CustomerServiceWorkspacePage() {
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [keyword, setKeyword] = useState('');
  const [sessions, setSessions] = useState<CsSession[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<CsMessage[]>([]);
  const [visitor, setVisitor] = useState<CsVisitor | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [wsStatus, setWsStatus] = useState<CsWsStatus>('disconnected');
  const [agentOnlineState, setAgentOnlineState] = useState(false);
  const [myAgent, setMyAgent] = useState<CsAgent | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferAgents, setTransferAgents] = useState<CsAgent[]>([]);
  const [transferTargetId, setTransferTargetId] = useState<number | undefined>();
  const [transferring, setTransferring] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<CsWebSocketClient | null>(null);
  const activeIdRef = useRef<number | null>(null);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeId) || null,
    [sessions, activeId],
  );

  const canManageOthers = useMemo(() => resolveCanManageOthers(myAgent), [myAgent]);
  const isMine = !!activeSession?.agentId && activeSession.agentId === myAgent?.id;
  const canAcceptWaiting = activeSession?.status === 'WAITING';
  const canTakeover =
    canManageOthers &&
    activeSession?.status === 'ACTIVE' &&
    !!activeSession.agentId &&
    !isMine;
  const canCloseSession =
    !!activeSession &&
    activeSession.status !== 'CLOSED' &&
    (activeSession.status === 'WAITING' || isMine || canManageOthers);
  const canTransfer =
    canManageOthers &&
    !!activeSession &&
    (activeSession.status === 'WAITING' || activeSession.status === 'ACTIVE');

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

  const mergeMessage = useCallback((msg: CsMessage) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId)) {
        return prev.map((m) =>
          m.id === msg.id || m.clientMessageId === msg.clientMessageId ? { ...m, ...msg } : m,
        );
      }
      return [...prev, msg];
    });
    setSessions((prev) =>
      prev.map((s) =>
        s.id === msg.sessionId
          ? {
              ...s,
              lastMessagePreview: msg.content,
              lastMessageAt: msg.createdAt,
              unreadCount:
                activeIdRef.current === msg.sessionId || msg.senderType === 'AGENT'
                  ? s.unreadCount || 0
                  : (s.unreadCount || 0) + 1,
            }
          : s,
      ),
    );
  }, []);

  const openSession = useCallback(async (session: CsSession) => {
    setActiveId(session.id);
    setVisitor(null);
    try {
      const [msgRes, visitorRes] = await Promise.all([
        listAdminMessages({ sessionId: session.id, limit: 100 }),
        getCsVisitor(session.visitorId),
      ]);
      const rows = msgRes.data || [];
      setMessages(rows);
      setVisitor(visitorRes.data || null);
      const last = rows[rows.length - 1];
      if (last) {
        await markAdminRead({ sessionId: session.id, lastReadMessageId: last.id });
        setSessions((prev) =>
          prev.map((s) => (s.id === session.id ? { ...s, unreadCount: 0 } : s)),
        );
      }
    } catch {
      setMessages([]);
    }
  }, []);

  const handleWsEvent = useCallback(
    (event: CsWsEvent) => {
      const data = event.data as CsSession & CsMessage;
      if (event.event === 'chat.message' || event.event === 'chat.message.ack') {
        if (data?.sessionId) {
          if (activeIdRef.current === data.sessionId) {
            mergeMessage(data as CsMessage);
            void markAdminRead({
              sessionId: data.sessionId,
              lastReadMessageId: (data as CsMessage).id,
            });
          } else {
            mergeMessage(data as CsMessage);
          }
        }
        return;
      }
      if (
        event.event === 'session.created' ||
        event.event === 'session.assigned' ||
        event.event === 'session.closed'
      ) {
        if (data?.id) {
          upsertSession(data as CsSession);
          if (activeIdRef.current === data.id) {
            setActiveId(data.id);
          }
        }
        void loadSessions();
      }
    },
    [loadSessions, mergeMessage, upsertSession],
  );

  useEffect(() => {
    let heartbeatTimer: number | undefined;
    let cancelled = false;
    const boot = async () => {
      try {
        const onlineRes = await agentOnline();
        if (cancelled) return;
        setMyAgent(onlineRes.data || null);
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

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, activeId]);

  const onAccept = async () => {
    if (!activeId) return;
    const res = await acceptCsSession(activeId);
    upsertSession(res.data);
    message.success(canTakeover ? '已转接接入' : '已接入会话');
    void loadSessions();
  };

  const onClose = async () => {
    if (!activeId) return;
    const res = await closeCsSession(activeId);
    upsertSession(res.data);
    message.success('会话已结束');
    void loadSessions();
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
    if (!activeId || !transferTargetId) {
      message.warning('请选择转接客服');
      return;
    }
    setTransferring(true);
    try {
      const res = await transferCsSession(activeId, transferTargetId);
      upsertSession(res.data);
      setTransferOpen(false);
      message.success('已转接');
      void loadSessions();
    } finally {
      setTransferring(false);
    }
  };

  const onSend = async (text?: string) => {
    const content = (text ?? draft).trim();
    if (!activeId || !content || sending) return;
    if (activeSession?.status === 'CLOSED') {
      message.warning('会话已结束');
      return;
    }
    if (activeSession?.status === 'WAITING') {
      message.warning('请先接入会话');
      return;
    }
    if (!isMine) {
      message.warning(canTakeover ? '请先点击「转接接入」后再回复' : '仅接待客服可回复');
      return;
    }
    setSending(true);
    const clientMessageId = newClientMessageId();
    try {
      const res = await sendAdminMessage({
        sessionId: activeId,
        clientMessageId,
        content,
      });
      mergeMessage(res.data);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={styles.root}>
      <aside className={styles.sidebar}>
        <div className={styles.head}>
          <div>
            <h2 className={styles.title}>会话列表（{total}）</h2>
            <div className={styles.meta}>
              {agentOnlineState ? '在线' : '离线'} · WS {wsStatus}
            </div>
          </div>
          <Button
            type="text"
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void loadSessions()}
          />
        </div>
        <div className={styles.searchWrap}>
          <Input.Search
            allowClear
            placeholder="搜索客户或会话"
            onSearch={() => void loadSessions()}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
        <div className={styles.tabs}>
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
        <div className={styles.list}>
          {sessions.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.item} ${activeId === item.id ? styles.itemActive : ''}`}
              onClick={() => void openSession(item)}
            >
              <div className={styles.avatar}>{(item.visitorNickname || '访').slice(0, 1)}</div>
              <div className={styles.itemBody}>
                <div className={styles.itemTop}>
                  <span className={styles.name}>{item.visitorNickname || item.visitorNo}</span>
                  <span className={styles.time}>
                    {item.lastMessageAt ? dayjs(item.lastMessageAt).format('HH:mm') : ''}
                  </span>
                </div>
                <div className={styles.preview}>{item.lastMessagePreview || '暂无消息'}</div>
                <div className={styles.badgeRow}>
                  {statusTag(item.status)}
                  {(item.unreadCount || 0) > 0 ? <Badge count={item.unreadCount} /> : null}
                </div>
              </div>
            </button>
          ))}
        </div>
      </aside>

      <section className={styles.main}>
        {!activeSession ? (
          <div className={styles.empty}>选择左侧会话开始接待</div>
        ) : (
          <>
            <div className={styles.head}>
              <div>
                <h2 className={styles.title}>
                  {activeSession.visitorNickname || activeSession.visitorNo}
                </h2>
                <div className={styles.meta}>
                  {activeSession.source || '官网'} · {activeSession.deviceType || '-'} ·{' '}
                  {statusTag(activeSession.status)}
                </div>
              </div>
              <div className={styles.chatHeadActions}>
                {canAcceptWaiting ? (
                  <Button type="primary" onClick={() => void onAccept()}>
                    接入
                  </Button>
                ) : null}
                {canTakeover ? (
                  <Button type="primary" onClick={() => void onAccept()}>
                    转接接入
                  </Button>
                ) : null}
                {canTransfer ? (
                  <Button icon={<SwapOutlined />} onClick={() => void openTransferModal()}>
                    转接给…
                  </Button>
                ) : null}
                {canCloseSession ? (
                  <Button danger onClick={() => void onClose()}>
                    结束会话
                  </Button>
                ) : null}
              </div>
            </div>
            <div className={styles.messages} ref={listRef}>
              {messages.map((msg) => {
                const rowClass =
                  msg.senderType === 'AGENT'
                    ? styles.bubbleRowAgent
                    : msg.senderType === 'SYSTEM'
                      ? styles.bubbleRowSystem
                      : '';
                const bubbleClass =
                  msg.senderType === 'AGENT'
                    ? styles.bubbleAgent
                    : msg.senderType === 'SYSTEM'
                      ? styles.bubbleSystem
                      : styles.bubbleVisitor;
                return (
                  <div key={msg.messageId || msg.id} className={`${styles.bubbleRow} ${rowClass}`}>
                    <div className={`${styles.bubble} ${bubbleClass}`}>
                      <div>{msg.content}</div>
                      {msg.senderType !== 'SYSTEM' ? (
                        <div className={styles.msgTime}>
                          {msg.createdAt ? dayjs(msg.createdAt).format('HH:mm:ss') : ''}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={styles.composer}>
              <div className={styles.composerTools}>
                <Dropdown
                  menu={{
                    items: QUICK_REPLIES.map((text, idx) => ({
                      key: String(idx),
                      label: text,
                      onClick: () => void onSend(text),
                    })),
                  }}
                >
                  <Button size="small">快捷回复</Button>
                </Dropdown>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Enter 发送
                </Typography.Text>
              </div>
              <Space.Compact style={{ width: '100%' }}>
                <Input.TextArea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  autoSize={{ minRows: 2, maxRows: 4 }}
                  placeholder={
                    activeSession.status === 'WAITING'
                      ? '请先接入后再回复'
                      : activeSession.status === 'CLOSED'
                        ? '会话已结束'
                        : canTakeover
                          ? '点击「转接接入」后可回复'
                          : isMine
                            ? '输入回复内容'
                            : '仅接待客服可回复'
                  }
                  disabled={activeSession.status !== 'ACTIVE' || !isMine}
                  onPressEnter={(e) => {
                    if (!e.shiftKey) {
                      e.preventDefault();
                      void onSend();
                    }
                  }}
                />
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  loading={sending}
                  disabled={activeSession.status !== 'ACTIVE' || !isMine}
                  onClick={() => void onSend()}
                >
                  发送
                </Button>
              </Space.Compact>
            </div>
          </>
        )}
      </section>

      <Modal
        title="转接会话"
        open={transferOpen}
        onCancel={() => setTransferOpen(false)}
        onOk={() => void onConfirmTransfer()}
        confirmLoading={transferring}
        okText="确认转接"
        destroyOnClose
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

      <aside className={styles.profile}>
        <div className={styles.head}>
          <h2 className={styles.title}>客户资料</h2>
          {agentOnlineState ? (
            <Tag icon={<CheckCircleOutlined />} color="success">
              在线
            </Tag>
          ) : (
            <Tag>离线</Tag>
          )}
        </div>
        <div className={styles.profileBody}>
          {!visitor ? (
            <div className={styles.empty}>暂无客户信息</div>
          ) : (
            <>
              <div className={styles.profileCard}>
                <div className={styles.avatar} style={{ width: 64, height: 64, margin: '0 auto' }}>
                  {(visitor.nickname || '访').slice(0, 1)}
                </div>
                <div className={styles.profileName}>{visitor.nickname}</div>
                <div className={styles.meta}>{visitor.visitorNo}</div>
              </div>
              <div className={styles.sectionTitle}>基本信息</div>
              <div className={styles.kv}>
                <span>来源</span>
                <span>{visitor.source || '-'}</span>
                <span>设备</span>
                <span>{visitor.deviceType || '-'}</span>
                <span>IP</span>
                <span>{visitor.clientIp || '-'}</span>
                <span>首次访问</span>
                <span>
                  {visitor.createdAt ? dayjs(visitor.createdAt).format('YYYY-MM-DD HH:mm') : '-'}
                </span>
                <span>历史会话</span>
                <span>{visitor.historySessionCount ?? 0} 次</span>
              </div>
              <div className={styles.sectionTitle}>当前会话</div>
              <div className={styles.kv}>
                <span>编号</span>
                <span>{activeSession?.sessionNo || '-'}</span>
                <span>状态</span>
                <span>{statusTag(activeSession?.status)}</span>
                <span>接待</span>
                <span>{activeSession?.agentNickname || '-'}</span>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
