import { mergeLocalRemoteSalesRows } from '@/utils/salesApprovalRows';

/** 议价与收车同域时隔离本机草稿，避免过磅/结账/付款申请串库 */
const STORAGE_PREFIX =
  (import.meta.env.VITE_APP_MODE || '').trim() === 'bargain'
    ? 'biz-local-bargain-'
    : 'biz-local-';

/** 供 supplier/payee 等直读写 localStorage 时与本模块前缀一致 */
export function bizLocalStorageKey(bizKey: string) {
  return STORAGE_PREFIX + bizKey;
}

type RowLike = { id?: number | string; dataId?: string; key?: string };

/** 行唯一键：优先 id，其次 dataId / key（与后端合并规则一致） */
function rowKey(row: RowLike): string {
  const raw = row.id ?? row.dataId ?? row.key;
  return raw == null || String(raw).trim() === '' ? '' : String(raw);
}

function parseRows(raw: string | null): RowLike[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RowLike[]) : [];
  } catch {
    return [];
  }
}

export function getLocalBizRows<T>(bizKey: string): T[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + bizKey);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

const syncTimers: Record<string, ReturnType<typeof setTimeout>> = {};
const deleteTimers: Record<string, ReturnType<typeof setTimeout>> = {};
const pendingDeletes: Record<string, Set<string>> = {};
/** 待落库行：提交时可立刻 flush，避免只写本机、其他账号看不到 */
const pendingSyncRows: Record<string, unknown[]> = {};
const syncInflight: Record<string, Promise<void> | undefined> = {};

/** 落库前去掉 dataURL，避免生产环境 PUT 体过大导致跨端不可见 */
function slimRowForServerSync(row: unknown): unknown {
  if (!row || typeof row !== 'object') return row;
  const src = row as Record<string, unknown>;
  const next: Record<string, unknown> = { ...src };
  for (const key of ['images', 'photos', 'inspectionPhotos', 'pickTopPhotos'] as const) {
    const raw = next[key];
    if (!Array.isArray(raw)) continue;
    next[key] = raw
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>;
          return String(o.url || o.previewUrl || o.thumbUrl || '').trim();
        }
        return '';
      })
      .filter((u) => u && !/^data:/i.test(u))
      .slice(0, 9);
  }
  return next;
}

async function putRowsNow(bizKey: string, rows: unknown[]): Promise<void> {
  const { putBizLocalRows } = await import('@/api/bizLocal');
  const slimmed = rows.map(slimRowForServerSync);
  // 多行时逐条 upsert，避免整包过大在生产环境被网关拒掉（PC 有、H5 无）
  if (slimmed.length > 1) {
    let ok = 0;
    let lastErr: unknown;
    for (const row of slimmed) {
      try {
        await putBizLocalRows(bizKey, [row]);
        ok += 1;
      } catch (err) {
        lastErr = err;
      }
    }
    if (ok === 0) {
      throw lastErr instanceof Error ? lastErr : new Error('biz_local 逐条写入全部失败');
    }
    return;
  }
  await putBizLocalRows(bizKey, slimmed);
}

/** 防抖同步到服务端（离线时静默失败；业务提交请再调 flushBizLocalServerSync） */
function queueBizLocalServerSync<T>(bizKey: string, rows: T[]) {
  pendingSyncRows[bizKey] = rows as unknown[];
  if (syncTimers[bizKey]) clearTimeout(syncTimers[bizKey]);
  syncTimers[bizKey] = setTimeout(() => {
    delete syncTimers[bizKey];
    const payload = pendingSyncRows[bizKey] ?? (rows as unknown[]);
    const run = putRowsNow(bizKey, payload)
      .then(() => {
        if (pendingSyncRows[bizKey] === payload) delete pendingSyncRows[bizKey];
      })
      .catch(() => {});
    syncInflight[bizKey] = run.finally(() => {
      if (syncInflight[bizKey] === run) delete syncInflight[bizKey];
    });
  }, 400);
}

/**
 * 立刻把本机 biz_local 推到服务端（跨账号可见的关键路径）。
 * 建议提交时传 onlyRows=[saved]，只同步当条，避免整表含多张 base64 照片导致生产环境请求过大失败。
 * 成功返回 true；失败/超时返回 false（本机数据仍在）。
 */
