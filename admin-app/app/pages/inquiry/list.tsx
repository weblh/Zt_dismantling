import { useCallback, useEffect, useState } from 'react';
import { Button, Pagination, Spin, message } from 'antd';
import { SyncOutlined } from '@ant-design/icons';
import {
  listWebsiteInquiries,
  markWebsiteInquiryHandled,
  type WebsiteInquiryItem,
} from '@/api/website-inquiry';
import H5ListCard from '@app/components/H5ListCard';
import H5ListToolbar from '@app/components/H5ListToolbar';
import { statusTag } from '@app/hooks/useH5BizList';

const CATEGORY_LABEL: Record<string, string> = {
  VEHICLE: '报废车回收',
  PARTS: '回用件采购',
  MATERIAL: '再生材料',
  OTHER: '其他咨询',
};

export default function H5InquiryListPage() {
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [rows, setRows] = useState<WebsiteInquiryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listWebsiteInquiries({
        pageNo,
        pageSize,
        keyword: keyword || undefined,
      });
      setRows(res.data?.records || []);
      setTotal(res.data?.total || 0);
    } catch {
      message.error('加载失败');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [pageNo, pageSize, keyword, reloadKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const onHandled = async (id: number) => {
    try {
      await markWebsiteInquiryHandled(id);
      message.success('已标记为已处理');
      setReloadKey((k) => k + 1);
    } catch {
      message.error('操作失败');
    }
  };

  return (
    <div className="h5-page">
      <div className="h5-tip">网站询价。可查看并标记已处理。</div>
      <H5ListToolbar
        placeholder="搜索联系人 / 电话 / 单位"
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
      ) : rows.length === 0 ? (
        <div className="h5-empty">暂无询价</div>
      ) : (
        <div className="h5-list">
          {rows.map((item) => {
            const handled = String(item.status || '').toUpperCase() === 'HANDLED' || item.status === '已处理';
            return (
              <H5ListCard
                key={item.id}
                title={`${item.contactName || '—'} · ${item.phone || ''}`}
                tags={
                  <>
                    {handled ? statusTag('已处理', 'success') : statusTag('待处理', 'warning')}
                    {item.category
                      ? statusTag(CATEGORY_LABEL[item.category] || item.category, 'info')
                      : null}
                  </>
                }
                fields={[
                  { label: '单位', value: item.company || '—' },
                  { label: '内容', value: item.content || '—' },
                  { label: '提交时间', value: item.createdAt || '—' },
                ]}
                footer={
                  <Button
                    type="primary"
                    ghost
                    size="middle"
                    className="h5-card-action"
                    disabled={handled}
                    onClick={() => void onHandled(item.id)}
                  >
                    {handled ? '已处理' : '标记已处理'}
                  </Button>
                }
              />
            );
          })}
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
