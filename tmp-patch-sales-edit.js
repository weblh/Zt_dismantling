const fs = require('fs');

const files = [
  'admin-app/src/pages/sales/part-ledger/index.tsx',
  'admin-app/src/pages/sales/part-approval/index.tsx',
  'admin-app/src/pages/sales/finished-product-ledger/index.tsx',
  'admin-app/src/pages/sales/finished-product-approval/index.tsx',
  'admin-app/src/pages/kingdee/voucher/index.tsx',
  'admin-app/src/pages/kingdee/retail-transfer/index.tsx',
];

function patch(filePath) {
  let s = fs.readFileSync(filePath, 'utf8');
  if (s.includes('makeEditColumn')) {
    console.log('SKIP', filePath);
    return;
  }
  if (!s.includes('<Table')) {
    console.log('NO TABLE', filePath);
    return;
  }

  if (!s.includes("from '@/components/TableEditColumn'")) {
    if (s.includes("from 'antd/es/table';")) {
      s = s.replace(
        /from 'antd\/es\/table';/,
        "from 'antd/es/table';\nimport { makeEditColumn } from '@/components/TableEditColumn';",
      );
    } else {
      s = s.replace(
        /(import type \{ ColumnsType \} from 'antd\/es\/table';)/,
        "$1\nimport { makeEditColumn } from '@/components/TableEditColumn';",
      );
      if (!s.includes('makeEditColumn')) {
        // insert after first import block
        s = s.replace(
          /(import .+\n)/,
          "$1import { makeEditColumn } from '@/components/TableEditColumn';\n",
        );
      }
    }
  }

  const typeMatch = s.match(/interface (\w+)\s*\{/);
  const itemType = typeMatch ? typeMatch[1] : null;
  if (!itemType) {
    console.log('NO TYPE', filePath);
    return;
  }

  const rowKey = s.includes('rowKey="key"') || s.includes("rowKey: 'key'") ? 'key' : 'id';

  if (s.includes(`const columns: ColumnsType<${itemType}>`)) {
    s = s.replace(`const columns: ColumnsType<${itemType}>`, `const baseColumns: ColumnsType<${itemType}>`);
  } else if (s.includes('const columns: ColumnsType<')) {
    s = s.replace(/const columns: ColumnsType</, 'const baseColumns: ColumnsType<');
  } else {
    console.log('NO COLUMNS CONST', filePath);
    // still try dynamic columns inside component
  }

  // state
  if (!s.includes('const [editing,')) {
    if (s.includes('const [modalOpen, setModalOpen]')) {
      s = s.replace(
        'const [modalOpen, setModalOpen] = useState(false);',
        `const [modalOpen, setModalOpen] = useState(false);\n  const [editing, setEditing] = useState<${itemType} | null>(null);`,
      );
    } else if (s.includes('const [addModalOpen, setAddModalOpen]')) {
      s = s.replace(
        'const [addModalOpen, setAddModalOpen] = useState(false);',
        `const [addModalOpen, setAddModalOpen] = useState(false);\n  const [editing, setEditing] = useState<${itemType} | null>(null);`,
      );
    } else if (s.includes('const [addOpen, setAddOpen]')) {
      s = s.replace(
        'const [addOpen, setAddOpen] = useState(false);',
        `const [addOpen, setAddOpen] = useState(false);\n  const [editing, setEditing] = useState<${itemType} | null>(null);`,
      );
    }
  }

  // ensure dataSource state if using mockData directly
  if (s.includes('dataSource={mockData}') && !s.includes('useState(mockData)')) {
    // add dataSource state near other useState
    s = s.replace(
      /const \[searchValue, setSearchValue\] = useState\(''\);/,
      `const [searchValue, setSearchValue] = useState('');\n  const [dataSource, setDataSource] = useState(mockData);`,
    );
    s = s.replace('dataSource={mockData}', 'dataSource={dataSource}');
  }

  const openSetter = s.includes('setModalOpen(true)')
    ? 'setModalOpen'
    : s.includes('setAddModalOpen(true)')
      ? 'setAddModalOpen'
      : 'setAddOpen';
  const openState = openSetter.replace('set', '').replace(/^./, (c) => c.toLowerCase());
  // setModalOpen -> modalOpen; rough:
  const openVar = openSetter === 'setModalOpen' ? 'modalOpen' : openSetter === 'setAddModalOpen' ? 'addModalOpen' : 'addOpen';

  if (!s.includes('makeEditColumn<')) {
    const inject = `
  const handleEdit = (record: ${itemType}) => {
    setEditing(record);
    form.setFieldsValue(record);
    ${openSetter}(true);
  };

  const tableColumns: ColumnsType<${itemType}> = [...baseColumns, makeEditColumn<${itemType}>(handleEdit)];
`;
    if (s.includes('const handleAdd')) {
      s = s.replace('const handleAdd', inject + '\n  const handleAdd');
    } else if (s.includes('return (')) {
      s = s.replace(/\n  return \(/, `\n${inject}\n  return (`);
    }
    // use tableColumns in Table
    s = s.replace(/columns=\{columns\}/g, 'columns={tableColumns}');
  }

  // handleAdd clear editing
  s = s.replace(
    /const handleAdd = \(\) => \{\s*form\.resetFields\(\);\s*setModalOpen\(true\);/,
    `const handleAdd = () => {\n    setEditing(null);\n    form.resetFields();\n    setModalOpen(true);`,
  );
  s = s.replace(
    /const handleAdd = \(\) => \{\s*form\.resetFields\(\);\s*setAddModalOpen\(true\);/,
    `const handleAdd = () => {\n    setEditing(null);\n    form.resetFields();\n    setAddModalOpen(true);`,
  );

  // title updates for custom h2 titles inside modal
  s = s.replace(
    /(<h2[^>]*>)([^<]+)(<\/h2>)/,
    (_m, a, title, c) => `${a}{editing ? '编辑${title.trim()}' : '${title.trim()'}${c}`,
  );

  fs.writeFileSync(filePath, s);
  console.log('PATCHED', filePath, { openVar, rowKey });
}

for (const f of files) {
  if (fs.existsSync(f)) {
    try {
      patch(f);
    } catch (e) {
      console.error('ERR', f, e.message);
    }
  } else console.log('MISSING', f);
}
