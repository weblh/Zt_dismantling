import { useEffect, useState } from 'react';
import { Button, Card, Spin, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import PageHeaderBar from '@/components/PageHeaderBar';
import SalaryPayslipCard from '@/components/SalaryPayslipCard';
import { getSalaryDetail, type SalaryDetailItem } from '@/api/salary-details';

/** PC 端员工工资条详情（钉钉通知兼容打开） */
export default function SalaryPayslipPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(params.get('id') || 0);
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<SalaryDetailItem | null>(null);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getSalaryDetail(id);
        if (!cancelled) setRecord(res.data);
      } catch (e: unknown) {
        if (!cancelled) {
          message.error(e instanceof Error ? e.message : '无法查看该工资条');
          setRecord(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div>
      <PageHeaderBar
        title="我的工资条"
        description="山西华成攒碳循环科技有限公司"
        extra={
          <Button onClick={() => navigate(-1)}>返回</Button>
        }
      />
      <Card>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 48 }}>
            <Spin tip="加载中..." />
          </div>
        ) : record ? (
          <SalaryPayslipCard record={record} />
        ) : (
          <div style={{ textAlign: 'center', color: '#8c8c8c', padding: 32 }}>
            {id ? '未找到工资条或无权查看' : '缺少工资条编号'}
          </div>
        )}
      </Card>
    </div>
  );
}
