import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import {
  buildPricingSiteUrl,
  isBargainApp,
  openAppInNewWindow,
  toAbsoluteAppUrl,
} from '@/config/apps';
import { isH5Path, stripH5Prefix } from '@/utils/h5Path';

/**
 * 历史 `/pricing/*`、`/H5/pricing/*` 路径守卫。
 *
 * - 收车构建：外跳独立议价站（/bargain-web），禁止在收车 API/库上跑议价 UI
 * - 议价构建：去掉 `/pricing` 前缀，落到与收车生产模块一致的根路径
 */
export default function PricingPathGuard() {
  const location = useLocation();
  const h5 = isH5Path(location.pathname);
  const logical = stripH5Prefix(location.pathname);
  // /pricing 或 /pricing/xxx → /xxx
  const rest =
    logical === '/pricing'
      ? '/home'
      : logical.startsWith('/pricing/')
        ? logical.slice('/pricing'.length) || '/home'
        : logical;

  useEffect(() => {
    if (isBargainApp()) return;
    const target = buildPricingSiteUrl(rest, {
      h5,
      search: location.search,
      hash: location.hash,
    });
    openAppInNewWindow(toAbsoluteAppUrl(target));
  }, [h5, rest, location.search, location.hash]);

  if (isBargainApp()) {
    const dest = h5 ? `/H5${rest === '/' ? '/home' : rest}` : rest;
    return <Navigate to={`${dest}${location.search}${location.hash}`} replace />;
  }

  return (
    <div style={{ padding: 24, textAlign: 'center', color: '#666' }}>
      正在跳转议价系统…
    </div>
  );
}
