import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Pagination,
  Spin,
  message,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { syncJdyFinishedProductLedger } from '@/api/jdy';
import { getStoredUser } from '@/config/apps';
import type { ExcelColumn } from '@/utils/excelIo';
import {
  formatBizDateTime,
} from '@/utils/localBizStore';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import {
  buildH5BizMoreItems,
  confirmDeleteSelected,
  h5ExportRows,
  h5ImportExcelToLocal,
} from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

const BIZ_KEY = 'finished-product-ledger';

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'code', title: '编号' },
  { key: 'deliveryDate', title: '出货日期' },
  { key: 'carNo', title: '车号' },
  { key: 'productName', title: '品名' },
  { key: 'model', title: '型号' },
  { key: 'netWeight', title: '净重' },
  { key: 'unitPrice', title: '单价' },
  { key: 'totalPrice', title: '总价' },
  { key: 'customer', title: '客户' },
  { key: 'paymentStatus', title: '付款状态' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type Item = {
  id: number;
  dataId?: string;
  code: string;
  deliveryDate: string;
  carNo: string;
  productName: string;
  model: string;
  netWeight: number;
  unitPrice: number;
  totalPrice: number;
  customer: string;
  paymentStatus: string;
  updateTime: string;
  submitTime: string;
  submitter?: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    code: String(r.code || ''),
    deliveryDate: String(r.deliveryDate || ''),
    carNo: String(r.carNo || ''),
    productName: String(r.productName || ''),
    model: String(r.model || ''),
    netWeight: Number(r.netWeight) || 0,
    unitPrice: Number(r.unitPrice) || 0,
    totalPrice: Number(r.totalPrice) || 0,
    customer: String(r.customer || ''),
    paymentStatus: String(r.paymentStatus || ''),
    updateTime: String(r.updateTime || ''),
    submitTime: String(r.submitTime || ''),
    submitter: String(r.submitter || ''),
  };
}


export default function H5FinishedProductLedgerPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdyFinishedProductLedger,
  });
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const toggle = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const moreItems = buildH5BizMoreItems({
    syncing: list.syncing,
    onSync: list.handleSync,
    onExport: () =>
      h5ExportRows(
        list.dataSource as unknown as Record<string, unknown>[],
        EXPORT_COLS,
        '成品销售台账',
      ),
    onImport: () =>
      void h5ImportExcelToLocal({
        bizKey: BIZ_KEY,
        columns: EXPORT_COLS,
        matchKeys: ['code'],
        normalizeRow: (row) =>
          ({
            ...row,
            code: String(row.code || `CP${Date.now()}`),
            netWeight: Number(row.netWeight) || 0,
            unitPrice: Number(row.unitPrice) || 0,
            totalPrice: Number(row.totalPrice) || 0,
            submitter: String(row.submitter || getStoredUser().nickname || '系统'),
            submitTime: String(row.submitTime || formatBizDateTime()),
            updateTime: formatBizDateTime(),
          }) as unknown as Omit<Item, 'id'>,
        onDone: list.reload,
      }),
    selectedCount: selectedIds.length,
    onDeleteSelected: () =>
      confirmDeleteSelected({
        bizKey: BIZ_KEY,
        ids: selectedIds,
        onDone: () => {
          setSelectedIds([]);
          list.reload();
        },
      }),
  });

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">成品销售台账与电脑端共用同一数据。手机可查、可建单；「同步」仅拉取简道云；复杂字段可回电脑端补全。</div>
      <H5ListToolbar
        placeholder="搜索编号 / 车号 / 客户 / 品名"
        searchValue={list.searchValue}
        onSearchValueChange={list.setSearchValue}
        onSearch={list.handleSearch}
        onFilterClick={() => message.info('请用搜索框按关键字筛选')}
        moreItems={moreItems}
        onRefresh={list.reload}
        refreshLoading={list.loading}
      />

      {selectedIds.length > 0 ? (
        <div className="h5-select-bar">
          <span>已选 {selectedIds.length} 条</span>
          <Button
            type="link"
            danger
            size="small"
            onClick={() =>
              confirmDeleteSelected({
                bizKey: BIZ_KEY,
                ids: selectedIds,
                onDone: () => {
                  setSelectedIds([]);
                  list.reload();
                },
              })
            }
          >
            删除
          </Button>
          <Button type="link" size="small" onClick={() => setSelectedIds([])}>
            取消
          </Button>
        </div>
      ) : null}

      {list.loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : list.dataSource.length === 0 ? (
        <div className="h5-empty">暂无台账数据，点右下角添加</div>
      ) : (
        <div className="h5-list">
          {list.dataSource.map((item) => (
            <H5ListCard
              key={item.dataId || item.id}
              title={
                <span className="h5-list-card__title-row">
                  <Checkbox
                    checked={selectedIds.includes(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggle(item.id)}
                  />
                  <span>{item.code || '—'}</span>
                </span>
              }
              tags={
                item.paymentStatus
                  ? statusTag(
                      item.paymentStatus,
                      item.paymentStatus.includes('已') ? 'success' : 'warning',
                    )
                  : null
              }
              fields={[
                { label: '出货日期', value: item.deliveryDate || '—' },
                { label: '车号', value: item.carNo || '—' },
                { label: '品名', value: item.productName || '—' },
                { label: '型号', value: item.model || '—' },
                { label: '客户', value: item.customer || '—' },
                { label: '净重', value: fmtNum(item.netWeight) },
                { label: '总价', value: fmtNum(item.totalPrice, 0) },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.updateTime || item.submitTime || ''}
                  </span>
                  <div className="h5-card-actions">
                    <Button
                      type="primary"
                      ghost
                      size="middle"
                      className="h5-card-action"
                      onClick={() => h5OpenForm(navigate, '/sales/finished-product-ledger', { id: item.id, title: '编辑成品台账' })}
                    >
                      编辑
                    </Button>
                  </div>
                </>
              }
            />
          ))}
        </div>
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

      <H5Fab icon={<PlusOutlined />} label="添加成品台账" onClick={() => h5OpenForm(navigate, '/sales/finished-product-ledger', { title: '添加成品台账' })} />

    </div>
  );
}
