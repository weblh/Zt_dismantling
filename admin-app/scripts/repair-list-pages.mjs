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

  s = s.replace(/import \{\s*,\s*/g, 'import { ');
  s = s.replace(/\bh5Open\b/g, 'h5OpenForm');

  // Drop orphaned handleSubmit tail: "let saved:" … until just before moreItems/return
  s = s.replace(
    /\n[ \t]*let saved:[\s\S]*?\n[ \t]*\}\s*catch\s*\{[\s\S]*?\n[ \t]*\}\n[ \t]*\};\n/g,
    '\n',
  );

  // Also vehicle-photo style without catch
  s = s.replace(
    /\n[ \t]*let saved:[\s\S]*?\n[ \t]*list\.reload\(\);\n[ \t]*\}\s*catch[\s\S]*?\n[ \t]*\};\n/g,
    '\n',
  );

  // Remove unused localBiz submit imports if no longer referenced
  const unusedImports = [
    ['appendBizDataLog', "import { appendBizDataLog } from '@/api/bizRecordMeta';\n"],
  ];
  for (const [name, line] of unusedImports) {
    if ((s.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length <= 1) {
      s = s.replace(line, '');
    }
  }

  // Clean localBizStore import members that are unused
  s = s.replace(
    /import \{\n([^}]+)\n\} from '@\/utils\/localBizStore';/g,
    (full, body) => {
      const names = body
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      const kept = names.filter((n) => {
        const re = new RegExp(`\\b${n}\\b`, 'g');
        return (s.match(re) || []).length > 1;
      });
      if (kept.length === 0) return '';
      return `import {\n  ${kept.join(',\n  ')},\n} from '@/utils/localBizStore';`;
    },
  );

  // dayjs unused
  if ((s.match(/\bdayjs\b/g) || []).length <= 1) {
    s = s.replace(/import dayjs from 'dayjs';\r?\n/, '');
  }
  // getStoredUser unused
  if ((s.match(/\bgetStoredUser\b/g) || []).length <= 1) {
    s = s.replace(/import \{ getStoredUser \} from '@\/config\/apps';\r?\n/, '');
  }
  // formatBizDateTime / addLocalBizRow / upsertLocalBizRow leftover single-line imports already handled

  // Modal unused?
  if ((s.match(/\bModal\b/g) || []).length <= 1) {
    s = s.replace(/,\s*Modal\b/g, '').replace(/\bModal,\s*/g, '');
  }

  s = s.replace(/\n{3,}/g, '\n\n');
  fs.writeFileSync(fp, s);
  console.log('repaired', rel);
}
