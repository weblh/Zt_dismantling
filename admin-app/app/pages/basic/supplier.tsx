import { useMemo, useState } from 'react';
import { Button, Checkbox, Modal, Pagination, message } from 'antd';
import { PlusOutlined, SyncOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { syncDictsFromJdy } from '@/api/dicts';
import { listSuppliers, removeSuppliers, type SupplierRecord } from '@/utils/supplierStore';
import type { ExcelColumn } from '@/utils/excelIo';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { buildH5BizMoreItems, h5ExportRows } from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

const BIZ = '/basic/supplier';
const EXPORT_COLS: ExcelColumn[] = [
  { key: 'supplierName', title: '供应商' },
  { key: 'contactPhone', title: '电话' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

export default function H5BasicSupplierPage() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [syncing, setSyncing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const all = useMemo(() => {
    void reloadKey;
    return listSuppliers();
  }, [reloadKey]);
  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    if (!k) return all;
    return all.filter(
      (r) =>
        r.supplierName.toLowerCase().includes(k) ||
        (r.contactPhone || '').toLowerCase().includes(k),
    );
  }, [all, keyword]);
  const dataSource = filtered.slice((pageNo - 1) * pageSize, pageNo * pageSize);
  const reload = () => setReloadKey((k) => k + 1);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncDictsFromJdy();
      message.success('字典同步成功');
      reload();
    } catch {
      message.error('同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleDelete = () => {
    if (!selectedIds.length) {
      message.warning('请先勾选');
      return;
    }
    Modal.confirm({
      title: `删除 ${selectedIds.length} 条？`,
      okText: '删除',
      okButtonProps: { danger: true },
      onOk: () => {
        removeSuppliers(selectedIds);
        setSelectedIds([]);
        message.success('已删除');
        reload();
      },
    });
  };

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">基础供应商。手机可查、可同步、可新增修改。</div>
      <H5ListToolbar
        placeholder="搜索供应商 / 电话"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请用搜索框按关键字筛选')}
        moreItems={buildH5BizMoreItems({
          onExport: () =>
            h5ExportRows(filtered as unknown as Record<string, unknown>[], EXPORT_COLS, '供应商'),
          selectedCount: selectedIds.length,
          onDeleteSelected: handleDelete,
          extra: [
            {
              key: 'sync-dict',
              icon: <SyncOutlined spin={syncing} />,
              label: '同步字典',
              disabled: syncing,
              onClick: () => void handleSync(),
            },
          ],
        })}
        onRefresh={reload}
        refreshLoading={syncing}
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
        <div className="h5-empty">暂无供应商，点右下角添加</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item: SupplierRecord) => (
            <H5ListCard
              key={item.key || item.id}
              title={
                <span className="h5-list-card__title-row">
                  <Checkbox
                    checked={selectedIds.includes(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() =>
                      setSelectedIds((prev) =>
                        prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id],
                      )
                    }
                  />
                  <span>{item.supplierName || '—'}</span>
                </span>
              }
              fields={[
                { label: '电话', value: item.contactPhone || '—' },
                { label: '提交人', value: item.submitter || '—' },
                { label: '提交时间', value: item.submitTime || '—' },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.updateTime || ''}
                  </span>
                  <div className="h5-card-actions">
                    <Button
                      type="primary"
                      ghost
                      size="middle"
                      className="h5-card-action"
                      onClick={() => h5OpenForm(navigate, BIZ, { id: item.id, title: '编辑供应商' })}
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
        icon={<PlusOutlined />}
        label="添加供应商"
        onClick={() => h5OpenForm(navigate, BIZ, { title: '添加供应商' })}
      />
    </div>
  );
}
