import React, { useCallback, useMemo, useState } from 'react';
import { Table, Button, Space, Input, Modal, Form, message, Tooltip } from 'antd';
import {
  PlusOutlined, ExportOutlined, ImportOutlined, DeleteOutlined,
  EditOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { listSuppliers, createSupplier, updateSupplier, type SupplierRecord } from '@/utils/supplierStore';
import { deleteBasicDictRows } from '@/utils/basicDictOps';
import { useBasicDictHydrate } from '@/hooks/useBasicDictHydrate';
import BasicJdySyncButton from '@/components/BasicJdySyncButton';
import BasicFuzzyFilter, { filterBasicRows, filterBasicRowsByFieldValues } from '@/components/BasicFuzzyFilter';
import { offerSettlementCascadeFromSupplier } from '@/components/SettlementCascadeConfirm';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import { type ExcelColumn, type ImportMode, exportListRows } from '@/utils/excelIo';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const PAGE_LIST_KEY = 'basic.supplier';

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'supplierName', title: '供应商名称' },
  { key: 'contactPhone', title: '联系电话' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

export default function Supplier() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<SupplierRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [selectedFields, setSelectedFields] = useState<string[]>(
    () => getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [],
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const keys = getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [];
    return Object.fromEntries(keys.map((key) => [key, '']));
  });
  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierRecord | null>(null);
  const [form] = Form.useForm();

  const refresh = useBasicDictHydrate('supplier', listSuppliers, setRows, setLoading);

  const dataSource = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(rows, fieldValues, selectedFields, undefined, fieldOps);
    }
    return filterBasicRows(rows, searchValue, selectedFields);
  }, [rows, searchValue, selectedFields, fieldValues, fieldOps]);


  const handleExport = () => {
    exportListRows({ allRows: dataSource, selectedRowKeys, columns: EXCEL_COLUMNS, fileName: '供应商' });
  };

  const handleImportRows = async (imported: Record<string, unknown>[], _mode: ImportMode) => {
    let added = 0;
    imported.forEach((r) => {
      const supplierName = String(r.supplierName ?? '').trim();
      if (!supplierName) return;
      createSupplier({ supplierName, contactPhone: String(r.contactPhone ?? '') });
      added += 1;
    });
    refresh();
    message.success(`导入完成：新增 ${added} 条`);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    if (editing) {
      const oldName = editing.supplierName || '';
      updateSupplier(editing.id, values);
      message.success('修改成功');
      refresh();
      setModalOpen(false);
      setEditing(null);
      const newName = String(values.supplierName || '').trim();
      if (oldName.trim() && newName && oldName.trim() !== newName) {
        try {
          await offerSettlementCascadeFromSupplier({ oldName, newName });
        } catch {
          // 级联失败不回滚源头
        }
      }
      return;
    }
    createSupplier(values);
    message.success('提交成功');
    refresh();
    setModalOpen(false);
    setEditing(null);
  };

  const handleEdit = useCallback((record: SupplierRecord) => {
    setEditing(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  }, [form]);

  const defaultColumns: ColumnsType<SupplierRecord> = useMemo(() => [
    { title: '供应商名称', dataIndex: 'supplierName', width: 200 },
    { title: '联系电话', dataIndex: 'contactPhone', width: 150 },
    { title: '提交人', dataIndex: 'submitter', width: 120, render: (t: string) => <span style={{ color: '#1890ff' }}>{t}</span> },
    { title: '提交时间', dataIndex: 'submitTime', width: 170 },
    { title: '更新时间', dataIndex: 'updateTime', width: 170 },
    {
      title: '操作',
      key: 'action',
      width: 90,
      render: (_: unknown, record: SupplierRecord) => (
        <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)}>编辑</Button>
      ),
    },
  ], [handleEdit]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<SupplierRecord>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 900,
  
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
      optionSource: dataSource,
      excludeKeys: ['action'],
    },
  });

  return (
    <div className="page-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: isMobile ? '10px 12px' : '12px 16px', background: '#fff', marginBottom: 8 }}>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setModalOpen(true); }} style={{ background: '#52c41a', borderColor: '#52c41a' }}>
            添加
          </Button>
          <BasicJdySyncButton onSynced={refresh} />
          <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>导入</Button>
          <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
            <Button icon={<ExportOutlined />} onClick={handleExport}>
              {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
            </Button>
          </Tooltip>
          <Button icon={<DeleteOutlined />} disabled={!selectedRowKeys.length} onClick={() => {
            void (async () => {
              await deleteBasicDictRows('supplier', selectedRowKeys.map(Number));
              setSelectedRowKeys([]);
              await refresh();
              message.success('删除成功');
            })();
          }}>删除</Button>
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
            fields={[{ key: 'supplierName', label: '供应商名称' }, { key: 'contactPhone', label: '联系电话' }]}
            keyword={searchValue}
            onKeywordChange={setSearchValue}
            selectedFields={selectedFields}
            onSelectedFieldsChange={(next) => {
              setSelectedFields(next);
              setPageSearchFieldKeys(PAGE_LIST_KEY, next);
              setFieldOps((prev) => {
                const keep: Record<string, FieldFilterOp> = {};
                next.forEach((k) => {
                  if (prev[k]) keep[k] = prev[k];
                });
                return keep;
              });
            }}
            fieldValues={fieldValues}
            onFieldValuesChange={setFieldValues}
            optionSource={rows}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={refresh}
            refreshLoading={loading}
          />
            {columnVisibilityButton}
        </Space>
      </div>
      <div style={{ padding: '0 16px 16px' }}>
        <Table
          rowKey="id"
          columns={columns}
          components={tableComponents}
          dataSource={applyHeaderSort(dataSource)}
          loading={loading}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
          pagination={withMobilePagination(isMobile, { showSizeChanger: true, showTotal: (t) => `共 ${t} 条`, pageSize: 20 })}
          bordered
          scroll={{ x: scrollX }}
          sticky={sticky}
        />
      </div>
      <Modal
        title={editing ? '编辑供应商' : '供应商基础资料'}
        open={modalOpen}
        onCancel={() => { setModalOpen(false); setEditing(null); }}
        onOk={handleSubmit}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="supplierName" label="供应商名称" rules={[{ required: true, message: '请输入供应商名称' }]}>
            <Input placeholder="请输入供应商名称" />
          </Form.Item>
          <Form.Item name="contactPhone" label="联系电话">
            <Input placeholder="请输入联系电话" />
          </Form.Item>
        </Form>
      </Modal>
      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="供应商"
        matchKeys={['supplierName']}
        onImport={handleImportRows}
      />
    </div>
  );
}
