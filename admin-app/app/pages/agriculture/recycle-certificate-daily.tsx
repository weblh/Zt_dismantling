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
import { syncJdyRecycleCertificateDaily } from '@/api/jdy';
import { getStoredUser } from '@/config/apps';
import type { ExcelColumn } from '@/utils/excelIo';
import {
  formatBizDateTime,
} from '@/utils/localBizStore';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { fmtNum, useH5BizList } from '@app/hooks/useH5BizList';
import {
  buildH5BizMoreItems,
  confirmDeleteSelected,
  h5ExportRows,
  h5ImportExcelToLocal,
} from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

const BIZ_KEY = 'recycle-certificate-daily';

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'date', title: '日期' },
  { key: 'received', title: '领取' },
  { key: 'issued', title: '开具' },
  { key: 'voided', title: '作废' },
  { key: 'other', title: '其他' },
  { key: 'unissued', title: '未开具' },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type Item = {
  id: number;
  dataId?: string;
  date: string;
  received: number;
  issued: number;
  voided: number;
  other: number;
  unissued: number;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    date: String(r.date || ''),
    received: Number(r.received) || 0,
    issued: Number(r.issued) || 0,
    voided: Number(r.voided) || 0,
    other: Number(r.other) || 0,
    unissued: Number(r.unissued) || 0,
    remark: String(r.remark || ''),
    submitter: String(r.submitter || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
  };
}


export default function H5RecycleCertificateDailyPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdyRecycleCertificateDaily,
  });
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const moreItems = buildH5BizMoreItems({
    syncing: list.syncing,
    onSync: list.handleSync,
    onExport: () =>
      h5ExportRows(
        list.dataSource as unknown as Record<string, unknown>[],
        EXPORT_COLS,
        '回收证明日报',
      ),
    onImport: () =>
      void h5ImportExcelToLocal({
        bizKey: BIZ_KEY,
        columns: EXPORT_COLS,
        matchKeys: ['date'],
        normalizeRow: (row) =>
          ({
            ...row,
            date: String(row.date || dayjs().format('YYYY-MM-DD')),
            received: Number(row.received) || 0,
            issued: Number(row.issued) || 0,
            voided: Number(row.voided) || 0,
            other: Number(row.other) || 0,
            unissued: Number(row.unissued) || 0,
            remark: String(row.remark || ''),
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
      <div className="h5-tip">回收证明日报。手机可查、可同步、可建单编辑。</div>
      <H5ListToolbar
        placeholder="搜索日期 / 备注 / 提交人"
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
        <div className="h5-empty">暂无日报数据，点右下角添加</div>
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
                    onChange={() => toggleSelect(item.id)}
                  />
                  <span>{item.date || '—'}</span>
                </span>
              }
              fields={[
                { label: '领取', value: fmtNum(item.received, 0) },
                { label: '开具', value: fmtNum(item.issued, 0) },
                { label: '作废', value: fmtNum(item.voided, 0) },
                { label: '其他', value: fmtNum(item.other, 0) },
                { label: '未开具', value: fmtNum(item.unissued, 0) },
                { label: '备注', value: item.remark || '—' },
                { label: '提交人', value: item.submitter || '—' },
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
                      onClick={() => h5OpenForm(navigate, '/agriculture/recycle-certificate-daily', { id: item.id, title: '编辑日报' })}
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

      <H5Fab icon={<PlusOutlined />} label="添加日报" onClick={() => h5OpenForm(navigate, '/agriculture/recycle-certificate-daily', { title: '添加日报' })} />

    </div>
  );
}
