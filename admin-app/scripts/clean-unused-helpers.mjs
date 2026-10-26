import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../app/pages');

function walk(d, acc = []) {
  for (const name of fs.readdirSync(d)) {
    const p = path.join(d, name);
    if (fs.statSync(p).isDirectory()) walk(p, acc);
    else if (p.endsWith('.tsx') && !p.includes('-form') && !p.includes('-detail')) acc.push(p);
  }
  return acc;
}

for (const fp of walk(root)) {
  let s = fs.readFileSync(fp, 'utf8');
  const before = s;
  const recordKeyCount = (s.match(/\brecordKey\b/g) || []).length;
  if (recordKeyCount === 1 && /function recordKey\(/.test(s)) {
    s = s.replace(/\nfunction recordKey\([^)]*\) \{\n  return[^\n]*\n\}\n/g, '\n');
  }
  if ((s.match(/\bdayjs\b/g) || []).length === 1) {
    s = s.replace(/import dayjs from 'dayjs';\r?\n/, '');
  }
  if (s !== before) {
    fs.writeFileSync(fp, s);
    console.log('cleaned', path.relative(root, fp));
  }
}
