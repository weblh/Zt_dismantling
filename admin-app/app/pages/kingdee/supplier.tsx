import { useCallback, useEffect, useState } from 'react';
import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import {
  getDefaultKingdeeAccount,
  getKingdeeSupplierPage,
  type SupplierDetailVO,
} from '@/api/kingdee';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { statusTag } from '@app/hooks/useH5BizList';

export default function H5KingdeeSupplierPage() {
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [accountId, setAccountId] = useState<number | undefined>();
  const [dataSource, setDataSource] = useState<(SupplierDetailVO & { key: string })[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getDefaultKingdeeAccount();
        if (!cancelled) setAccountId(res.data?.id);
      } catch {
        if (!cancelled) setAccountId(undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    if (!accountId) {
      setDataSource([]);
      setTotal(0);
      return;
    }
    setLoading(true);
    try {
      const res = await getKingdeeSupplierPage({
        pageNo,
        pageSize,
        accountId,
        supplierName: keyword || undefined,
      });
      const rows = (res.data?.records || []).map((r, i) => ({
        ...r,
        key: `${r.fnumber || ''}-${i}`,
      }));
      setDataSource(rows);
      setTotal(res.data?.total || 0);
    } catch {
      message.error('加载失败，请稍后重试');
      setDataSource([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [accountId, pageNo, pageSize, keyword, reloadKey]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="h5-page">
      <div className="h5-tip">金蝶供应商。手机可查；账号切换与维护请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索供应商名称"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请用搜索框按名称筛选')}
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

      {!accountId && !loading ? (
        <div className="h5-empty">未配置默认金蝶账号，请先在电脑端设置</div>
      ) : loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : dataSource.length === 0 ? (
        <div className="h5-empty">暂无供应商数据</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.key}
              title={item.fname || item.fshortName || '—'}
              tags={
                <>
                  {item.fdocumentStatus ? statusTag(String(item.fdocumentStatus), 'info') : null}
                  {item.fforbidStatus === 'B' || item.fforbidStatus === '禁用'
                    ? statusTag('禁用', 'danger')
                    : null}
                </>
              }
              fields={[
                { label: '编码', value: item.fnumber || '—' },
                { label: '分组', value: item.fgroupName || '—' },
                { label: '组织', value: item.fuseOrgName || '—' },
                { label: '联系人', value: item.fcontact || '—' },
                { label: '电话', value: item.ftel || '—' },
              ]}
              footer={
                <Button
                  type="primary"
                  ghost
                  size="middle"
                  className="h5-card-action"
                  onClick={() => message.info('完整维护请使用电脑端金蝶供应商')}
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
