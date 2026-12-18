import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import Home from '@/pages/home';
import Workbench from '@/pages/workbench/index';
import WorkbenchFlow from '@/pages/workbench/flow/index';
import DingtalkFormConfig from '@/pages/dingtalk/form-config';
import DingtalkOaFormData from '@/pages/dingtalk/oa-form-data';
import DingtalkData from '@/pages/dingtalk';
import KingdeeVoucher from '@/pages/kingdee/voucher';
import KingdeeSupplier from '@/pages/kingdee/supplier';
import KingdeeAccount from '@/pages/kingdee/account';
import BankStatement from '@/pages/kingdee/bank-statement';
import RetailTransfer from '@/pages/kingdee/retail-transfer';
import SalaryDetails from '@/pages/finance/salary-details';
import SalaryPayslipPage from '@/pages/mine/salary-payslip';
import PaymentApplication from '@/pages/business/payment-application';
import FlatbedSettlementPage from '@/pages/business/flatbed-settlement';
import FlatbedPaymentApplicationPage from '@/pages/business/flatbed-payment-application';
import ReceiptPage from '@/pages/business/receipt';
import VehiclePhotoPage from '@/pages/business/vehicle-photo';
import SettlementPage from '@/pages/business/settlement';
import VehicleReceiptSummaryPage from '@/pages/business/vehicle-receipt-summary';
import WeighingInspection from '@/pages/production/weighing-inspection';
import InspectionPhoto from '@/pages/production/inspection-photo';
import ScrappedVehicle from '@/pages/production/scrapped-vehicle';
import PickTopPhoto from '@/pages/production/pick-top-photo';
import Disassembly from '@/pages/production/disassembly';
import ComprehensiveDisassembly from '@/pages/production/comprehensive-disassembly';
import FinishedProductApproval from '@/pages/sales/finished-product-approval';
import FinishedProductLedger from '@/pages/sales/finished-product-ledger';
import PartApproval from '@/pages/sales/part-approval';
import PartLedger from '@/pages/sales/part-ledger';
import FinishedProductStatistics from '@/pages/sales/finished-product-statistics';
import PartStatistics from '@/pages/sales/part-statistics';
import RecycleCertificateLedger from '@/pages/agriculture/recycle-certificate-ledger';
import RecycleCertificateDaily from '@/pages/agriculture/recycle-certificate-daily';
import Salesman from '@/pages/basic/salesman';
import Supplier from '@/pages/basic/supplier';
import VehicleModel from '@/pages/basic/vehicle-model';
import ProductName from '@/pages/basic/product-name';
import PayeeInfo from '@/pages/basic/payee-info';
import Staff from '@/pages/basic/staff';
import SystemUsers from '@/pages/system/users';
import SystemOrg from '@/pages/system/org';
import SystemRoles from '@/pages/system/roles';
import SystemMenus from '@/pages/system/menus';
import SystemGongchengPermissions from '@/pages/system/gongcheng-permissions';
import SystemDicts from '@/pages/system/dicts';
import SystemRecycleBin from '@/pages/system/recycle-bin';
import ForbiddenPage from '@/pages/system/forbidden';
import InquiryListPage from '@/pages/inquiry';
import CustomerServiceWorkspacePage from '@/pages/customer-service/workspace';
import BackyardScalePage from '@/pages/weighing-system/backyard-scale';
import WarehouseScalePage from '@/pages/weighing-system/warehouse-scale';
import { getStoredUser } from '@/config/apps';
import H5SettlementPage from '@app/pages/business/settlement';
import H5PaymentApplicationPage from '@app/pages/business/payment-application';
import H5FinishedProductApprovalPage from '@app/pages/sales/finished-product-approval';
import H5FinishedProductLedgerPage from '@app/pages/sales/finished-product-ledger';
import H5PartApprovalPage from '@app/pages/sales/part-approval';
import H5PartLedgerPage from '@app/pages/sales/part-ledger';
import H5WeighingInspectionPage from '@app/pages/production/weighing-inspection';
import H5InspectionPhotoPage from '@app/pages/production/inspection-photo';
import H5ScrappedVehiclePage from '@app/pages/production/scrapped-vehicle';
import H5PickTopPhotoPage from '@app/pages/production/pick-top-photo';
import H5DisassemblyPage from '@app/pages/production/disassembly';
import H5ComprehensiveDisassemblyPage from '@app/pages/production/comprehensive-disassembly';
import H5SalaryPayslipPage from '@app/pages/mine/salary-payslip';
import H5PcOnlyTip from '@app/pages/_PcOnlyTip';
import H5HomePage from '@app/pages/home';
import H5BizPage from '@app/pages/biz';
import H5ProdPage from '@app/pages/prod';
import H5MinePage from '@app/pages/mine';
import H5ChatPage from '@app/pages/chat';
import H5ChatSessionPage from '@app/pages/chat/session';
import H5SettlementFormPage from '@app/pages/business/settlement-form';
import H5PaymentApplicationDetailPage from '@app/pages/business/payment-application-detail';
import H5PaymentApplicationFormPage from '@app/pages/business/payment-application-form';
import H5PayeeInfoPage from '@app/pages/basic/payee-info';
import H5PayeeInfoFormPage from '@app/pages/basic/payee-info-form';
import H5FinishedProductLedgerFormPage from '@app/pages/sales/finished-product-ledger-form';
import H5PartLedgerFormPage from '@app/pages/sales/part-ledger-form';
import H5FinishedProductApprovalDetailPage from '@app/pages/sales/finished-product-approval-detail';
import H5PartApprovalDetailPage from '@app/pages/sales/part-approval-detail';
import H5WeighingInspectionFormPage from '@app/pages/production/weighing-inspection-form';
import H5DisassemblyFormPage from '@app/pages/production/disassembly-form';
import H5ComprehensiveDisassemblyFormPage from '@app/pages/production/comprehensive-disassembly-form';
import H5ScrappedVehicleFormPage from '@app/pages/production/scrapped-vehicle-form';
import H5InspectionPhotoFormPage from '@app/pages/production/inspection-photo-form';
import H5PickTopPhotoFormPage from '@app/pages/production/pick-top-photo-form';

