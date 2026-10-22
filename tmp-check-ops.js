const fs = require('fs');
const path = require('path');

function walk(d, a = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, a);
    else if (e.name === 'index.tsx') a.push(p);
  }
  return a;
}

const pages = walk('admin-app/src/pages');
const missing = [];
const has = [];
for (const f of pages) {
  const s = fs.readFileSync(f, 'utf8');
  if (!s.includes('<Table')) continue;
  const hasOp =
    s.includes("title: '操作'") ||
    s.includes('title: "操作"') ||
    s.includes('makeEditColumn');
  const rel = f.replace(/\\/g, '/');
  if (hasOp) has.push(rel);
  else missing.push(rel);
}
console.log('HAS', has.length);
console.log('MISSING', missing.length);
missing.forEach((m) => console.log(m));
