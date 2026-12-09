import { Routes, Route, Navigate } from 'react-router-dom';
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
import SiteNews from '@/website/pages/News';
import { isBargainApp } from '@/config/apps';
import { adminRouteDefs, h5TabRouteDefs } from './adminRoutes';
import PricingPathGuard from './PricingPathGuard';

function renderAdminRoutes(h5: boolean) {
  const defs = isBargainApp()
    ? adminRouteDefs.filter((def) => !def.path.startsWith('customer-service'))
    : adminRouteDefs;
  return defs.map((def) => (
    <Route
      key={`${h5 ? 'h5-' : 'pc-'}${def.path}`}
      path={h5 ? `H5/${def.path}` : def.path}
      element={h5 ? (def.h5Element ?? def.element) : def.element}
    />
  ));
}

function renderH5TabRoutes() {
  const defs = isBargainApp()
    ? h5TabRouteDefs.filter((def) => !def.path.startsWith('chat'))
    : h5TabRouteDefs;
  return defs.map((def) => (
    <Route
      key={`h5-tab-${def.path}`}
      path={`H5/${def.path}`}
      element={def.h5Element ?? def.element}
    />
  ));
}

/**
 * 旧「收车站内 /pricing 镜像」已废弃：
 * - 收车：外跳议价站，避免业务写进 dismantling_platform
 * - 议价：/pricing/xxx → /xxx，与收车生产模块路径对齐
 */
function renderPricingRoutes(h5: boolean) {
  if (h5) {
    return (
      <>
        <Route path="H5/pricing" element={<PricingPathGuard />} />
        <Route path="H5/pricing/*" element={<PricingPathGuard />} />
      </>
    );
  }
  return (
    <>
      <Route path="pricing" element={<PricingPathGuard />} />
      <Route path="pricing/*" element={<PricingPathGuard />} />
    </>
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
        <Route path="news" element={<SiteNews />} />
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