/** 业务 Tab 已下线的 H5 能力：保留 PC，移动端提示回电脑端 */
const h5BizRemoved = (title: string) => (
  <H5PcOnlyTip title={title} desc="该功能已从移动端下线，请使用电脑端操作。" />
);

function SuperAdminRoute({ children }: { children: ReactNode }) {
  const user = getStoredUser();
  if (user.role !== 'SUPER_ADMIN') {
    // DeviceRouteSync 会在移动端把 /home 纠正为 /H5/home
    return <Navigate to="/home" replace />;
  }
  return <>{children}</>;
}

export type AdminRouteDef = {
  /** 相对私有布局的 path，如 `home`、`business/receipt` */
  path: string;
  element: ReactNode;
  /** H5 覆盖页；不填则复用 PC element */
  h5Element?: ReactNode;
};

/** 后台业务路由（PC / H5 共用定义） */
/** H5 底部 Tab 专用页（仅挂在 /H5 下） */
export const h5TabRouteDefs: AdminRouteDef[] = [
  { path: 'biz', element: <H5BizPage />, h5Element: <H5BizPage /> },
  { path: 'prod', element: <H5ProdPage />, h5Element: <H5ProdPage /> },
  { path: 'chat', element: <H5ChatPage />, h5Element: <H5ChatPage /> },
  { path: 'chat/session/:id', element: <H5ChatSessionPage />, h5Element: <H5ChatSessionPage /> },
  { path: 'mine', element: <H5MinePage />, h5Element: <H5MinePage /> },
];

