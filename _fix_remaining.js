const fs = require('fs');
const path = require('path');

function fix(rel, fn) {
  const p = path.join(__dirname, 'admin-app/src/pages', rel);
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = fn(s);
  if (s !== before) {
    fs.writeFileSync(p, s);
    console.log('updated', rel);
  } else {
    console.log('unchanged', rel);
  }
}

function wireSort(s) {
  if (s.includes('defaultSort: DEFAULT_SORT')) return s;
  // Insert after minScrollX line (any form)
  return s.replace(
    /(minScrollX:\s*[^\n]+,\r?\n)(\s*)(headerMenu:)/,
    `$1$2defaultSort: DEFAULT_SORT,\n$2onSortChange,\n$2$3`,
  );
}

function dropDeadLocalMergeAfterRemote(s) {
  // Drop unused local/merged computations when setDataSource(remote) already follows
  s = s.replace(
    /const remote = ([^;]+);\r?\n(?:[ \t]*const localAll[\s\S]*?\r?\n)?(?:[ \t]*const local =[\s\S]*?\r?\n)?(?:[ \t]*const idEq =[\s\S]*?\r?\n)?(?:[ \t]*const merged =[\s\S]*?\r?\n)?([ \t]*setDataSource\(remote\);)/g,
    'const remote = $1;\n$2',
  );
  // voucher style
  s = s.replace(
    /const remote = \((res\.data\?\.records \|\| \[\]\) as unknown as SyncDataItem\[\]);\r?\n[ \t]*const local = keyword[\s\S]*?\r?\n[ \t]*const merged = pageNo === 1 \? \[\.\.\.local, \.\.\.remote\] : remote;\r?\n[ \t]*setItems\(remote\);/,
    `const remote = (res.data?.records || []) as unknown as SyncDataItem[];\n        setItems(remote);`,
  );
  return s;
}

function simplifySalesLoad(s, bizKey) {
  // Replace the whole sales load effect body pattern
  const re = new RegExp(
    `const res = await getJdyBusinessData\\('${bizKey}', \\{[\\s\\S]*?\\}\\);\\r?\\n` +
      `[\\s\\S]*?setDataSource\\(remote\\);\\r?\\n` +
      `[ \\t]*setTotal\\(res\\.data\\?\\.total \\|\\| 0\\);\\r?\\n` +
      `[ \\t]*setPageNo\\(\\(p\\) => \\(p < 1 \\? 1 : p\\)\\);`,
  );
  if (!re.test(s)) {
    // try broader replace of pageSize: 500 block
    s = s.replace(
      /pageNo:\s*1,\r?\n\s*pageSize:\s*500,/g,
      'pageNo,\n          pageSize,',
    );
    // Remove local merge dead code between remote map and setDataSource(remote)
    s = s.replace(
      /(const remote = \(\(res\.data\?\.records \|\| \[\]\) as Record<string, unknown>\[\]\)\.map\(mapSalesRow\);)\r?\n[\s\S]*?(setDataSource\(remote\);\r?\n\s*setTotal\(res\.data\?\.total \|\| 0\);)/g,
      '$1\n        $2',
    );
    s = s.replace(
      /setPageNo\(\(p\) => \(p < 1 \? 1 : p\)\);\r?\n/g,
      '',
    );
    return s;
  }
  return s.replace(
    re,
    `const res = await getJdyBusinessData('${bizKey}', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapSalesRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);`,
  );
}

// payment-application
fix('business/payment-application/index.tsx', (s) => {
  s = wireSort(s);
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\r?\n\s*mergeLocalRemoteRows,/g, '');
  }
  return s;
});

// receipt
fix('business/receipt/index.tsx', (s) => {
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\r?\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  return s;
});

// settlement
fix('business/settlement/index.tsx', (s) => {
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\r?\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  return s;
});

// sales pages
for (const [rel, key] of [
  ['sales/finished-product-approval/index.tsx', 'finished-product-approval'],
  ['sales/finished-product-ledger/index.tsx', 'finished-product-ledger'],
  ['sales/part-approval/index.tsx', 'part-approval'],
  ['sales/part-ledger/index.tsx', 'part-ledger'],
]) {
  fix(rel, (s) => {
    s = wireSort(s);
    s = simplifySalesLoad(s, key);
    // comment update
    s = s.replace(
      /\/\/ 一次拉够合并本地后，表格用前端分页，避免 dataSource>pageSize 且 total 更大的 antd 告警/g,
      '// 列表筛选排序由后端全量处理',
    );
    return s;
  });
}

// agriculture
for (const rel of [
  'agriculture/recycle-certificate-daily/index.tsx',
  'agriculture/recycle-certificate-ledger/index.tsx',
]) {
  fix(rel, (s) => {
    s = wireSort(s);
    s = dropDeadLocalMergeAfterRemote(s);
    if (!s.includes('mergeLocalRemoteRows(')) {
      s = s.replace(/\r?\n\s*mergeLocalRemoteRows,/g, '');
    }
    return s;
  });
}

// voucher
fix('kingdee/voucher/index.tsx', (s) => {
  s = wireSort(s);
  s = dropDeadLocalMergeAfterRemote(s);
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  return s;
});

// production pages - wire sort if missing + cleanup imports
for (const rel of [
  'production/scrapped-vehicle/index.tsx',
  'production/pick-top-photo/index.tsx',
  'production/comprehensive-disassembly/index.tsx',
  'production/inspection-photo/index.tsx',
]) {
  fix(rel, (s) => {
    s = wireSort(s);
    if (!/filterBasicRows/.test(s)) {
      s = s.replace(
        /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
        "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
      );
    }
    if (!s.includes('mergeLocalRemoteRows(')) {
      s = s.replace(/\r?\n\s*mergeLocalRemoteRows,/g, '');
    }
    return s;
  });
}

console.log('done');
