import React, { useCallback, useMemo, useState } from 'react';
import { Table, Button, Space, Input, Modal, Form, message, Tooltip } from 'antd';
import {
  PlusOutlined, ExportOutlined, ImportOutlined, DeleteOutlined,
  HistoryOutlined, EditOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import {
  listSalesmen,
  createSalesman,
  updateSalesman,
  type SalesmanRecord,
} from '@/utils/dictStore';
import { useBasicDictHydrate } from '@/hooks/useBasicDictHydrate';
import BasicJdySyncButton from '@/components/BasicJdySyncButton';
import {
  createBasicDictItem,
  deleteBasicDictRows,
  updateBasicDictItem,
} from '@/utils/basicDictOps';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import BasicFuzzyFilter, {
  filterBasicRows,
  filterBasicRowsByFieldValues,
} from '@/components/BasicFuzzyFilter';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import { type ExcelColumn, type ImportMode, exportListRows } from '@/utils/excelIo';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const PAGE_LIST_KEY = 'basic.salesman';

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'salesman', title: '业务员' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

export default function Salesman() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<SalesmanRecord[]>([]);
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
  const [editing, setEditing] = useState<SalesmanRecord | null>(null);
  const [form] = Form.useForm();

  const refresh = useBasicDictHydrate('salesman', listSalesmen, setRows, setLoading);

  const dataSource = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(rows, fieldValues, selectedFields, undefined, fieldOps);
    }
    return filterBasicRows(rows, searchValue, selectedFields);
  }, [rows, searchValue, selectedFields, fieldValues, fieldOps]);


  const handleExport = () => {
    exportListRows({
      allRows: dataSource,
      selectedRowKeys,
      columns: EXCEL_COLUMNS,
      fileName: '业务员',
    });
  };

  const handleImportRows = async (imported: Record<string, unknown>[], _mode: ImportMode) => {
    let added = 0;
    for (const r of imported) {
      const name = String(r.salesman ?? '').trim();
      if (!name) continue;
      try {
        await createBasicDictItem('salesman', name);
        added += 1;
      } catch {
        createSalesman(name);
        added += 1;
      }
    }
    await refresh();
    message.success(`导入完成：新增 ${added} 条`);
  };

  const openAdd = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = useCallback((record: SalesmanRecord) => {
    setEditing(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  }, [form]);

  const handleOk = async () => {
    const values = await form.validateFields();
    const name = String(values.salesman || '').trim();
    try {
      if (editing) {
        try {
          await updateBasicDictItem('salesman', editing.id, name);
        } catch {
          updateSalesman(editing.id, name);
        }
        message.success('修改成功');
      } else {
        try {
          await createBasicDictItem('salesman', name);
        } catch {
          createSalesman(name);
        }
        message.success('提交成功');
      }
      await refresh();
      setModalOpen(false);
    } catch (e) {
      message.error(e instanceof Error ? e.message : '保存失败');
    }
  };

  const handleDelete = async () => {
    if (!selectedRowKeys.length) return;
    try {
      await deleteBasicDictRows(
        'salesman',
        selectedRowKeys.map((k) => Number(k)),
      );
      setSelectedRowKeys([]);
      await refresh();
      message.success('删除成功');
    } catch {
      message.error('删除失败');
    }
  };

  const defaultColumns: ColumnsType<SalesmanRecord> = useMemo(() => [
    { title: '业务员', dataIndex: 'salesman', width: 200 },
    { title: '提交人', dataIndex: 'submitter', width: 120 },
    { title: '提交时间', dataIndex: 'submitTime', width: 160 },
    { title: '更新时间', dataIndex: 'updateTime', width: 160 },
    {
      title: '操作',
      key: 'action',
      width: 90,
      render: (_: unknown, record: SalesmanRecord) => (
        <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)}>编辑</Button>
      ),
    },
  ], [openEdit]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<SalesmanRecord>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 720,
  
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: isMobile ? '10px 12px' : '12px 16px', background: '#fff', borderBottom: '1px solid #f0f0f0' }}>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} onClick={openAdd}>添加</Button>
          <BasicJdySyncButton onSynced={refresh} />
          <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>导入</Button>
          <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
            <Button icon={<ExportOutlined />} onClick={handleExport}>
              {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
            </Button>
          </Tooltip>
          <Button
            icon={<DeleteOutlined />}
            disabled={!selectedRowKeys.length}
            onClick={() => void handleDelete()}
          >
            删除
          </Button>
          <Button icon={<HistoryOutlined />}>操作记录</Button>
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
            fields={[{ key: 'salesman', label: '业务员' }]}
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
      <div style={{ padding: isMobile ? 12 : 16 }}>
        <Table
          rowKey="id"
          columns={columns}
          components={tableComponents}
          dataSource={applyHeaderSort(dataSource)}
          loading={loading}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
          pagination={withMobilePagination(isMobile, { pageSize: 20, showTotal: (t) => `共 ${t} 条` })}
          bordered
          scroll={{ x: scrollX }}
          sticky={sticky}
        />
      </div>
      <Modal title={editing ? '编辑业务员' : '添加业务员'} open={modalOpen} onOk={handleOk} onCancel={() => setModalOpen(false)} destroyOnClose>
        <Form form={form} layout="vertical">
          <Form.Item name="salesman" label="业务员" rules={[{ required: true, message: '请输入业务员' }]}>
            <Input placeholder="请输入业务员姓名" />
          </Form.Item>
        </Form>
      </Modal>
      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="业务员"
        matchKeys={['salesman']}
        onImport={handleImportRows}
      />
    </div>
  );
}
