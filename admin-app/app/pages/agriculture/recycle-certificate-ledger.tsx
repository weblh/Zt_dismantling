import { useEffect, useState } from 'react';
import { Input, Button, message, Pagination, Spin, Dropdown } from 'antd';
import {
  PlusOutlined,
  FilterOutlined,
  MoreOutlined,
  ReloadOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { getJdyBusinessData, syncJdyRecycleCertificate } from '@/api/jdy';
import H5ListCard from '@app/components/H5ListCard';
import H5Fab from '@app/components/H5Fab';
import { h5OpenForm } from '@app/utils/h5Nav';

interface RecycleItem {
  id: number;
  no: string;
  closeOrNegotiate: string;
  weighDate: string;
  plateNo: string;
  returnDate: string;
  vehicleType: string;
  vehicleModel: string;
  supplier: string;
  salesperson: string;
  returnPlace: string;
  tonnage: number | string;
  flatten: string;
  operation: string;
  bLevel: string;
  iron: string;
  aluminum: string;
  ternary: string;
  battery: string;
  remark: string;
  cancelForm: string;
  cancelFormRemark: string;
  handover: string;
  handoverRemark: string;
  recycleCert: string;
  recycleCertNo: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
  [key: string]: unknown;
}

function str(v: unknown) {
  return v == null || v === '' ? '' : String(v);
}

function mapRemoteRow(row: Record<string, unknown>): RecycleItem {
  return {
    id: Number(row.id) || 0,
    no: str(row.no),
    closeOrNegotiate: str(row.closeOrNegotiate),
    weighDate: str(row.weighDate),
    plateNo: str(row.plateNo),
    returnDate: str(row.returnDate),
    vehicleType: str(row.vehicleType),
    vehicleModel: str(row.vehicleModel),
    supplier: str(row.supplier),
    salesperson: str(row.salesperson),
    returnPlace: str(row.returnPlace),
    tonnage: (row.tonnage as number | string) ?? '',
    flatten: str(row.flatten),
    operation: str(row.operation),
    bLevel: str(row.bLevel),
    iron: str(row.iron),
    aluminum: str(row.aluminum),
    ternary: str(row.ternary),
    battery: str(row.battery),
    remark: str(row.remark),
    cancelForm: str(row.cancelForm),
    cancelFormRemark: str(row.cancelFormRemark),
    handover: str(row.handover),
    handoverRemark: str(row.handoverRemark),
    recycleCert: str(row.recycleCert),
    recycleCertNo: str(row.recycleCertNo),
    submitter: str(row.submitter),
    submitTime: str(row.submitTime),
    updateTime: str(row.updateTime),
  };
}

const formatTonnage = (v: number | string | null | undefined) => {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : String(v);
};

function statusTag(text: string, kind: 'success' | 'warning' | 'danger') {
  if (!text) return null;
  return <span className={`h5-tag h5-tag--${kind}`}>{text}</span>;
}

const BIZ = '/agriculture/recycle-certificate-ledger';

export default function H5RecycleCertificateLedger() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<RecycleItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData('recycle-certificate', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
        });
        if (cancelled) return;
        setDataSource(((res.data?.records || []) as Record<string, unknown>[]).map(mapRemoteRow));
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('回收证明加载失败，请稍后重试');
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

  const handleSync = async () => {
    setSyncing(true);
    try {
      await syncJdyRecycleCertificate();
      message.success('同步成功');
      setPageNo(1);
      setReloadKey((k) => k + 1);
    } catch {
      message.error('同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const moreItems = [
    {
      key: 'sync',
      icon: <SyncOutlined spin={syncing} />,
      label: '同步',
      onClick: () => {
        void handleSync();
      },
    },
    {
      key: 'export',
      label: '导出',
      onClick: () => message.success('导出成功'),
    },
  ];

  return (
    <div className="h5-page">
      <div className="h5-search-bar">
        <Input.Search
          placeholder="搜索编号 / 车牌 / 供应商"
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          onSearch={handleSearch}
          allowClear
          enterButton
        />
        <Button
          icon={<FilterOutlined />}
          style={{
            background: 'var(--h5-color-success)',
            borderColor: 'var(--h5-color-success)',
            color: '#fff',
            height: 32,
            minWidth: 44,
          }}
          onClick={() => message.info('筛选功能开发中')}
        />
        <Button
          icon={<ReloadOutlined />}
          loading={loading}
          style={{ minWidth: 44, height: 32 }}
          aria-label="刷新"
          onClick={() => setReloadKey((k) => k + 1)}
        />
        <Dropdown menu={{ items: moreItems }} placement="bottomRight">
          <Button icon={<MoreOutlined />} style={{ minWidth: 44, height: 32 }} />
        </Dropdown>
      </div>

      {loading ? (
        <div className="h5-empty">
          <Spin description="加载中..." />
        </div>
      ) : dataSource.length === 0 ? (
        <div className="h5-empty">暂无数据</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.id}
              title={`${item.no || '—'}${item.plateNo ? ` · ${item.plateNo}` : ''}`}
              tags={
                <>
                  {item.recycleCert === '已开'
                    ? statusTag('证明已开', 'danger')
                    : item.recycleCert
                      ? statusTag(item.recycleCert, 'warning')
                      : null}
                  {item.handover === '已移交'
                    ? statusTag('已移交', 'danger')
                    : item.handover
                      ? statusTag(item.handover, 'warning')
                      : null}
                </>
              }
              fields={[
                { label: '过磅日期', value: item.weighDate || '—' },
                { label: '回车日期', value: item.returnDate || '—' },
                { label: '车辆类型', value: item.vehicleType || '—' },
                { label: '吨位', value: formatTonnage(item.tonnage) },
                { label: '供应商', value: item.supplier || '—' },
                { label: '业务员', value: item.salesperson || '—' },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.updateTime || item.submitTime || ''}
                  </span>
                  <Button
                    type="link"
                    size="small"
                    onClick={() =>
                      h5OpenForm(navigate, BIZ, {
                        id: item.id,
                        title: '编辑回收证明',
                        record: item,
                      })
                    }
                  >
                    编辑
                  </Button>
                </>
              }
            />
          ))}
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
        label="添加"
        onClick={() => h5OpenForm(navigate, BIZ, { title: '回收证明' })}
      />
    </div>
  );
}
