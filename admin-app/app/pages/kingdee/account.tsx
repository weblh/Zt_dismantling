import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { getKingdeeAccounts, type KingdeeAccountConfig } from '@/api/kingdee';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { statusTag } from '@app/hooks/useH5BizList';

export default function H5KingdeeAccountPage() {
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [accounts, setAccounts] = useState<KingdeeAccountConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getKingdeeAccounts();
      setAccounts(res.data || []);
    } catch {
      message.error('加载账套失败');
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    if (!k) return accounts;
    return accounts.filter(
      (a) =>
        a.accountName.toLowerCase().includes(k) ||
        a.username.toLowerCase().includes(k) ||
        (a.dbId || '').toLowerCase().includes(k),
    );
  }, [accounts, keyword]);

  const dataSource = filtered.slice((pageNo - 1) * pageSize, pageNo * pageSize);

  return (
    <div className="h5-page">
      <div className="h5-tip">金蝶账套。手机可查看状态；新增/测试连接请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索账套名 / 用户 / 账套ID"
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
            onClick: () => void load(),
          },
        ]}
        onRefresh={() => void load()}
        refreshLoading={loading}
      />

      {loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : dataSource.length === 0 ? (
        <div className="h5-empty">暂无账套</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.id}
              title={item.accountName || '—'}
              tags={
                <>
                  {item.status === 1 ? statusTag('启用', 'success') : statusTag('停用', 'danger')}
                  {item.isDefault ? statusTag('默认', 'info') : null}
                </>
              }
              fields={[
                { label: '用户', value: item.username || '—' },
                { label: '账套', value: item.dbId || '—' },
                { label: '组织', value: item.orgCompanyCode || item.useOrgCode || '—' },
                { label: '说明', value: item.description || '—' },
              ]}
              footer={
                <Button
                  type="primary"
                  ghost
                  size="middle"
                  className="h5-card-action"
                  onClick={() => message.info('账套维护请使用电脑端')}
                >
                  查看
                </Button>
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
    </div>
  );
}
