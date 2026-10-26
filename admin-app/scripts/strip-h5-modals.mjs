import fs from 'fs';
import path from 'path';

const files = [
  ['app/pages/production/weighing-inspection.tsx', '/production/weighing-inspection', '添加过磅查验', '编辑过磅查验'],
  ['app/pages/production/disassembly.tsx', '/production/disassembly', '添加拆解', '编辑拆解'],
  ['app/pages/production/comprehensive-disassembly.tsx', '/production/comprehensive-disassembly', '添加综合拆解', '编辑综合拆解'],
  ['app/pages/production/scrapped-vehicle.tsx', '/production/scrapped-vehicle', '添加报废车辆', '编辑报废车辆'],
  ['app/pages/production/inspection-photo.tsx', '/production/inspection-photo', '添加查验照片', '编辑查验照片'],
  ['app/pages/production/pick-top-photo.tsx', '/production/pick-top-photo', '添加挑顶照片', '编辑挑顶照片'],
  ['app/pages/sales/finished-product-ledger.tsx', '/sales/finished-product-ledger', '添加成品台账', '编辑成品台账'],
  ['app/pages/sales/part-ledger.tsx', '/sales/part-ledger', '添加配件台账', '编辑配件台账'],
  ['app/pages/business/settlement.tsx', '/business/settlement', '添加结账', '编辑结账'],
  ['app/pages/business/vehicle-photo.tsx', '/business/vehicle-photo', '拍照上传', '编辑车辆照片'],
  ['app/pages/agriculture/recycle-certificate-daily.tsx', '/agriculture/recycle-certificate-daily', '添加日报', '编辑日报'],
  ['app/pages/agriculture/recycle-certificate-ledger.tsx', '/agriculture/recycle-certificate-ledger', '添加回收证明', '编辑回收证明'],
];

for (const [rel, biz, addTitle, editTitle] of files) {
  const fp = path.resolve(rel);
  if (!fs.existsSync(fp)) {
    console.log('missing', rel);
    continue;
  }
  let s = fs.readFileSync(fp, 'utf8');

  if (!s.includes("from 'react-router-dom'")) {
    s = s.replace(/from 'react';/, "from 'react';\nimport { useNavigate } from 'react-router-dom';");
  }
  if (!s.includes("h5OpenForm")) {
    if (s.includes("from '@app/utils/h5BizOps'")) {
      s = s.replace(
        "from '@app/utils/h5BizOps';",
        "from '@app/utils/h5BizOps';\nimport { h5OpenForm } from '@app/utils/h5Nav';",
      );
    } else if (s.includes("from '@app/components/H5Fab'")) {
      s = s.replace(
        "from '@app/components/H5Fab';",
        "from '@app/components/H5Fab';\nimport { h5OpenForm } from '@app/utils/h5Nav';",
      );
    }
  }
  if (!s.includes('const navigate = useNavigate()')) {
    s = s.replace(/export default function \w+\(\) \{/, (m) => `${m}\n  const navigate = useNavigate();`);
  }

  s = s.replace(/\n\s*<Modal[\s\S]*?<\/Modal>/g, '\n');

  s = s.replace(
    /onClick=\{\(\) => openEdit\((\w+)\)\}/g,
    `onClick={() => h5OpenForm(navigate, '${biz}', { id: $1.id, title: '${editTitle}' })}`,
  );
  s = s.replace(
    /onClick=\{openAdd\}/g,
    `onClick={() => h5OpenForm(navigate, '${biz}', { title: '${addTitle}' })}`,
  );
  s = s.replace(
    /onClick=\{\(\) => openAdd\(\)\}/g,
    `onClick={() => h5OpenForm(navigate, '${biz}', { title: '${addTitle}' })}`,
  );

  // Drop dead modal-only helpers loosely (keep if referenced)
  // Remove unused imports CloseOutlined if Modal gone
  if (!s.includes('<Modal') && !s.includes('Modal.')) {
    s = s.replace(/,?\s*Modal\s*,?/g, (m) => (m.includes(',') ? ',' : ''));
    s = s.replace(/,\s*,/g, ',');
    s = s.replace(/\{\s*,/g, '{');
    s = s.replace(/,\s*\}/g, '}');
  }

  fs.writeFileSync(fp, s);
  console.log('ok', rel);
}
