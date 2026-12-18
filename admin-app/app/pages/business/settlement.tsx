import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Pagination,
  Segmented,
  Spin,
  message,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { getJdyBusinessData, syncJdySettlement } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getStoredUser } from '@/config/apps';
import {
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  mergeLocalRemoteRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';

import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import { buildH5BizMoreItems, h5ExportRows } from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';
import {
  hasSettlementUnitPrice,
  isSettlementSettled,
} from '@app/utils/h5PaymentFromSettlement';
import { withH5Prefix } from '@/utils/h5Path';

const BIZ_KEY = 'settlement';

type StatusFilter = 'all' | 'unsettled' | 'settled';

type Item = {
  id: number;
  dataId?: string;
  settlementStatus: string;
  code: string;
  returnDate: string;
  weighDate: string;
  plateNumber: string;
  vehicleType: string;
  vehicleModel?: string;
  supplier: string;
  salesperson: string;
  returnLocation?: string;
  tonnage: number;
  iron?: number | string;
  aluminum?: number | string;
  deductIronRing?: number | string;
  unitPrice: number | null;
  totalPrice: number | null;
  remark?: string;
  submitter?: string;
  updateTime: string;
  submitTime: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    settlementStatus: String(r.settlementStatus || ''),
    code: String(r.code || ''),
    returnDate: String(r.returnDate || ''),
    weighDate: String(r.weighDate || ''),
    plateNumber: String(r.plateNumber || ''),
    vehicleType: String(r.vehicleType || ''),
    vehicleModel: String(r.vehicleModel || ''),
    supplier: String(r.supplier || ''),
    salesperson: String(r.salesperson || ''),
    returnLocation: String(r.returnLocation || ''),
    tonnage: Number(r.tonnage) || 0,
    iron: r.iron as number | string | undefined,
    aluminum: r.aluminum as number | string | undefined,
    deductIronRing: r.deductIronRing as number | string | undefined,
    unitPrice: r.unitPrice == null || r.unitPrice === '' ? null : Number(r.unitPrice),
    totalPrice: r.totalPrice == null || r.totalPrice === '' ? null : Number(r.totalPrice),
    remark: String(r.remark || ''),
    submitter: String(r.submitter || ''),
    updateTime: String(r.updateTime || ''),
    submitTime: String(r.submitTime || ''),
  };
}

async function loadSupplierUnsettled(supplier: string): Promise<Item[]> {
  const name = supplier.trim();
  if (!name) return [];
  const filters = JSON.stringify([{ field: 'settlementStatus', op: 'eq', value: 'unsettled' }]);
  let rows: Item[] = [];
  try {
    const res = await getJdyBusinessData(BIZ_KEY, {
      pageNo: 1,
      pageSize: 100,
      keyword: name,
      filters,
    });
    rows = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRow);
    const total = res.data?.total || rows.length;
    const pages = Math.min(Math.ceil(total / 100), 8);
    for (let p = 2; p <= pages; p++) {
      const more = await getJdyBusinessData(BIZ_KEY, {
        pageNo: p,
        pageSize: 100,
        keyword: name,
        filters,
      });
      rows = mergeLocalRemoteRows(
        rows as { id: number | string }[],
        ((more.data?.records || []) as Record<string, unknown>[]).map(mapRow) as {
          id: number | string;
        }[],
      ) as Item[];
    }
  } catch {
    await hydrateLocalBizRowsFromServer<Item>(BIZ_KEY);
    rows = getLocalBizRows<Item>(BIZ_KEY);
  }
  const local = getLocalBizRows<Item>(BIZ_KEY);
  rows = mergeLocalRemoteRows(
    local as { id: number | string }[],
    rows as { id: number | string }[],
  ) as Item[];
  const target = name.toLowerCase();
  return rows.filter(
    (r) =>
      !isSettlementSettled(r.settlementStatus) &&
      hasSettlementUnitPrice(r) &&
      String(r.supplier || '').trim().toLowerCase() === target,
  );
}

