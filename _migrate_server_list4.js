const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'admin-app/src/pages');

const files = [
  'production/scrapped-vehicle/index.tsx',
  'production/pick-top-photo/index.tsx',
  'production/comprehensive-disassembly/index.tsx',
  'production/inspection-photo/index.tsx',
  'business/receipt/index.tsx',
  'business/settlement/index.tsx',
  'business/payment-application/index.tsx',
  'sales/finished-product-approval/index.tsx',
  'sales/finished-product-ledger/index.tsx',
  'sales/part-approval/index.tsx',
  'sales/part-ledger/index.tsx',
  'agriculture/recycle-certificate-daily/index.tsx',
  'agriculture/recycle-certificate-ledger/index.tsx',
  'kingdee/voucher/index.tsx',
];

// Remove broken self-referential client filter useMemos
const brokenMemo = /\n\s*const dataSource = useMemo\(\(\) => \{[\s\S]*?filterBasicRows[\s\S]*?\}, \[[^\]]*\]\);\n+/g;

function ensureDefaultSortWiring(s) {
  if (s.includes('defaultSort: DEFAULT_SORT')) return s;
  return s.replace(
    /(} = useListTableConfig(?:<[^>]+>)?\(\{\s*\n\s*pageKey:[^\n]+\n\s*defaultColumns,[^\n]*\n\s*minScrollX:[^\n]+,)/,
    `$1\n    defaultSort: DEFAULT_SORT,\n    onSortChange,`,
  );
}

function removeUnusedFuzzyImports(s) {
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/g,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  // If filterBasicRows still used elsewhere (export), keep import
  return s;
}

for (const rel of files) {
  const file = path.join(root, rel);
  let s = fs.readFileSync(file, 'utf8');
  const before = s;
  s = s.replace(brokenMemo, '\n');
  s = ensureDefaultSortWiring(s);
  s = removeUnusedFuzzyImports(s);
  if (s !== before) {
    fs.writeFileSync(file, s);
    console.log('fixed', rel);
  } else {
    console.log('ok', rel);
  }
}

// Diagnostics again
for (const rel of files) {
  const s = fs.readFileSync(path.join(root, rel), 'utf8');
  const issues = [];
  if (/const dataSource = useMemo/.test(s)) issues.push('broken dataSource useMemo');
  if (/filterBasicRowsByFieldValues/.test(s)) issues.push('filterBasicRowsByFieldValues');
  if (/filterBasicRows\b/.test(s)) issues.push('filterBasicRows');
  if (!s.includes('...listQuery') && !s.includes('loadInspectionListPage')) issues.push('no listQuery spread');
  if (!s.includes('defaultSort: DEFAULT_SORT')) issues.push('no defaultSort');
  if (/clientFilterMode/.test(s)) issues.push('clientFilterMode');
  if (/pageSize:\s*500\b/.test(s)) issues.push('pageSize 500');
  if (/pageSize:\s*50000/.test(s)) issues.push('pageSize 50000');
  console.log(issues.length ? `CHECK ${rel}: ${issues.join('; ')}` : `CLEAN ${rel}`);
}
