import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import { syncJdyWeighingSync } from '@/api/jdy';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { fmtNum, statusTag, useH5BizList } from '@app/hooks/useH5BizList';

type Item = {
  id: number;
  dataId?: string;
  code: string;
  negotiation: string;
  tonnage: number;
  status: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function mapRow(r: Record<string, unknown>): Item {
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    code: String(r.code || ''),
    negotiation: String(r.negotiation || ''),
    tonnage: Number(r.tonnage) || 0,
    status: String(r.status ?? ''),
    submitter: String(r.submitter || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
  };
}

function statusOf(status: string) {
  if (status === '0' || status === '已同步') return statusTag('已同步', 'success');
  if (status === '1' || status === '待同步') return statusTag('待同步', 'warning');
  return status ? statusTag(status, 'info') : null;
}

export default function H5KingdeeVoucherPage() {
  const list = useH5BizList<Item>({
    bizKey: 'weighing-sync',
    mapRow,
    syncFn: syncJdyWeighingSync,
  });

  return (
    <div className="h5-page">
      <div className="h5-tip">过磅同步（金蝶凭证入口）。手机可查、可同步；推送与改状态请用电脑端。</div>
      <H5ListToolbar
        placeholder="搜索编号 / 状态 / 提交人"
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
          <Spin tip="加载中..." />
        </div>
      ) : list.dataSource.length === 0 ? (
        <div className="h5-empty">暂无同步数据</div>
      ) : (
        <div className="h5-list">
          {list.dataSource.map((item) => (
            <H5ListCard
              key={item.dataId || item.id}
              title={item.code || '—'}
              tags={
                <>
                  {statusOf(item.status)}
                  {item.negotiation ? statusTag(item.negotiation, 'info') : null}
                </>
              }
              fields={[
                { label: '吨位', value: fmtNum(item.tonnage) },
                { label: '提交人', value: item.submitter || '—' },
                { label: '提交时间', value: item.submitTime || '—' },
              ]}
              footer={
                <>
                  <span className="h5-list-card__label" style={{ margin: 0 }}>
                    {item.updateTime || ''}
                  </span>
                  <Button
                    type="primary"
                    ghost
                    size="middle"
                    className="h5-card-action"
                    onClick={() => message.info('完整操作请使用电脑端金蝶凭证')}
                  >
                    查看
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
