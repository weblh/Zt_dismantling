import { useCallback, useEffect, useState } from 'react';
import { Button, Pagination, Spin, Tag, message } from 'antd';
import { SyncOutlined, UploadOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import {
  getSalaryDetailItems,
  type SalaryDetailItem,
} from '@/api/salary-details';
import { resolveSalaryTotals } from '@/components/SalaryPayslipCard';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag } from '@app/hooks/useH5BizList';
import { withH5Prefix } from '@/utils/h5Path';

function notifyTag(item: SalaryDetailItem) {
  if (item.notifyStatus === 1) return statusTag('已发送', 'success');
  if (item.notifyStatus === 2) return statusTag('发送失败', 'danger');
  return statusTag('未发送', 'warning');
}

export default function H5SalaryDetailsPage() {
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<SalaryDetailItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getSalaryDetailItems({
        pageNo,
        pageSize,
        employeeName: keyword || undefined,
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
      <div className="h5-tip">工资明细。导入与批量发送通知请用电脑端；点「查看」打开工资条。</div>
      <H5ListToolbar
        placeholder="搜索姓名"
        searchValue={searchValue}
        onSearchValueChange={setSearchValue}
        onSearch={(v) => {
          setPageNo(1);
          setKeyword((v ?? searchValue).trim());
        }}
        onFilterClick={() => message.info('请用搜索框按姓名筛选')}
        moreItems={[
          {
            key: 'reload',
            icon: <SyncOutlined spin={loading} />,
            label: '刷新',
            onClick: () => setReloadKey((k) => k + 1),
          },
          {
            key: 'import-tip',
            icon: <UploadOutlined />,
            label: '导入说明',
            onClick: () => message.info('请使用电脑端「财务 → 工资明细」导入 Excel'),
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
        <div className="h5-empty">暂无工资数据</div>
      ) : (
        <div className="h5-list">
          {dataSource.map((item) => (
            <H5ListCard
              key={item.id}
              title={`${item.employeeName || '—'} · ${item.periodLabel || item.periodYearMonth || ''}`}
              tags={
                <>
                  {notifyTag(item)}
                  {item.matchedUserId || item.dingtalkUserid ? (
                    <Tag color="blue" style={{ margin: 0 }}>
                      已匹配
                    </Tag>
                  ) : (
                    statusTag('未匹配', 'info')
                  )}
                </>
              }
              fields={[
                { label: '部门', value: item.department || '—' },
                { label: '岗位', value: item.position || '—' },
                {
                  label: '应发',
                  value: fmtNum(resolveSalaryTotals(item).grossSalary, 2),
                },
                {
                  label: '实发',
                  value: fmtNum(resolveSalaryTotals(item).netSalary, 2),
                },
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
                    onClick={() =>
                      navigate(withH5Prefix(`/mine/salary-payslip?id=${item.id}`))
                    }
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
