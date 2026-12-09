const fs = require('fs');
const path = require('path');

function read(rel) {
  return fs.readFileSync(path.join(__dirname, 'admin-app/src/pages', rel), 'utf8');
}
function write(rel, s) {
  fs.writeFileSync(path.join(__dirname, 'admin-app/src/pages', rel), s);
}

// --- scrapped-vehicle load ---
{
  const rel = 'production/scrapped-vehicle/index.tsx';
  let s = read(rel);
  s = s.replace(
    /const remote = \(\(res\.data\?\.records \|\| \[\]\) as Record<string, unknown>\[\]\)\.map\(mapRemoteRow\);[\s\S]*?setTotal\(\s*\(res\.data\?\.total \|\| 0\)[\s\S]*?\);/,
    `const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRemoteRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);`,
  );
  // unused imports
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  write(rel, s);
  console.log('scrapped-vehicle');
}

// --- comprehensive-disassembly ---
{
  const rel = 'production/comprehensive-disassembly/index.tsx';
  let s = read(rel);
  s = s.replace(
    /const remote = \(\(res\.data\?\.records \|\| \[\]\) as Record<string, unknown>\[\]\)\.map\(mapRow\);[\s\S]*?setTotal\(\s*\(res\.data\?\.total \|\| 0\)[\s\S]*?\);/,
    `const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);`,
  );
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  write(rel, s);
  console.log('comprehensive-disassembly');
}

// --- pick-top-photo: keep inspection photo fill, but start from remote and use backend total ---
{
  const rel = 'production/pick-top-photo/index.tsx';
  let s = read(rel);
  // Replace local merge section before fill logic
  s = s.replace(
    /const local = keyword[\s\S]*?let merged =\s*pageNo === 1\s*\? mergeLocalRemoteRows\(local, remote\)\s*: remote\.map\(\(r\) => local\.find\(\(l\) => l\.id === r\.id\) \|\| r\);/,
    `let merged = remote;`,
  );
  s = s.replace(
    /setDataSource\(merged\);\s*setTotal\(\s*\(res\.data\?\.total \|\| 0\)[\s\S]*?\);/,
    `setDataSource(merged);
        setTotal(res.data?.total || 0);`,
  );
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  write(rel, s);
  console.log('pick-top-photo');
}

// --- agriculture daily ---
{
  const rel = 'agriculture/recycle-certificate-daily/index.tsx';
  let s = read(rel);
  s = s.replace(
    /const remote = \(\(res\.data\?\.records \|\| \[\]\) as Record<string, unknown>\[\]\)\.map\(mapRemoteRow\);[\s\S]*?setTotal\(\(res\.data\?\.total \|\| 0\) \+ local\.filter[\s\S]*?\);/,
    `const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRemoteRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);`,
  );
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!s.includes('getLocalBizRows')) {
    s = s.replace(/\n\s*getLocalBizRows,/g, '');
  }
  write(rel, s);
  console.log('recycle-certificate-daily');
}

// --- agriculture ledger ---
{
  const rel = 'agriculture/recycle-certificate-ledger/index.tsx';
  let s = read(rel);
  s = s.replace(
    /const remote = \(\(res\.data\?\.records \|\| \[\]\) as Record<string, unknown>\[\]\)\.map\(mapRemoteRow\);[\s\S]*?setTotal\(\(res\.data\?\.total \|\| 0\) \+ local\.filter[\s\S]*?\);/,
    `const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRemoteRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);`,
  );
  if (!s.includes('mergeLocalRemoteRows(')) {
    s = s.replace(/\n\s*mergeLocalRemoteRows,/g, '');
  }
  if (!s.includes('getLocalBizRows(')) {
    s = s.replace(/\n\s*getLocalBizRows,/g, '');
  }
  write(rel, s);
  console.log('recycle-certificate-ledger');
}

// --- voucher ---
{
  const rel = 'kingdee/voucher/index.tsx';
  let s = read(rel);
  s = s.replace(
    /const remote = \(res\.data\?\.records \|\| \[\]\) as unknown as SyncDataItem\;;[\s\S]*?setTotal\(\(res\.data\?\.total \|\| 0\) \+ local\.length\);/,
    `const remote = (res.data?.records || []) as unknown as SyncDataItem[];
        setItems(remote);
        setTotal(res.data?.total || 0);`,
  );
  // ensure defaultSort wiring
  if (!s.includes('defaultSort: DEFAULT_SORT')) {
    s = s.replace(
      /(} = useListTableConfig(?:<[^>]+>)?\(\{\s*\r?\n\s*pageKey:[^\n]+\r?\n\s*defaultColumns,[^\n]*\r?\n\s*minScrollX:[^\n]+,)/,
      `$1\n    defaultSort: DEFAULT_SORT,\n    onSortChange,`,
    );
  }
  if (!/filterBasicRows/.test(s)) {
    s = s.replace(
      /import BasicFuzzyFilter,\s*\{[^}]+\}\s*from '@\/components\/BasicFuzzyFilter';/,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
  }
  write(rel, s);
  console.log('voucher');
}

console.log('done batch1');
