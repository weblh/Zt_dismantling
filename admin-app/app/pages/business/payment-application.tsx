import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { syncJdyPaymentApplication } from '@/api/jdy';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import { h5OpenDetail } from '@app/utils/h5Nav';

type Item = {
  id: number;
  dataId?: string;
  date: string;
  applicant: string;
  department: string;
  totalAmount: string | number;
  vehicleCount: number;
  totalTonnage: string | number;
  paymentAccount: string;
  paymentMethod: string;
  payeeName1: string;
  processStatus: string;
  currentNode: string;
  currentHandler: string;
  submitTime: string;
  updateTime: string;
  details?: unknown[];
  [key: string]: unknown;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    ...(r as Item),
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    date: String(r.date || ''),
    applicant: String(r.applicant || ''),
    department: String(r.department || ''),
    totalAmount: (r.totalAmount as string | number) ?? '',
    vehicleCount: Number(r.vehicleCount) || 0,
    totalTonnage: (r.totalTonnage as string | number) ?? '',
    paymentAccount: String(r.paymentAccount || ''),
    paymentMethod: String(r.paymentMethod || ''),
    payeeName1: String(r.payeeName1 || ''),
    processStatus: String(r.processStatus || ''),
    currentNode: String(r.currentNode || ''),
    currentHandler: String(r.currentHandler || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
    details: Array.isArray(r.details) ? r.details : [],
  };
}

function processTag(status: string) {
  if (status === 'completed' || status === '已通过' || status === '已完成' || status === '流转完成') {
    return statusTag(status === 'completed' ? '已完成' : status, 'success');
  }
  if (status === '已驳回' || status === 'rejected') return statusTag('已驳回', 'danger');
  if (status) return statusTag(status === 'processing' ? '审批中' : status, 'info');
  return statusTag('未发起', 'warning');
}

const BIZ = '/business/payment-application';

export default function H5PaymentApplicationPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: 'payment-application',
    mapRow,
    syncFn: syncJdyPaymentApplication,
  });

  return (
    <div className="h5-page">
      <div className="h5-tip">付款申请可查、可同步、可看流程详情。新建完整单据请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索申请人 / 收款单位 / 金额"
        searchValue={list.searchValue}
        onSearchValueChange={list.setSearchValue}
        onSearch={list.handleSearch}
        onFilterClick={() => message.info('请用搜索框按关键字筛选')}
        moreItems={[
          {
            key: 'sync',
            icon: <SyncOutlined spin={list.syncing} />,
            label: '同步',
            onClick: () => void list.handleSync('auto'),
          },
          {
            key: 'full',
            icon: <SyncOutlined spin={list.syncing} />,
            label: '重新同步所有',
            onClick: () => void list.handleSync('full'),
          },
        ]}
        onRefresh={list.reload}
        refreshLoading={list.loading}
      />

      {list.loading ? (
        <div className="h5-empty">
          <Spin description="加载中..." />
        </div>
      ) : list.dataSource.length === 0 ? (
        <div className="h5-empty">暂无付款申请</div>
      ) : (
        <div className="h5-list">
          {list.dataSource.map((item) => (
            <H5ListCard
              key={item.dataId || item.id}
              title={`${item.date || '—'} · ${fmtNum(item.totalAmount, 0)} 元`}
              tags={
                <>
                  {processTag(item.processStatus)}
                  {item.currentNode ? statusTag(item.currentNode, 'info') : null}
                </>
              }
              fields={[
                { label: '申请人', value: item.applicant || '—' },
                { label: '部门', value: item.department || '—' },
                { label: '车辆数', value: String(item.vehicleCount || 0) },
                { label: '总吨位', value: fmtNum(item.totalTonnage) },
                { label: '收款单位', value: item.payeeName1 || '—' },
                { label: '付款方式', value: item.paymentMethod || '—' },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.updateTime || item.submitTime || ''}
                  </span>
                  <Button
                    type="primary"
                    ghost
                    size="middle"
                    className="h5-card-action"
                    onClick={() =>
                      h5OpenDetail(navigate, BIZ, item.dataId || item.id, {
                        title: '付款申请详情',
                        record: item,
                      })
                    }
                  >
                    详情
                  </Button>
                </>
              }
            />
          ))}
        </div>
      )}

      {list.total > 0 ? (
        <div className="h5-pagination">
          <Pagination
            simple
            current={list.pageNo}
            pageSize={list.pageSize}
            total={list.total}
            onChange={(p, s) => {
              list.setPageNo(p);
              list.setPageSize(s);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
