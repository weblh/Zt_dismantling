import { BrowserRouter } from 'react-router-dom';
import Router from './router';
import { MenuAccessProvider } from '@/contexts/MenuAccessContext';
import DeviceRouteSync from '@/components/DeviceRouteSync';
import MobileConfigProvider from '@/components/MobileConfigProvider';

const basename = (() => {
  const base = import.meta.env.BASE_URL || '/';
  if (base === '/') return undefined;
  return base.replace(/\/$/, '');
})();

export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <MobileConfigProvider>
        <MenuAccessProvider>
          <DeviceRouteSync />
          <Router />
        </MenuAccessProvider>
      </MobileConfigProvider>
    </BrowserRouter>
  );
}
