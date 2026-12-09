/**
 * 批量为使用 useListTableConfig 的列表页接入：
 * - columnVisibilityButton（显示字段）
 * - applyHeaderSort
 * - 有 BasicFuzzyFilter 时：fieldOps + headerMenu
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('src');
const files = [];

function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (/\.(tsx|ts)$/.test(name)) files.push(p);
  }
}
walk(root);

const targets = files.filter((f) => {
  const t = fs.readFileSync(f, 'utf8');
  return /useListTableConfig\s*</.test(t) || /useListTableConfig\s*\(/.test(t);
});

const report = { updated: [], skipped: [], errors: [] };

function ensureImport(src, importLine, marker) {
  if (src.includes(marker)) return src;
  // after last import
  const lines = src.split('\n');
  let lastImport = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^import\s/.test(lines[i])) lastImport = i;
  }
  if (lastImport < 0) return src;
  lines.splice(lastImport + 1, 0, importLine);
  return lines.join('\n');
}

function patchDestructuring(src) {
  if (!src.includes('useListTableConfig')) return src;
  if (src.includes('columnVisibilityButton') && src.includes('applyHeaderSort')) return src;

  // Match: const { ... } = useListTableConfig
  return src.replace(
    /(const\s*\{)([^}]*?)(\}\s*=\s*useListTableConfig)/gs,
    (full, open, body, close) => {
      let next = body;
      if (!/\bcolumnVisibilityButton\b/.test(next)) {
        next = next.replace(/\s*$/, '');
        if (!/,\s*$/.test(next.trimEnd())) next = next.replace(/(\s*)$/, ',\n    $1');
        next += 'columnVisibilityButton,\n    ';
      }
      if (!/\bapplyHeaderSort\b/.test(next)) {
        next = next.replace(/\s*$/, '');
        if (!/,\s*$/.test(next.trimEnd()) && next.trim()) {
          next = next.replace(/(\s*)$/, ',\n    $1');
        }
        next += 'applyHeaderSort,\n    ';
      }
      return open + next + close;
    },
  );
}

function insertVisibilityButton(src) {
  if (src.includes('{columnVisibilityButton}')) return src;

  // Prefer after BasicFuzzyFilter block closing />
  if (src.includes('<BasicFuzzyFilter')) {
    // Insert after the BasicFuzzyFilter JSX element — find matching />
    const idx = src.indexOf('<BasicFuzzyFilter');
    if (idx >= 0) {
      // naive: find next `/>` or `</BasicFuzzyFilter>` after idx that closes the tag
      let i = idx;
      let depth = 0;
      let end = -1;
      while (i < src.length) {
        if (src.startsWith('<BasicFuzzyFilter', i)) {
          depth++;
          i += 1;
          continue;
        }
        if (src.startsWith('/>', i) && depth > 0) {
          depth--;
          if (depth === 0) {
            end = i + 2;
            break;
          }
        }
        i++;
      }
      if (end > 0) {
        return `${src.slice(0, end)}\n            {columnVisibilityButton}${src.slice(end)}`;
      }
    }
  }

  // Fallback: after resetColumnSettings button block / before Table
  const tableIdx = src.search(/<Table[\s>]/);
  if (tableIdx > 0) {
    return `${src.slice(0, tableIdx)}{columnVisibilityButton}\n          ${src.slice(tableIdx)}`;
  }
  return src;
}

function wireFieldOpsAndHeaderMenu(src, filePath) {
  if (!src.includes('BasicFuzzyFilter')) return src;
  if (!src.includes('fieldValues')) return src;
  if (src.includes('headerMenu:')) return src; // already wired (e.g. receipt)

  let next = src;
  if (!next.includes("from '@/utils/fieldFilterOps'") && !next.includes('FieldFilterOp')) {
    next = ensureImport(
      next,
      "import type { FieldFilterOp } from '@/utils/fieldFilterOps';",
      'FieldFilterOp',
    );
  }

  if (!next.includes('fieldOps')) {
    // insert state after fieldValues useState
    next = next.replace(
      /(const\s*\[fieldValues,\s*setFieldValues\]\s*=\s*useState<Record<string,\s*string>>\([\s\S]*?\);\s*)/,
      `$1const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});\n  `,
    );
  }

  // inject headerMenu into useListTableConfig options if missing
  if (!next.includes('headerMenu:')) {
    next = next.replace(
      /(useListTableConfig<[^>]*>\(\{\s*[\s\S]*?minScrollX:\s*[^,\n]+,?\s*)(\}\))/m,
      (m, head, close) => {
        if (head.includes('headerMenu')) return m;
        const optionSource =
          next.includes('optionSource={dataSource}') || next.includes('dataSource,')
            ? 'dataSource'
            : next.includes('optionSource={rows}') || /\brows\b/.test(next)
              ? 'rows'
              : 'dataSource';
        return `${head}
    headerMenu: {
      fieldValues,
      onFieldValuesChange: setFieldValues,
      selectedFields,
      onSelectedFieldsChange: (nextKeys) => {
        setSelectedFields(nextKeys);
        setFieldOps((prev) => {
          const keep: Record<string, FieldFilterOp> = {};
          nextKeys.forEach((k) => {
            if (prev[k]) keep[k] = prev[k];
          });
          return keep;
        });
      },
      fieldOps,
      onFieldOpsChange: setFieldOps,
      optionSource: ${optionSource},
      excludeKeys: ['action'],
    },
  ${close}`;
      },
    );
  }

  // filterBasicRowsByFieldValues(..., selectedFields) -> add fieldOps
  // Patterns:
  // filterBasicRowsByFieldValues(x, fieldValues, selectedFields)
  // filterBasicRowsByFieldValues(x, fieldValues, selectedFields, LABELS)
  next = next.replace(
    /filterBasicRowsByFieldValues\(\s*([^,]+),\s*fieldValues,\s*selectedFields\s*\)/g,
    'filterBasicRowsByFieldValues($1, fieldValues, selectedFields, undefined, fieldOps)',
  );
  next = next.replace(
    /filterBasicRowsByFieldValues\(\s*([^,]+),\s*fieldValues,\s*selectedFields,\s*([^,)]+)\s*\)/g,
    (m, a, labels) => {
      if (m.includes('fieldOps')) return m;
      if (labels.trim() === 'undefined') {
        return `filterBasicRowsByFieldValues(${a}, fieldValues, selectedFields, undefined, fieldOps)`;
      }
      return `filterBasicRowsByFieldValues(${a}, fieldValues, selectedFields, ${labels}, fieldOps)`;
    },
  );

  // Wrap display data with applyHeaderSort where possible
  // dataSource = useMemo(() => { ... filter... }, deps)
  // displayData = useMemo(() => ..., deps)
  if (!next.includes('applyHeaderSort(')) {
    // Common: const dataSource = useMemo(() => { if selected... return filter...}, [...]);
    next = next.replace(
      /(const\s+(dataSource|displayData|filteredData)\s*=\s*useMemo\(\(\)\s*=>\s*\{)([\s\S]*?)(return\s+)(filterBasicRowsByFieldValues\([^;]+\)|filterBasicRows\([^;]+\));(\s*)(\},)/g,
      (m, start, name, mid, ret, expr, sp, close) => {
        if (m.includes('applyHeaderSort')) return m;
        return `${start}${mid}${ret}applyHeaderSort(${expr});${sp}${close}`;
      },
    );

    // Also: return filter... without braces single expression useMemo
    next = next.replace(
      /(const\s+(dataSource|displayData|filteredData)\s*=\s*useMemo\(\(\)\s*=>\s*)(filterBasicRows(?:ByFieldValues)?\([^;]+\)\s*,)/g,
      (m, start, name, expr) => {
        if (m.includes('applyHeaderSort')) return m;
        return `${start}() => applyHeaderSort(${expr.replace(/,\s*$/, '')}),`;
      },
    );
  }

  // Fix onSelectedFieldsChange in BasicFuzzyFilter to prune fieldOps if still simple setSelectedFields
  next = next.replace(
    /onSelectedFieldsChange=\{\(next\)\s*=>\s*\{\s*setSelectedFields\(next\);\s*setPageSearchFieldKeys\(([^)]+)\);\s*(?:setPageNo\(1\);\s*)?\}\}/g,
    `onSelectedFieldsChange={(next) => {
              setSelectedFields(next);
              setPageSearchFieldKeys($1);
              setFieldOps((prev) => {
                const keep: Record<string, FieldFilterOp> = {};
                next.forEach((k) => {
                  if (prev[k]) keep[k] = prev[k];
                });
                return keep;
              });
            }}`,
  );

  next = next.replace(
    /onSelectedFieldsChange=\{\(next\)\s*=>\s*\{\s*setSelectedFields\(next\);\s*setPageSearchFieldKeys\(([^)]+)\);\s*\}\}/g,
    `onSelectedFieldsChange={(next) => {
              setSelectedFields(next);
              setPageSearchFieldKeys($1);
              setFieldOps((prev) => {
                const keep: Record<string, FieldFilterOp> = {};
                next.forEach((k) => {
                  if (prev[k]) keep[k] = prev[k];
                });
                return keep;
              });
            }}`,
  );

  return next;
}

function wrapTableDataSource(src) {
  // dataSource={displayData} already sorted; if dataSource={dataSource} and applyHeaderSort exists,
  // change to dataSource={applyHeaderSort(dataSource)} only if not already wrapped and no displayData
  if (!src.includes('applyHeaderSort')) return src;
  if (src.includes('applyHeaderSort(')) return src;
  if (src.includes('dataSource={displayData}') || src.includes('dataSource={filteredData}')) {
    // ensure displayData uses applyHeaderSort — handled elsewhere
    return src;
  }
  if (src.includes('dataSource={dataSource}')) {
    return src.replace(
      'dataSource={dataSource}',
      'dataSource={applyHeaderSort(dataSource)}',
    );
  }
  return src;
}

for (const file of targets) {
  try {
    const rel = path.relative(process.cwd(), file);
    let src = fs.readFileSync(file, 'utf8');
    const before = src;

    src = patchDestructuring(src);
    src = wireFieldOpsAndHeaderMenu(src, file);
    src = insertVisibilityButton(src);
    src = wrapTableDataSource(src);

    // receipt already has ColumnVisibilityPanel — remove duplicate button if both
    if (src.includes('<ColumnVisibilityPanel') && src.includes('{columnVisibilityButton}')) {
      // remove standalone ColumnVisibilityPanel usage block
      src = src.replace(
        /\s*<ColumnVisibilityPanel[\s\S]*?\/>\s*/g,
        '\n',
      );
      // remove unused import if present
      src = src.replace(
        /import ColumnVisibilityPanel from '@\/components\/ColumnVisibilityPanel';\n?/,
        '',
      );
      // remove unused destructuring if any leftover
      src = src.replace(/\n\s*hiddenColumns,\s*\n\s*setHiddenColumns,\s*\n\s*columnVisibilityFields,\s*/g, '\n');
    }

    if (src !== before) {
      fs.writeFileSync(file, src);
      report.updated.push(rel);
    } else {
      report.skipped.push(rel);
    }
  } catch (e) {
    report.errors.push({ file, error: String(e) });
  }
}

console.log(JSON.stringify(report, null, 2));
