import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Checkbox, Image, Pagination, Spin, message } from 'antd';
import { CameraOutlined } from '@ant-design/icons';
import { syncJdyInspectionPhoto } from '@/api/jdy';
import { getStoredUser } from '@/config/apps';
import type { ExcelColumn } from '@/utils/excelIo';
import { resolvePersistableImageUrl } from '@/utils/h5Upload';
import { formatBizDateTime } from '@/utils/localBizStore';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import {
  buildH5BizMoreItems,
  confirmDeleteSelected,
  h5ExportRows,
  h5ImportExcelToLocal,
} from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

const BIZ_KEY = 'inspection-photo';

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'entryCode', title: '入场编号' },
  { key: 'plateNumber', title: '车牌号' },
  {
    key: 'images',
    title: '照片数量',
    exportValue: (r) => (Array.isArray(r.images) ? r.images.length : Number(r.imageCount) || 0),
  },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  plateNumber: string;
  images: string[];
  imageCount: number;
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

function mapRow(r: Record<string, unknown>): Item {
  const images = normalizeImages(r.images);
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    entryCode: String(r.entryCode || ''),
    plateNumber: String(r.plateNumber || ''),
    images,
    imageCount: images.length,
    submitter: String(r.submitter || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
  };
}


export default function H5InspectionPhotoPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: BIZ_KEY,
    mapRow,
    syncFn: syncJdyInspectionPhoto,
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
        '查验照片',
      ),
    onImport: () =>
      void h5ImportExcelToLocal({
        bizKey: BIZ_KEY,
        columns: EXPORT_COLS,
        matchKeys: ['entryCode'],
        normalizeRow: (row) =>
          ({
            ...row,
            entryCode: String(row.entryCode || `CY${Date.now()}`),
            images: [],
            imageCount: 0,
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
      <div className="h5-tip">
        查验照片与电脑端共用同一数据。手机可拍照上传、编辑；「同步」仅拉取简道云历史数据。
      </div>
      <H5ListToolbar
        placeholder="搜索入场编号 / 车牌"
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
        <div className="h5-empty">暂无查验照片，点右下角添加</div>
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
                  {item.plateNumber ? statusTag(item.plateNumber, 'info') : null}
                  {item.imageCount > 0
                    ? statusTag(`${item.imageCount}张`, 'success')
                    : statusTag('无图', 'warning')}
                </>
              }
              fields={[
                {
                  label: '预览',
                  value: (
                    <Image.PreviewGroup>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {(item.images || []).slice(0, 4).map((src, i) => {
                          const displaySrc = resolvePersistableImageUrl(src);
                          if (!displaySrc) return null;
                          return (
                            <Image
                              key={`${item.id}-${i}`}
                              src={displaySrc}
                              width={56}
                              height={42}
                              style={{ objectFit: 'cover', borderRadius: 4 }}
                            />
                          );
                        })}
                      </div>
                    </Image.PreviewGroup>
                  ),
                },
                { label: '车牌号', value: item.plateNumber || '—' },
                { label: '提交人', value: item.submitter || '—' },
                { label: '提交时间', value: item.submitTime || '—' },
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
                      onClick={() => h5OpenForm(navigate, '/production/inspection-photo', { id: item.id, title: '编辑查验照片' })}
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

      <H5Fab icon={<CameraOutlined />} label="添加查验照片" onClick={() => h5OpenForm(navigate, '/production/inspection-photo', { title: '添加查验照片' })} />

    </div>
  );
}
