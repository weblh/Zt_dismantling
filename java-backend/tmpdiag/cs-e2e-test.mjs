import http from 'http';

const BASE = 'http://localhost:8084/api';
let passed = 0;
let failed = 0;
const results = [];

function ok(cond, name, detail = '') {
  if (cond) {
    passed += 1;
    results.push(`[PASS] ${name}`);
    console.log(`[PASS] ${name}`);
  } else {
    failed += 1;
    results.push(`[FAIL] ${name} :: ${detail}`);
    console.log(`[FAIL] ${name} :: ${detail}`);
  }
}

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
        res.on('end', () => {
          let json = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch {
            json = { raw: data };
          }
          resolve({ status: res.statusCode, json });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  console.log('=== CS E2E START ===');

  // 1 register visitor A
  const regA = await request('POST', `${BASE}/customer-service/visitor/register`, {
    nickname: 'E2E-Visitor-A',
    source: 'WEBSITE',
    deviceType: 'PC',
  });
  ok(regA.status === 200 && regA.json?.code === 0 && regA.json.data?.token, 'visitor A register', JSON.stringify(regA.json));
  const tokenA = regA.json.data.token;
  const visitorA = regA.json.data.visitorId;

  // 2 create session
  const sessionA = await request('POST', `${BASE}/customer-service/session/create`, {
    source: 'WEBSITE',
    deviceType: 'PC',
  }, tokenA);
  ok(sessionA.json?.code === 0 && sessionA.json.data?.id, 'visitor A create session', JSON.stringify(sessionA.json));
  const sidA = sessionA.json.data.id;
  ok(['WAITING', 'ACTIVE'].includes(sessionA.json.data.status), 'session A status WAITING/ACTIVE', sessionA.json.data.status);

  // 3 current
  const cur = await request('GET', `${BASE}/customer-service/session/current`, null, tokenA);
  ok(cur.json?.code === 0 && cur.json.data?.id === sidA, 'get current session', JSON.stringify(cur.json));

  // 4 create again same
  const sessionA2 = await request('POST', `${BASE}/customer-service/session/create`, {
    source: 'WEBSITE',
    deviceType: 'PC',
  }, tokenA);
  ok(sessionA2.json?.code === 0 && sessionA2.json.data?.id === sidA, 'recreate returns same open session', JSON.stringify(sessionA2.json));

  // 5 admin login
  const login = await request('POST', `${BASE}/auth/login`, { username: 'admin', password: 'admin123' });
  ok(login.json?.code === 0 && login.json.data?.token, 'admin login', JSON.stringify(login.json));
  const adminToken = login.json.data.token;

  // 6 agent online
  const online = await request('POST', `${BASE}/admin/customer-service/agent/online`, {}, adminToken);
  ok(online.json?.code === 0 && online.json.data?.status === 'ONLINE', 'agent online', JSON.stringify(online.json));

  // 7 list sessions
  const list = await request('GET', `${BASE}/admin/customer-service/sessions?pageNo=1&pageSize=50`, null, adminToken);
  const found = (list.json?.data?.records || []).some((s) => s.id === sidA);
  ok(list.json?.code === 0 && found, 'admin session list contains A', JSON.stringify({ total: list.json?.data?.total }));

  // 8 accept if waiting
  const detail = await request('GET', `${BASE}/admin/customer-service/sessions/${sidA}`, null, adminToken);
  if (detail.json?.data?.status === 'WAITING') {
    const acc = await request('POST', `${BASE}/admin/customer-service/sessions/${sidA}/accept`, {}, adminToken);
    ok(acc.json?.code === 0 && acc.json.data?.status === 'ACTIVE', 'accept session A', JSON.stringify(acc.json));
  } else {
    ok(detail.json?.data?.status === 'ACTIVE', 'session A already ACTIVE', JSON.stringify(detail.json));
  }

  // 9 visitor send
  const clientId1 = `e2e_v_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const msgV1 = await request('POST', `${BASE}/customer-service/messages/send`, {
    sessionId: sidA,
    clientMessageId: clientId1,
    content: 'Hello, scrap car price?',
  }, tokenA);
  ok(msgV1.json?.code === 0 && msgV1.json.data?.id, 'visitor send text', JSON.stringify(msgV1.json));
  const msgV1Id = msgV1.json.data.id;

  // 10 idempotent
  const msgV1b = await request('POST', `${BASE}/customer-service/messages/send`, {
    sessionId: sidA,
    clientMessageId: clientId1,
    content: 'Hello, scrap car price?',
  }, tokenA);
  ok(msgV1b.json?.code === 0 && msgV1b.json.data?.id === msgV1Id, 'message idempotent by clientMessageId', `${msgV1Id} vs ${msgV1b.json?.data?.id}`);

  // 11 agent reply
  const clientId2 = `e2e_a_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const msgA1 = await request('POST', `${BASE}/admin/customer-service/messages/send`, {
    sessionId: sidA,
    clientMessageId: clientId2,
    content: 'Please provide brand/model and city.',
  }, adminToken);
  ok(msgA1.json?.code === 0 && msgA1.json.data?.senderType === 'AGENT', 'agent reply text', JSON.stringify(msgA1.json));

  // 12 history
  const histV = await request('GET', `${BASE}/customer-service/messages?sessionId=${sidA}&limit=50`, null, tokenA);
  const histA = await request('GET', `${BASE}/admin/customer-service/messages?sessionId=${sidA}&limit=50`, null, adminToken);
  ok(histV.json?.code === 0 && (histV.json.data || []).some((m) => m.id === msgV1Id), 'visitor history has own msg', `count=${histV.json?.data?.length}`);
  ok(histA.json?.code === 0 && (histA.json.data || []).some((m) => m.id === msgA1.json.data.id), 'admin history has reply', `count=${histA.json?.data?.length}`);

  // 13 mark read
  const readV = await request('POST', `${BASE}/customer-service/messages/read`, {
    sessionId: sidA,
    lastReadMessageId: msgA1.json.data.id,
  }, tokenA);
  const readA = await request('POST', `${BASE}/admin/customer-service/messages/read`, {
    sessionId: sidA,
    lastReadMessageId: msgV1Id,
  }, adminToken);
  ok(readV.json?.code === 0 && readA.json?.code === 0, 'both sides mark read', JSON.stringify({ readV: readV.json, readA: readA.json }));

  // 14 visitor B isolation
  const regB = await request('POST', `${BASE}/customer-service/visitor/register`, {
    nickname: 'E2E-Visitor-B',
    source: 'WEBSITE',
    deviceType: 'MOBILE',
  });
  const tokenB = regB.json.data.token;
  const sessionB = await request('POST', `${BASE}/customer-service/session/create`, {
    source: 'WEBSITE',
    deviceType: 'MOBILE',
  }, tokenB);
  const sidB = sessionB.json.data.id;
  const cross = await request('GET', `${BASE}/customer-service/messages?sessionId=${sidA}&limit=10`, null, tokenB);
  ok(cross.status === 401 || cross.json?.code !== 0, 'visitor B cannot read session A', JSON.stringify(cross));

  // 15 admin token blocked on visitor API
  const badAdmin = await request('GET', `${BASE}/customer-service/session/current`, null, adminToken);
  ok(badAdmin.status === 401 || badAdmin.json?.code !== 0, 'admin token blocked on visitor API', JSON.stringify(badAdmin));

  // 16 visitor token blocked on admin API
  const badVisitor = await request('GET', `${BASE}/admin/customer-service/sessions?pageNo=1&pageSize=5`, null, tokenA);
  ok(badVisitor.status === 401 || badVisitor.json?.code !== 0, 'visitor token blocked on admin API', JSON.stringify(badVisitor));

  // 17 visitor profile
  const prof = await request('GET', `${BASE}/admin/customer-service/visitors/${visitorA}`, null, adminToken);
  ok(prof.json?.code === 0 && prof.json.data?.id === visitorA, 'get visitor profile', JSON.stringify(prof.json));

  // 18 close
  const closed = await request('POST', `${BASE}/admin/customer-service/sessions/${sidA}/close`, {}, adminToken);
  ok(closed.json?.code === 0 && closed.json.data?.status === 'CLOSED', 'close session A', JSON.stringify(closed.json));

  // 19 no send after close
  const afterClose = await request('POST', `${BASE}/customer-service/messages/send`, {
    sessionId: sidA,
    clientMessageId: `e2e_closed_${Date.now()}`,
    content: 'after close',
  }, tokenA);
  ok(afterClose.json?.code !== 0, 'visitor cannot send after close', JSON.stringify(afterClose.json));

  // 20 cursor pagination
  const page1 = await request('GET', `${BASE}/admin/customer-service/messages?sessionId=${sidA}&limit=2`, null, adminToken);
  const before = page1.json?.data?.[0]?.id;
  if (before) {
    const older = await request('GET', `${BASE}/admin/customer-service/messages?sessionId=${sidA}&beforeId=${before}&limit=20`, null, adminToken);
    const allOlder = (older.json?.data || []).every((m) => m.id < before);
    ok(older.json?.code === 0 && allOlder, 'cursor pagination beforeId', `before=${before}, older=${older.json?.data?.length}`);
  } else {
    ok(false, 'cursor pagination beforeId', 'no messages');
  }

  // 21 heartbeat
  const hb = await request('POST', `${BASE}/admin/customer-service/agent/heartbeat`, {}, adminToken);
  ok(hb.json?.code === 0 && hb.json.data?.status === 'ONLINE', 'agent heartbeat', JSON.stringify(hb.json));

  // 22 multi-turn on B
  if (sessionB.json.data.status === 'WAITING') {
    const accB = await request('POST', `${BASE}/admin/customer-service/sessions/${sidB}/accept`, {}, adminToken);
    ok(accB.json?.code === 0 && accB.json.data?.status === 'ACTIVE', 'accept session B', JSON.stringify(accB.json));
  } else {
    ok(sessionB.json.data.status === 'ACTIVE', 'session B already ACTIVE', sessionB.json.data.status);
  }
  for (let i = 1; i <= 5; i += 1) {
    await request('POST', `${BASE}/customer-service/messages/send`, {
      sessionId: sidB,
      clientMessageId: `e2e_b_v_${i}_${Date.now()}_${i}`,
      content: `VisitorB msg #${i}`,
    }, tokenB);
    await request('POST', `${BASE}/admin/customer-service/messages/send`, {
      sessionId: sidB,
      clientMessageId: `e2e_b_a_${i}_${Date.now()}_${i}`,
      content: `Agent reply B #${i}`,
    }, adminToken);
  }
  const histB = await request('GET', `${BASE}/customer-service/messages?sessionId=${sidB}&limit=50`, null, tokenB);
  ok(histB.json?.code === 0 && (histB.json.data || []).length >= 10, 'multi-turn history >= 10', `count=${histB.json?.data?.length}`);

  // 23 sockjs info
  const wsInfo = await request('GET', 'http://localhost:8084/ws/customer-service/info', null, null);
  ok(wsInfo.status === 200 && wsInfo.json?.websocket != null, 'SockJS /ws/customer-service/info', JSON.stringify(wsInfo.json));

  // 24 empty content rejected
  const empty = await request('POST', `${BASE}/customer-service/messages/send`, {
    sessionId: sidB,
    clientMessageId: `e2e_empty_${Date.now()}`,
    content: '   ',
  }, tokenB);
  ok(empty.json?.code !== 0, 'reject empty message', JSON.stringify(empty.json));

  // 25 overlong content rejected
  const longContent = 'x'.repeat(2001);
  const tooLong = await request('POST', `${BASE}/customer-service/messages/send`, {
    sessionId: sidB,
    clientMessageId: `e2e_long_${Date.now()}`,
    content: longContent,
  }, tokenB);
  ok(tooLong.json?.code !== 0, 'reject content > 2000', JSON.stringify(tooLong.json));

  console.log('');
  console.log(`=== CS E2E DONE: PASS=${passed} FAIL=${failed} ===`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
