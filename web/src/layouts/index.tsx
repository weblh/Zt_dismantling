import { useState } from 'react';
import { Layout, Menu, Input, theme } from 'antd';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  SearchOutlined,
  FolderOpenOutlined,
  BarChartOutlined,
  DatabaseOutlined,
  InboxOutlined,
  FileTextOutlined,
  UserOutlined,
  EnvironmentOutlined,
  PictureOutlined,
  PayCircleOutlined,
  ShoppingFilled,
  HomeOutlined,
  WarningOutlined,
  SettingOutlined,
  AppstoreOutlined,
  ShoppingOutlined,
  ArrowLeftOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import MyApps from '@/pages/my-apps';

const { Header, Sider, Content } = Layout;

const menuItems: MenuProps['items'] = [
  {
    key: 'search',
    label: (
      <Input
        placeholder="输入名称来搜索"
        prefix={<SearchOutlined />}
        style={{ width: '100%' }}
        allowClear
      />
    ),
  },
  {
    type: 'divider',
  },
  {
    key: 'business',
    icon: <FolderOpenOutlined />,
    label: '业务',
    children: [
      { key: '/business/receipt', icon: <ShoppingFilled />, label: '业务收货' },
      { key: '/business/vehicle-photo', icon: <PictureOutlined />, label: '异地车固照片' },
      { key: '/business/settlement', icon: <FileTextOutlined />, label: '业务结账' },
      { key: '/business/payment-application', icon: <PayCircleOutlined />, label: '业务结账付款申请' },
    ],
  },
  {
    key: '/inspection-location',
    icon: <EnvironmentOutlined />,
    label: '巡检地点',
  },
  {
    key: 'production',
    icon: <DatabaseOutlined />,
    label: '生产',
    children: [
      { key: '/kingdee/voucher', icon: <DatabaseOutlined />, label: '过磅同步数据' },
      { key: '/production/weighing-inspection', icon: <UserOutlined />, label: '过磅查验' },
      { key: '/production/inspection-photo', icon: <HomeOutlined />, label: '查验照片' },
      { key: '/production/scrapped-vehicle', icon: <WarningOutlined />, label: '报废车入库' },
      { key: '/production/pick-top-photo', icon: <PictureOutlined />, label: '挑顶照片' },
      { key: '/production/disassembly', icon: <SettingOutlined />, label: '拆解' },
      { key: '/production/comprehensive-disassembly', icon: <AppstoreOutlined />, label: '综合拆解' },
    ],
  },
  {
    key: 'sales',
    icon: <ShoppingOutlined />,
    label: '销售',
    children: [
      { key: '/sales/finished-product-approval', icon: <InboxOutlined />, label: '成品销售审批单' },
      { key: '/sales/finished-product-ledger', icon: <InboxOutlined />, label: '成品销售台账' },
      { key: '/sales/part-approval', icon: <InboxOutlined />, label: '配件销售审批单' },
      { key: '/sales/part-ledger', icon: <InboxOutlined />, label: '配件销售台账' },
      { key: '/sales/finished-product-statistics', icon: <BarChartOutlined />, label: '成品销售统计' },
      { key: '/sales/part-statistics', icon: <BarChartOutlined />, label: '配件销售统计' },
    ],
  },
  {
    key: 'procedures',
    icon: <FileTextOutlined />,
    label: '手续',
    children: [
      { key: 'recycle-certificate', icon: <FileTextOutlined />, label: '回收证明' },
      { key: '/agriculture/recycle-certificate-daily', icon: <InboxOutlined />, label: '山西华成攒碳回收证明台账' },
    ],
  },
];

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [currentApp, setCurrentApp] = useState<string | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  theme.useToken();

  const handleSelectApp = (appId: string) => {
    setCurrentApp(appId);
    navigate('/home');
  };

  const handleBackToApps = () => {
    setCurrentApp(null);
    navigate('/my-apps');
  };

  const appName = currentApp === 'car-disassembly' ? '汽车拆解-收车' : '汽车拆解_收货议价';

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        theme="light"
        width={260}
        style={{
          borderRight: '1px solid #E0F4FF',
          background: '#F0F9FF',
        }}
      >
        {/* Header */}
        <div
          style={{
            height: 50,
            display: 'flex',
            alignItems: 'center',
            padding: '0 16px',
            borderBottom: '1px solid #f0f0f0',
            background: '#fff',
          }}
        >
          {currentApp ? (
            <div
              style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', flex: 1 }}
              onClick={handleBackToApps}
            >
              <ArrowLeftOutlined style={{ fontSize: 16, color: '#666', marginRight: 8 }} />
              <img src="/brand-logo.png" alt="" width={22} height={22} style={{ marginRight: 8, borderRadius: 4 }} />
              <span style={{ fontSize: 14, fontWeight: 500, color: '#333' }}>{appName}</span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
              <img src="/brand-logo.png" alt="" width={22} height={22} style={{ marginRight: 8, borderRadius: 4 }} />
              <span style={{ fontSize: 14, fontWeight: 500, color: '#333' }}>我的应用</span>
            </div>
          )}
        </div>

        {/* Content area */}
        {currentApp ? (
          <Menu
            theme="light"
            mode="inline"
            selectedKeys={[location.pathname]}
            items={menuItems}
            onClick={({ key }) => {
              const navMap: Record<string, string> = {
                'recycle-certificate': '/agriculture/recycle-certificate-ledger',
              };
              const target = navMap[key] || key;
              if (target.startsWith('/')) {
                navigate(target);
              }
            }}
            style={{
              background: '#F0F9FF',
              borderRight: 'none',
            }}
          />
        ) : null}
      </Sider>
      <Layout>
        <Header
          style={{
            padding: '0 24px',
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
        </Header>
        <Content style={{ margin: 0, minHeight: 280, background: '#fafafa', overflow: 'visible' }}>
          {currentApp ? <Outlet /> : <MyApps onSelectApp={handleSelectApp} />}
        </Content>
      </Layout>
    </Layout>
  );
}
