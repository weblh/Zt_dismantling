import {
  AccountBookOutlined,
  AuditOutlined,
  BankOutlined,
  BarChartOutlined,
  BookOutlined,
  CalendarOutlined,
  CameraOutlined,
  CarOutlined,
  ClusterOutlined,
  DashboardOutlined,
  FileDoneOutlined,
  FileProtectOutlined,
  PayCircleOutlined,
  PictureOutlined,
  PieChartOutlined,
  ProfileOutlined,
  ShopOutlined,
  TeamOutlined,
  ToolOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { PortalEntry } from '@app/config/portals';
import { withH5Prefix } from '@/utils/h5Path';
import { useMenuAccess } from '@/contexts/MenuAccessContext';

const ICONS: Record<string, ReactNode> = {
  CarOutlined: <CarOutlined />,
  AccountBookOutlined: <AccountBookOutlined />,
  PayCircleOutlined: <PayCircleOutlined />,
  CameraOutlined: <CameraOutlined />,
  AuditOutlined: <AuditOutlined />,
  ProfileOutlined: <ProfileOutlined />,
  FileDoneOutlined: <FileDoneOutlined />,
  UnorderedListOutlined: <UnorderedListOutlined />,
  BarChartOutlined: <BarChartOutlined />,
  PieChartOutlined: <PieChartOutlined />,
  FileProtectOutlined: <FileProtectOutlined />,
  CalendarOutlined: <CalendarOutlined />,
  BookOutlined: <BookOutlined />,
  BankOutlined: <BankOutlined />,
  TeamOutlined: <TeamOutlined />,
  ShopOutlined: <ShopOutlined />,
  UserOutlined: <UserOutlined />,
  DashboardOutlined: <DashboardOutlined />,
  PictureOutlined: <PictureOutlined />,
  ToolOutlined: <ToolOutlined />,
  ClusterOutlined: <ClusterOutlined />,
};

type Props = {
  entries: PortalEntry[];
  emptyText?: string;
};

export default function H5PortalGrid({ entries, emptyText = '暂无可用入口' }: Props) {
  const navigate = useNavigate();
  const { canAccessPath, loading } = useMenuAccess();

  const visible = entries.filter((e) => canAccessPath(e.path));

  if (loading) {
    return <div className="h5-empty">加载中...</div>;
  }

  if (visible.length === 0) {
    return <div className="h5-empty">{emptyText}</div>;
  }

  return (
    <div className="h5-portal-grid">
      {visible.map((item) => (
        <button
          key={item.path}
          type="button"
          className="h5-portal-item"
          onClick={() => navigate(withH5Prefix(item.path), { state: { tabTitle: item.title } })}
        >
          <span className="h5-portal-item__icon" style={{ background: item.color }}>
            {ICONS[item.icon] || <AppFallback />}
          </span>
          <span className="h5-portal-item__title">{item.title}</span>
          {item.desc ? <span className="h5-portal-item__desc">{item.desc}</span> : null}
        </button>
      ))}
    </div>
  );
}

function AppFallback() {
  return <span style={{ fontSize: 18 }}>·</span>;
}
