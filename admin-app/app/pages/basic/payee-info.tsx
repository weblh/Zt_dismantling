import { Button, Pagination, Spin, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import H5Fab from '@app/components/H5Fab';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { h5OpenForm } from '@app/utils/h5Nav';
import { hydrateBizFromDictServer } from '@/utils/dictHydrate';
import { listPayees, type PayeeRecord } from '@/utils/payeeStore';

const BIZ = '/basic/payee-info';

export default function H5PayeeInfoPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<PayeeRecord[]>([]);
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const reload = async () => {
    setLoading(true);
    try {
      await hydrateBizFromDictServer('payee-info');
      setRows(listPayees());
    } catch {
      setRows(listPayees());
      message.warning('同步收款人失败，已展示本机缓存');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return rows;
    return rows.filter((r) => {
      const text = `${r.payeeUnit || ''} ${r.payeeAccount || ''} ${r.openingBank || ''} ${r.bankCode || ''}`.toLowerCase();
      return text.includes(kw);
    });
  }, [rows, keyword]);

  const pageRows = useMemo(() => {
    const start = (pageNo - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, pageNo, pageSize]);

  return (
    <div className="h5-page h5-page--with-fab">
      <div className="h5-tip">手机可新增/维护收款人，提交后付款申请下拉即可选用。</div>
      <H5ListToolbar
        placeholder="搜索单位 / 账号 / 开户行"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={() => {
          setPageNo(1);
          setKeyword(searchValue.trim());
        }}
        onFilterClick={() => message.info('请用搜索框筛选')}
        onRefresh={() => void reload()}
        refreshLoading={loading}
      />

      {loading ? (
        <div className="h5-empty">
          <Spin tip="加载中..." />
        </div>
      ) : pageRows.length === 0 ? (
        <div className="h5-empty">暂无收款人，请点右下角添加</div>
      ) : (
        <div className="h5-list">
          {pageRows.map((item) => (
            <H5ListCard
              key={item.id}
              title={item.payeeUnit || '—'}
              fields={[
                { label: '收款账号', value: item.payeeAccount || '—' },
                { label: '开户行', value: item.openingBank || '—' },
                { label: '银行行号', value: item.bankCode || '—' },
              ]}
              footer={
                <Button
                  type="primary"
                  ghost
                  size="middle"
                  className="h5-card-action"
                  onClick={() =>
                    h5OpenForm(navigate, BIZ, {
                      id: item.id,
                      title: '编辑收款人',
                      record: item as unknown as Record<string, unknown>,
                    })
                  }
                >
                  编辑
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

      <H5Fab
        icon={<PlusOutlined />}
        label="添加收款人"
        onClick={() => h5OpenForm(navigate, BIZ, { title: '添加收款人' })}
      />
    </div>
  );
}
