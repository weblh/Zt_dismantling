import fs from 'fs';
import path from 'path';

const root = path.resolve('app/pages');

/** Strip Modal form blocks and wire h5OpenForm for known list pages */
const patches = [
  {
    file: 'production/weighing-inspection.tsx',
    biz: '/production/weighing-inspection',
    addTitle: '添加过磅查验',
    editTitle: '编辑过磅查验',
  },
  {
    file: 'production/disassembly.tsx',
    biz: '/production/disassembly',
    addTitle: '添加拆解',
    editTitle: '编辑拆解',
  },
  {
    file: 'production/comprehensive-disassembly.tsx',
    biz: '/production/comprehensive-disassembly',
    addTitle: '添加综合拆解',
    editTitle: '编辑综合拆解',
  },
  {
    file: 'production/scrapped-vehicle.tsx',
    biz: '/production/scrapped-vehicle',
    addTitle: '添加报废车辆',
    editTitle: '编辑报废车辆',
  },
  {
    file: 'production/inspection-photo.tsx',
    biz: '/production/inspection-photo',
    addTitle: '添加查验照片',
    editTitle: '编辑查验照片',
  },
  {
    file: 'production/pick-top-photo.tsx',
    biz: '/production/pick-top-photo',
    addTitle: '添加挑顶照片',
    editTitle: '编辑挑顶照片',
  },
  {
    file: 'sales/finished-product-ledger.tsx',
    biz: '/sales/finished-product-ledger',
    addTitle: '添加成品台账',
    editTitle: '编辑成品台账',
  },
  {
    file: 'sales/part-ledger.tsx',
    biz: '/sales/part-ledger',
    addTitle: '添加配件台账',
    editTitle: '编辑配件台账',
  },
  {
    file: 'business/settlement.tsx',
    biz: '/business/settlement',
    addTitle: '添加结账',
    editTitle: '编辑结账',
  },
  {
    file: 'business/vehicle-photo.tsx',
    biz: '/business/vehicle-photo',
    addTitle: '拍照上传',
    editTitle: '编辑车辆照片',
  },
  {
    file: 'agriculture/recycle-certificate-daily.tsx',
    biz: '/agriculture/recycle-certificate-daily',
    addTitle: '添加日报',
    editTitle: '编辑日报',
  },
];

for (const p of patches) {
  const fp = path.join(root, p.file);
  if (!fs.existsSync(fp)) {
    console.log('skip missing', p.file);
    continue;
  }
  let s = fs.readFileSync(fp, 'utf8');

  if (!s.includes("from 'react-router-dom'")) {
    s = s.replace(
      /^(import .+ from 'react';)/m,
      `$1\nimport { useNavigate } from 'react-router-dom';`,
    );
  }
  if (!s.includes("from '@app/utils/h5Nav'")) {
    if (s.includes("from '@app/utils/h5BizOps'")) {
      s = s.replace(
        /from '@app\/utils\/h5BizOps';/,
        `from '@app/utils/h5BizOps';\nimport { h5OpenForm } from '@app/utils/h5Nav';`,
      );
    } else {
      s = s.replace(
        /^(import H5Fab from '@app\/components\/H5Fab';)/m,
        `$1\nimport { h5OpenForm } from '@app/utils/h5Nav';`,
      );
    }
  }

  if (!s.includes('const navigate = useNavigate()')) {
    s = s.replace(
      /export default function \w+\(\) \{\n/,
      (m) => `${m}  const navigate = useNavigate();\n`,
    );
  }

  // FAB onClick
  s = s.replace(
    /<H5Fab([^>]*)\s+onClick=\{[^}]+\}/,
    `<H5Fab$1 onClick={() => h5OpenForm(navigate, '${p.biz}', { title: '${p.addTitle}' })}`,
  );
  // also handle multiline FAB
  s = s.replace(
    /(<H5Fab[\s\S]*?)\s+onClick=\{(?:openAdd|\(\) => openAdd\(\))\}/,
    `$1 onClick={() => h5OpenForm(navigate, '${p.biz}', { title: '${p.addTitle}' })}`,
  );

  // edit button
  s = s.replace(
    /onClick=\{\(\) => openEdit\((\w+)\)\}/g,
    `onClick={() => h5OpenForm(navigate, '${p.biz}', { id: $1.id, title: '${p.editTitle}' })}`,
  );

  // Remove Modal block (from <Modal to </Modal>)
  s = s.replace(/\n\s*<Modal[\s\S]*?<\/Modal>/g, '');

  // Remove unused form-related state that's only for modal - leave for form pages to own
  // Don't aggressively remove - may leave unused vars; form pages separate.

  fs.writeFileSync(fp, s);
  console.log('patched', p.file);
}
