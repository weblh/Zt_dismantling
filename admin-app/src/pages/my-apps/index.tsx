import { Card } from 'antd';
import { AppstoreOutlined } from '@ant-design/icons';
import { useIsMobile } from '@/hooks/useIsMobile';

const apps = [
  {
    id: 'car-disassembly',
    name: '汽车拆解-收车',
    color: '#1f7a4c',
  },
  {
    id: 'car-pricing',
    name: '汽车拆解-议价',
    color: '#145c38',
  },
];

export default function MyApps({ onSelectApp }: { onSelectApp: (appId: string) => void }) {
  const isMobile = useIsMobile();
  return (
    <div style={{ padding: isMobile ? 12 : 24, background: '#f5f5f5', minHeight: 'calc(100vh - 50px)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: isMobile ? 16 : 24 }}>
        <h2 style={{ margin: 0, fontSize: isMobile ? 18 : 20, fontWeight: 500 }}>我的应用</h2>
        <AppstoreOutlined style={{ fontSize: 20, color: '#666', cursor: 'pointer' }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(auto-fill, minmax(160px, 1fr))', gap: isMobile ? 12 : 24 }}>
        {apps.map((app) => (
          <Card
            key={app.id}
            hoverable
            onClick={() => onSelectApp(app.id)}
            style={{ cursor: 'pointer', borderRadius: 8, textAlign: 'center', transition: 'all 0.3s' }}
            styles={{ body: { padding: isMobile ? 16 : 24 } }}
          >
            <div style={{
              width: isMobile ? 64 : 80,
              height: isMobile ? 64 : 80,
              borderRadius: 16,
              background: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
              boxShadow: `0 4px 12px ${app.color}33`,
              border: `1px solid ${app.color}33`,
              overflow: 'hidden',
            }}>
              <img
                src="/brand-logo.png"
                alt={app.name}
                width={isMobile ? 44 : 56}
                height={isMobile ? 44 : 56}
                style={{ objectFit: 'contain' }}
              />
            </div>
            <div style={{ fontSize: isMobile ? 13 : 14, color: '#333', fontWeight: 500 }}>{app.name}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}
