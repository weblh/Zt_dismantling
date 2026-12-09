import { useCallback, useEffect, useMemo, useState } from 'react';
import { getJdyBusinessData } from '@/api/jdy';
import { getMyPaymentProcessed, getMyPaymentTodos } from '@/api/paymentApplication';
import { getMySalesProcessed, getMySalesTodos } from '@/api/salesApproval';
import { getStoredUser } from '@/config/apps';
import { hydrateLocalBizRowsFromServer } from '@/utils/localBizStore';
import { filterByTab, mapWorkbenchRow } from './mapFlowItem';
import { FLOW_FORMS, type FlowTabKey, type WorkbenchBizKey, type WorkbenchFlowItem } from './types';

async function fetchBiz(bizKey: WorkbenchBizKey) {
  // 销售审批：先按服务端覆盖本机缓存；服务端已空则清掉 localStorage，避免清库后待办残留
  if (bizKey === 'finished-product-approval' || bizKey === 'part-approval' || bizKey === 'payment-application') {
    await hydrateLocalBizRowsFromServer(bizKey);
  }
  const res = await getJdyBusinessData(bizKey, { pageNo: 1, pageSize: 200 });
  const remote = (res.data?.records || []) as Record<string, unknown>[];
  // 列表接口已合并 biz_local；不再把未水合的 localStorage 旧单拼进待办
  return remote.map((row) => mapWorkbenchRow(bizKey, row));
}

function collectRecordKeys(rows: { recordKey?: string }[] | undefined | null, into: Set<string>) {
  for (const row of rows || []) {
    const rk = String(row.recordKey || '').trim();
    if (rk) into.add(rk);
  }
}

/** 合并销售 + 付款的后端待办/已办 recordKey（按当前登录用户） */
async function fetchMyTaskKeys(kind: 'todo' | 'processed'): Promise<Set<string>> {
  const keys = new Set<string>();
  try {
    if (kind === 'todo') {
      const [finished, part, payment] = await Promise.all([
        getMySalesTodos('finished-product-approval'),
        getMySalesTodos('part-approval'),
        getMyPaymentTodos(),
      ]);
      collectRecordKeys(finished.data, keys);
      collectRecordKeys(part.data, keys);
      collectRecordKeys(payment.data, keys);
    } else {
      const [finished, part, payment] = await Promise.all([
        getMySalesProcessed('finished-product-approval'),
        getMySalesProcessed('part-approval'),
        getMyPaymentProcessed(),
      ]);
      collectRecordKeys(finished.data, keys);
      collectRecordKeys(part.data, keys);
      collectRecordKeys(payment.data, keys);
    }
  } catch {
    // 接口失败时 keys 为空 → 普通用户待办/已办为空（不再姓名回退泄漏）
  }
  return keys;
}

export function useWorkbenchFlows() {
  const [items, setItems] = useState<WorkbenchFlowItem[]>([]);
  const [todoRecordKeys, setTodoRecordKeys] = useState<Set<string>>(() => new Set());
  const [processedRecordKeys, setProcessedRecordKeys] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const user = getStoredUser();
  const userNames = useMemo(
    () => [user.nickname, user.username].map((s) => (s || '').trim()).filter(Boolean),
    [user.nickname, user.username],
  );
  const isSuperAdmin = user.role === 'SUPER_ADMIN';

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [lists, todoKeys, processedKeys] = await Promise.all([
        Promise.all(FLOW_FORMS.map((f) => fetchBiz(f.bizKey))),
        fetchMyTaskKeys('todo'),
        fetchMyTaskKeys('processed'),
      ]);
      const merged = lists.flat().sort((a, b) => {
        const ta = a.updateTime || a.submitTime || '';
        const tb = b.updateTime || b.submitTime || '';
        return tb.localeCompare(ta);
      });
      setItems(merged);
      setTodoRecordKeys(todoKeys);
      setProcessedRecordKeys(processedKeys);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载审批数据失败');
      setItems([]);
      setTodoRecordKeys(new Set());
      setProcessedRecordKeys(new Set());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  /** 普通用户按姓名匹配「我发起的」；超管不过滤；待办/已办一律走任务 keys */
  const scopeNames = isSuperAdmin ? [] : userNames;
  const filterOpts = useMemo(() => ({ isSuperAdmin }), [isSuperAdmin]);

  const counts = useMemo(
    () => ({
      todo: filterByTab(items, 'todo', scopeNames, todoRecordKeys, processedRecordKeys, filterOpts)
        .length,
      initiated: filterByTab(items, 'initiated', scopeNames, undefined, undefined, filterOpts).length,
      processed: filterByTab(
        items,
        'processed',
        scopeNames,
        todoRecordKeys,
        processedRecordKeys,
        filterOpts,
      ).length,
      cc: filterByTab(items, 'cc', scopeNames, undefined, undefined, filterOpts).length,
    }),
    [items, scopeNames, todoRecordKeys, processedRecordKeys, filterOpts],
  );

  const listFor = useCallback(
    (tab: Exclude<FlowTabKey, 'launch' | 'delegate'>, formName?: string | null) => {
      const filtered = filterByTab(
        items,
        tab,
        scopeNames,
        tab === 'todo' || tab === 'processed' ? todoRecordKeys : undefined,
        tab === 'processed' ? processedRecordKeys : undefined,
        filterOpts,
      );
      if (!formName) return filtered;
      return filtered.filter((it) => it.formName === formName);
    },
    [items, scopeNames, todoRecordKeys, processedRecordKeys, filterOpts],
  );

  const formNamesFor = useCallback(
    (tab: Exclude<FlowTabKey, 'launch' | 'delegate'>) => {
      const set = new Set(listFor(tab).map((it) => it.formName));
      return Array.from(set);
    },
    [listFor],
  );

  return { items, loading, error, reload, counts, listFor, formNamesFor, userNames, isSuperAdmin };
}
