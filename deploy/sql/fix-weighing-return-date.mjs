/**
 * 按「提交日」批量修正过磅查验回车日期（biz_local_store + 可选 jdy 镜像）
 *
 * 依赖（一次性）：
 *   cd deploy/sql && npm i mysql2
 *
 * 用法：
 *   # 只核对
 *   node fix-weighing-return-date.mjs --dry-run --submit-day=2026-12-05
 *
 *   # 实改（默认仅「差 1 天」）
 *   node fix-weighing-return-date.mjs --submit-day=2026-12-05 --apply
 *
 *   # 凡不一致都改
 *   node fix-weighing-return-date.mjs --submit-day=2026-12-05 --apply --all-mismatch
 *
 * 环境变量（或改下面 DEFAULTS）：
 *   MYSQL_HOST MYSQL_PORT MYSQL_USER MYSQL_PASSWORD MYSQL_DATABASE
 *
 * 议价库：MYSQL_DATABASE=dismantling_platform_yj 再跑一遍，并加 --pricing
 */

import mysql from 'mysql2/promise';

const DEFAULTS = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'dismantling_platform',
};

const WI_ENTRY = '662dc4486b4c3bc965464bae';
const BIZ_KEY = 'weighing-inspection';

function arg(name, fallback = '') {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}
function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

const submitDayScope = arg('submit-day', '');
const dryRun = hasFlag('dry-run') || !hasFlag('apply');
const onlyOffByOne = !hasFlag('all-mismatch');
const pricing = hasFlag('pricing');
const mirrorTable = pricing ? 'jdy_pricing_form_data' : 'jdy_form_data';

function dayOf(raw) {
  if (raw == null) return '';
  const s = String(raw).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // ISO Z → 东八区日历日
  if (s.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const day = parts.find((p) => p.type === 'day')?.value;
      return y && m && day ? `${y}-${m}-${day}` : '';
    }
  }
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function shouldFix(returnDay, submitDay) {
  if (!returnDay || !submitDay || returnDay === submitDay) return false;
  if (submitDayScope && submitDay !== submitDayScope) return false;
  if (!onlyOffByOne) return true;
  const a = new Date(`${returnDay}T00:00:00+08:00`);
  const b = new Date(`${submitDay}T00:00:00+08:00`);
  const diff = Math.round((b - a) / 86400000);
  return diff === 1;
}

async function fixBizLocal(conn) {
  const [rows] = await conn.query(
    'SELECT biz_key, rows_json FROM biz_local_store WHERE biz_key = ? LIMIT 1',
    [BIZ_KEY],
  );
  if (!rows.length) {
    console.log('[biz_local] 无 weighing-inspection 行');
    return { changed: 0, samples: [] };
  }
  let list;
  try {
    list = JSON.parse(rows[0].rows_json || '[]');
  } catch (e) {
    throw new Error(`biz_local rows_json 解析失败: ${e.message}`);
  }
  if (!Array.isArray(list)) throw new Error('biz_local rows_json 不是数组');

  const samples = [];
  let changed = 0;
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const returnDay = dayOf(row.returnDate);
    const submitDay = dayOf(row.submitTime);
    if (!shouldFix(returnDay, submitDay)) continue;
    samples.push({
      code: row.code,
      plate: row.plateNumber,
      from: returnDay,
      to: submitDay,
      submitTime: row.submitTime,
    });
    row.returnDate = submitDay;
    changed += 1;
  }

  console.log(`[biz_local] 待改 ${changed} 条`);
  for (const s of samples.slice(0, 20)) {
    console.log(`  ${s.code || '-'} ${s.plate || '-'} ${s.from} → ${s.to}  (提交 ${s.submitTime})`);
  }
  if (samples.length > 20) console.log(`  …另有 ${samples.length - 20} 条`);

  if (!dryRun && changed > 0) {
    await conn.query(
      'UPDATE biz_local_store SET rows_json = ?, updated_at = NOW() WHERE biz_key = ?',
      [JSON.stringify(list), BIZ_KEY],
    );
    console.log('[biz_local] 已写入');
  }
  return { changed, samples };
}

