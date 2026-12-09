import { Client, type IMessage, type StompSubscription } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import type { CsWsEvent } from '@/types/customer-service';

export type CsWsStatus = 'connecting' | 'connected' | 'disconnected';

function resolveWsUrl(): string {
  const configured = (import.meta.env.VITE_WS_URL || '/ws/customer-service').trim();
  if (/^wss?:\/\//i.test(configured) || /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const path = configured.startsWith('/') ? configured : `/${configured}`;
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export class CsWebSocketClient {
  private client: Client | null = null;
  private agentSub: StompSubscription | null = null;

  connect(options: {
    token: string;
    subscribeAgentTopic?: boolean;
    onEvent: (event: CsWsEvent) => void;
    onStatus?: (status: CsWsStatus) => void;
  }) {
    this.disconnect();
    options.onStatus?.('connecting');

    const client = new Client({
      webSocketFactory: () => new SockJS(resolveWsUrl()) as WebSocket,
      reconnectDelay: 3000,
      heartbeatIncoming: 15000,
      heartbeatOutgoing: 15000,
      connectHeaders: {
        Authorization: `Bearer ${options.token}`,
      },
      onConnect: () => {
        options.onStatus?.('connected');
        client.subscribe('/user/queue/chat', (msg: IMessage) => {
          this.handleMessage(msg, options.onEvent);
        });
        if (options.subscribeAgentTopic) {
          this.agentSub = client.subscribe('/topic/agent/sessions', (msg: IMessage) => {
            this.handleMessage(msg, options.onEvent);
          });
        }
      },
      onDisconnect: () => options.onStatus?.('disconnected'),
      onStompError: () => options.onStatus?.('disconnected'),
      onWebSocketClose: () => options.onStatus?.('disconnected'),
    });

    this.client = client;
    client.activate();
  }

  private handleMessage(msg: IMessage, onEvent: (event: CsWsEvent) => void) {
    try {
      const body = JSON.parse(msg.body) as CsWsEvent;
      if (body && body.event) {
        onEvent(body);
      }
    } catch {
      // ignore malformed
    }
  }

  sendChat(payload: { sessionId: number; clientMessageId: string; content: string }) {
    this.client?.publish({
      destination: '/app/chat.send',
      body: JSON.stringify(payload),
    });
  }

  sendRead(payload: { sessionId: number; lastReadMessageId: number }) {
    this.client?.publish({
      destination: '/app/chat.read',
      body: JSON.stringify(payload),
    });
  }

  disconnect() {
    try {
      this.agentSub?.unsubscribe();
    } catch {
      // ignore
    }
    this.agentSub = null;
    if (this.client) {
      void this.client.deactivate();
      this.client = null;
    }
  }
}
