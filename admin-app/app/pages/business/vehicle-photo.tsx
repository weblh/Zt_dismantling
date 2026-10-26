import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Checkbox, Image, Modal, Pagination, message } from 'antd';
import { CameraOutlined } from '@ant-design/icons';
import { deleteLocalBizRows, getLocalBizRows } from '@/utils/localBizStore';
import type { ExcelColumn } from '@/utils/excelIo';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { statusTag } from '@app/hooks/useH5BizList';
import { buildH5BizMoreItems, h5ExportRows } from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

const BIZ_KEY = 'vehicle-photo';
const BIZ_PATH = '/business/vehicle-photo';

const EXPORT_COLS: ExcelColumn[] = [
  { key: 'photoDate', title: '日期' },
  { key: 'plateNo', title: '车牌' },
  {
    key: 'images',
    title: '照片数',
    exportValue: (r) => (Array.isArray(r.images) ? r.images.length : 0),
  },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
];

type PhotoItem = {
  id: number;
  photoDate: string;
  images: string[];
  plateNo?: string;
  remark?: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function isDataOrHttp(url: string) {
  return /^(data:|https?:|blob:)/i.test(url);
}

export default function H5VehiclePhotoPage() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [all, setAll] = useState<PhotoItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    setAll(getLocalBizRows<PhotoItem>(BIZ_KEY));
  }, [reloadKey]);

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    if (!k) return all;
    return all.filter(
      (r) =>
        r.photoDate.toLowerCase().includes(k) ||
        (r.plateNo || '').toLowerCase().includes(k) ||
        r.submitter.toLowerCase().includes(k),
    );
  }, [all, keyword]);

  const dataSource = filtered.slice((pageNo - 1) * pageSize, pageNo * pageSize);

  const handleDelete = () => {
    if (!selectedIds.length) {
      message.warning('请先勾选要删除的记录');
      return;
    }
    Modal.confirm({
      title: `删除 ${selectedIds.length} 条？`,
      okText: '删除',
      okButtonProps: { danger: true },
      onOk: () => {
        deleteLocalBizRows(BIZ_KEY, selectedIds);
        setSelectedIds([]);
        message.success('已删除');
        setReloadKey((k) => k + 1);
      },
    });
  };

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">
        异地车固照片。数据保存在本机，可拍照上传；与电脑端共用本地库。暂无简道云同步。
      </div>
      <H5ListToolbar
        placeholder="搜索日期 / 车牌 / 提交人"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请用搜索框筛选')}
        moreItems={buildH5BizMoreItems({
          onExport: () =>
            h5ExportRows(filtered as unknown as Record<string, unknown>[], EXPORT_COLS, '车辆照片'),
          selectedCount: selectedIds.length,
          onDeleteSelected: handleDelete,
        })}
        onRefresh={() => setReloadKey((k) => k + 1)}
      />

      {selectedIds.length > 0 ? (
        <div className="h5-select-bar">
          <span>已选 {selectedIds.length} 条</span>
          <Button type="link" danger size="small" onClick={handleDelete}>
            删除
          </Button>
          <Button type="link" size="small" onClick={() => setSelectedIds([])}>
            取消
          </Button>
        </div>
      ) : null}

      {dataSource.length === 0 ? (
        <div className="h5-empty">暂无车辆照片，点右下角添加</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.id}
              title={
                <span className="h5-list-card__title-row">
                  <Checkbox
                    checked={selectedIds.includes(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() =>
                      setSelectedIds((prev) =>
                        prev.includes(item.id)
                          ? prev.filter((x) => x !== item.id)
                          : [...prev, item.id],
                      )
                    }
                  />
                  <span>
                    {item.plateNo ? `${item.photoDate} · ${item.plateNo}` : item.photoDate || '—'}
                  </span>
                </span>
              }
              tags={statusTag(`${item.images?.length || 0} 张`, 'info')}
              fields={[
                {
                  label: '预览',
                  value: (
                    <Image.PreviewGroup>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {(item.images || []).slice(0, 4).map((src, i) =>
                          isDataOrHttp(src) ? (
                            <Image
                              key={`${item.id}-${i}`}
                              src={src}
                              width={56}
                              height={42}
                              style={{ objectFit: 'cover', borderRadius: 4 }}
                            />
                          ) : null,
                        )}
                      </div>
                    </Image.PreviewGroup>
                  ),
                },
                { label: '提交人', value: item.submitter || '—' },
                { label: '备注', value: item.remark || '—' },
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
                      onClick={() =>
                        h5OpenForm(navigate, BIZ_PATH, {
                          id: item.id,
                          title: '编辑车辆照片',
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

      {filtered.length > 0 ? (
        <div className="h5-pagination">
          <Pagination
            simple
            current={pageNo}
            pageSize={pageSize}
            total={filtered.length}
            onChange={(p, s) => {
              setPageNo(p);
              setPageSize(s);
            }}
          />
        </div>
      ) : null}

      <H5Fab
        icon={<CameraOutlined />}
        label="拍照上传"
        onClick={() => h5OpenForm(navigate, BIZ_PATH, { title: '拍照上传' })}
      />
    </div>
  );
}
