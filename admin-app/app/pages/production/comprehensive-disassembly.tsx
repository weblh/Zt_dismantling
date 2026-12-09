import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Pagination,
  Spin,
  message,
} from 'antd';
import type { UploadFile } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { syncJdyComprehensiveDisassembly } from '@/api/jdy';
import { getStoredUser } from '@/config/apps';
import type { ExcelColumn } from '@/utils/excelIo';
import {
  formatBizDateTime,
} from '@/utils/localBizStore';
import { collectUploadImages } from '@/utils/h5Upload';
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

const BIZ_KEY = 'comprehensive-disassembly';
const DEFAULT_SORT = { key: 'disassemblyDate', order: 'descend' as const };

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'entryCode', title: '入场编号' },
  { key: 'weighDate', title: '过磅日期' },
  { key: 'netWeight', title: '净重' },
  { key: 'weighmaster', title: '司磅员' },
  { key: 'disassemblyDate', title: '综合拆解日期' },
  { key: 'disassembler', title: '拆解人员' },
  { key: 'vehicleModel', title: '车辆型号' },
  { key: 'price', title: '价格' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  weighDate: string;
  netWeight: number | string;
  weighmaster: string;
  disassemblyDate: string;
  disassembler: string;
  vehicleModel: string;
  photos?: string[];
  photoCount: number;
  price: number | string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function normalizeImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        return String(obj.url || obj.previewUrl || '');
      }
      return '';
    })
    .filter(Boolean);
}

function isDataOrHttp(url: string) {
  return /^(data:|https?:|blob:)/i.test(url);
}

function mapRow(r: Record<string, unknown>): Item {
  const photos = normalizeImages(r.photos);
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    entryCode: String(r.entryCode || ''),
    weighDate: String(r.weighDate || ''),
    netWeight: (r.netWeight as number | string) ?? '',
    weighmaster: String(r.weighmaster || ''),
    disassemblyDate: String(r.disassemblyDate || ''),
    disassembler: String(r.disassembler || ''),
    vehicleModel: String(r.vehicleModel || ''),
    photos,
    photoCount: photos.length,
    price: (r.price as number | string) ?? '',
    submitter: String(r.submitter || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
  };
}


export default function H5ComprehensiveDisassemblyPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    defaultSort: DEFAULT_SORT,
    mapRow,
    syncFn: syncJdyComprehensiveDisassembly,
  });
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [fileList, setFileList] = useState<UploadFile[]>([]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const collectImages = async (): Promise<string[]> => collectUploadImages(fileList, 9);

  const moreItems = buildH5BizMoreItems({
    syncing: list.syncing,
    onSync: list.handleSync,
    onExport: () =>
      h5ExportRows(
        list.dataSource as unknown as Record<string, unknown>[],
        EXPORT_COLS,
        '综合拆解',
      ),
    onImport: () =>
      void h5ImportExcelToLocal({
        bizKey: BIZ_KEY,
        columns: EXPORT_COLS,
        matchKeys: ['entryCode'],
        normalizeRow: (row) =>
          ({
            ...row,
            entryCode: String(row.entryCode || `ZH${Date.now()}`),
            photos: [],
            photoCount: 0,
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
      <div className="h5-tip">综合拆解与电脑端共用同一数据。手机可查、可建单；「同步」仅拉取简道云；明细可回电脑端补全。</div>
      <H5ListToolbar
        placeholder="搜索编号 / 型号 / 拆解人员"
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
        <div className="h5-empty">暂无综合拆解数据，点右下角添加</div>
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
                  <span>{item.entryCode || '—'}</span>
                </span>
              }
              tags={
                <>
                  {item.photoCount > 0 ? statusTag(`${item.photoCount}张`, 'info') : null}
                  {item.price !== '' && item.price != null
                    ? statusTag(`¥${fmtNum(item.price)}`, 'success')
                    : null}
                </>
              }
              fields={[
                { label: '综合拆解日期', value: item.disassemblyDate || '—' },
                { label: '过磅日期', value: item.weighDate || '—' },
                { label: '净重', value: fmtNum(item.netWeight) },
                { label: '车辆型号', value: item.vehicleModel || '—' },
                { label: '拆解人员', value: item.disassembler || '—' },
                { label: '价格', value: fmtNum(item.price) },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.updateTime || item.submitTime || ''}
                  </span>
                  <div className="h5-card-actions">
                    <Button
                      ghost
                      size="middle"
                      className="h5-card-action"
                      onClick={() =>
                        h5OpenForm(navigate, '/production/comprehensive-disassembly', {
                          id: item.id,
                          title: '查看综合拆解',
                          mode: 'view',
                          record: item as unknown as Record<string, unknown>,
                        })
                      }
                    >
                      查看
                    </Button>
                    <Button
                      type="primary"
                      ghost
                      size="middle"
                      className="h5-card-action"
                      onClick={() =>
                        h5OpenForm(navigate, '/production/comprehensive-disassembly', {
                          id: item.id,
                          title: '编辑综合拆解',
                          record: item as unknown as Record<string, unknown>,
                        })
                      }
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

      <H5Fab icon={<PlusOutlined />} label="添加综合拆解" onClick={() => h5OpenForm(navigate, '/production/comprehensive-disassembly', { title: '添加综合拆解' })} />

    </div>
  );
}
