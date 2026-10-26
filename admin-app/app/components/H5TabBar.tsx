import {
  HomeOutlined,
  AppstoreOutlined,
  ToolOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { H5_TAB_PATHS, type H5TabKey } from '@app/config/portals';
import { withH5Prefix } from '@/utils/h5Path';

const TABS: { key: H5TabKey; label: string; icon: typeof HomeOutlined }[] = [
  { key: 'home', label: '首页', icon: HomeOutlined },
  { key: 'biz', label: '业务', icon: AppstoreOutlined },
  { key: 'prod', label: '生产', icon: ToolOutlined },
  { key: 'mine', label: '我的', icon: UserOutlined },
];

type Props = {
  active: H5TabKey;
};

export default function H5TabBar({ active }: Props) {
  const navigate = useNavigate();

  return (
    <nav className="h5-tabbar" aria-label="底部导航">
      {TABS.map((tab) => {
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
