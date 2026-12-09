const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'admin-app/src/pages');
const files = [
  'production/scrapped-vehicle/index.tsx',
  'production/pick-top-photo/index.tsx',
  'production/comprehensive-disassembly/index.tsx',
  'production/inspection-photo/index.tsx',
  'business/payment-application/index.tsx',
];

const re =
  /\r?\n[ \t]*const dataSource = useMemo\(\(\) => \{[\s\S]*?filterBasicRows[\s\S]*?\}, \[[^\]]*\]\);\r?\n+/g;

for (const rel of files) {
  const p = path.join(root, rel);
  let s = fs.readFileSync(p, 'utf8');
  const matches = s.match(re) || [];
  s = s.replace(re, '\n');
  fs.writeFileSync(p, s);
  console.log(rel, 'removed', matches.length);
  if (/const dataSource = useMemo/.test(s)) console.log('  STILL HAS broken memo');
  if (/filterBasicRowsByFieldValues/.test(s)) console.log('  still has filterBasicRowsByFieldValues');
}
