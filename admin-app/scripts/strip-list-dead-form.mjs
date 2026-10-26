import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const files = [
  'app/pages/production/weighing-inspection.tsx',
  'app/pages/production/disassembly.tsx',
  'app/pages/production/comprehensive-disassembly.tsx',
  'app/pages/production/scrapped-vehicle.tsx',
  'app/pages/production/inspection-photo.tsx',
  'app/pages/production/pick-top-photo.tsx',
  'app/pages/sales/finished-product-ledger.tsx',
  'app/pages/sales/part-ledger.tsx',
  'app/pages/business/settlement.tsx',
  'app/pages/business/vehicle-photo.tsx',
  'app/pages/agriculture/recycle-certificate-daily.tsx',
];

for (const rel of files) {
  const fp = path.join(root, rel);
  let s = fs.readFileSync(fp, 'utf8');
  const before = s.length;

  // remove addOpen / editing / form state + openAdd/openEdit/handleSubmit
  s = s.replace(
    /\n\s*const \[addOpen, setAddOpen\] = useState\([^)]*\);\n?/g,
    '\n',
  );
  s = s.replace(/\n\s*const \[editing, setEditing\] = useState<[^>]+>\([^)]*\);\n?/g, '\n');
  s = s.replace(/\n\s*const \[form\] = Form\.useForm\(\);\n?/g, '\n');

  s = s.replace(/\n\s*const openAdd = \(\) => \{[\s\S]*?\n\s*\};\n/g, '\n');
  s = s.replace(/\n\s*const openEdit = \([^)]*\) => \{[\s\S]*?\n\s*\};\n/g, '\n');
  s = s.replace(/\n\s*const handleSubmit = async \(\) => \{[\s\S]*?\n\s*\};\n/g, '\n');

  // unused imports commonly left behind
  const dropNamed = [
    'DatePicker',
    'Form',
    'Input',
    'InputNumber',
    'Select',
    'Radio',
    'Space',
    'Upload',
    'CloseOutlined',
  ];
  for (const name of dropNamed) {
    // only drop if identifier no longer used outside import
    const reUse = new RegExp(`\\b${name}\\b`);
    const withoutImport = s
      .replace(new RegExp(`\\b${name}\\b,?\\s*`, 'g'), (m, offset) => {
        // crude: count later
        return m;
      });
    const count = (s.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
    if (count === 1) {
      s = s.replace(new RegExp(`,?\\s*${name}\\b`, 'g'), '');
      s = s.replace(new RegExp(`${name}\\s*,\\s*`, 'g'), '');
    }
  }

  // dayjs / localBiz helpers if unused
  for (const name of [
    'dayjs',
    'addLocalBizRow',
    'upsertLocalBizRow',
    'formatBizDateTime',
    'appendBizDataLog',
    'getStoredUser',
  ]) {
    const count = (s.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
    if (count <= 1) {
      s = s.replace(new RegExp(`^import dayjs from 'dayjs';\\r?\\n`, 'm'), '');
      s = s.replace(new RegExp(`^import \\{ appendBizDataLog \\} from '@/api/bizRecordMeta';\\r?\\n`, 'm'), '');
      s = s.replace(new RegExp(`^import \\{ getStoredUser \\} from '@/config/apps';\\r?\\n`, 'm'), '');
      // multi-import from localBizStore — leave for tsc to catch
    }
  }

  // tidy empty lines
  s = s.replace(/\n{3,}/g, '\n\n');

  fs.writeFileSync(fp, s);
  console.log(rel, before, '->', s.length);
}
