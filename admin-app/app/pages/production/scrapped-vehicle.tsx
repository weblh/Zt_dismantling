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
import dayjs from 'dayjs';
import { syncJdyScrappedVehicle } from '@/api/jdy';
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

const BIZ_KEY = 'scrapped-vehicle';

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'entryCode', title: '入场编号' },
  { key: 'negotiation', title: '销户/议价' },
  { key: 'weighDate', title: '过磅日期' },
  { key: 'netWeight', title: '净重' },
  { key: 'supplier', title: '供应商' },
  { key: 'vehicleType', title: '车辆类型' },
  { key: 'vehicleModel', title: '车辆型号' },
  { key: 'weighmaster', title: '司磅员' },
  { key: 'flatten', title: '压扁' },
  { key: 'operation', title: '营运' },
  { key: 'bLevel', title: 'B级' },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  negotiation: string;
  weighDate: string;
  netWeight: number | string;
  supplier: string;
  vehicleType: string;
  vehicleModel: string;
  weighmaster: string;
  flatten: string;
  operation: string;
  bLevel: string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: number | string;
  battery?: number | string;
  tire?: number | string;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId != null ? String(r.dataId) : undefined,
    entryCode: String(r.entryCode || ''),
    negotiation: String(r.negotiation ?? ''),
    weighDate: String(r.weighDate || ''),
    netWeight: (r.netWeight as number | string) ?? '',
    supplier: String(r.supplier || ''),
    vehicleType: String(r.vehicleType || ''),
    vehicleModel: String(r.vehicleModel || ''),
    weighmaster: String(r.weighmaster || ''),
    flatten: String(r.flatten || ''),
    operation: String(r.operation || ''),
    bLevel: String(r.bLevel || ''),
    iron: (r.iron as number | string) ?? '',
    aluminum: (r.aluminum as number | string) ?? '',
    ternary: (r.ternary as number | string) ?? '',
    battery: (r.battery as number | string) ?? '',
    tire: (r.tire as number | string) ?? '',
    remark: String(r.remark || ''),
    submitter: String(r.submitter || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
  };
}


function isYesMark(val: string) {
  return val === '是' || val === '√' || val === '✓' || val === '✔';
}

const yesNo = [
  { value: '是', label: '是' },
  { value: '否', label: '否' },
];

export default function H5ScrappedVehiclePage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdyScrappedVehicle,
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
        '报废车辆',
      ),
    onImport: () =>
      void h5ImportExcelToLocal({
        bizKey: BIZ_KEY,
        columns: EXPORT_COLS,
        matchKeys: ['entryCode'],
        normalizeRow: (row) =>
          ({
            ...row,
            entryCode: String(row.entryCode || `RK${Date.now()}`),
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
      <div className="h5-tip">报废车辆与电脑端共用同一数据。手机可查、可建单；「同步」仅拉取简道云；明细可回电脑端补全。</div>
      <H5ListToolbar
        placeholder="搜索编号 / 供应商 / 型号"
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
          <Spin description="加载中..." />
        </div>
      ) : list.dataSource.length === 0 ? (
        <div className="h5-empty">暂无报废车数据，点右下角添加</div>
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
                  <span>{item.entryCode || '—'}</span>
                </span>
              }
              tags={
                <>
                  {item.negotiation ? statusTag(item.negotiation, 'info') : null}
                  {isYesMark(item.flatten) ? statusTag('已压扁', 'success') : null}
                  {isYesMark(item.bLevel) ? statusTag('B级', 'warning') : null}
                </>
              }
              fields={[
                { label: '过磅日期', value: item.weighDate || '—' },
                { label: '净重', value: fmtNum(item.netWeight) },
                { label: '供应商', value: item.supplier || '—' },
                { label: '车辆类型', value: item.vehicleType || '—' },
                { label: '车辆型号', value: item.vehicleModel || '—' },
                { label: '司磅员', value: item.weighmaster || '—' },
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
                      onClick={() => h5OpenForm(navigate, '/production/scrapped-vehicle', { id: item.id, title: '编辑报废车辆' })}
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

      <H5Fab icon={<PlusOutlined />} label="添加报废车辆" onClick={() => h5OpenForm(navigate, '/production/scrapped-vehicle', { title: '添加报废车辆' })} />

    </div>
  );
}
