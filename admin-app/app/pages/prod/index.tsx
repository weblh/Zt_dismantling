import H5PortalGrid from '@app/components/H5PortalGrid';
import { PROD_PORTAL_ENTRIES } from '@app/config/portals';

export default function H5ProdPage() {
  return (
    <div className="h5-page">
      <div className="h5-section-title">生产入口</div>
      <H5PortalGrid entries={PROD_PORTAL_ENTRIES} emptyText="暂无生产权限，请联系管理员" />
    </div>
  );
}
