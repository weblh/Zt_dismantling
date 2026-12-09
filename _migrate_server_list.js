const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'admin-app/src/pages');

const files = [
  ['production/scrapped-vehicle/index.tsx', 'weighDate'],
  ['production/pick-top-photo/index.tsx', 'submitTime'],
  ['production/comprehensive-disassembly/index.tsx', 'weighDate'],
  ['production/inspection-photo/index.tsx', 'submitTime'],
  ['business/receipt/index.tsx', 'datetime'],
  ['business/settlement/index.tsx', 'weighDate'],
  ['business/payment-application/index.tsx', 'date'],
  ['sales/finished-product-approval/index.tsx', 'submitTime'],
  ['sales/finished-product-ledger/index.tsx', 'submitTime'],
  ['sales/part-approval/index.tsx', 'submitTime'],
  ['sales/part-ledger/index.tsx', 'submitTime'],
  ['agriculture/recycle-certificate-daily/index.tsx', 'date'],
  ['agriculture/recycle-certificate-ledger/index.tsx', 'weighDate'],
  ['kingdee/voucher/index.tsx', 'submitTime'],
];

function ensureImport(s) {
  if (s.includes('useServerListQuery')) return s;
  if (!s.includes("from '@/hooks/useListTableConfig'")) {
    throw new Error('missing useListTableConfig import');
  }
  return s.replace(
    /import \{([^}]+)\} from '@\/hooks\/useListTableConfig';/,
    (m) => `${m}\nimport { useServerListQuery } from '@/hooks/useServerListQuery';`,
  );
}

function ensureDefaultSort(s, key) {
  if (s.includes('DEFAULT_SORT')) return s;
  if (!/const PAGE_LIST_KEY = '[^']+';/.test(s)) {
    throw new Error('missing PAGE_LIST_KEY');
  }
  return s.replace(
    /(const PAGE_LIST_KEY = '[^']+';)/,
    `$1\nconst DEFAULT_SORT = { key: '${key}', order: 'descend' as const };`,
  );
}

function simplifyFuzzyImport(s) {
  return s
    .replace(
      /import BasicFuzzyFilter,\s*\{[^}]*filterBasicRowsByFieldValues[^}]*\}\s*from '@\/components\/BasicFuzzyFilter';/g,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    )
    .replace(
      /import BasicFuzzyFilter,\s*\{[^}]*filterBasicRows[^}]*\}\s*from '@\/components\/BasicFuzzyFilter';/g,
      "import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';",
    );
}

function injectServerListQuery(s) {
  if (s.includes('useServerListQuery({')) return s;

  // Insert after fieldOps state (or after reloadKey if no fieldOps)
  const markers = [
    /const \[fieldOps, setFieldOps\] = useState<Record<string, FieldFilterOp>>\(\{\}\);/,
    /const \[fieldOps, setFieldOps\] = useState<Record<string, FieldFilterOp>>\(\(\) => \(\{\}\)\)\;/,
  ];

  const hookBlock = `
  const resetToFirstPage = useCallback(() => setPageNo(1), []);
  const { onSortChange, listQuery } = useServerListQuery({
    defaultSort: DEFAULT_SORT,
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage: resetToFirstPage,
  });
`;

  for (const re of markers) {
    if (re.test(s)) {
      return s.replace(re, (m) => `${m}\n${hookBlock}`);
    }
  }

  // Pages without field filter state: inject after reloadKey / before first useEffect
  if (!s.includes('fieldOps')) {
    const emptyState = `
  const [selectedFields] = useState<string[]>([]);
  const [fieldValues] = useState<Record<string, string>>({});
  const [fieldOps] = useState<Record<string, FieldFilterOp>>({});
${hookBlock}
`;
    // after reloadKey state
    if (/const \[reloadKey, setReloadKey\] = useState\(0\);/.test(s)) {
      let out = s;
      if (!out.includes("from '@/utils/fieldFilterOps'")) {
        out = out.replace(
          /(import \{ useListTableConfig[^;]*;)/,
          `$1\nimport type { FieldFilterOp } from '@/utils/fieldFilterOps';`,
        );
        // if previous replace failed because useServerListQuery already inserted
        if (!out.includes("from '@/utils/fieldFilterOps'")) {
          out = out.replace(
            /import \{ useServerListQuery \} from '@\/hooks\/useServerListQuery';/,
            `import { useServerListQuery } from '@/hooks/useServerListQuery';\nimport type { FieldFilterOp } from '@/utils/fieldFilterOps';`,
          );
        }
      }
      if (!out.includes('useCallback')) {
        out = out.replace(
          /import \{([^}]+)\} from 'react';/,
          (m, inner) => {
            if (inner.includes('useCallback')) return m;
            return `import {${inner.replace(/\s*$/, '')}, useCallback } from 'react';`;
          },
        );
      }
      return out.replace(
        /const \[reloadKey, setReloadKey\] = useState\(0\);/,
        (m) => `${m}\n${emptyState}`,
      );
    }
  }

  throw new Error('could not inject useServerListQuery');
}

