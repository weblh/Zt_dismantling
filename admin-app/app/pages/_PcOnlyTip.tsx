import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';

type Props = {
  title: string;
  desc?: string;
};

/** 复杂后台配置页：H5 仅提示回电脑端 */
export default function H5PcOnlyTip({ title, desc }: Props) {
  const navigate = useNavigate();
  return (
    <div className="h5-page">
      <div className="h5-empty" style={{ padding: '48px 24px', textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{title}</div>
        <div className="h5-tip" style={{ marginBottom: 16 }}>
          {desc || '该功能字段较多，请使用电脑端操作。'}
        </div>
        <Button type="primary" onClick={() => navigate('/H5/home')}>
          返回首页
        </Button>
      </div>
    </div>
  );
}
