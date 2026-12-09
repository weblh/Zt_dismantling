import fs from 'node:fs';
import path from 'node:path';

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk('src');
const report = [];

for (const file of files) {
  let t = fs.readFileSync(file, 'utf8');
  const before = t;

  // 1) fieldOps wrongly nested inside fieldValues useState initializer
  t = t.replace(
    /return Object\.fromEntries\(keys\.map\(\(key\) => \[key, ''\]\)\);\s*\n\s*const \[fieldOps, setFieldOps\] = useState<Record<string, FieldFilterOp>>\(\{\}\);\s*\n(\s*)\}\);/g,
    "return Object.fromEntries(keys.map((key) => [key, '']));\n$1});\n  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});",
  );

  // 2) Ensure FieldFilterOp import if fieldOps used
  if (/\bfieldOps\b/.test(t) && !/FieldFilterOp/.test(t)) {
    const lines = t.split('\n');
    let lastImport = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^import\s/.test(lines[i])) lastImport = i;
    }
    if (lastImport >= 0) {
      lines.splice(lastImport + 1, 0, "import type { FieldFilterOp } from '@/utils/fieldFilterOps';");
      t = lines.join('\n');
    }
  }

  // 3) If fieldOps referenced but state missing, insert after fieldValues state
  if (/\bfieldOps\b/.test(t) && !/const \[fieldOps, setFieldOps\]/.test(t)) {
    t = t.replace(
      /(const \[fieldValues, setFieldValues\] = useState<Record<string, string>>\([\s\S]*?\}\);)/,
      "$1\n  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});",
    );
  }

  // 4) Remove applyHeaderSort from filter useMemos that appear BEFORE useListTableConfig
  //    Replace with plain filter; sorting applied at Table via applyHeaderSort(...)
  const hookIdx = t.search(/=\s*useListTableConfig/);
  if (hookIdx > 0) {
    const head = t.slice(0, hookIdx);
    const tail = t.slice(hookIdx);
    const head2 = head
      .replace(/return applyHeaderSort\((filterBasicRowsByFieldValues\([\s\S]*?\))\);/g, 'return $1;')
      .replace(/return applyHeaderSort\((filterBasicRows\([\s\S]*?\))\);/g, 'return $1;')
      .replace(
        /return applyHeaderSort\((dedupeSalesApprovalRows\([\s\S]*?\))\);/g,
        'return $1;',
      )
      // clean deps that only needed applyHeaderSort early
      .replace(
        /, fieldOps, applyHeaderSort\]\);/g,
        ', fieldOps]);',
      )
      .replace(
        /\[dataSource, searchValue, selectedFields, fieldValues, fieldOps, applyHeaderSort\]/g,
        '[dataSource, searchValue, selectedFields, fieldValues, fieldOps]',
      )
      .replace(
        /\[rows, searchValue, selectedFields, fieldValues, fieldOps, applyHeaderSort\]/g,
        '[rows, searchValue, selectedFields, fieldValues, fieldOps]',
      );
    t = head2 + tail;
  }

  // 5) Table dataSource={x} -> applyHeaderSort(x) when applyHeaderSort is destructured and not already wrapped
  if (t.includes('applyHeaderSort') && t.includes('columnVisibilityButton')) {
    t = t.replace(
      /dataSource=\{(?!applyHeaderSort\()(displayData|dataSource|filteredData|tableData|items|rows)\}/g,
      'dataSource={applyHeaderSort($1)}',
    );
    // avoid double wrap
    t = t.replace(/applyHeaderSort\(applyHeaderSort\(([^)]+)\)\)/g, 'applyHeaderSort($1)');
  }

  // 6) Fix ugly destructuring formatting
  t = t.replace(
    /resetColumnSettings,columnVisibilityButton,applyHeaderSort,/g,
    'resetColumnSettings,\n    columnVisibilityButton,\n    applyHeaderSort,',
  );

  // 7) payment-application style: fieldOps inserted after unrelated line? check nested again
  t = t.replace(
    /(return Object\.fromEntries\([^\n]+\);)\s*const \[fieldOps, setFieldOps\] = useState<Record<string, FieldFilterOp>>\(\{\}\);\s*(\n\s*\}\);)/g,
    '$1$2\n  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});',
  );

  if (t !== before) {
    fs.writeFileSync(file, t);
    report.push(path.relative(process.cwd(), file));
  }
}

console.log(JSON.stringify({ fixed: report.length, files: report }, null, 2));