export async function flushBizLocalServerSync(
  bizKey: string,
  onlyRows?: unknown[],
): Promise<boolean> {
  if (syncTimers[bizKey]) {
    clearTimeout(syncTimers[bizKey]);
    delete syncTimers[bizKey];
  }
  const rows =
    onlyRows && onlyRows.length > 0
      ? onlyRows
      : (pendingSyncRows[bizKey] ?? (getLocalBizRows(bizKey) as unknown[]));
  // 按行提交时取消「整表」待同步，避免 400ms 后再发一次超大体
  if (onlyRows && onlyRows.length > 0) {
    delete pendingSyncRows[bizKey];
  }
  const runOnce = () =>
    putRowsNow(bizKey, rows).then(() => {
      if (!onlyRows?.length) delete pendingSyncRows[bizKey];
    });
  // 弱网/502 时重试一次，避免手机已保存但 PC 永远拉不到
  const run = runOnce().catch(() =>
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, 800);
    }).then(() => runOnce()),
  );
  syncInflight[bizKey] = run.finally(() => {
    if (syncInflight[bizKey] === run) delete syncInflight[bizKey];
  });
  try {
    await Promise.race([
      run,
      new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('sync-timeout')), 20000);
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

/** 防抖批量删除服务端行（离线时静默失败） */
function queueBizLocalServerDelete(bizKey: string, ids: string[]) {
  if (ids.length === 0) return;
  const set = pendingDeletes[bizKey] || (pendingDeletes[bizKey] = new Set<string>());
  ids.forEach((id) => set.add(id));
  if (deleteTimers[bizKey]) clearTimeout(deleteTimers[bizKey]);
  deleteTimers[bizKey] = setTimeout(() => {
    const batch = Array.from(pendingDeletes[bizKey] || []);
    delete pendingDeletes[bizKey];
    if (batch.length === 0) return;
    import('@/api/bizLocal')
      .then(({ deleteBizLocalServerRows }) => deleteBizLocalServerRows(bizKey, batch))
      .catch(() => {});
  }, 400);
}

/**
 * 从服务端拉取 biz_local 并覆盖本机缓存。
 * - 服务端为空：清空本机，禁止把旧测试数据自动推回库
 * - 打开页面不做自动回写；跨端可见靠保存时的 flushBizLocalServerSync
 * - 简道云历史仍只在点「同步 / 重新同步所有」时拉取
 */
export async function hydrateLocalBizRowsFromServer<T extends { id?: number | string }>(
  bizKey: string,
): Promise<T[]> {
  try {
    const { getBizLocalRows } = await import('@/api/bizLocal');
    const res = await getBizLocalRows<T>(bizKey);
    const serverRows = res.data || [];
    if (serverRows.length > 0) {
      let nextRows = serverRows;
      // 销售审批按业务编号合并本机未提交编辑，避免同号不同 id 堆成两行
      if (
        bizKey === 'finished-product-approval' ||
        bizKey === 'part-approval' ||
        bizKey === 'finished-product-ledger' ||
        bizKey === 'part-ledger'
      ) {
        const local = getLocalBizRows<T>(bizKey);
        nextRows = mergeLocalRemoteSalesRows(
          local as Array<T & { code?: string }>,
          serverRows as Array<T & { code?: string }>,
        ) as T[];
      }
      localStorage.setItem(STORAGE_PREFIX + bizKey, JSON.stringify(nextRows));
      return nextRows;
    }
    localStorage.setItem(STORAGE_PREFIX + bizKey, '[]');
    return [];
  } catch {
    // 离线或未登录：保留本机缓存，但不向服务端回写
  }
  return getLocalBizRows<T>(bizKey);
}

export function setLocalBizRows<T>(bizKey: string, rows: T[]) {
  const key = STORAGE_PREFIX + bizKey;
  const next = JSON.stringify(rows);
  let prevRaw: string | null = null;
  // 内容未变则跳过，避免无意义 PUT，以及跨标签页 storage 事件连环触发字典预热
  try {
    prevRaw = localStorage.getItem(key);
    if (prevRaw === next) return;
  } catch {
    // ignore quota / access errors and continue write attempt
  }
  try {
    localStorage.setItem(key, next);
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: string }).name) : '';
    if (name === 'QuotaExceededError' || /quota|exceeded/i.test(String(err))) {
      throw new Error('本机存储空间不足（照片过大或历史过多），请压缩后重试或清理旧单据');
    }
    throw err instanceof Error ? err : new Error('本机保存失败');
  }
  // 按行同步：新增/修改走合并 PUT，被移除的行单独删除，避免整表覆盖丢数据
  const nextKeys = new Set(
    rows.map((r) => rowKey(r as unknown as RowLike)).filter(Boolean),
  );
  const removedIds = Array.from(
    new Set(
      parseRows(prevRaw)
        .filter((r) => r.id != null && String(r.id).trim() !== '')
        .filter((r) => !nextKeys.has(String(r.id)))
        .map((r) => String(r.id)),
    ),
  );
  queueBizLocalServerSync(bizKey, rows);
  queueBizLocalServerDelete(bizKey, removedIds);
}

