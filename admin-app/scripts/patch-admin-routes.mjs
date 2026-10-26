import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const fp = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/router/adminRoutes.tsx');
let s = fs.readFileSync(fp, 'utf8');

const imports = `
import H5ReceiptFormPage from '@app/pages/business/receipt-form';
import H5SettlementFormPage from '@app/pages/business/settlement-form';
import H5VehiclePhotoFormPage from '@app/pages/business/vehicle-photo-form';
import H5PaymentApplicationDetailPage from '@app/pages/business/payment-application-detail';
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
import H5BasicSalesmanFormPage from '@app/pages/basic/salesman-form';
import H5BasicSupplierFormPage from '@app/pages/basic/supplier-form';
import H5BasicVehicleModelFormPage from '@app/pages/basic/vehicle-model-form';
import H5BasicProductNameFormPage from '@app/pages/basic/product-name-form';
import H5BasicPayeeInfoFormPage from '@app/pages/basic/payee-info-form';
import H5BasicStaffFormPage from '@app/pages/basic/staff-form';
import H5RecycleCertificateDailyFormPage from '@app/pages/agriculture/recycle-certificate-daily-form';
import H5RecycleCertificateLedgerFormPage from '@app/pages/agriculture/recycle-certificate-ledger-form';
`;

if (!s.includes('H5ReceiptFormPage')) {
  s = s.replace(
    "import H5MinePage from '@app/pages/mine';",
    "import H5MinePage from '@app/pages/mine';" + imports,
  );
}

const formDetailRoutes = `
  { path: 'business/receipt/form', element: <Navigate to="/business/receipt" replace />, h5Element: <H5ReceiptFormPage /> },
  { path: 'business/settlement/form', element: <Navigate to="/business/settlement" replace />, h5Element: <H5SettlementFormPage /> },
  { path: 'business/vehicle-photo/form', element: <Navigate to="/business/vehicle-photo" replace />, h5Element: <H5VehiclePhotoFormPage /> },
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
  { path: 'basic/salesman/form', element: <Navigate to="/basic/salesman" replace />, h5Element: <H5BasicSalesmanFormPage /> },
  { path: 'basic/supplier/form', element: <Navigate to="/basic/supplier" replace />, h5Element: <H5BasicSupplierFormPage /> },
  { path: 'basic/vehicle-model/form', element: <Navigate to="/basic/vehicle-model" replace />, h5Element: <H5BasicVehicleModelFormPage /> },
  { path: 'basic/product-name/form', element: <Navigate to="/basic/product-name" replace />, h5Element: <H5BasicProductNameFormPage /> },
  { path: 'basic/payee-info/form', element: <Navigate to="/basic/payee-info" replace />, h5Element: <H5BasicPayeeInfoFormPage /> },
  { path: 'basic/staff/form', element: <Navigate to="/basic/staff" replace />, h5Element: <H5BasicStaffFormPage /> },
  { path: 'agriculture/recycle-certificate-daily/form', element: <Navigate to="/agriculture/recycle-certificate-daily" replace />, h5Element: <H5RecycleCertificateDailyFormPage /> },
  { path: 'agriculture/recycle-certificate-ledger/form', element: <Navigate to="/agriculture/recycle-certificate-ledger" replace />, h5Element: <H5RecycleCertificateLedgerFormPage /> },
`;

if (!s.includes("business/receipt/form")) {
  s = s.replace(
    "  { path: 'inquiry/list', element: <InquiryListPage />, h5Element: <H5InquiryListPage /> },",
    formDetailRoutes +
      "  { path: 'inquiry/list', element: <InquiryListPage />, h5Element: <H5InquiryListPage /> },",
  );
}

const pricingForms = `
  { path: 'business/receipt/form', element: <Navigate to="/pricing/business/receipt" replace />, h5Element: <H5ReceiptFormPage /> },
  { path: 'business/settlement/form', element: <Navigate to="/pricing/business/settlement" replace />, h5Element: <H5SettlementFormPage /> },
  { path: 'business/vehicle-photo/form', element: <Navigate to="/pricing/business/vehicle-photo" replace />, h5Element: <H5VehiclePhotoFormPage /> },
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
  { path: 'basic/salesman/form', element: <Navigate to="/pricing/basic/salesman" replace />, h5Element: <H5BasicSalesmanFormPage /> },
  { path: 'basic/supplier/form', element: <Navigate to="/pricing/basic/supplier" replace />, h5Element: <H5BasicSupplierFormPage /> },
  { path: 'basic/vehicle-model/form', element: <Navigate to="/pricing/basic/vehicle-model" replace />, h5Element: <H5BasicVehicleModelFormPage /> },
  { path: 'basic/product-name/form', element: <Navigate to="/pricing/basic/product-name" replace />, h5Element: <H5BasicProductNameFormPage /> },
  { path: 'basic/payee-info/form', element: <Navigate to="/pricing/basic/payee-info" replace />, h5Element: <H5BasicPayeeInfoFormPage /> },
  { path: 'basic/staff/form', element: <Navigate to="/pricing/basic/staff" replace />, h5Element: <H5BasicStaffFormPage /> },
  { path: 'agriculture/recycle-certificate-daily/form', element: <Navigate to="/pricing/agriculture/recycle-certificate-daily" replace />, h5Element: <H5RecycleCertificateDailyFormPage /> },
  { path: 'agriculture/recycle-certificate-ledger/form', element: <Navigate to="/pricing/agriculture/recycle-certificate-ledger" replace />, h5Element: <H5RecycleCertificateLedgerFormPage /> },
`;

if (!s.includes('to="/pricing/agriculture/recycle-certificate-ledger"')) {
  const needle = `  {
    path: 'agriculture/recycle-certificate-daily',
    element: <RecycleCertificateDaily />,
    h5Element: <H5RecycleCertificateDaily />,
  },
];`;
  const last = s.lastIndexOf(needle);
  if (last >= 0) {
    s =
      s.slice(0, last) +
      `  {
    path: 'agriculture/recycle-certificate-daily',
    element: <RecycleCertificateDaily />,
    h5Element: <H5RecycleCertificateDaily />,
  },` +
      pricingForms +
      `];` +
      s.slice(last + needle.length);
  } else {
    console.warn('pricingChildDefs end marker not found');
  }
}

fs.writeFileSync(fp, s);
console.log('ok', {
  form: s.includes("business/receipt/form"),
  import: s.includes('H5ReceiptFormPage'),
  pricing: s.includes('to="/pricing/agriculture/recycle-certificate-ledger"'),
});
