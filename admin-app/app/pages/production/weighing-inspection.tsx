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
import { syncJdyWeighingInspection } from '@/api/jdy';
import { getStoredUser } from '@/config/apps';
import type { ExcelColumn } from '@/utils/excelIo';
import { formatBizDateTime } from '@/utils/localBizStore';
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

const BIZ_KEY = 'weighing-inspection';

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'code', title: '编号' },
  { key: 'plateNumber', title: '车牌号' },
  { key: 'negotiation', title: '销户/议价' },
  { key: 'weighDate', title: '过磅日期' },
  { key: 'returnDate', title: '回车日期' },
  { key: 'vehicleType', title: '车辆类型' },
  { key: 'vehicleModel', title: '车辆型号' },
  { key: 'supplier', title: '供应商' },
  { key: 'salesperson', title: '业务员' },
  { key: 'returnLocation', title: '回车地' },
  { key: 'tonnage', title: '吨位' },
  { key: 'flatten', title: '压扁' },
  { key: 'operation', title: '营运' },
  { key: 'bLevel', title: 'B级' },
  { key: 'iron', title: '铁' },
  { key: 'aluminum', title: '铝' },
  { key: 'ternary', title: '三元' },
  { key: 'battery', title: '电瓶' },
  { key: 'tire', title: '轮胎' },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type Item = {
  id: number;
  dataId?: string;
  code: string;
  negotiation: string;
  weighDate: string;
  plateNumber: string;
  returnDate: string;
  vehicleType: string;
  vehicleModel?: string;
  supplier: string;
  salesperson: string;
  returnLocation?: string;
  tonnage: number;
  flatten: string;
  operation?: string;
  bLevel?: string;
  iron?: number;
  aluminum?: number;
  ternary?: string;
  battery?: string;
  tire?: number;
  remark?: string;
  submitter?: string;
  updateTime: string;
  submitTime: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    code: String(r.code || ''),
    negotiation: String(r.negotiation || ''),
    weighDate: String(r.weighDate || ''),
    plateNumber: String(r.plateNumber || ''),
    returnDate: String(r.returnDate || ''),
    vehicleType: String(r.vehicleType || ''),
    vehicleModel: String(r.vehicleModel || ''),
    supplier: String(r.supplier || ''),
    salesperson: String(r.salesperson || ''),
    returnLocation: String(r.returnLocation || ''),
    tonnage: Number(r.tonnage) || 0,
    flatten: String(r.flatten || ''),
    operation: String(r.operation || ''),
    bLevel: String(r.bLevel || ''),
    iron: Number(r.iron) || 0,
    aluminum: Number(r.aluminum) || 0,
    ternary: String(r.ternary || ''),
    battery: String(r.battery || ''),
    tire: Number(r.tire) || 0,
    remark: String(r.remark || ''),
    submitter: String(r.submitter || ''),
    updateTime: String(r.updateTime || ''),
    submitTime: String(r.submitTime || ''),
  };
}


export default function H5WeighingInspectionPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdyWeighingInspection,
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
        '过磅查验',
      ),
    onImport: () =>
      void h5ImportExcelToLocal({
        bizKey: BIZ_KEY,
        columns: EXPORT_COLS,
        matchKeys: ['code', 'plateNumber'],
        normalizeRow: (row) =>
          ({
            ...row,
            code: String(row.code || `GB${Date.now()}`),
            tonnage: Number(row.tonnage) || 0,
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
      <div className="h5-tip">过磅查验与电脑端共用同一数据。手机可查、可建单；「同步」仅拉取简道云；明细可回电脑端补全。</div>
      <H5ListToolbar
        placeholder="搜索车牌 / 编号 / 供应商"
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
        <div className="h5-empty">暂无查验数据，点右下角添加</div>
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
                  <span>{`${item.plateNumber || '无车牌'} · ${item.code || '—'}`}</span>
                </span>
              }
              tags={
                <>
                  {item.negotiation ? statusTag(item.negotiation, 'info') : null}
                  {item.flatten === '是' || item.flatten === '√'
                    ? statusTag('已压扁', 'success')
                    : null}
                </>
              }
              fields={[
                { label: '过磅日期', value: item.weighDate || '—' },
                { label: '回车日期', value: item.returnDate || '—' },
                { label: '供应商', value: item.supplier || '—' },
                { label: '业务员', value: item.salesperson || '—' },
                { label: '车辆类型', value: item.vehicleType || '—' },
                { label: '吨位', value: fmtNum(item.tonnage) },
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
                      onClick={() => h5OpenForm(navigate, '/production/weighing-inspection', { id: item.id, title: '编辑过磅查验' })}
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

      <H5Fab icon={<PlusOutlined />} label="添加过磅查验" onClick={() => h5OpenForm(navigate, '/production/weighing-inspection', { title: '添加过磅查验' })} />

    </div>
  );
}
