import H5PortalGrid from '@app/components/H5PortalGrid';
import { BIZ_PORTAL_ENTRIES } from '@app/config/portals';

export default function H5BizPage() {
  return (
    <div className="h5-page">
      <div className="h5-section-title">业务入口</div>
      <H5PortalGrid entries={BIZ_PORTAL_ENTRIES} emptyText="暂无业务权限，请联系管理员" />
    </div>
  );
}
