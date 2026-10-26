import { useCallback, useEffect, useState } from 'react';
import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { getBankStatementItems, type BankStatementItem } from '@/api/bank-statement';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag } from '@app/hooks/useH5BizList';

function pushTag(item: BankStatementItem) {
  if (item.kingdeeVoucherNo || item.kingdeeVoucherId) return statusTag('已推送', 'success');
  if (item.kingdeePushError) return statusTag('推送失败', 'danger');
  return statusTag('未推送', 'warning');
}

export default function H5BankStatementPage() {
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<BankStatementItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getBankStatementItems({
        pageNo,
        pageSize,
        counterpartyName: keyword || undefined,
      });
      setDataSource(res.data?.records || []);
      setTotal(res.data?.total || 0);
    } catch {
      message.error('加载失败，请稍后重试');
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
      <div className="h5-tip">银行流水。手机可查；导入、分类、推送金蝶请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索对方户名"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请用搜索框按对方户名筛选')}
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
        <div className="h5-empty">暂无流水数据</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.id}
              title={`${item.tradeTime || '—'} · ${fmtNum(item.amount, 2)}`}
              tags={
                <>
                  {pushTag(item)}
                  {item.voucherType ? statusTag(String(item.voucherType), 'info') : null}
                  {item.direction ? statusTag(String(item.direction), 'info') : null}
                </>
              }
              fields={[
                { label: '银行', value: String(item.bankSource || '—') },
                { label: '对方', value: item.counterpartyName || '—' },
                { label: '用途', value: item.purpose || item.summary || '—' },
                { label: '凭证号', value: item.kingdeeVoucherNo || item.voucherNo || '—' },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.createdAt || ''}
                  </span>
                  <Button
                    type="primary"
                    ghost
                    size="middle"
                    className="h5-card-action"
                    onClick={() => message.info('分类与推送请使用电脑端银行流水')}
                  >
                    查看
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
