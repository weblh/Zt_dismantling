import { useEffect, type ReactNode } from 'react';
import { ConfigProvider, Grid } from 'antd';
import { useLocation } from 'react-router-dom';
import { isH5Path } from '@/utils/h5Path';

const { useBreakpoint } = Grid;

/**
 * 移动端统一收紧 Modal / Drawer 默认行为，配合 mobile-overlay.css 覆盖写死宽度。
 * 必须放在 BrowserRouter 内，以便 `/H5` 路由强制移动端样式。
 */
export default function MobileConfigProvider({ children }: { children: ReactNode }) {
  const screens = useBreakpoint();
  const location = useLocation();
  const isH5 = isH5Path(location.pathname);
  const isMobile = isH5 || !screens.md;

  useEffect(() => {
    document.documentElement.classList.toggle('is-mobile', isMobile);
    document.documentElement.classList.toggle('is-h5', isH5);
    return () => {
      document.documentElement.classList.remove('is-mobile');
      document.documentElement.classList.remove('is-h5');
    };
  }, [isMobile, isH5]);

  return (
    <ConfigProvider
      modal={{
        centered: isMobile,
        styles: isMobile
          ? {
              body: {
                maxHeight: 'unset',
              },
            }
          : undefined,
      }}
      drawer={{
        styles: isMobile
          ? {
              body: {
                padding: 12,
              },
            }
          : undefined,
      }}
    >
      {children}
    </ConfigProvider>
  );
}
