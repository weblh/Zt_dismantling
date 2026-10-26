import { Grid } from 'antd';
import { useLocation } from 'react-router-dom';
import { isH5Path } from '@/utils/h5Path';

const { useBreakpoint } = Grid;

/** 与 MOBILE.md 约定一致：< md(768px) 视为移动端；`/H5` 路由强制移动端 */
export function useIsMobile() {
  const screens = useBreakpoint();
  const location = useLocation();
  if (isH5Path(location.pathname)) return true;
  return !screens.md;
}
