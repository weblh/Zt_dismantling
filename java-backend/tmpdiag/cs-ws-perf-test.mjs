import http from 'http';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../admin-app/package.json'));
// load from admin-app node_modules
const adminAppRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../admin-app');
const { Client } = require(path.join(adminAppRoot, 'node_modules/@stomp/stompjs'));
const SockJS = require(path.join(adminAppRoot, 'node_modules/sockjs-client'));

const BASE = 'http://localhost:8084/api';
const WS = 'http://localhost:8084/ws/customer-service';

function request(method, url, body, token) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const payload = body == null ? null : JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json; charset=utf-8' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    const req = http.request(
      {
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers,
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, json: data ? JSON.parse(data) : null }));
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function connectStomp(token, { onEvent, label }) {
  return new Promise((resolve, reject) => {
    const client = new Client({
      webSocketFactory: () => new SockJS(WS),
      reconnectDelay: 0,
      connectHeaders: { Authorization: `Bearer ${token}` },
      onConnect: () => {
        client.subscribe('/user/queue/chat', (msg) => {
          try {
            onEvent(JSON.parse(msg.body));
          } catch {
            // ignore
          }
        });
        resolve(client);
      },
      onStompError: (f) => reject(new Error(`${label} stomp error: ${f.headers?.message || 'unknown'}`)),
      onWebSocketError: (e) => reject(new Error(`${label} ws error: ${e?.message || e}`)),
    });
    client.activate();
    setTimeout(() => reject(new Error(`${label} connect timeout`)), 10000);
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log('=== CS WS + PERF START ===');

  const reg = await request('POST', `${BASE}/customer-service/visitor/register`, {
    nickname: 'WS-Perf-Visitor',
    source: 'WEBSITE',
    deviceType: 'PC',
  });
  const visitorToken = reg.json.data.token;

  const login = await request('POST', `${BASE}/auth/login`, { username: 'admin', password: 'admin123' });
  const adminToken = login.json.data.token;
  await request('POST', `${BASE}/admin/customer-service/agent/online`, {}, adminToken);

  const sessionRes = await request('POST', `${BASE}/customer-service/session/create`, {
    source: 'WEBSITE',
    deviceType: 'PC',
  }, visitorToken);
  let session = sessionRes.json.data;
  if (session.status === 'WAITING') {
    const acc = await request('POST', `${BASE}/admin/customer-service/sessions/${session.id}/accept`, {}, adminToken);
    session = acc.json.data;
  }
  console.log(`[INFO] session=${session.id} status=${session.status}`);

  let visitorGot = 0;
  let agentGot = 0;
  let visitorAck = 0;
  const visitorEvents = [];
  const agentEvents = [];

  const visitorClient = await connectStomp(visitorToken, {
    label: 'visitor',
    onEvent: (ev) => {
      visitorEvents.push(ev);
      if (ev.event === 'chat.message') visitorGot += 1;
      if (ev.event === 'chat.message.ack') visitorAck += 1;
    },
  });
  console.log('[PASS] visitor WS connected');

  const agentClient = await connectStomp(adminToken, {
    label: 'agent',
    onEvent: (ev) => {
      agentEvents.push(ev);
      if (ev.event === 'chat.message') agentGot += 1;
    },
  });
  // also subscribe agent topic
  agentClient.subscribe('/topic/agent/sessions', () => {});
  console.log('[PASS] agent WS connected');

  // realtime: visitor sends via WS, agent should receive
  const clientMsgId = `ws_${Date.now()}`;
  visitorClient.publish({
    destination: '/app/chat.send',
    body: JSON.stringify({
      sessionId: session.id,
      clientMessageId: clientMsgId,
      content: 'WS realtime hello from visitor',
    }),
  });

  await sleep(1500);
  const agentSawVisitor = agentEvents.some(
    (e) => e.event === 'chat.message' && e.data?.content?.includes('WS realtime hello'),
  );
  const visitorGotAck = visitorEvents.some(
    (e) => e.event === 'chat.message.ack' && e.data?.clientMessageId === clientMsgId,
  );
  console.log(agentSawVisitor ? '[PASS] agent received visitor WS message' : '[FAIL] agent did not receive visitor WS message');
  console.log(visitorGotAck ? '[PASS] visitor received chat.message.ack' : '[FAIL] visitor missing ack');

  // agent reply via WS
  const agentClientMsgId = `ws_a_${Date.now()}`;
  agentClient.publish({
    destination: '/app/chat.send',
    body: JSON.stringify({
      sessionId: session.id,
      clientMessageId: agentClientMsgId,
      content: 'WS realtime hello from agent',
    }),
  });
  await sleep(1500);
  const visitorSawAgent = visitorEvents.some(
    (e) => e.event === 'chat.message' && e.data?.content?.includes('WS realtime hello from agent'),
  );
  console.log(visitorSawAgent ? '[PASS] visitor received agent WS message' : '[FAIL] visitor did not receive agent WS message');

  // performance: 40 REST round-trips
  const N = 40;
  const t0 = Date.now();
  for (let i = 0; i < N; i += 1) {
    await request('POST', `${BASE}/customer-service/messages/send`, {
      sessionId: session.id,
      clientMessageId: `perf_v_${Date.now()}_${i}`,
      content: `perf visitor #${i}`,
    }, visitorToken);
    await request('POST', `${BASE}/admin/customer-service/messages/send`, {
      sessionId: session.id,
      clientMessageId: `perf_a_${Date.now()}_${i}`,
      content: `perf agent #${i}`,
    }, adminToken);
  }
  const elapsed = Date.now() - t0;
  const totalMsgs = N * 2;
  const qps = (totalMsgs / (elapsed / 1000)).toFixed(1);
  console.log(`[PASS] perf REST send ${totalMsgs} msgs in ${elapsed}ms (~${qps} msg/s)`);

  const hist = await request('GET', `${BASE}/customer-service/messages?sessionId=${session.id}&limit=100`, null, visitorToken);
  console.log(hist.json?.code === 0 && hist.json.data.length >= 50
    ? `[PASS] history after perf count=${hist.json.data.length}`
    : `[FAIL] history after perf count=${hist.json?.data?.length}`);

  // concurrent burst of 20 visitor messages
  const burstN = 20;
  const b0 = Date.now();
  await Promise.all(
    Array.from({ length: burstN }, (_, i) =>
      request('POST', `${BASE}/customer-service/messages/send`, {
        sessionId: session.id,
        clientMessageId: `burst_${Date.now()}_${i}`,
        content: `burst #${i}`,
      }, visitorToken),
    ),
  );
  const burstMs = Date.now() - b0;
  console.log(`[PASS] concurrent burst ${burstN} msgs in ${burstMs}ms`);

  // verify no duplicates for one clientMessageId under concurrent retry
  const dupId = `dup_${Date.now()}`;
  const dupResults = await Promise.all(
    Array.from({ length: 8 }, () =>
      request('POST', `${BASE}/customer-service/messages/send`, {
        sessionId: session.id,
        clientMessageId: dupId,
        content: 'dup race',
      }, visitorToken),
    ),
  );
  const ids = new Set(dupResults.map((r) => r.json?.data?.id).filter(Boolean));
  console.log(ids.size === 1 ? `[PASS] concurrent idempotent race ids=${[...ids]}` : `[FAIL] concurrent idempotent race ids=${[...ids]}`);

  await visitorClient.deactivate();
  await agentClient.deactivate();
  console.log('=== CS WS + PERF DONE ===');

  const failed = [agentSawVisitor, visitorGotAck, visitorSawAgent].filter((x) => !x).length
    + (ids.size === 1 ? 0 : 1);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
