const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'admin-app/src/pages');

function stripDisplayData(s) {
  // Remove remaining client filter useMemos
  const patterns = [
    /\n\s*const displayData = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]+\]\);\n+/g,
    /\n\s*const filteredAll = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]+\]\);\n+/g,
    /\n\s*const filteredData = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]+\]\);\n+/g,
    /\n\s*const tableData = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]+\]\);\n+/g,
    /\n\s*const tableTotal = clientFilterMode \? filteredAll\.length : total;\n+/g,
    /\n\s*useEffect\(\(\) => \{\n\s*if \(!clientFilterMode\) return;[\s\S]*?\}, \[clientFilterMode, filteredAll\.length, pageNo, pageSize\]\);\n+/g,
  ];
  for (const re of patterns) s = s.replace(re, '\n');
  s = s.replace(/\bdisplayData\b/g, 'dataSource');
  s = s.replace(/\btableData\b/g, 'dataSource');
  s = s.replace(/\bfilteredAll\b/g, 'dataSource');
  s = s.replace(/\bfilteredData\b/g, 'dataSource');
  s = s.replace(/\btableTotal\b/g, 'total');
  return s;
}

function fixListConfigFormat(s) {
  s = s.replace(/columnVisibilityButton\} = useListTableConfig/g, 'columnVisibilityButton,\n  } = useListTableConfig');
  s = s.replace(/columnVisibilityButton\n(\s*)\} = useListTableConfig/g, 'columnVisibilityButton,\n$1} = useListTableConfig');
  // Ensure defaultSort/onSortChange present
  if (!s.includes('defaultSort: DEFAULT_SORT')) {
    s = s.replace(
      /(} = useListTableConfig(?:<[^>]+>)?\(\{\s*\n\s*pageKey:[^\n]+\n\s*defaultColumns,[^\n]*\n\s*minScrollX:[^\n]+,)/,
      `$1\n    defaultSort: DEFAULT_SORT,\n    onSortChange,`,
    );
  }
  // Remove applyHeaderSort leftovers
  s = s.replace(/\n\s*applyHeaderSort,\n/g, '\n');
  s = s.replace(/applyHeaderSort\(/g, '(');
  return s;
}

function simplifyMergeBlock(s, label) {
  // Generic: after mapping remote, replace local merge with setDataSource(remote); setTotal(res.data?.total || 0);
  // This is fragile; do targeted replacements per known patterns.

  // Pattern A: setDataSource(merged); setTotal((res.data?.total || 0) + ...)
  s = s.replace(
    /setDataSource\(merged\);\s*setTotal\(\s*\(res\.data\?\.total \|\| 0\)[\s\S]*?\);/g,
    'setDataSource(remote);\n        setTotal(res.data?.total || 0);',
  );

  // Pattern B: setTotal(merged.length)
  s = s.replace(
    /setDataSource\(merged\);\s*setTotal\(merged\.length\);/g,
    'setDataSource(remote);\n        setTotal(res.data?.total || 0);',
  );

  // Pattern C: setItems(merged); setTotal(...+ local.length)
  s = s.replace(
    /setItems\(merged\);\s*setTotal\(\(res\.data\?\.total \|\| 0\) \+ local\.length\);/g,
    'setItems(remote);\n        setTotal(res.data?.total || 0);',
  );

  return s;
}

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

for (const rel of files) {
  const file = path.join(root, rel);
  let s = fs.readFileSync(file, 'utf8');
  s = stripDisplayData(s);
  s = fixListConfigFormat(s);
  s = simplifyMergeBlock(s, rel);
  // Fix indentation of ...listQuery
  s = s.replace(/\n(\s*)keyword: keyword \|\| undefined,\n\s*\.\.\.listQuery,/g, '\n$1keyword: keyword || undefined,\n$1...listQuery,');
  fs.writeFileSync(file, s);
  console.log('cleaned', rel);
}
