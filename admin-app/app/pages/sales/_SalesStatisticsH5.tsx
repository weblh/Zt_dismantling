import { useCallback, useEffect, useState } from 'react';
import { Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import type { SalesStatRow, SalesStatisticsResult } from '@/api/jdy';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag } from '@app/hooks/useH5BizList';

type Period = 'today' | 'month' | 'year';

type Props = {
  title: string;
  tip: string;
  fetchFn: () => Promise<{ data?: SalesStatisticsResult }>;
};

function sumRows(rows: SalesStatRow[]) {
  return rows.reduce(
    (acc, r) => {
      acc.net += Number(r.netWeight) || 0;
      acc.price += Number(r.totalPrice) || 0;
      return acc;
    },
    { net: 0, price: 0 },
  );
}

export default function SalesStatisticsH5({ title, tip, fetchFn }: Props) {
  const [period, setPeriod] = useState<Period>('today');
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SalesStatisticsResult | null>(null);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchFn();
      setData(res.data || null);
    } catch {
      message.error('加载统计失败');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [fetchFn]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = (data?.[period] || []).filter((r) => {
    const k = keyword.trim().toLowerCase();
    if (!k) return true;
    return (r.productName || '').toLowerCase().includes(k);
  });
  const summary = sumRows(rows);
  const pageRows = rows.slice((pageNo - 1) * pageSize, pageNo * pageSize);
  const periodLabel = period === 'today' ? '本日' : period === 'month' ? '本月' : '本年';

  return (
    <div className="h5-page">
      <div className="h5-tip">{tip}</div>
      <H5ListToolbar
        placeholder={`搜索${title}品名`}
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请切换下方「本日/本月/本年」查看')}
        moreItems={[
          {
            key: 'today',
            label: '本日',
            onClick: () => {
              setPeriod('today');
              setPageNo(1);
            },
          },
          {
            key: 'month',
            label: '本月',
            onClick: () => {
              setPeriod('month');
              setPageNo(1);
            },
          },
          {
            key: 'year',
            label: '本年',
            onClick: () => {
              setPeriod('year');
              setPageNo(1);
            },
          },
          {
            key: 'reload',
            icon: <SyncOutlined spin={loading} />,
            label: '刷新',
            onClick: () => void load(),
          },
        ]}
        onRefresh={() => void load()}
        refreshLoading={loading}
      />

      <div className="h5-tip" style={{ marginTop: 0 }}>
        当前：{periodLabel} · 净重合计 {fmtNum(summary.net, 3)} · 总价合计 {fmtNum(summary.price, 2)}
      </div>

      {loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : pageRows.length === 0 ? (
        <div className="h5-empty">暂无统计数据</div>
      ) : (
        <div className="h5-list">
          {pageRows.map((item) => (
            <H5ListCard
              key={item.key || item.productName}
              title={item.productName || '—'}
              tags={statusTag(periodLabel, 'info')}
              fields={[
                { label: '净重', value: fmtNum(item.netWeight, 3) },
                { label: '总价(含税)', value: fmtNum(item.totalPrice, 2) },
              ]}
            />
          ))}
        </div>
      )}

      {rows.length > 0 ? (
        <div className="h5-pagination">
          <Pagination
            simple
            current={pageNo}
            pageSize={pageSize}
            total={rows.length}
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
