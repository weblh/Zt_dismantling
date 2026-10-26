import { useCallback, useEffect, useState } from 'react';
import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { getRetailTransferItems, type RetailTransferItem } from '@/api/retail-transfer';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag } from '@app/hooks/useH5BizList';

function existTag(status?: number) {
  if (status === 1) return statusTag('金蝶已存在', 'success');
  if (status === 2) return statusTag('不存在', 'warning');
  return statusTag('未检查', 'info');
}

export default function H5RetailTransferPage() {
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<RetailTransferItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getRetailTransferItems({
        pageNo,
        pageSize,
        retailOnly: true,
        counterpartyName: keyword || undefined,
      });
      setDataSource(res.data?.records || []);
      setTotal(res.data?.total || 0);
    } catch {
      message.error('加载失败');
      setDataSource([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [pageNo, pageSize, keyword, reloadKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="h5-page">
      <div className="h5-tip">散户调拨流水。手机可查；导入与金蝶核对请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索对方户名"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请用搜索框筛选')}
        moreItems={[
          {
            key: 'reload',
            icon: <SyncOutlined spin={loading} />,
            label: '刷新',
            onClick: () => setReloadKey((k) => k + 1),
          },
        ]}
        onRefresh={() => setReloadKey((k) => k + 1)}
        refreshLoading={loading}
      />

      {loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : dataSource.length === 0 ? (
        <div className="h5-empty">暂无散户流水</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.id}
              title={`${item.tradeTime || '—'} · ${fmtNum(item.amount, 2)}`}
              tags={
                <>
                  {statusTag(item.direction === 'IN' ? '收入' : '支出', 'info')}
                  {existTag(item.kingdeeExistStatus)}
                </>
              }
              fields={[
                { label: '对方', value: item.counterpartyName || '—' },
                { label: '用途', value: item.purpose || item.summary || '—' },
                { label: '凭证号', value: item.kingdeeVoucherNo || '—' },
              ]}
              footer={
                <Button
                  type="primary"
                  ghost
                  size="middle"
                  className="h5-card-action"
                  onClick={() => message.info('导入与核对请使用电脑端')}
                >
                  查看
                </Button>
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
            onChange={(p, s) => {
              setPageNo(p);
              setPageSize(s);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