export default function H5SettlementPage() {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('unsettled');
  const [selectedMap, setSelectedMap] = useState<Record<number, Item>>({});
  const [batching, setBatching] = useState(false);
  const [expanding, setExpanding] = useState(false);

  const filters = useMemo(() => {
    if (statusFilter === 'all') return undefined;
    return [{ field: 'settlementStatus', op: 'eq', value: statusFilter }];
  }, [statusFilter]);

  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdySettlement,
    filters,
  });

  const selectedIds = useMemo(() => Object.keys(selectedMap).map(Number), [selectedMap]);
  const selectedRows = useMemo(() => Object.values(selectedMap), [selectedMap]);

  const toggle = (row: Item) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[row.id]) delete next[row.id];
      else next[row.id] = row;
      return next;
    });
  };

  const selectRows = (rows: Item[]) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      for (const r of rows) next[r.id] = r;
      return next;
    });
  };

  const supplierGroups = useMemo(() => {
    if (statusFilter !== 'unsettled') return null;
    const map = new Map<string, Item[]>();
    for (const r of list.dataSource) {
      const key = String(r.supplier || '').trim() || '（未填供应商）';
      const arr = map.get(key) || [];
      arr.push(r);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(
      (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh'),
    );
  }, [list.dataSource, statusFilter]);

  const goCheckoutSubmit = (rows: Item[]) => {
    const eligible = rows.filter(
      (r) => !isSettlementSettled(r.settlementStatus) && hasSettlementUnitPrice(r),
    );
    if (!eligible.length) {
      message.warning('请勾选「未结账且已填单价」的结账数据');
      return;
    }
    if (eligible.length < rows.length) {
      message.info(`已排除 ${rows.length - eligible.length} 条（已结账或未填单价）`);
    }
    navigate(withH5Prefix('/business/payment-application/form'), {
      state: {
        tabTitle: '结账提交',
        settlementIds: eligible.map((r) => r.dataId || r.id),
      },
    });
    setSelectedMap({});
  };

  const expandSameSupplier = async () => {
    const seed = selectedRows[0];
    const supplier = String(seed?.supplier || '').trim();
    if (!supplier) {
      message.warning('请先勾选一条有供应商的结账');
      return;
    }
    setExpanding(true);
    try {
      const rows = await loadSupplierUnsettled(supplier);
      if (!rows.length) {
        message.info(`未找到「${supplier}」更多未结账已划价车辆`);
        return;
      }
      selectRows(rows);
      message.success(`已勾选「${supplier}」共 ${rows.length} 车，可点结账提交`);
    } catch {
      message.error('扩展同人车辆失败');
    } finally {
      setExpanding(false);
    }
  };

  const handleBatchStatus = async (status: 'settled' | 'unsettled') => {
    if (!selectedRows.length) {
      message.warning('请先勾选数据');
      return;
    }
    setBatching(true);
    try {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const savedRows: Item[] = [];
      for (const row of selectedRows) {
        const current = isSettlementSettled(row.settlementStatus) ? 'settled' : 'unsettled';
        if (current === status) continue;
        const next = { ...row, settlementStatus: status, updateTime: now };
        const saved = upsertLocalBizRow<Item>(BIZ_KEY, next);
        savedRows.push(saved);
        const recordKey = saved.dataId || String(saved.id);
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: '更新',
            summary: `结账情况：${current === 'settled' ? '已结账' : '未结账'} → ${
              status === 'settled' ? '已结账' : '未结账'
            }（批量）`,
            operatorName: operator,
          });
        } catch {
          // ignore
        }
      }
      if (!savedRows.length) {
        message.info('所选数据结账状态已是目标值，无需修改');
        return;
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, savedRows);
      if (synced) {
        message.success(
          `已批量修改 ${savedRows.length} 条为「${status === 'settled' ? '已结账' : '未结账'}」`,
        );
      } else {
        message.warning('已保存在本机，但同步服务器失败，请检查网络后重试');
      }
      setSelectedMap({});
      list.reload();
    } finally {
      setBatching(false);
    }
  };

  const renderCard = (item: Item) => {
    const settled = isSettlementSettled(item.settlementStatus);
    const canCheckout = !settled && hasSettlementUnitPrice(item);
    return (
      <H5ListCard
        key={item.dataId || item.id}
        title={
          <span className="h5-list-card__title-row">
            <Checkbox
              checked={!!selectedMap[item.id]}
              onClick={(e) => e.stopPropagation()}
              onChange={() => toggle(item)}
            />
            <span>
              {item.plateNumber || '无车牌'} · {item.code || '—'}
            </span>
          </span>
        }
        tags={
          <>
            {settled ? statusTag('已结账', 'success') : statusTag('未结账', 'warning')}
            {!settled && !hasSettlementUnitPrice(item) ? statusTag('未划价', 'info') : null}
          </>
        }
        fields={[
          { label: '供应商', value: item.supplier || '—' },
          { label: '业务员', value: item.salesperson || '—' },
          { label: '过磅日期', value: item.weighDate || '—' },
          { label: '吨位', value: fmtNum(item.tonnage) },
          { label: '铁/铁圈', value: item.iron != null && item.iron !== '' ? String(item.iron) : '—' },
          {
            label: '铝/铝圈',
            value: item.aluminum != null && item.aluminum !== '' ? String(item.aluminum) : '—',
          },
          {
            label: '扣铁圈',
            value:
              item.deductIronRing != null && item.deductIronRing !== ''
                ? String(item.deductIronRing)
                : '—',
          },
          {
            label: '单价',
            value:
              item.unitPrice != null && Number.isFinite(Number(item.unitPrice))
                ? String(Number(item.unitPrice))
                : '—',
          },
          {
            label: '总价',
            value:
              item.totalPrice != null && Number.isFinite(Number(item.totalPrice))
                ? String(Number(item.totalPrice))
                : '—',
          },
        ]}
        footer={
          <>
            <span className="h5-list-card__label" style={{ margin: 0 }}>
              {item.updateTime || item.submitTime || ''}
            </span>
            <div className="h5-card-actions">
              {canCheckout ? (
                <Button
                  type="primary"
                  size="middle"
                  className="h5-card-action"
                  onClick={() => goCheckoutSubmit([item])}
                >
                  结账提交
                </Button>
              ) : null}
              <Button
                type="primary"
                ghost
                size="middle"
                className="h5-card-action"
                onClick={() =>
                  h5OpenForm(navigate, '/business/settlement', {
                    id: item.id,
                    title: '编辑结账',
                  })
                }
              >
                编辑
              </Button>
            </div>
          </>
        }
      />
    );
  };

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">
        同人多车：搜供应商名 → 点「此人全选」或先勾一条再「扩展同人全选」，再「结账提交」。
      </div>
      <H5ListToolbar
        placeholder="搜索车牌 / 编号 / 供应商（同人多车可搜供应商）"
        searchValue={list.searchValue}
        onSearchValueChange={list.setSearchValue}
        onSearch={list.handleSearch}
        onFilterClick={() => message.info('请用上方状态筛选或搜索框')}
        moreItems={buildH5BizMoreItems({
          syncing: list.syncing,
          onSync: list.handleSync,
          onExport: () =>
            h5ExportRows(
              list.dataSource as unknown as Record<string, unknown>[],
              [
                { key: 'code', title: '编号' },
                { key: 'plateNumber', title: '车牌' },
                { key: 'supplier', title: '供应商' },
                { key: 'settlementStatus', title: '结账状态' },
                { key: 'submitTime', title: '提交时间' },
              ],
              '业务结账',
            ),
        })}
        onRefresh={list.reload}
        refreshLoading={list.loading}
      />

      <div className="h5-status-tabs">
        <Segmented
          block
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v as StatusFilter);
            setSelectedMap({});
            list.setPageNo(1);
          }}
          options={[
            { label: '未结账', value: 'unsettled' },
            { label: '已结账', value: 'settled' },
            { label: '全部', value: 'all' },
          ]}
        />
      </div>

      {selectedIds.length > 0 ? (
        <div className="h5-select-bar h5-select-bar--wrap">
          <span>已选 {selectedIds.length} 条</span>
          <Button type="link" size="small" onClick={() => goCheckoutSubmit(selectedRows)}>
            结账提交
          </Button>
          <Button type="link" size="small" loading={expanding} onClick={() => void expandSameSupplier()}>
            扩展同人全选
          </Button>
          <Button
            type="link"
            size="small"
            loading={batching}
            onClick={() => void handleBatchStatus('settled')}
          >
            标为已结账
          </Button>
          <Button type="link" size="small" onClick={() => setSelectedMap({})}>
            取消
          </Button>
        </div>
      ) : null}

      {list.loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : list.dataSource.length === 0 ? (
        <div className="h5-empty">
          {statusFilter === 'unsettled' ? '暂无未结账数据' : '暂无结账数据'}
        </div>
      ) : supplierGroups ? (
        <div className="h5-list">
          {supplierGroups.map(([supplier, rows]) => (
            <div key={supplier} style={{ marginBottom: 8 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '4px 2px 8px',
                  fontWeight: 600,
                  fontSize: 13,
                }}
              >
                <span>
                  {supplier}（{rows.length} 车）
                </span>
                <Button
                  type="link"
                  size="small"
                  onClick={() => {
                    const eligible = rows.filter(
                      (r) => !isSettlementSettled(r.settlementStatus) && hasSettlementUnitPrice(r),
                    );
                    if (!eligible.length) {
                      message.warning('此人当前页没有已划价未结账车辆');
                      return;
                    }
                    selectRows(eligible);
                    message.success(`已勾选本页「${supplier}」${eligible.length} 车`);
                  }}
                >
                  此人全选
                </Button>
              </div>
              {rows.map((item) => renderCard(item))}
            </div>
          ))}
        </div>
      ) : (
        <div className="h5-list">{list.dataSource.map((item) => renderCard(item))}</div>
      )}

      {list.total > 0 ? (
        <div className="h5-pagination">
          <Pagination
            simple
            current={list.pageNo}
            pageSize={list.pageSize}
            total={list.total}
            onChange={(p, s) => {
              list.setPageNo(p);
              list.setPageSize(s);
            }}
          />
        </div>
      ) : null}

      <H5Fab
        icon={<PlusOutlined />}
        label="添加结账"
        onClick={() => h5OpenForm(navigate, '/business/settlement', { title: '添加结账' })}
      />
    </div>
  );
}
