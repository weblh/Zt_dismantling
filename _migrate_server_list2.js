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

function ensureUseCallback(s) {
  return s.replace(/import \{([^}]+)\} from 'react';/, (m, inner) => {
    if (/\buseCallback\b/.test(inner)) return m;
    return `import {${inner.trim().replace(/,$/, '')}, useCallback } from 'react';`;
  });
}

function patchGetCall(s) {
  // Add ...listQuery into getJdyBusinessData / getLocalBusinessData option objects that have keyword
  s = s.replace(
    /(getJdyBusinessData\([^,]+,\s*\{[\s\S]*?keyword:\s*keyword\s*\|\|\s*undefined,)(\s*)(\})/g,
    (m, before, ws, close) => {
      if (before.includes('...listQuery') || m.includes('...listQuery')) return m;
      return `${before}${ws}...listQuery,${ws}${close}`;
    },
  );
  // Also pageSize: 500 style sales pages
  s = s.replace(
    /(getJdyBusinessData\([^,]+,\s*\{[\s\S]*?keyword:\s*keyword\s*\|\|\s*undefined,)(\s*)(\})/g,
    (m) => m, // already handled
  );
  return s;
}

function addListQueryDep(s) {
  // Extend effect deps that include reloadKey and keyword/pageNo
  s = s.replace(
    /\[pageNo, pageSize, keyword, reloadKey\]/g,
    '[pageNo, pageSize, keyword, reloadKey, listQuery]',
  );
  s = s.replace(
    /\[keyword, reloadKey\]/g,
    '[keyword, reloadKey, listQuery, pageNo, pageSize]',
  );
  return s;
}

for (const rel of files) {
  const file = path.join(root, rel);
  let s = fs.readFileSync(file, 'utf8');
  const before = s;
  s = ensureUseCallback(s);
  s = patchGetCall(s);
  s = addListQueryDep(s);
  // displayData leftover refs for pagination totals on sales
  s = s.replace(/total: displayData\.length/g, 'total');
  s = s.replace(/total: displayData\.length,/g, 'total,');
  if (s !== before) {
    fs.writeFileSync(file, s);
    console.log('patched', rel);
  } else {
    console.log('unchanged', rel);
  }
}

// Diagnostics
for (const rel of files) {
  const s = fs.readFileSync(path.join(root, rel), 'utf8');
  const issues = [];
  if (!s.includes('...listQuery')) issues.push('missing ...listQuery in API call');
  if (!s.includes('useServerListQuery')) issues.push('missing hook');
  if (!s.includes('defaultSort: DEFAULT_SORT')) issues.push('missing defaultSort wiring');
  if (!s.includes('onSortChange')) issues.push('missing onSortChange');
  if (/\bdisplayData\b/.test(s)) issues.push('displayData leftover');
  if (/\btableData\b/.test(s)) issues.push('tableData leftover');
  if (/\bfilteredData\b/.test(s)) issues.push('filteredData leftover');
  if (/\bapplyHeaderSort\b/.test(s)) issues.push('applyHeaderSort leftover');
  if (/\bfilterBasicRowsByFieldValues\b/.test(s)) issues.push('filterBasicRowsByFieldValues leftover');
  if (!s.includes('listQuery')) issues.push('no listQuery');
  console.log(issues.length ? `CHECK ${rel}: ${issues.join('; ')}` : `CLEAN ${rel}`);
}
