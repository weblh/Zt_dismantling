const fs = require('fs');

function patchLedgerLike(filePath, itemType, titleText) {
  let s = fs.readFileSync(filePath, 'utf8');
  if (s.includes('makeEditColumn')) {
    console.log('SKIP', filePath);
    return;
  }

  if (!s.includes("from '@/components/TableEditColumn'")) {
    s = s.replace(
      /from 'antd\/es\/table';/,
      "from 'antd/es/table';\nimport { makeEditColumn } from '@/components/TableEditColumn';",
    );
  }
  if (!s.includes("from 'dayjs'") && !s.includes('from "dayjs"')) {
    s = s.replace(
      "import { makeEditColumn } from '@/components/TableEditColumn';",
      "import { makeEditColumn } from '@/components/TableEditColumn';\nimport dayjs from 'dayjs';",
    );
  }

  s = s.replace(`const columns: ColumnsType<${itemType}>`, `const baseColumns: ColumnsType<${itemType}>`);

  // insert dataSource + editing after searchValue or selectedRowKeys
  if (!s.includes('useState(mockData)')) {
    s = s.replace(
      /const \[searchValue, setSearchValue\] = useState\(''\);/,
      `const [searchValue, setSearchValue] = useState('');\n  const [dataSource, setDataSource] = useState(mockData);`,
    );
  }
  if (!s.includes('const [editing,')) {
    s = s.replace(
      'const [modalOpen, setModalOpen] = useState(false);',
      `const [modalOpen, setModalOpen] = useState(false);\n  const [editing, setEditing] = useState<${itemType} | null>(null);`,
    );
  }

  s = s.replace(
    /const handleAdd = \(\) => \{\s*form\.resetFields\(\);\s*setModalOpen\(true\);\s*\};/,
    `const handleAdd = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const handleEdit = (record: ${itemType}) => {
    setEditing(record);
    form.setFieldsValue({
      ...record,
      deliveryDate: (record as any).deliveryDate ? dayjs((record as any).deliveryDate) : undefined,
    });
    setModalOpen(true);
  };

  const columns: ColumnsType<${itemType}> = [...baseColumns, makeEditColumn<${itemType}>(handleEdit)];`,
  );

  s = s.replace('dataSource={mockData}', 'dataSource={dataSource}');

  // modal cancel
  s = s.replace(
    /onCancel=\{\(\) => setModalOpen\(false\)\}/,
    `onCancel={() => { setEditing(null); setModalOpen(false); }}`,
  );

  // title h2
  const titleRe = new RegExp(`(<h2[^>]*>)${titleText}(<\\/h2>)`);
  s = s.replace(titleRe, `$1{editing ? '编辑${titleText}' : '${titleText}'}$2`);

  // enhance handleModalOk if present
  if (s.includes('const handleModalOk') && !s.includes('if (editing)')) {
    s = s.replace(
      /const handleModalOk = async \(saveDraft: boolean\) => \{[\s\S]*?message\.success\(saveDraft \? '草稿保存成功' : '提交成功'\);\s*setModalOpen\(false\);/,
      `const handleModalOk = async (saveDraft: boolean) => {
    try {
      const values = await form.validateFields();
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const payload = {
        ...values,
        deliveryDate: values.deliveryDate?.format?.('YYYY-MM-DD HH:mm:ss') || values.deliveryDate || '',
        updateTime: now,
      };
      if (editing) {
        setDataSource((prev) => prev.map((r) => (r.key === editing.key ? { ...r, ...payload } : r)));
        message.success(saveDraft ? '草稿保存成功' : '修改成功');
      } else {
        setDataSource((prev) => [{
          key: String(Date.now()),
          submitter: '系统',
          submitTime: now,
          ...payload,
        } as ${itemType}, ...prev]);
        message.success(saveDraft ? '草稿保存成功' : '提交成功');
      }
      setEditing(null);
      setModalOpen(false);`,
    );
  }

  fs.writeFileSync(filePath, s);
  console.log('OK', filePath);
}

patchLedgerLike(
  'admin-app/src/pages/sales/finished-product-ledger/index.tsx',
  'LedgerItem',
  '成品销售台账',
);
patchLedgerLike(
  'admin-app/src/pages/sales/part-approval/index.tsx',
  'ApprovalItem',
  '配件销售审批单1',
);
patchLedgerLike(
  'admin-app/src/pages/sales/finished-product-approval/index.tsx',
  'ApprovalItem',
  '成品销售审批单',
);
