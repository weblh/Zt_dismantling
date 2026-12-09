const fs = require('fs');
const path = require('path');

function patch(rel, replacements) {
  const p = path.join(__dirname, 'admin-app/src/pages', rel);
  let s = fs.readFileSync(p, 'utf8');
  for (const [from, to] of replacements) {
    if (!s.includes(from)) {
      console.log('MISS in', rel, ':', JSON.stringify(from).slice(0, 80));
      continue;
    }
    s = s.split(from).join(to);
  }
  fs.writeFileSync(p, s);
  console.log('patched', rel);
}

const salesDeadLocal = `        let local = keyword ? [] : getLocalBizRows<ApprovalItem>(BIZ_KEY);
        if (!keyword) {
          const cleaned = dedupeSalesApprovalRows(local);
          const keyChanged =
            cleaned.some((row, i) => row.key !== local[i]?.key) || cleaned.length !== local.length;
          if (keyChanged) {
            setLocalBizRows(BIZ_KEY, cleaned);
          }
          local = cleaned;
        }
        const merged = dedupeSalesApprovalRows(mergeLocalRemoteSalesRows(local, remote));
        setDataSource(remote);
        setTotal(res.data?.total || 0);
        setPageNo((p) => (p < 1 ? 1 : p));`;

const salesDeadLocalLedger = salesDeadLocal.replaceAll('ApprovalItem', 'LedgerItem');

// Some ledgers may use different type name - check files
for (const [rel, typeName] of [
  ['sales/finished-product-approval/index.tsx', 'ApprovalItem'],
  ['sales/part-approval/index.tsx', 'ApprovalItem'],
  ['sales/finished-product-ledger/index.tsx', null],
  ['sales/part-ledger/index.tsx', null],
]) {
  const p = path.join(__dirname, 'admin-app/src/pages', rel);
  let s = fs.readFileSync(p, 'utf8');
  // pageNo/pageSize
  s = s.replace(
    /pageNo:\s*1,\r?\n\s*pageSize:\s*500,/,
    'pageNo,\n          pageSize,',
  );
  // Remove local merge block by regex
  s = s.replace(
    /let local = keyword \? \[\] : getLocalBizRows<[^>]+>\(BIZ_KEY\);[\s\S]*?const merged = dedupeSalesApprovalRows\(mergeLocalRemoteSalesRows\(local, remote\)\);\r?\n\s*setDataSource\(remote\);\r?\n\s*setTotal\(res\.data\?\.total \|\| 0\);\r?\n\s*setPageNo\(\(p\) => \(p < 1 \? 1 : p\)\);/,
    `setDataSource(remote);
        setTotal(res.data?.total || 0);`,
  );
  // comment
  s = s.replace(
    /\/\/ 一次拉够合并本地后，表格用前端分页，避免 dataSource>pageSize 且 total 更大的 antd 告警/,
    '// 列表筛选排序由后端全量处理',
  );
  // wire sort
  if (!s.includes('defaultSort: DEFAULT_SORT')) {
    s = s.replace(
      /(minScrollX:\s*[^\n]+,\r?\n)(\s*)(headerMenu:)/,
      `$1$2defaultSort: DEFAULT_SORT,\n$2onSortChange,\n$2$3`,
    );
  }
  fs.writeFileSync(p, s);
  console.log('sales', rel, s.includes('pageSize: 500') ? 'STILL 500' : 'ok page', s.includes('defaultSort: DEFAULT_SORT') ? 'sort ok' : 'NO SORT');
}

// agriculture dead locals
for (const rel of [
  'agriculture/recycle-certificate-daily/index.tsx',
  'agriculture/recycle-certificate-ledger/index.tsx',
]) {
  const p = path.join(__dirname, 'admin-app/src/pages', rel);
  let s = fs.readFileSync(p, 'utf8');
  s = s.replace(
    /const remote = \(\(res\.data\?\.records \|\| \[\]\) as Record<string, unknown>\[\]\)\.map\(mapRemoteRow\);\r?\n\s*const localAll = getLocalBizRows[\s\S]*?const merged =[\s\S]*?: remote\.map\(\(r\) => local\.find\(\(l\) => idEq\(l, r\)\) \|\| r\);\r?\n\s*setDataSource\(remote\);/,
    `const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRemoteRow);
        setDataSource(remote);`,
  );
  s = s.replace(/\r?\n\s*\.\.\.listQuery,/g, '\n          ...listQuery,');
  if (!s.includes('defaultSort: DEFAULT_SORT')) {
    s = s.replace(
      /(minScrollX:\s*[^\n]+,\r?\n)(\s*)(\})/,
      `$1$2defaultSort: DEFAULT_SORT,\n$2onSortChange,\n$2$3`,
    );
  }
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\r?\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!s.includes('getLocalBizRows(')) {
    s = s.replace(/\r?\n\s*getLocalBizRows,/g, '');
  }
  fs.writeFileSync(p, s);
  console.log('agri', rel, s.includes('mergeLocalRemoteRows') ? 'still merge' : 'clean', s.includes('defaultSort') ? 'sort' : 'no sort');
}

// voucher dead local
{
  const rel = 'kingdee/voucher/index.tsx';
  const p = path.join(__dirname, 'admin-app/src/pages', rel);
  let s = fs.readFileSync(p, 'utf8');
  s = s.replace(
    /const remote = \(res\.data\?\.records \|\| \[\]\) as unknown as SyncDataItem\[\];\r?\n\s*const local = keyword[\s\S]*?const merged = pageNo === 1 \? \[\.\.\.local, \.\.\.remote\] : remote;\r?\n\s*setItems\(remote\);/,
    `const remote = (res.data?.records || []) as unknown as SyncDataItem[];
        setItems(remote);`,
  );
  if (!s.includes('defaultSort: DEFAULT_SORT')) {
    s = s.replace(
      /(minScrollX:\s*[^\n]+,\r?\n)(\s*)(headerMenu:)/,
      `$1$2defaultSort: DEFAULT_SORT,\n$2onSortChange,\n$2$3`,
    );
  }
  fs.writeFileSync(p, s);
  console.log('voucher', s.includes('const local = keyword') ? 'still local' : 'clean', s.includes('defaultSort') ? 'sort' : 'no');
}
