import { useMemo } from 'react';
import { Spin, message } from 'antd';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import FinishedProductApprovalDetailDrawer from '@/components/FinishedProductApprovalDetailDrawer';
import { getLocalBizRows } from '@/utils/localBizStore';

/** H5 成品审批详情二级页 */
export default function H5FinishedProductApprovalDetailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const id = searchParams.get('id') || '';

  const record = useMemo(() => {
    const fromState = (location.state as { record?: Record<string, unknown> } | null)?.record;
    if (fromState) return fromState;
    if (!id) return null;
    const local = getLocalBizRows<Record<string, unknown>>('finished-product-approval');
    return (
      local.find((r) => String(r.id) === id || String(r.dataId) === id || String(r.key) === id) ||
      null
    );
  }, [id, location.state]);

  if (!record) {
    return (
      <div className="h5-empty">
        <Spin tip="加载中..." />
        <div style={{ marginTop: 12 }}>
          <a
            onClick={() => {
              message.info('请从列表重新进入详情');
              navigate(-1);
            }}
          >
            返回列表
          </a>
        </div>
      </div>
    );
  }

  return (
    <FinishedProductApprovalDetailDrawer
      open
      asPage
      record={record as never}
      onClose={() => navigate(-1)}
    />
  );
}
