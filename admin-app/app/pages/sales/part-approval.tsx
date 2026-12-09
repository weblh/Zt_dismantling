import { Button, Pagination, Spin, Tag, message } from 'antd';
import { useNavigate } from 'react-router-dom';
import { syncJdyPartApproval } from '@/api/jdy';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';
import { buildH5BizMoreItems } from '@app/utils/h5BizOps';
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
  model: string;
  netWeight: number | string;
  totalPrice: number | string;
  processStatus: string;
  processStatusColor?: string;
  currentNode: string;
  updateTime: string;
  submitTime: string;
  [key: string]: unknown;
};

function normalizeProcessStatus(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '审批中';
  if (text === 'completed' || text === '已完成' || text === '流转完成') return '已通过';
  if (text === 'rejected') return '已驳回';
  if (text === 'processing' || text === '进行中') return '审批中';
  return text;
}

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
    model: String(r.model || ''),
    netWeight: (r.netWeight as number | string) ?? '',
    totalPrice: (r.totalPrice as number | string) ?? '',
    processStatus: normalizeProcessStatus(r.processStatus),
    currentNode: String(r.currentNode || ''),
    updateTime: String(r.updateTime || ''),
    submitTime: String(r.submitTime || ''),
  };
}

function processTag(status: string) {
  if (status === '已通过' || status === '已完成') return statusTag(status, 'success');
  if (status === '已驳回') return statusTag(status, 'danger');
  return statusTag(status || '审批中', 'info');
}

const BIZ = '/sales/part-approval';

export default function H5PartApprovalPage() {
  const navigate = useNavigate();
  const list = useH5BizList<Item>({
    bizKey: 'part-approval',
    mapRow,
    syncFn: syncJdyPartApproval,
    mergeLocal: false,
  });

  return (
    <div className="h5-page">
      <div className="h5-tip">配件销售审批与电脑端共用同一数据。手机可查、可看流程；「同步」仅拉取简道云；完整填报请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索编号 / 车号 / 品名"
        searchValue={list.searchValue}
        onSearchValueChange={list.setSearchValue}
        onSearch={list.handleSearch}
        onFilterClick={() => message.info('请用搜索框按关键字筛选')}
        moreItems={buildH5BizMoreItems({
          syncing: list.syncing,
          onSync: list.handleSync,
        })}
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
                { label: '流程状态', value: item.processStatus || '审批中' },
                { label: '出货日期', value: item.deliveryDate || '—' },
                { label: '车号', value: item.carNo || '—' },
                { label: '收货单位', value: item.receiver || '—' },
                { label: '型号', value: item.model || '—' },
                { label: '净重', value: fmtNum(item.netWeight) },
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
                        title: '配件审批详情',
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
