import { Avatar, Button, List } from 'antd';
import {
  LogoutOutlined,
  UserOutlined,
  IdcardOutlined,
  TeamOutlined,
  DingdingOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import IcpBeianLink from '@/components/IcpBeianLink';
import { getStoredUser } from '@/config/apps';
import { clearAuth } from '@/utils/authStorage';

const ROLE_LABEL: Record<string, string> = {
  SUPER_ADMIN: '超级管理员',
  ADMIN: '管理员',
  USER: '普通用户',
};

export default function H5MinePage() {
  const navigate = useNavigate();
  const user = getStoredUser();
  const displayName = user.nickname || user.username || '用户';
  const roleLabel = ROLE_LABEL[user.role || ''] || user.role || '—';

  const rows = [
    {
      icon: <IdcardOutlined />,
      label: '账号',
      value: user.username || '—',
    },
    {
      icon: <SafetyCertificateOutlined />,
      label: '角色',
      value: roleLabel,
    },
    {
      icon: <TeamOutlined />,
      label: '部门',
      value: user.department || user.deptIds || '—',
    },
    {
      icon: <DingdingOutlined />,
      label: '钉钉 UserId',
      value: user.dingtalkUserId || '未绑定',
    },
  ];

  const handleLogout = () => {
    clearAuth();
    navigate('/login', { replace: true });
  };

  return (
    <div className="h5-page h5-mine">
      <div className="h5-mine__profile">
        <Avatar
          size={64}
          src={user.avatar || undefined}
          icon={<UserOutlined />}
          style={{ backgroundColor: 'var(--h5-color-primary)' }}
        />
        <div className="h5-mine__name">{displayName}</div>
        <div className="h5-mine__sub">{roleLabel}</div>
      </div>

      <div className="h5-mine__card">
        <List
          dataSource={rows}
          split
          renderItem={(item) => (
            <List.Item style={{ padding: '14px 4px' }}>
              <div className="h5-mine__row">
                <span className="h5-mine__row-label">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                <span className="h5-mine__row-value">{item.value}</span>
              </div>
            </List.Item>
          )}
        />
      </div>

      <Button
        danger
        block
        size="large"
        icon={<LogoutOutlined />}
        onClick={handleLogout}
        style={{ marginTop: 20, minHeight: 44 }}
      >
        退出登录
      </Button>

      <div className="h5-mine__icp">
        <IcpBeianLink />
      </div>
    </div>
  );
}