export const adminRouteDefs: AdminRouteDef[] = [
  { path: '403', element: <ForbiddenPage />, h5Element: <ForbiddenPage /> },
  { path: 'home', element: <Home />, h5Element: <H5HomePage /> },
  { path: 'home/receipt', element: <Home />, h5Element: <H5HomePage /> },
  {
    path: 'workbench',
    element: <Workbench />,
    h5Element: <Navigate to="/H5/home" replace />,
  },
  { path: 'workbench/flow', element: <WorkbenchFlow />, h5Element: <WorkbenchFlow /> },
  {
    path: 'dingtalk/form-config',
    element: <DingtalkFormConfig />,
    h5Element: <H5PcOnlyTip title="钉钉表单配置" desc="配置项较多，请使用电脑端。" />,
  },
  {
    path: 'dingtalk/oa-form-data',
    element: <DingtalkOaFormData />,
    h5Element: <H5PcOnlyTip title="钉钉 OA 数据" desc="宽表数据请使用电脑端查看。" />,
  },
  {
    path: 'dingtalk',
    element: <DingtalkData />,
    h5Element: <H5PcOnlyTip title="钉钉数据" desc="请使用电脑端查看与同步。" />,
  },
  { path: 'kingdee/bank-statement', element: <BankStatement />, h5Element: h5BizRemoved('银行流水') },
  {
    path: 'kingdee/retail-transfer',
    element: <RetailTransfer />,
    h5Element: h5BizRemoved('台账转字号'),
  },
  {
    path: 'finance/salary-details',
    element: <SalaryDetails />,
    h5Element: h5BizRemoved('工资明细'),
  },
  {
    path: 'mine/salary-payslip',
    element: <SalaryPayslipPage />,
    h5Element: <H5SalaryPayslipPage />,
  },
  {
    path: 'business/expense-reimbursement',
    element: <Navigate to="/kingdee/bank-statement" replace />,
    h5Element: <Navigate to="/H5/biz" replace />,
  },
  {
    path: 'business/fund-usage-application',
    element: <Navigate to="/kingdee/bank-statement" replace />,
    h5Element: <Navigate to="/H5/biz" replace />,
  },
  {
    path: 'business/flatbed-settlement',
    element: <FlatbedSettlementPage />,
    h5Element: <FlatbedSettlementPage />,
  },
  {
    path: 'business/flatbed-payment-application',
    element: <FlatbedPaymentApplicationPage />,
    h5Element: <FlatbedPaymentApplicationPage />,
  },
  {
    path: 'business/payment-application',
    element: <PaymentApplication />,
    h5Element: <H5PaymentApplicationPage />,
  },
  { path: 'business/receipt', element: <ReceiptPage />, h5Element: h5BizRemoved('收车单') },
  { path: 'business/vehicle-photo', element: <VehiclePhotoPage />, h5Element: h5BizRemoved('车辆照片') },
  { path: 'business/settlement', element: <SettlementPage />, h5Element: <H5SettlementPage /> },
  {
    path: 'business/vehicle-receipt-summary',
    element: <VehicleReceiptSummaryPage />,
    h5Element: <VehicleReceiptSummaryPage />,
  },
  { path: 'kingdee/voucher', element: <KingdeeVoucher />, h5Element: h5BizRemoved('金蝶凭证') },
  { path: 'kingdee/supplier', element: <KingdeeSupplier />, h5Element: h5BizRemoved('金蝶供应商') },
  { path: 'kingdee/account', element: <KingdeeAccount />, h5Element: h5BizRemoved('金蝶账套') },
  {
    path: 'production/weighing-inspection',
    element: <WeighingInspection />,
    h5Element: <H5WeighingInspectionPage />,
  },
  {
    path: 'production/inspection-photo',
    element: <InspectionPhoto />,
    h5Element: <H5InspectionPhotoPage />,
  },
  {
    path: 'production/scrapped-vehicle',
    element: <ScrappedVehicle />,
    h5Element: <H5ScrappedVehiclePage />,
  },
  {
    path: 'production/pick-top-photo',
    element: <PickTopPhoto />,
    h5Element: <H5PickTopPhotoPage />,
  },
  {
    path: 'production/disassembly',
    element: <Disassembly />,
    h5Element: <H5DisassemblyPage />,
  },
  {
    path: 'production/comprehensive-disassembly',
    element: <ComprehensiveDisassembly />,
    h5Element: <H5ComprehensiveDisassemblyPage />,
  },
  {
    path: 'sales/finished-product-approval',
    element: <FinishedProductApproval />,
    h5Element: <H5FinishedProductApprovalPage />,
  },
  {
    path: 'sales/finished-product-ledger',
    element: <FinishedProductLedger />,
    h5Element: <H5FinishedProductLedgerPage />,
  },
  {
    path: 'sales/part-approval',
    element: <PartApproval />,
    h5Element: <H5PartApprovalPage />,
  },
  { path: 'sales/part-ledger', element: <PartLedger />, h5Element: <H5PartLedgerPage /> },
  {
    path: 'sales/finished-product-statistics',
    element: <FinishedProductStatistics />,
    h5Element: h5BizRemoved('成品统计'),
  },
  {
    path: 'sales/part-statistics',
    element: <PartStatistics />,
    h5Element: h5BizRemoved('配件统计'),
  },
  {
    path: 'agriculture/recycle-certificate-ledger',
    element: <RecycleCertificateLedger />,
    h5Element: h5BizRemoved('回收证明台账'),
  },
  {
    path: 'agriculture/recycle-certificate-daily',
    element: <RecycleCertificateDaily />,
    h5Element: h5BizRemoved('回收证明日报'),
  },
  { path: 'basic/salesman', element: <Salesman />, h5Element: h5BizRemoved('业务员') },
  { path: 'basic/supplier', element: <Supplier />, h5Element: h5BizRemoved('供应商') },
  { path: 'basic/vehicle-model', element: <VehicleModel />, h5Element: h5BizRemoved('车辆型号') },
  { path: 'basic/product-name', element: <ProductName />, h5Element: h5BizRemoved('产品名称') },
  { path: 'basic/payee-info', element: <PayeeInfo />, h5Element: <H5PayeeInfoPage /> },
  { path: 'basic/staff', element: <Staff />, h5Element: h5BizRemoved('生产人员') },
  {
    path: 'system/users',
    element: (
      <SuperAdminRoute>
        <SystemUsers />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="用户权限" />
      </SuperAdminRoute>
    ),
  },
  {
    path: 'system/org',
    element: (
      <SuperAdminRoute>
        <SystemOrg />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="组织管理" />
      </SuperAdminRoute>
    ),
  },
  {
    path: 'system/roles',
    element: (
      <SuperAdminRoute>
        <SystemRoles />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="角色管理" />
      </SuperAdminRoute>
    ),
  },
  {
    path: 'system/menus',
    element: (
      <SuperAdminRoute>
        <SystemMenus />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="菜单管理" />
      </SuperAdminRoute>
    ),
  },
  {
    path: 'system/gongcheng-permissions',
    element: (
      <SuperAdminRoute>
        <SystemGongchengPermissions />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="共成权限配置" />
      </SuperAdminRoute>
    ),
  },
  {
    path: 'system/dicts',
    element: (
      <SuperAdminRoute>
        <SystemDicts />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="字典管理" />
      </SuperAdminRoute>
    ),
  },
  {
    path: 'system/recycle-bin',
    element: (
      <SuperAdminRoute>
        <SystemRecycleBin />
      </SuperAdminRoute>
    ),
    h5Element: (
      <SuperAdminRoute>
        <H5PcOnlyTip title="回收站" />
      </SuperAdminRoute>
    ),
  },

  { path: 'business/receipt/form', element: <Navigate to="/business/receipt" replace />, h5Element: h5BizRemoved('收车单') },
  { path: 'business/settlement/form', element: <Navigate to="/business/settlement" replace />, h5Element: <H5SettlementFormPage /> },
  { path: 'business/vehicle-photo/form', element: <Navigate to="/business/vehicle-photo" replace />, h5Element: h5BizRemoved('车辆照片') },
  { path: 'business/payment-application/form', element: <Navigate to="/business/payment-application" replace />, h5Element: <H5PaymentApplicationFormPage /> },
  { path: 'business/payment-application/detail', element: <Navigate to="/business/payment-application" replace />, h5Element: <H5PaymentApplicationDetailPage /> },
  { path: 'sales/finished-product-ledger/form', element: <Navigate to="/sales/finished-product-ledger" replace />, h5Element: <H5FinishedProductLedgerFormPage /> },
  { path: 'sales/part-ledger/form', element: <Navigate to="/sales/part-ledger" replace />, h5Element: <H5PartLedgerFormPage /> },
  { path: 'sales/finished-product-approval/detail', element: <Navigate to="/sales/finished-product-approval" replace />, h5Element: <H5FinishedProductApprovalDetailPage /> },
  { path: 'sales/part-approval/detail', element: <Navigate to="/sales/part-approval" replace />, h5Element: <H5PartApprovalDetailPage /> },
  { path: 'production/weighing-inspection/form', element: <Navigate to="/production/weighing-inspection" replace />, h5Element: <H5WeighingInspectionFormPage /> },
  { path: 'production/disassembly/form', element: <Navigate to="/production/disassembly" replace />, h5Element: <H5DisassemblyFormPage /> },
  { path: 'production/comprehensive-disassembly/form', element: <Navigate to="/production/comprehensive-disassembly" replace />, h5Element: <H5ComprehensiveDisassemblyFormPage /> },
  { path: 'production/scrapped-vehicle/form', element: <Navigate to="/production/scrapped-vehicle" replace />, h5Element: <H5ScrappedVehicleFormPage /> },
  { path: 'production/inspection-photo/form', element: <Navigate to="/production/inspection-photo" replace />, h5Element: <H5InspectionPhotoFormPage /> },
  { path: 'production/pick-top-photo/form', element: <Navigate to="/production/pick-top-photo" replace />, h5Element: <H5PickTopPhotoFormPage /> },
  { path: 'basic/salesman/form', element: <Navigate to="/basic/salesman" replace />, h5Element: h5BizRemoved('业务员') },
  { path: 'basic/supplier/form', element: <Navigate to="/basic/supplier" replace />, h5Element: h5BizRemoved('供应商') },
  { path: 'basic/vehicle-model/form', element: <Navigate to="/basic/vehicle-model" replace />, h5Element: h5BizRemoved('车辆型号') },
  { path: 'basic/product-name/form', element: <Navigate to="/basic/product-name" replace />, h5Element: h5BizRemoved('产品名称') },
  { path: 'basic/payee-info/form', element: <Navigate to="/basic/payee-info" replace />, h5Element: <H5PayeeInfoFormPage /> },
  { path: 'basic/staff/form', element: <Navigate to="/basic/staff" replace />, h5Element: h5BizRemoved('生产人员') },
  { path: 'agriculture/recycle-certificate-daily/form', element: <Navigate to="/agriculture/recycle-certificate-daily" replace />, h5Element: h5BizRemoved('回收证明日报') },
  { path: 'agriculture/recycle-certificate-ledger/form', element: <Navigate to="/agriculture/recycle-certificate-ledger" replace />, h5Element: h5BizRemoved('回收证明台账') },
  { path: 'inquiry/list', element: <InquiryListPage />, h5Element: h5BizRemoved('网站询价') },
  {
    path: 'weighing-system/backyard-scale',
    element: <BackyardScalePage />,
    h5Element: h5BizRemoved('后院小磅管理'),
  },
  {
    path: 'weighing-system/warehouse-scale',
    element: <WarehouseScalePage />,
    h5Element: h5BizRemoved('仓库大磅管理'),
  },
  {
    path: 'customer-service/workspace',
    element: <CustomerServiceWorkspacePage />,
    h5Element: <Navigate to="/H5/chat" replace />,
  },
  {
    path: 'system/website-inquiry',
    element: <Navigate to="/inquiry/list" replace />,
    h5Element: <Navigate to="/H5/biz" replace />,
  },
];

