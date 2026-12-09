import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CONTACT } from '../content';
import { useSite } from '../WebsiteI18n';
import {
  clearVisitorAuth,
  createVisitorSession,
  getCurrentVisitorSession,
  getStoredVisitorAuth,
  getVisitorToken,
  listVisitorMessages,
  markVisitorRead,
  registerVisitor,
  saveVisitorAuth,
  sendVisitorMessage,
} from '@/api/customer-service/visitor';
import { CsWebSocketClient, type CsWsStatus } from '@/services/customer-service/websocket';
import type { CsMessage, CsSession, CsWsEvent } from '@/types/customer-service';

function newClientMessageId() {
  return `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function detectDeviceType() {
  if (typeof navigator === 'undefined') return 'PC';
  return /Mobile|Android|iPhone/i.test(navigator.userAgent) ? 'MOBILE' : 'PC';
}

export default function WeChatCS() {
  const { copy } = useSite();
  const cs = copy.cs;
  const [open, setOpen] = useState(false);
  const [booting, setBooting] = useState(false);
  const [session, setSession] = useState<CsSession | null>(null);
  const [messages, setMessages] = useState<CsMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [wsStatus, setWsStatus] = useState<CsWsStatus>('disconnected');
  const [moreOpen, setMoreOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<CsWebSocketClient | null>(null);
  const sessionIdRef = useRef<number | null>(null);

  useEffect(() => {
    sessionIdRef.current = session?.id ?? null;
  }, [session]);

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
        if (msg.senderType !== 'VISITOR' && msg.id) {
          void markVisitorRead({ sessionId: msg.sessionId, lastReadMessageId: msg.id });
        }
        return;
      }
      if (event.event === 'session.assigned' || event.event === 'session.closed') {
        const next = event.data as CsSession;
        if (next?.id && next.id === sessionIdRef.current) {
          setSession((prev) => (prev ? { ...prev, ...next } : next));
        }
      }
    },
    [mergeMessage],
  );

  const connectWs = useCallback(
    (token: string) => {
      wsRef.current?.disconnect();
      const ws = new CsWebSocketClient();
      wsRef.current = ws;
      ws.connect({
        token,
        onEvent: handleWsEvent,
        onStatus: setWsStatus,
      });
    },
    [handleWsEvent],
  );

  const bootstrap = useCallback(async () => {
    setBooting(true);
    setError('');
    try {
      let auth = getStoredVisitorAuth();
      if (!auth?.token) {
        const registered = await registerVisitor({
          source: 'WEBSITE',
          deviceType: detectDeviceType(),
        });
        saveVisitorAuth(registered);
        auth = registered;
      }

      let current = await getCurrentVisitorSession().catch(() => null);
      if (!current) {
        current = await createVisitorSession({
          source: 'WEBSITE',
          deviceType: detectDeviceType(),
        });
      }
      setSession(current);
      const rows = await listVisitorMessages({ sessionId: current.id, limit: 100 });
      setMessages(rows || []);
      const last = rows?.[rows.length - 1];
      if (last) {
        await markVisitorRead({ sessionId: current.id, lastReadMessageId: last.id });
      }
      connectWs(getVisitorToken());
    } catch (e) {
      clearVisitorAuth();
      setError(e instanceof Error ? e.message : '连接失败');
    } finally {
      setBooting(false);
    }
  }, [connectWs]);

  useEffect(() => {
    if (!open) {
      wsRef.current?.disconnect();
      wsRef.current = null;
      return;
    }
    void bootstrap();
    return () => {
      wsRef.current?.disconnect();
      wsRef.current = null;
    };
  }, [open, bootstrap]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open]);

  const onSend = async (text?: string) => {
    const content = (text ?? draft).trim();
    if (!session || !content || sending) return;
    if (session.status === 'CLOSED') {
      setError(cs.endedTip);
      return;
    }
    setSending(true);
    setError('');
    const clientMessageId = newClientMessageId();
    try {
      const msg = await sendVisitorMessage({
        sessionId: session.id,
        clientMessageId,
        content,
      });
      mergeMessage(msg);
      setDraft('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={open ? 'site-cs open' : 'site-cs'}>
      {open ? (
        <div className="site-cs-panel site-cs-chat" role="dialog" aria-label={cs.title}>
          <header className="site-cs-chat-header">
            <div>
              <strong>{cs.title}</strong>
              <span className="site-cs-status">
                {booting
                  ? cs.connecting
                  : wsStatus === 'connected'
                    ? session?.status === 'WAITING'
                      ? cs.waitingTip
                      : session?.status === 'CLOSED'
                        ? cs.endedTip
                        : '在线'
                    : cs.offlineTip}
              </span>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={cs.close}>
              ×
            </button>
          </header>

          <div className="site-cs-messages" ref={listRef}>
            <div className="site-cs-sys">{cs.greeting}</div>
            {messages.map((msg) => {
              if (msg.senderType === 'SYSTEM') {
                return (
                  <div key={msg.messageId || msg.id} className="site-cs-sys">
                    {msg.content}
                  </div>
                );
              }
              const mine = msg.senderType === 'VISITOR';
              return (
                <div
                  key={msg.messageId || msg.id}
                  className={mine ? 'site-cs-bubble mine' : 'site-cs-bubble'}
                >
                  {msg.content}
                </div>
              );
            })}
            {!booting && messages.length === 0 ? (
              <div className="site-cs-chips">
                {cs.chips.map((chip) => (
                  <button key={chip} type="button" onClick={() => void onSend(chip)}>
                    {chip}
                  </button>
                ))}
              </div>
            ) : null}
            {error ? <div className="site-cs-error">{error}</div> : null}
          </div>

          <div className="site-cs-composer">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={cs.placeholder}
              disabled={booting || session?.status === 'CLOSED'}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void onSend();
                }
              }}
            />
            <button
              type="button"
              className="site-cs-send"
              disabled={booting || sending || !draft.trim() || session?.status === 'CLOSED'}
              onClick={() => void onSend()}
            >
              {cs.send}
            </button>
          </div>

          <div className="site-cs-more">
            <button type="button" className="site-cs-more-toggle" onClick={() => setMoreOpen((v) => !v)}>
              {moreOpen ? cs.close : '电话 / 询价'}
            </button>
            {moreOpen ? (
              <div className="site-cs-more-panel">
                <p>{cs.hint}</p>
                <ul>
                  {CONTACT.phones.map((phone) => (
                    <li key={phone}>
                      <a href={`tel:${phone}`}>{phone}</a>
                    </li>
                  ))}
                </ul>
                <div className="site-cs-actions">
                  <a className="btn btn-primary" href={`tel:${CONTACT.phones[0]}`}>
                    {cs.call}
                  </a>
                  <Link className="btn btn-ghost-dark" to="/inquiry" onClick={() => setOpen(false)}>
                    {cs.inquiry}
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className="site-cs-fab"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="site-cs-fab-icon" aria-hidden="true">
          客
        </span>
        <span>{open ? cs.close : cs.open}</span>
      </button>
    </div>
  );
}
