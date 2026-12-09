import {
  HomeOutlined,
  AppstoreOutlined,
  ToolOutlined,
  MessageOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { H5_TAB_PATHS, type H5TabKey } from '@app/config/portals';
import { isBargainApp } from '@/config/apps';
import { withH5Prefix } from '@/utils/h5Path';

const ALL_TABS: { key: H5TabKey; label: string; icon: typeof HomeOutlined }[] = [
  { key: 'home', label: '首页', icon: HomeOutlined },
  { key: 'biz', label: '业务', icon: AppstoreOutlined },
  { key: 'prod', label: '生产', icon: ToolOutlined },
  { key: 'chat', label: '聊天', icon: MessageOutlined },
  { key: 'mine', label: '我的', icon: UserOutlined },
];

type Props = {
  active: H5TabKey;
};

export default function H5TabBar({ active }: Props) {
  const navigate = useNavigate();
  const tabs = isBargainApp() ? ALL_TABS.filter((t) => t.key !== 'chat') : ALL_TABS;

  return (
    <nav className="h5-tabbar" aria-label="底部导航">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            className={`h5-tabbar__item${isActive ? ' is-active' : ''}`}
            onClick={() => {
              if (!isActive) {
                navigate(withH5Prefix(H5_TAB_PATHS[tab.key]));
              }
            }}
          >
            <Icon className="h5-tabbar__icon" />
            <span className="h5-tabbar__label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
