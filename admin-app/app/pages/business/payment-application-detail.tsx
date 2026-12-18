import { useEffect, useState } from 'react';
import { Spin, Result, Button, message } from 'antd';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import PaymentDetailDrawer from '@/components/PaymentDetailDrawer';
import { getPaymentApplicationDetail } from '@/api/paymentApplication';
import { getLocalBizRows } from '@/utils/localBizStore';
import { withH5Prefix } from '@/utils/h5Path';

function hasReceipt(raw?: Record<string, unknown> | null) {
  if (!raw) return false;
  const v = raw.paymentReceipt ?? raw['付款回执单'];
  if (Array.isArray(v)) return v.some((x) => String(x || '').trim());
  return String(v ?? '').trim().length > 0;
}

function pickRicher(
  a?: Record<string, unknown> | null,
  b?: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!a) return b || null;
  if (!b) return a;
  // 优先保留带转账凭证/回执的那份
  if (hasReceipt(b) && !hasReceipt(a)) return { ...a, ...b };
  if (hasReceipt(a) && !hasReceipt(b)) return { ...b, ...a };
  return { ...a, ...b };
}

/** H5 付款申请详情二级页（支持钉钉工作通知深链按 dataId 拉取） */
export default function H5PaymentApplicationDetailPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const id = searchParams.get('id') || '';

  const fromState = (location.state as { record?: Record<string, unknown> } | null)?.record;
  const [record, setRecord] = useState<Record<string, unknown> | null>(fromState || null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const local = id
      ? getLocalBizRows<Record<string, unknown>>('payment-application').find(
          (r) => String(r.id) === id || String(r.dataId) === id || String(r.key) === id,
        ) || null
      : null;

    // 列表卡片通常不含 paymentReceipt，先展示本地/路由态，再强制拉全量详情
    const seed = pickRicher(fromState || null, local);
    if (seed) {
      setRecord(seed);
      setError('');
    }

    if (!id) {
      setLoading(false);
      if (!seed) setError('缺少单据编号');
      return;
    }

    setLoading(true);
    void getPaymentApplicationDetail(id)
      .then((res) => {
        if (cancelled) return;
        if (res.code === 0 && res.data) {
          setRecord(pickRicher(seed, res.data as Record<string, unknown>));
          setError('');
        } else if (!seed) {
          setError(res.message || '未找到付款申请');
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (!seed) {
          setError(e instanceof Error ? e.message : '加载失败');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, fromState]);

  if (loading && !record) {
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
