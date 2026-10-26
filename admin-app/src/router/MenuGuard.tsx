import { Navigate, useLocation } from 'react-router-dom';
import { Spin } from 'antd';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { isH5Path, stripH5Prefix, withH5Prefix } from '@/utils/h5Path';

/** 拦截「已登记菜单但当前角色无权限」的直链访问 */
export function MenuGuard({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { loading, canAccessPath } = useMenuAccess();
  const logicalPath = stripH5Prefix(location.pathname);

  if (loading) {
    return (
      <div style={{ minHeight: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin description="校验权限..." />
      </div>
    );
  }

  if (!canAccessPath(logicalPath)) {
    const forbidden = isH5Path(location.pathname) ? withH5Prefix('/403') : '/403';
    return <Navigate to={forbidden} replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