function wireListConfig(s) {
  // Remove applyHeaderSort from destructure
  s = s.replace(/\n\s*applyHeaderSort,\n(\s*)\} = useListTableConfig/g, '\n$1} = useListTableConfig');
  s = s.replace(/,\s*applyHeaderSort,\s*\} = useListTableConfig/g, '} = useListTableConfig');
  s = s.replace(/,\s*applyHeaderSort\n(\s*)\} = useListTableConfig/g, '\n$1} = useListTableConfig');

  // Add defaultSort + onSortChange if missing
  if (!s.includes('defaultSort: DEFAULT_SORT')) {
    s = s.replace(
      /(} = useListTableConfig<[^>]+>\(\{\s*\n\s*pageKey:[^\n]+\n\s*defaultColumns,[^\n]*\n\s*minScrollX:[^\n]+,)/,
      `$1\n    defaultSort: DEFAULT_SORT,\n    onSortChange,`,
    );
  }

  // Common table dataSource replacements
  s = s.replace(/dataSource=\{applyHeaderSort\(displayData\)\}/g, 'dataSource={dataSource}');
  s = s.replace(/dataSource=\{applyHeaderSort\(tableData\)\}/g, 'dataSource={dataSource}');
  s = s.replace(/dataSource=\{applyHeaderSort\(dataSource\)\}/g, 'dataSource={dataSource}');
  s = s.replace(/dataSource=\{applyHeaderSort\(items\)\}/g, 'dataSource={items}');
  s = s.replace(/dataSource=\{applyHeaderSort\(filteredData\)\}/g, 'dataSource={dataSource}');

  // Export/allRows references
  s = s.replace(/allRows: displayData/g, 'allRows: dataSource');
  s = s.replace(/rows = displayData\.filter/g, 'rows = dataSource.filter');
  s = s.replace(/rows = displayData;/g, 'rows = dataSource;');
  s = s.replace(/rows = displayData\b/g, 'rows = dataSource');

  return s;
}

function removeClientFilterBlocks(s) {
  // displayData useMemo variants
  s = s.replace(
    /\n\s*const displayData = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]*fieldOps[^\]]*\]\);\n/g,
    '\n',
  );
  s = s.replace(
    /\n\s*const displayData = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]*fieldValues[^\]]*\]\);\n/g,
    '\n',
  );
  s = s.replace(
    /\n\s*const filteredData = useMemo\(\(\) => \{[\s\S]*?\}, \[[^\]]*fieldOps[^\]]*\]\);\n/g,
    '\n',
  );
  s = s.replace(
    /\n\s*const tableData = useMemo\(\(\) => \{[\s\S]*?\}, \[displayData, pageNo, pageSize\]\);\n/g,
    '\n',
  );
  // receipt-style sorted displayData
  s = s.replace(
    /\n\s*const displayData = useMemo\(\s*\(\) => applyHeaderSort\(filteredData\),\s*\[applyHeaderSort, filteredData\],\s*\);\n/g,
    '\n',
  );
  return s;
}

for (const [rel, key] of files) {
  const file = path.join(root, rel);
  let s = fs.readFileSync(file, 'utf8');
  try {
    s = ensureImport(s);
    s = ensureDefaultSort(s, key);
    s = simplifyFuzzyImport(s);
    s = injectServerListQuery(s);
    s = wireListConfig(s);
    s = removeClientFilterBlocks(s);
    fs.writeFileSync(file, s);
    console.log('OK', rel);
  } catch (e) {
    console.error('FAIL', rel, e.message);
  }
}