export function addLocalBizRow<T extends { id: number }>(
  bizKey: string,
  row: Omit<T, 'id'> & Partial<Pick<T, 'id'>>,
): T {
  const rows = getLocalBizRows<T>(bizKey);
  const newRow = { ...row, id: row.id ?? Date.now() } as T;
  rows.unshift(newRow);
  setLocalBizRows(bizKey, rows);
  return newRow;
}

export function updateLocalBizRow<T extends { id: number }>(bizKey: string, id: number, patch: Partial<T>) {
  const rows = getLocalBizRows<T>(bizKey);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  rows[idx] = { ...rows[idx], ...patch };
  setLocalBizRows(bizKey, rows);
  return rows[idx];
}

/** 本地有则更新，无则按原 id 新增（用于覆盖远端同步数据的本地编辑） */
export function upsertLocalBizRow<T extends { id: number }>(bizKey: string, row: T): T {
  const updated = updateLocalBizRow<T>(bizKey, row.id, row);
  if (updated) return updated;
  return addLocalBizRow<T>(bizKey, row);
}

/** 本地优先合并远端：同 id 用本地覆盖，仅本地有的行置顶（id 统一转字符串，避免 PC/H5 数字类型不一致重复） */
export function mergeLocalRemoteRows<T extends { id: number | string }>(local: T[], remote: T[]): T[] {
  const idKey = (id: number | string) => String(id);
  const localById = new Map(local.map((r) => [idKey(r.id), r]));
  const remoteIds = new Set(remote.map((r) => idKey(r.id)));
  const localOnly = local.filter((r) => !remoteIds.has(idKey(r.id)));
  const remoteMerged = remote.map((r) => {
    const loc = localById.get(idKey(r.id));
    if (!loc) return r;
    const lr = loc as Record<string, unknown>;
    const rr = r as Record<string, unknown>;
    // 本地业务编辑优先；流程态以后端为准（避免导入时写入的「管理员」盖住真实审批人）
    return {
      ...r,
      ...loc,
      processStatus: rr.processStatus ?? lr.processStatus,
      currentNode: rr.currentNode ?? lr.currentNode,
      currentHandler: rr.currentHandler ?? lr.currentHandler,
    } as T;
  });
  return [...localOnly, ...remoteMerged];
}

export function deleteLocalBizRows(bizKey: string, ids: number[]) {
  const rows = getLocalBizRows<{ id: number }>(bizKey);
  const next = rows.filter((r) => !ids.includes(r.id));
  setLocalBizRows(bizKey, next);
  return next.length;
}

/**
 * 清除「简道云镜像上的本端编辑覆盖」（有 dataId 的 biz_local 行）。
 * 本端新建（无 dataId）保留。用于「同步」后强制以简道云为准。
 * 会同步清本机缓存与服务端 biz_local_store。
 */
export async function clearLocalJdyOverlays(bizKey: string): Promise<number> {
  // 先等进行中的 PUT 结束，再取消后续队列，避免覆盖行被写回
  const inflight = syncInflight[bizKey];
  if (inflight) {
    try {
      await inflight;
    } catch {
      // ignore
    }
  }

  const rows = getLocalBizRows<RowLike>(bizKey);
  const keep: RowLike[] = [];
  const removeIds: string[] = [];
  for (const row of rows) {
    const dataId = row.dataId != null ? String(row.dataId).trim() : '';
    if (dataId) {
      const id = rowKey(row);
      if (id) removeIds.push(id);
      continue;
    }
    keep.push(row);
  }
  if (removeIds.length === 0) return 0;

  // 取消待推送，避免稍后又把覆盖行写回服务端
  if (syncTimers[bizKey]) {
    clearTimeout(syncTimers[bizKey]);
    delete syncTimers[bizKey];
  }
  delete pendingSyncRows[bizKey];
  if (deleteTimers[bizKey]) {
    clearTimeout(deleteTimers[bizKey]);
    delete deleteTimers[bizKey];
  }
  delete pendingDeletes[bizKey];

  try {
    localStorage.setItem(STORAGE_PREFIX + bizKey, JSON.stringify(keep));
  } catch {
    // 本机写失败仍继续删服务端，避免跨端继续被旧覆盖盖住
  }

  const { deleteBizLocalServerRows } = await import('@/api/bizLocal');
  await deleteBizLocalServerRows(bizKey, removeIds);
  return removeIds.length;
}

export function formatBizDateTime(d = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