async function fixMirror(conn) {
  const [rows] = await conn.query(
    `SELECT id, data_id, submit_date, jdy_create_time, raw_data,
            creator_name
     FROM ${mirrorTable}
     WHERE entry_id = ?`,
    [WI_ENTRY],
  );

  const samples = [];
  let changed = 0;
  for (const r of rows) {
    let raw;
    try {
      raw = typeof r.raw_data === 'string' ? JSON.parse(r.raw_data || '{}') : r.raw_data || {};
    } catch {
      continue;
    }
    const returnRaw = raw.return_date ?? raw.returnDate ?? raw['回车日期'];
    const submitRaw =
      (r.submit_date && String(r.submit_date).trim()) ||
      raw.submitTime ||
      raw.createTime ||
      r.jdy_create_time;
    const returnDay = dayOf(returnRaw);
    const submitDay = dayOf(submitRaw);
    if (!shouldFix(returnDay, submitDay)) continue;

    samples.push({
      id: r.id,
      dataId: r.data_id,
      code: raw.number || raw.code || raw.entryCode,
      plate: raw.car_number || raw.plateNumber,
      from: returnDay,
      to: submitDay,
      submitter: r.creator_name,
    });

    if (!dryRun) {
      raw.return_date = submitDay;
      raw.returnDate = submitDay;
      raw['回车日期'] = submitDay;
      await conn.query(
        `UPDATE ${mirrorTable}
         SET raw_data = ?, jdy_update_time = DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s'), updated_at = NOW()
         WHERE id = ?`,
        [JSON.stringify(raw), r.id],
      );
    }
    changed += 1;
  }

  console.log(`[${mirrorTable}] 待改 ${changed} 条`);
  for (const s of samples.slice(0, 20)) {
    console.log(`  #${s.id} ${s.code || '-'} ${s.plate || '-'} ${s.from} → ${s.to}`);
  }
  if (samples.length > 20) console.log(`  …另有 ${samples.length - 20} 条`);
  if (!dryRun && changed > 0) console.log(`[${mirrorTable}] 已写入`);
  return { changed, samples };
}

async function fixEntryMaster(conn, codesToDay) {
  if (!codesToDay.size) return 0;
  let n = 0;
  for (const [code, day] of codesToDay) {
    if (!code || !day) continue;
    if (dryRun) {
      n += 1;
      continue;
    }
    const [res] = await conn.query(
      `UPDATE biz_entry_master
       SET return_date = ?, updated_from_biz = 'fix-return-to-submit-day', updated_at = NOW()
       WHERE entry_code = ?
         AND (return_date IS NULL OR return_date = '' OR LEFT(return_date, 10) <> ?)`,
      [day, code, day],
    );
    n += res.affectedRows || 0;
  }
  console.log(`[biz_entry_master] ${dryRun ? '将检查' : '已更新'} 约 ${n} 条（按编号）`);
  return n;
}

async function main() {
  console.log(
    JSON.stringify(
      {
        database: DEFAULTS.database,
        mirrorTable,
        submitDayScope: submitDayScope || '(全部)',
        onlyOffByOne,
        mode: dryRun ? 'DRY-RUN' : 'APPLY',
      },
      null,
      2,
    ),
  );

  const conn = await mysql.createConnection(DEFAULTS);
  try {
    if (!dryRun) await conn.beginTransaction();

    const local = await fixBizLocal(conn);
    const mirror = await fixMirror(conn);

    const map = new Map();
    for (const s of local.samples) {
      if (s.code) map.set(String(s.code).trim(), s.to);
    }
    for (const s of mirror.samples) {
      if (s.code) map.set(String(s.code).trim(), s.to);
    }
    await fixEntryMaster(conn, map);

    if (!dryRun) {
      await conn.commit();
      console.log('COMMIT 完成');
    } else {
      console.log('DRY-RUN：未写库。确认无误后加 --apply');
    }
  } catch (e) {
    if (!dryRun) await conn.rollback();
    console.error(e);
    process.exitCode = 1;
  } finally {
    await conn.end();
  }
}

main();
