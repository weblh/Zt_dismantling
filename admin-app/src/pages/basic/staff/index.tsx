import React, { useCallback, useMemo, useState } from 'react';
import { Table, Button, Space, Input, Modal, Form, Select, message, Tooltip } from 'antd';
import {
  PlusOutlined, ExportOutlined, ImportOutlined, DeleteOutlined, EditOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import {
  listStaff,
  createStaff,
  updateStaff,
  removeStaff,
  type StaffRecord,
} from '@/utils/dictStore';
import { useBasicDictHydrate } from '@/hooks/useBasicDictHydrate';
import BasicJdySyncButton from '@/components/BasicJdySyncButton';
import BasicFuzzyFilter, {
  filterBasicRows,
  filterBasicRowsByFieldValues,
} from '@/components/BasicFuzzyFilter';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import { type ExcelColumn, type ImportMode, exportListRows } from '@/utils/excelIo';

const PAGE_LIST_KEY = 'basic.staff';

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'staffName', title: '姓名' },
  { key: 'roleType', title: '岗位类型' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];
const roleOptions = ['司磅员', '拆解员', '查验员', '生产人员'];

export default function Staff() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<StaffRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [selectedFields, setSelectedFields] = useState<string[]>(
    () => getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [],
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const keys = getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [];
    return Object.fromEntries(keys.map((key) => [key, '']));
  });
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffRecord | null>(null);
  const [form] = Form.useForm();

  const refresh = useBasicDictHydrate('staff', listStaff, setRows, setLoading);

  const dataSource = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(rows, fieldValues, selectedFields);
    }
    return filterBasicRows(rows, searchValue, selectedFields);
  }, [rows, searchValue, selectedFields, fieldValues]);

  const handleExport = () => {
    exportListRows({ allRows: dataSource, selectedRowKeys, columns: EXCEL_COLUMNS, fileName: '生产人员' });
  };

  const handleImportRows = async (imported: Record<string, unknown>[], _mode: ImportMode) => {
    let added = 0;
    imported.forEach((r) => {
      const staffName = String(r.staffName ?? '').trim();
      if (!staffName) return;
      createStaff({ staffName, roleType: String(r.roleType ?? '') });
      added += 1;
    });
    refresh();
    message.success(`导入完成：新增 ${added} 条`);
  };

  const handleOk = async () => {
    const values = await form.validateFields();
    if (editing) {
      updateStaff(editing.id, values);
      message.success('修改成功');
    } else {
      createStaff(values);
      message.success('提交成功');
    }
    refresh();
    setModalOpen(false);
    setEditing(null);
  };

  const handleEdit = useCallback((record: StaffRecord) => {
    setEditing(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  }, [form]);

  const defaultColumns: ColumnsType<StaffRecord> = useMemo(() => [
    { title: '姓名', dataIndex: 'staffName', width: 140 },
    { title: '岗位类型', dataIndex: 'roleType', width: 120 },
    { title: '提交人', dataIndex: 'submitter', width: 120, render: (t: string) => <span style={{ color: '#1890ff' }}>{t}</span> },
    { title: '提交时间', dataIndex: 'submitTime', width: 170 },
    { title: '更新时间', dataIndex: 'updateTime', width: 170 },
    {
      title: '操作',
      key: 'action',
      width: 90,
      render: (_: unknown, record: StaffRecord) => (
        <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)}>编辑</Button>
      ),
    },
  ], [handleEdit]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    resetColumnSettings,
  } = useListTableConfig<StaffRecord>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 900,
  });

  return (
    <div className="page-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: isMobile ? '10px 12px' : '12px 16px', background: '#fff', marginBottom: 8 }}>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setModalOpen(true); }} style={{ background: '#52c41a', borderColor: '#52c41a' }}>
            添加
          </Button>
          <BasicJdySyncButton onSynced={refresh} />
          <Button icon={<DeleteOutlined />} disabled={!selectedRowKeys.length} onClick={() => {
            removeStaff(selectedRowKeys.map(Number));
            setSelectedRowKeys([]);
            refresh();
            message.success('删除成功');
          }}>删除</Button>
          <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>导入</Button>
          <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选数据'}>
            <Button icon={<ExportOutlined />} onClick={handleExport}>
              {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
            </Button>
          </Tooltip>
          <Tooltip title="恢复默认列宽与列顺序">
            <Button
              icon={<ColumnWidthOutlined />}
              onClick={() => {
                resetColumnSettings();
                message.success('已重置列设置');
              }}
            >
              重置列设置
            </Button>
          </Tooltip>
        </Space>
        <Space wrap style={{ width: isMobile ? '100%' : undefined }}>
          <BasicFuzzyFilter
            fields={[{ key: 'staffName', label: '姓名' }, { key: 'roleType', label: '岗位类型' }]}
            keyword={searchValue}
            onKeywordChange={setSearchValue}
            selectedFields={selectedFields}
            onSelectedFieldsChange={(next) => {
              setSelectedFields(next);
              setPageSearchFieldKeys(PAGE_LIST_KEY, next);
            }}
            fieldValues={fieldValues}
            onFieldValuesChange={setFieldValues}
            optionSource={rows}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={refresh}
            refreshLoading={loading}
          />
        </Space>
      </div>
      <div style={{ padding: '0 16px 16px' }}>
        <Table
          rowKey="id"
          columns={columns}
          components={tableComponents}
          dataSource={dataSource}
          loading={loading}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
          pagination={withMobilePagination(isMobile, { pageSize: 20, showTotal: (t) => `共 ${t} 条` })}
          scroll={{ x: scrollX }}
        />
      </div>
      <Modal
        title={editing ? '编辑生产人员' : '添加生产人员'}
        open={modalOpen}
        onCancel={() => { setModalOpen(false); setEditing(null); }}
        onOk={handleOk}
        destroyOnClose
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="staffName" label="姓名" rules={[{ required: true, message: '请输入姓名' }]}>
            <Input placeholder="请输入姓名" />
          </Form.Item>
          <Form.Item name="roleType" label="岗位类型" initialValue="司磅员" rules={[{ required: true, message: '请选择岗位类型' }]}>
            <Select options={roleOptions.map((v) => ({ value: v, label: v }))} />
          </Form.Item>
        </Form>
      </Modal>
      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="生产人员"
        matchKeys={['staffName']}
        onImport={handleImportRows}
      />
    </div>
  );
}
