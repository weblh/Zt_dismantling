import { useEffect, useState } from 'react';
import { Spin, Result, Button, message } from 'antd';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import PaymentDetailDrawer from '@/components/PaymentDetailDrawer';
import { getPaymentApplicationDetail } from '@/api/paymentApplication';
import { getLocalBizRows } from '@/utils/localBizStore';
import { withH5Prefix } from '@/utils/h5Path';

/** H5 付款申请详情二级页（支持钉钉工作通知深链按 dataId 拉取） */
export default function H5PaymentApplicationDetailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const id = searchParams.get('id') || '';

  const fromState = (location.state as { record?: Record<string, unknown> } | null)?.record;
  const [record, setRecord] = useState<Record<string, unknown> | null>(fromState || null);
  const [loading, setLoading] = useState(!fromState);
  const [error, setError] = useState('');

  useEffect(() => {
    if (fromState) {
      setRecord(fromState);
      setLoading(false);
      setError('');
      return;
    }
    if (!id) {
      setLoading(false);
      setError('缺少单据编号');
      return;
    }

    const local = getLocalBizRows<Record<string, unknown>>('payment-application');
    const cached =
      local.find((r) => String(r.id) === id || String(r.dataId) === id || String(r.key) === id) ||
      null;
    if (cached) {
      setRecord(cached);
      setLoading(false);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    void getPaymentApplicationDetail(id)
      .then((res) => {
        if (cancelled) return;
        if (res.code === 0 && res.data) {
          setRecord(res.data);
        } else {
          setError(res.message || '未找到付款申请');
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : '加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, fromState]);

  if (loading) {
    return (
      <div className="h5-empty">
        <Spin tip="加载中..." />
      </div>
    );
  }

  if (!record) {
    return (
      <div className="h5-empty" style={{ padding: 24 }}>
        <Result
          status="warning"
          title="无法打开详情"
          subTitle={error || '请从列表重新进入详情'}
          extra={
            <Button
              type="primary"
              onClick={() => {
                message.info('返回付款申请列表');
                navigate(withH5Prefix('/business/payment-application'), { replace: true });
              }}
            >
              返回列表
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <PaymentDetailDrawer open asPage record={record as never} onClose={() => navigate(-1)} />
  );
}
