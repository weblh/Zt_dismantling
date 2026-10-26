import { useEffect, useState } from 'react';
import { Button, Spin, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getSalaryDetail, type SalaryDetailItem } from '@/api/salary-details';
import SalaryPayslipCard from '@/components/SalaryPayslipCard';
import { withH5Prefix } from '@/utils/h5Path';

/** 员工端工资条详情（钉钉工作通知深链；登录即可访问，非菜单页） */
export default function H5SalaryPayslipPage() {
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

  if (!id) {
    return (
      <div className="h5-page">
        <div className="h5-empty">缺少工资条编号</div>
        <Button block type="primary" onClick={() => navigate(withH5Prefix('/mine'))}>
          返回我的
        </Button>
      </div>
    );
  }

  return (
    <div className="h5-page" style={{ paddingBottom: 24 }}>
      {loading ? (
        <div className="h5-empty">
          <Spin tip="加载工资条..." />
        </div>
      ) : record ? (
        <SalaryPayslipCard record={record} />
      ) : (
        <div className="h5-empty">未找到工资条或无权查看</div>
      )}
    </div>
  );
}
