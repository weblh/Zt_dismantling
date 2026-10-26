import { useEffect, useState } from 'react';
import { Button, Checkbox, Modal, Pagination, Spin, message } from 'antd';
import { CheckCircleFilled, CloseCircleFilled, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { getJdyBusinessData, syncJdyReceipt } from '@/api/jdy';
import {
  getLocalBizRows,
  mergeLocalRemoteRows,
} from '@/utils/localBizStore';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import H5Fab from '@app/components/H5Fab';
import { buildH5BizMoreItems, h5ExportRows } from '@app/utils/h5BizOps';
import { h5OpenForm } from '@app/utils/h5Nav';

interface ReceiptItem {
  id: number;
  dataId?: string;
  supplierName: string;
  returnLocation: string;
  contactPhone: string;
  datetime: string;
  bigTruck: string;
  plateNo: string;
  isNegotiated: boolean | string;
  ownerIdInfo: string | boolean;
  drivingLicense: boolean | string;
  registrationCert: boolean | string;
  remark: string;
  isChecked: boolean | string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

function markOk(val: unknown) {
  return val === true || val === '是' || val === '√' || val === '✓' || val === 'pass';
}

function markFail(val: unknown) {
  return val === false || val === '否' || val === '×' || val === 'fail';
}

function statusTag(text: string, kind: 'success' | 'warning' | 'danger') {
  return <span className={`h5-tag h5-tag--${kind}`}>{text}</span>;
}

function MarkIcon({ ok }: { ok: boolean }) {
  return ok ? (
    <CheckCircleFilled style={{ color: '#52c41a', fontSize: 16 }} />
  ) : (
    <CloseCircleFilled style={{ color: '#ff4d4f', fontSize: 16 }} />
  );
}

const BIZ_PATH = '/business/receipt';

/** H5 收车单列表 */
export default function H5ReceiptPage() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<ReceiptItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData('receipt', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
        });
        if (cancelled) return;
        const remote = (res.data?.records || []) as unknown as ReceiptItem[];
        const local = keyword ? [] : getLocalBizRows<ReceiptItem>('receipt');
        const merged =
          pageNo === 1
            ? mergeLocalRemoteRows(local, remote)
            : remote.map((r) => local.find((l) => l.id === r.id) || r);
        setDataSource(merged);
        setTotal(
          (res.data?.total || 0) +
            (keyword ? 0 : local.filter((l) => !remote.some((r) => r.id === l.id)).length),
        );
      } catch {
        if (!cancelled) {
          message.error('收车单加载失败');
          setDataSource([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pageNo, pageSize, keyword, reloadKey]);

  const handleSearch = (value?: string) => {
    setPageNo(1);
    setKeyword((value ?? searchValue).trim());
  };

  const handleSync = async (full = false) => {
    setSyncing(true);
    try {
      await syncJdyReceipt(full ? 'full' : 'auto');
      message.success(full ? '全量同步成功' : '同步成功');
      setPageNo(1);
      setReloadKey((k) => k + 1);
    } catch {
      message.error('同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) {
      message.warning('请先勾选要删除的记录');
      return;
    }
    Modal.confirm({
      title: `删除 ${selectedIds.length} 条记录？`,
      content: '仅删除本机本地记录，不影响已同步数据。',
      okText: '删除',
      okButtonProps: { danger: true },
      onOk: () => {
        setDataSource((prev) => prev.filter((r) => !selectedIds.includes(r.id)));
        setTotal((t) => Math.max(0, t - selectedIds.length));
        setSelectedIds([]);
        message.success('已删除');
      },
    });
  };

  const moreItems = buildH5BizMoreItems({
    syncing,
    onSync: (mode) => void handleSync(mode === 'full'),
    onExport: () =>
      h5ExportRows(
        dataSource as unknown as Record<string, unknown>[],
        [
          { key: 'supplierName', title: '供应商' },
          { key: 'plateNo', title: '车牌' },
          { key: 'returnLocation', title: '回车地' },
          { key: 'datetime', title: '日期' },
          { key: 'contactPhone', title: '电话' },
          { key: 'submitter', title: '提交人' },
          { key: 'submitTime', title: '提交时间' },
        ],
        '收车单',
      ),
    selectedCount: selectedIds.length,
    onDeleteSelected: handleDeleteSelected,
  });

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">
        本页读本地库，打开即可。「同步」增量、「重新同步所有」全量。大板车为空时按大板车显示。
      </div>

      <H5ListToolbar
        placeholder="搜索供应商 / 车牌 / 回车地"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={handleSearch}
        onFilterClick={() => message.info('请用搜索框按关键字筛选')}
        moreItems={moreItems}
        onRefresh={() => setReloadKey((k) => k + 1)}
        refreshLoading={loading}
      />

      {selectedIds.length > 0 ? (
        <div className="h5-select-bar">
          <span>已选 {selectedIds.length} 条</span>
          <Button type="link" danger size="small" onClick={handleDeleteSelected}>
            删除
          </Button>
          <Button type="link" size="small" onClick={() => setSelectedIds([])}>
            取消
          </Button>
        </div>
      ) : null}

      {loading ? (
        <div className="h5-empty">
          <Spin description="加载中..." />
        </div>
      ) : dataSource.length === 0 ? (
        <div className="h5-empty">暂无收车单，点右下角添加</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => {
            const checked = selectedIds.includes(item.id);
            return (
              <H5ListCard
                key={item.id}
                title={
                  <span className="h5-list-card__title-row">
                    <Checkbox
                      checked={checked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleSelect(item.id)}
                    />
                    <span>{item.supplierName || '未填供应商'}</span>
                  </span>
                }
                tags={
                  <>
                    {markOk(item.isNegotiated)
                      ? statusTag('已议价', 'success')
                      : markFail(item.isNegotiated)
                        ? statusTag('未议价', 'warning')
                        : null}
                    {markOk(item.isChecked) ? statusTag('已查验', 'success') : statusTag('待查验', 'warning')}
                  </>
                }
                fields={[
                  { label: '车牌号', value: item.plateNo || '—' },
                  { label: '大板车', value: item.bigTruck || '大板车' },
                  { label: '回车地', value: item.returnLocation || '—' },
                  { label: '联系电话', value: item.contactPhone || '—' },
                  { label: '日期', value: item.datetime || '—' },
                  {
                    label: '证件',
                    value: (
                      <span className="h5-mark-row">
                        <span title="行车本">
                          <MarkIcon ok={markOk(item.drivingLicense)} />
                        </span>
                        <span title="登记证">
                          <MarkIcon ok={markOk(item.registrationCert)} />
                        </span>
                      </span>
                    ),
                  },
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
                            title: '编辑收车单',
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
          })}
        </div>
      )}

      {total > 0 ? (
        <div className="h5-pagination">
          <Pagination
            simple
            current={pageNo}
            pageSize={pageSize}
            total={total}
            onChange={(p, size) => {
              setPageNo(p);
              setPageSize(size);
            }}
          />
        </div>
      ) : null}

      <H5Fab
        icon={<PlusOutlined />}
        label="添加收车单"
        onClick={() => h5OpenForm(navigate, BIZ_PATH, { title: '添加收车单' })}
      />
    </div>
  );
}
