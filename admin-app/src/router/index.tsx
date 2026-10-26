import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { PrivateRoute } from './PrivateRoute';
import Login from '@/pages/login';
import Layout from '@/layouts';
import H5Layout from '@app/layouts/H5Layout';
import MobileForm from '@/pages/mobile/form';
import MobilePhotoUpload from '@/pages/mobile/photo-upload';
import InspectionForm from '@/pages/mobile/inspection-form';
import WebsiteLayout from '@/website/WebsiteLayout';
import SiteHome from '@/website/pages/Home';
import SiteProcess from '@/website/pages/Process';
import SiteProducts from '@/website/pages/Products';
import SiteCompliance from '@/website/pages/Compliance';
import SiteAbout from '@/website/pages/About';
import SiteContact from '@/website/pages/Contact';
import SiteInquiry from '@/website/pages/Inquiry';
import { adminRouteDefs, h5TabRouteDefs, pricingChildDefs } from './adminRoutes';

function renderAdminRoutes(h5: boolean) {
  return adminRouteDefs.map((def) => (
    <Route
      key={`${h5 ? 'h5-' : 'pc-'}${def.path}`}
      path={h5 ? `H5/${def.path}` : def.path}
      element={h5 ? (def.h5Element ?? def.element) : def.element}
    />
  ));
}

function renderH5TabRoutes() {
  return h5TabRouteDefs.map((def) => (
    <Route
      key={`h5-tab-${def.path}`}
      path={`H5/${def.path}`}
      element={def.h5Element ?? def.element}
    />
  ));
}

function renderPricingRoutes(h5: boolean) {
  return (
    <Route path={h5 ? 'H5/pricing' : 'pricing'} element={<Outlet />}>
      <Route
        index
        element={<Navigate to={h5 ? '/H5/pricing/home' : '/pricing/home'} replace />}
      />
      {pricingChildDefs.map((def) => (
        <Route
          key={`${h5 ? 'h5-pricing-' : 'pc-pricing-'}${def.path}`}
          path={def.path}
          element={h5 ? (def.h5Element ?? def.element) : def.element}
        />
      ))}
    </Route>
  );
}

export default function Router() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* 独立路由 - 无需登录即可访问 */}
      <Route path="/mobile/form" element={<MobileForm />} />
      <Route path="/mobile/inspection-form" element={<InspectionForm />} />
      <Route path="/mobile/photo-upload" element={<MobilePhotoUpload />} />
      <Route path="/" element={<WebsiteLayout />}>
        <Route index element={<SiteHome />} />
        <Route path="process" element={<SiteProcess />} />
        <Route path="products" element={<SiteProducts />} />
        <Route path="compliance" element={<SiteCompliance />} />
        <Route path="about" element={<SiteAbout />} />
        <Route path="inquiry" element={<SiteInquiry />} />
        <Route path="contact" element={<SiteContact />} />
      </Route>

      {/* PC 后台 */}
      <Route
        element={
          <PrivateRoute>
            <Layout />
          </PrivateRoute>
        }
      >
        {renderAdminRoutes(false)}
        {renderPricingRoutes(false)}
      </Route>

      {/* H5 App 壳 */}
      <Route
        element={
          <PrivateRoute>
            <H5Layout />
          </PrivateRoute>
        }
      >
        <Route path="H5" element={<Navigate to="/H5/home" replace />} />
        {renderH5TabRoutes()}
        {renderAdminRoutes(true)}
        {renderPricingRoutes(true)}
      </Route>

      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
}
