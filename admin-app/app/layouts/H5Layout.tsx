import { useMemo } from 'react';
import { Button } from 'antd';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { LeftOutlined } from '@ant-design/icons';
import { listMyMenus, type MenuNode } from '@/api/menus';
import { buildMenuPathTitleMap } from '@/utils/menuTree';
import { MenuGuard } from '@/router/MenuGuard';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { stripH5Prefix, withH5Prefix } from '@/utils/h5Path';
import { isH5TabRoot, resolveActiveTab } from '@app/config/portals';
import H5TabBar from '@app/components/H5TabBar';
import H5HomeSwitch from '@app/components/H5HomeSwitch';
import { useEffect, useState } from 'react';
import { getStoredUser } from '@/config/apps';

const TAB_TITLES: Record<string, string> = {
  '/home': '首页',
  '/biz': '业务',
  '/prod': '生产',
  '/mine': '我的',
};

export default function H5Layout() {
  const [menuTree, setMenuTree] = useState<MenuNode[]>([]);
  const navigate = useNavigate();
  const location = useLocation();
  const { refresh: refreshAccess } = useMenuAccess();
  const user = getStoredUser();

  const logicalPath = stripH5Prefix(location.pathname);
  /** `/biz/xxx/form` `/biz/xxx/detail` 用父列表菜单标题作兜底 */
  const titleLookupPath = logicalPath.replace(/\/(form|detail)$/, '');
  const showTabBar = isH5TabRoot(logicalPath);
  const activeTab = resolveActiveTab(logicalPath);
  const showHomeSwitch = logicalPath === '/home';

  useEffect(() => {
    let cancelled = false;
    listMyMenus()
      .then((res) => {
        if (!cancelled) setMenuTree(res.data || []);
      })
      .catch(() => {
        if (!cancelled) setMenuTree([]);
      });
    refreshAccess();
    return () => {
      cancelled = true;
    };
  }, [user.role, user.id, refreshAccess]);

  const pathTitleMap = useMemo(() => {
    const map = buildMenuPathTitleMap(menuTree);
    map['/home'] = map['/home'] || '首页';
    map['/workbench'] = map['/workbench'] || '工作台';
    map['/workbench/flow'] = map['/workbench/flow'] || '流程中心';
    map['/biz'] = '业务';
    map['/prod'] = '生产';
    map['/mine'] = '我的';
    map['/finance/salary-details'] = map['/finance/salary-details'] || '工资明细';
    map['/mine/salary-payslip'] = '我的工资条';
    return map;
  }, [menuTree]);

  const stateTitle =
    location.state && typeof location.state === 'object' && 'tabTitle' in location.state
      ? String((location.state as { tabTitle?: string }).tabTitle || '')
      : '';
  const pageTitle =
    TAB_TITLES[logicalPath] ||
    stateTitle ||
    pathTitleMap[logicalPath] ||
    pathTitleMap[titleLookupPath] ||
    '华成攒碳';

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    const tab = resolveActiveTab(logicalPath);
    if (tab === 'biz') navigate(withH5Prefix('/biz'));
    else if (tab === 'prod') navigate(withH5Prefix('/prod'));
    else navigate(withH5Prefix('/home'));
  };

  return (
    <div className={`h5-shell${showTabBar ? ' h5-shell--tabs' : ''}`}>
      <header className="h5-header">
        <div className="h5-header-inner">
          <div className="h5-header-side">
            {!showTabBar ? (
              <Button
                type="text"
                icon={<LeftOutlined style={{ fontSize: 18 }} />}
                onClick={handleBack}
                aria-label="返回"
                style={{ width: 40, height: 40, padding: 0 }}
              />
            ) : null}
          </div>
          <div className="h5-header-title">{pageTitle}</div>
          <div className="h5-header-side h5-header-side--right" />
        </div>
      </header>

      {showHomeSwitch ? <H5HomeSwitch /> : null}

      <main className="h5-content">
        <MenuGuard>
          <Outlet />
        </MenuGuard>
      </main>

      {showTabBar && activeTab ? <H5TabBar active={activeTab} /> : null}
    </div>
  );
}
