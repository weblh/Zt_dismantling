import { Button, Pagination, Spin, Tag, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { syncJdyFinishedProductApproval } from '@/api/jdy';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import { h5OpenDetail } from '@app/utils/h5Nav';

type Item = {
  key: string;
  id?: number | string;
  dataId?: string;
  code: string;
  deliveryDate: string;
  carNo: string;
  receiver: string;
  productName: string;
  productNameColor?: string;
  netWeight: number;
  totalPrice: number;
  paymentStatus: string;
  processStatus: string;
  currentNode: string;
  currentHandler: string;
  updateTime: string;
  submitTime: string;
  [key: string]: unknown;
};

function mapRow(r: Record<string, unknown>): Item {
  const key = String(r.id ?? r.dataId ?? r.key ?? '');
  return {
    ...(r as Item),
    key,
    id: r.id as number | string | undefined,
    dataId: r.dataId ? String(r.dataId) : undefined,
    code: String(r.code || ''),
    deliveryDate: String(r.deliveryDate || ''),
    carNo: String(r.carNo || ''),
    receiver: String(r.receiver || ''),
    productName: String(r.productName || ''),
    productNameColor: String(r.productNameColor || 'default'),
    netWeight: Number(r.netWeight) || 0,
    totalPrice: Number(r.totalPrice) || 0,
    paymentStatus: String(r.paymentStatus || ''),
    processStatus: String(r.processStatus || ''),
    currentNode: String(r.currentNode || ''),
    currentHandler: String(r.currentHandler || ''),
    updateTime: String(r.updateTime || ''),
    submitTime: String(r.submitTime || ''),
  };
}

function processTag(status: string) {
  if (status === '已通过' || status === '已完成') return statusTag(status, 'success');
  if (status === '已驳回') return statusTag(status, 'danger');
  if (status) return statusTag(status, 'info');
  return null;
}

const BIZ = '/sales/finished-product-approval';

export default function H5FinishedProductApprovalPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: 'finished-product-approval',
    mapRow,
    syncFn: syncJdyFinishedProductApproval,
    mergeLocal: false,
  });

  return (
    <div className="h5-page">
      <div className="h5-tip">成品销售审批：手机可查、可同步、可看流程图。完整填报请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索编号 / 车号 / 品名"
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
        <div className="h5-empty">暂无审批单</div>
      ) : (
        <div className="h5-list">
          {list.dataSource.map((item) => (
            <H5ListCard
              key={item.key}
              title={item.code || '—'}
              tags={
                <>
                  {processTag(item.processStatus)}
                  {item.productName ? (
                    <Tag color={item.productNameColor || 'default'}>{item.productName}</Tag>
                  ) : null}
                </>
              }
              fields={[
                { label: '出货日期', value: item.deliveryDate || '—' },
                { label: '车号', value: item.carNo || '—' },
                { label: '收货单位', value: item.receiver || '—' },
                { label: '净重', value: fmtNum(item.netWeight) },
                { label: '总价', value: fmtNum(item.totalPrice, 0) },
                { label: '当前节点', value: item.currentNode || '—' },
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
                      h5OpenDetail(navigate, BIZ, item.dataId || item.id || item.key, {
                        title: '成品审批详情',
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
