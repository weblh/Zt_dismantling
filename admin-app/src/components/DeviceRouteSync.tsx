import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Grid } from 'antd';
import {
  isAdminAppPath,
  isH5Path,
  isH5SyncExcluded,
  stripH5Prefix,
  withH5Prefix,
} from '@/utils/h5Path';

const { useBreakpoint } = Grid;

/**
 * 移动端（&lt; md）访问后台业务路径时自动加 `/H5`；
 * 桌面端访问 `/H5/*` 时自动去掉前缀。排除登录、官网、独立 /mobile 页。
 */
export default function DeviceRouteSync() {
  const screens = useBreakpoint();
  const location = useLocation();
  const navigate = useNavigate();
  const lastNav = useRef<string>('');

  // screens.md 在首屏可能 undefined，等断点就绪再切换，避免误跳
  const breakpointReady = screens.md !== undefined;
  const isMobile = breakpointReady && !screens.md;

  useEffect(() => {
    if (!breakpointReady) return;

    const { pathname, search, hash } = location;
    if (isH5SyncExcluded(pathname)) return;
    if (!isAdminAppPath(pathname) && !isH5Path(pathname)) return;

    let target: string | null = null;
    if (isMobile && !isH5Path(pathname) && isAdminAppPath(pathname)) {
      // PC 工作台在 H5 并入首页
      const logical = pathname === '/workbench' ? '/home' : pathname;
      target = `${withH5Prefix(logical)}${search}${hash}`;
    } else if (!isMobile && isH5Path(pathname)) {
      const logical = stripH5Prefix(pathname);
      // H5 专属 Tab 在桌面端回落到首页
      const desktopPath =
        logical === '/biz' || logical === '/prod' || logical === '/mine' ? '/home' : logical;
      target = `${desktopPath}${search}${hash}`;
    }

    if (!target) return;
    const key = `${isMobile ? 'm' : 'd'}:${target}`;
    if (lastNav.current === key) return;
    lastNav.current = key;
    navigate(target, { replace: true });
  }, [breakpointReady, isMobile, location.pathname, location.search, location.hash, navigate]);

  return null;
}