/**
 * @deprecated 历史「收车站内 /pricing 镜像」路由表，已不再挂载。
 * 现由 `PricingPathGuard` 处理：收车外跳议价站；议价站内去掉 `/pricing` 前缀。
 * 保留列表仅作议价应具备的业务模块对照（与 adminRouteDefs 生产/业务子集一致）。
 */
export const pricingChildDefs: AdminRouteDef[] = [
  { path: 'home', element: <Home />, h5Element: <H5HomePage /> },
  { path: 'basic/salesman', element: <Salesman />, h5Element: h5BizRemoved('业务员') },
  { path: 'basic/supplier', element: <Supplier />, h5Element: h5BizRemoved('供应商') },
  { path: 'basic/vehicle-model', element: <VehicleModel />, h5Element: h5BizRemoved('车辆型号') },
  { path: 'basic/product-name', element: <ProductName />, h5Element: h5BizRemoved('产品名称') },
  { path: 'basic/payee-info', element: <PayeeInfo />, h5Element: <H5PayeeInfoPage /> },
  { path: 'basic/staff', element: <Staff />, h5Element: h5BizRemoved('生产人员') },
  { path: 'business/receipt', element: <ReceiptPage />, h5Element: h5BizRemoved('收车单') },
  { path: 'business/vehicle-photo', element: <VehiclePhotoPage />, h5Element: h5BizRemoved('车辆照片') },
  {
    path: 'business/flatbed-settlement',
    element: <FlatbedSettlementPage />,
    h5Element: <FlatbedSettlementPage />,
  },
  { path: 'business/settlement', element: <SettlementPage />, h5Element: <H5SettlementPage /> },
  {
    path: 'business/vehicle-receipt-summary',
    element: <VehicleReceiptSummaryPage />,
    h5Element: <VehicleReceiptSummaryPage />,
  },
  {
    path: 'business/flatbed-payment-application',
    element: <FlatbedPaymentApplicationPage />,
    h5Element: <FlatbedPaymentApplicationPage />,
  },
  {
    path: 'business/payment-application',
    element: <PaymentApplication />,
    h5Element: <H5PaymentApplicationPage />,
  },
  { path: 'kingdee/voucher', element: <KingdeeVoucher />, h5Element: h5BizRemoved('金蝶凭证') },
  {
    path: 'production/weighing-inspection',
    element: <WeighingInspection />,
    h5Element: <H5WeighingInspectionPage />,
  },
  {
    path: 'production/inspection-photo',
    element: <InspectionPhoto />,
    h5Element: <H5InspectionPhotoPage />,
  },
  {
    path: 'production/scrapped-vehicle',
    element: <ScrappedVehicle />,
    h5Element: <H5ScrappedVehiclePage />,
  },
  {
    path: 'production/pick-top-photo',
    element: <PickTopPhoto />,
    h5Element: <H5PickTopPhotoPage />,
  },
  {
    path: 'production/disassembly',
    element: <Disassembly />,
    h5Element: <H5DisassemblyPage />,
  },
  {
    path: 'production/comprehensive-disassembly',
    element: <ComprehensiveDisassembly />,
    h5Element: <H5ComprehensiveDisassemblyPage />,
  },
  {
    path: 'sales/finished-product-approval',
    element: <FinishedProductApproval />,
    h5Element: <H5FinishedProductApprovalPage />,
  },
  {
    path: 'sales/finished-product-ledger',
    element: <FinishedProductLedger />,
    h5Element: <H5FinishedProductLedgerPage />,
  },
  {
    path: 'sales/part-approval',
    element: <PartApproval />,
    h5Element: <H5PartApprovalPage />,
  },
  { path: 'sales/part-ledger', element: <PartLedger />, h5Element: <H5PartLedgerPage /> },
  {
    path: 'sales/finished-product-statistics',
    element: <FinishedProductStatistics />,
    h5Element: h5BizRemoved('成品统计'),
  },
  {
    path: 'sales/part-statistics',
    element: <PartStatistics />,
    h5Element: h5BizRemoved('配件统计'),
  },
  {
    path: 'agriculture/recycle-certificate-ledger',
    element: <RecycleCertificateLedger />,
    h5Element: h5BizRemoved('回收证明台账'),
  },
  {
    path: 'agriculture/recycle-certificate-daily',
    element: <RecycleCertificateDaily />,
    h5Element: h5BizRemoved('回收证明日报'),
  },
  { path: 'business/receipt/form', element: <Navigate to="/pricing/business/receipt" replace />, h5Element: h5BizRemoved('收车单') },
  { path: 'business/settlement/form', element: <Navigate to="/pricing/business/settlement" replace />, h5Element: <H5SettlementFormPage /> },
  { path: 'business/vehicle-photo/form', element: <Navigate to="/pricing/business/vehicle-photo" replace />, h5Element: h5BizRemoved('车辆照片') },
  { path: 'business/payment-application/form', element: <Navigate to="/pricing/business/payment-application" replace />, h5Element: <H5PaymentApplicationFormPage /> },
  { path: 'business/payment-application/detail', element: <Navigate to="/pricing/business/payment-application" replace />, h5Element: <H5PaymentApplicationDetailPage /> },
  { path: 'sales/finished-product-ledger/form', element: <Navigate to="/pricing/sales/finished-product-ledger" replace />, h5Element: <H5FinishedProductLedgerFormPage /> },
  { path: 'sales/part-ledger/form', element: <Navigate to="/pricing/sales/part-ledger" replace />, h5Element: <H5PartLedgerFormPage /> },
  { path: 'sales/finished-product-approval/detail', element: <Navigate to="/pricing/sales/finished-product-approval" replace />, h5Element: <H5FinishedProductApprovalDetailPage /> },
  { path: 'sales/part-approval/detail', element: <Navigate to="/pricing/sales/part-approval" replace />, h5Element: <H5PartApprovalDetailPage /> },
  { path: 'production/weighing-inspection/form', element: <Navigate to="/pricing/production/weighing-inspection" replace />, h5Element: <H5WeighingInspectionFormPage /> },
  { path: 'production/disassembly/form', element: <Navigate to="/pricing/production/disassembly" replace />, h5Element: <H5DisassemblyFormPage /> },
  { path: 'production/comprehensive-disassembly/form', element: <Navigate to="/pricing/production/comprehensive-disassembly" replace />, h5Element: <H5ComprehensiveDisassemblyFormPage /> },
  { path: 'production/scrapped-vehicle/form', element: <Navigate to="/pricing/production/scrapped-vehicle" replace />, h5Element: <H5ScrappedVehicleFormPage /> },
  { path: 'production/inspection-photo/form', element: <Navigate to="/pricing/production/inspection-photo" replace />, h5Element: <H5InspectionPhotoFormPage /> },
  { path: 'production/pick-top-photo/form', element: <Navigate to="/pricing/production/pick-top-photo" replace />, h5Element: <H5PickTopPhotoFormPage /> },
  { path: 'basic/salesman/form', element: <Navigate to="/pricing/basic/salesman" replace />, h5Element: h5BizRemoved('业务员') },
  { path: 'basic/supplier/form', element: <Navigate to="/pricing/basic/supplier" replace />, h5Element: h5BizRemoved('供应商') },
  { path: 'basic/vehicle-model/form', element: <Navigate to="/pricing/basic/vehicle-model" replace />, h5Element: h5BizRemoved('车辆型号') },
  { path: 'basic/product-name/form', element: <Navigate to="/pricing/basic/product-name" replace />, h5Element: h5BizRemoved('产品名称') },
  { path: 'basic/payee-info/form', element: <Navigate to="/pricing/basic/payee-info" replace />, h5Element: <H5PayeeInfoFormPage /> },
  { path: 'basic/staff/form', element: <Navigate to="/pricing/basic/staff" replace />, h5Element: h5BizRemoved('生产人员') },
  { path: 'agriculture/recycle-certificate-daily/form', element: <Navigate to="/pricing/agriculture/recycle-certificate-daily" replace />, h5Element: h5BizRemoved('回收证明日报') },
  { path: 'agriculture/recycle-certificate-ledger/form', element: <Navigate to="/pricing/agriculture/recycle-certificate-ledger" replace />, h5Element: h5BizRemoved('回收证明台账') },
];
