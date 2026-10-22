const fs = require('fs');
const path = require('path');

const files = [
  'admin-app/src/pages/agriculture/recycle-certificate-daily/index.tsx',
  'admin-app/src/pages/agriculture/recycle-certificate-ledger/index.tsx',
];

function patchFile(filePath) {
  let s = fs.readFileSync(filePath, 'utf8');
  if (s.includes('makeEditColumn')) {
    console.log('SKIP already', filePath);
    return;
  }
  if (!s.includes('<Table') || !s.includes('const columns:')) {
    console.log('SKIP no table/columns', filePath);
    return;
  }

  // import
  if (!s.includes("from '@/components/TableEditColumn'")) {
    s = s.replace(
      /from 'antd\/es\/table';/,
      "from 'antd/es/table';\nimport { makeEditColumn } from '@/components/TableEditColumn';",
    );
  }

  // rename columns
  s = s.replace(/const columns: ColumnsType</g, 'const baseColumns: ColumnsType<');

  // detect item type from interface
  const typeMatch = s.match(/interface (\w+)\s*\{/);
  const itemType = typeMatch ? typeMatch[1] : 'any';

  // add editing state after addOpen / formVisible patterns
  if (s.includes('const [addOpen, setAddOpen]')) {
    s = s.replace(
      'const [addOpen, setAddOpen] = useState(false);',
      `const [addOpen, setAddOpen] = useState(false);\n  const [editing, setEditing] = useState<${itemType} | null>(null);`,
    );
  } else if (s.includes('const [modalOpen, setModalOpen]')) {
    s = s.replace(
      'const [modalOpen, setModalOpen] = useState(false);',
      `const [modalOpen, setModalOpen] = useState(false);\n  const [editing, setEditing] = useState<${itemType} | null>(null);`,
    );
  }

  // inject handleEdit + columns before handleSearch or return
  if (!s.includes('makeEditColumn<')) {
    const inject = `
  const handleEdit = (record: ${itemType}) => {
    setEditing(record);
    form.setFieldsValue(record);
    setAddOpen(true);
  };

  const columns: ColumnsType<${itemType}> = [...baseColumns, makeEditColumn<${itemType}>(handleEdit)];
`;
    if (s.includes('const handleSearch')) {
      s = s.replace('const handleSearch', inject + '\n  const handleSearch');
    } else if (s.includes('const handleSubmit')) {
      s = s.replace('const handleSubmit', inject + '\n  const handleSubmit');
    } else {
      // before return
      s = s.replace(/\n  return \(/, `\n${inject}\n  return (`);
    }
  }

  // update Add button to clear editing
  s = s.replace(
    /onClick=\{\(\) => setAddOpen\(true\)\}/g,
    'onClick={() => { setEditing(null); form.resetFields(); setAddOpen(true); }}',
  );

  // update submit to write dataSource
  if (s.includes('form.validateFields().then(() => {') && s.includes("message.success('提交成功')")) {
    s = s.replace(
      /form\.validateFields\(\)\.then\(\(\) => \{\s*message\.success\('提交成功'\);\s*setAddOpen\(false\);\s*form\.resetFields\(\);\s*\}\);/,
      `form.validateFields().then((values) => {
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      if (editing) {
        setDataSource((prev) => prev.map((r) => (r.id === editing.id ? { ...r, ...values, updateTime: now } : r)));
        message.success('修改成功');
      } else {
        const row = { id: Date.now(), ...values, submitter: '系统', submitTime: now, updateTime: now } as ${itemType};
        setDataSource((prev) => [row, ...prev]);
        message.success('提交成功');
      }
      setEditing(null);
      setAddOpen(false);
      form.resetFields();
    });`,
    );
  }

  // modal onCancel clear editing
  s = s.replace(
    /onCancel=\{\(\) => \{ setAddOpen\(false\); form\.resetFields\(\); \}\}/g,
    'onCancel={() => { setEditing(null); setAddOpen(false); form.resetFields(); }}',
  );

  // modal titles: wrap with editing ternary when title="..."
  s = s.replace(/title="([^"]+)"(\s+open=\{addOpen\})/g, (_m, title, rest) => {
    return `title={editing ? '编辑${title}' : '${title}'}${rest}`;
  });

  fs.writeFileSync(filePath, s);
  console.log('PATCHED', filePath);
}

for (const f of files) {
  if (fs.existsSync(f)) patchFile(f);
  else console.log('MISSING FILE', f);
}
