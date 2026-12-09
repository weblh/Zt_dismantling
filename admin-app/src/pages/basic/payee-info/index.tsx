import React, { useCallback, useMemo, useState } from 'react';
import { Table, Button, Space, Input, Modal, Form, message, Tooltip } from 'antd';
import {
  PlusOutlined, ExportOutlined, ImportOutlined, DeleteOutlined,
  HistoryOutlined, EditOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { listPayees, createPayee, updatePayee, type PayeeRecord } from '@/utils/payeeStore';
import { useBasicDictHydrate } from '@/hooks/useBasicDictHydrate';
import BasicJdySyncButton from '@/components/BasicJdySyncButton';
import { deleteBasicDictRows } from '@/utils/basicDictOps';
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
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const PAGE_LIST_KEY = 'basic.payee-info';

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'payeeUnit', title: '收款单位' },
  { key: 'payeeAccount', title: '收款账号' },
  { key: 'openingBank', title: '开户行' },
  { key: 'bankCode', title: '银行行号' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

export default function PayeeInfo() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<PayeeRecord[]>([]);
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
  const [editing, setEditing] = useState<PayeeRecord | null>(null);
  const [form] = Form.useForm();

  const refresh = useBasicDictHydrate('payee-info', listPayees, setRows, setLoading);

  const dataSource = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(rows, fieldValues, selectedFields, undefined, fieldOps);
    }
    return filterBasicRows(rows, searchValue, selectedFields);
  }, [rows, searchValue, selectedFields, fieldValues, fieldOps]);


  const handleExport = () => {
    exportListRows({ allRows: dataSource, selectedRowKeys, columns: EXCEL_COLUMNS, fileName: '收款信息' });
  };

  const handleImportRows = async (imported: Record<string, unknown>[], _mode: ImportMode) => {
    let added = 0;
    imported.forEach((r) => {
      const payeeUnit = String(r.payeeUnit ?? '').trim();
      if (!payeeUnit) return;
      createPayee({
        payeeUnit,
        payeeAccount: String(r.payeeAccount ?? ''),
        openingBank: String(r.openingBank ?? ''),
        bankCode: String(r.bankCode ?? ''),
      });
      added += 1;
    });
    refresh();
    message.success(`导入完成：新增 ${added} 条`);
  };

  const handleAdd = () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
  };

  const handleEdit = useCallback((record: PayeeRecord) => {
    setEditing(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  }, [form]);

  const handleModalOk = async (saveDraft: boolean) => {
    try {
      const values = await form.validateFields();
      if (editing) {
        updatePayee(editing.id, values);
        message.success(saveDraft ? '草稿已更新' : '修改成功');
      } else {
        createPayee(values);
        message.success(saveDraft ? '草稿保存成功' : '提交成功');
      }
      refresh();
      setModalOpen(false);
      setEditing(null);
    } catch {
      message.error('请填写必要信息');
    }
  };

  const handleDelete = () => {
    if (selectedRowKeys.length === 0) {
      message.warning('请先选择要删除的数据');
      return;
    }
    void (async () => {
      await deleteBasicDictRows('payee-info', selectedRowKeys.map(Number));
      setSelectedRowKeys([]);
      await refresh();
      message.success('删除成功');
    })();
  };

  const defaultColumns: ColumnsType<PayeeRecord> = useMemo(() => [
    { title: '收款单位', dataIndex: 'payeeUnit', width: 150 },
    { title: '收款账号', dataIndex: 'payeeAccount', width: 200 },
    { title: '开户行', dataIndex: 'openingBank', width: 200 },
    { title: '银行行号', dataIndex: 'bankCode', width: 120 },
    { title: '提交人', dataIndex: 'submitter', width: 120, render: (text: string) => <a style={{ color: '#1890ff' }}>{text}</a> },
    { title: '提交时间', dataIndex: 'submitTime', width: 180, sorter: true },
    { title: '更新时间', dataIndex: 'updateTime', width: 180 },
    {
      title: '操作',
      key: 'action',
      width: 90,
      fixed: 'right' as const,
      render: (_: unknown, record: PayeeRecord) => (
        <Button type="link" size="small" icon={<EditOutlined />} onClick={() => handleEdit(record)}>
          编辑
        </Button>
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
    } = useListTableConfig<PayeeRecord>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 1250,
  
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
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          padding: isMobile ? '10px 12px' : '12px 16px',
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
        }}
      >
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>添加</Button>
          <BasicJdySyncButton onSynced={refresh} />
          <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>导入</Button>
          <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
            <Button icon={<ExportOutlined />} onClick={handleExport}>
              {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
            </Button>
          </Tooltip>
          <Button icon={<DeleteOutlined />} disabled={selectedRowKeys.length === 0} onClick={handleDelete}>删除</Button>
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
            fields={[
              { key: 'payeeUnit', label: '收款单位' },
              { key: 'payeeAccount', label: '收款账号' },
              { key: 'openingBank', label: '开户行' },
              { key: 'bankCode', label: '银行行号' },
            ]}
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

      <div style={{ padding: 16 }}>
        <Table
          rowKey="id"
          columns={columns}
          components={tableComponents}
          dataSource={applyHeaderSort(dataSource)}
          loading={loading}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
          pagination={withMobilePagination(isMobile, { showSizeChanger: true, showTotal: (t) => `共 ${t} 条`, pageSize: 20 })}
          bordered
          size="middle"
          scroll={{ x: scrollX }}
          sticky={sticky}
        />
      </div>

      <Modal
        title={null}
        open={modalOpen}
        onCancel={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        footer={null}
        width={720}
        destroyOnClose
      >
        <div style={{ padding: '0 24px' }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 24, color: '#333' }}>
            {editing ? '编辑收款人信息' : '收款人信息'}
          </h2>
          <Form form={form} layout="vertical">
            <Form.Item name="payeeUnit" label="收款单位" rules={[{ required: true, message: '请输入收款单位' }]}>
              <Input placeholder="请输入收款单位" />
            </Form.Item>
            <Form.Item name="payeeAccount" label="收款账号" rules={[{ required: true, message: '请输入收款账号' }]}>
              <Input placeholder="请输入收款账号" />
            </Form.Item>
            <Form.Item name="openingBank" label="开户行" rules={[{ required: true, message: '请输入开户行' }]}>
              <Input placeholder="请输入开户行" />
            </Form.Item>
            <Form.Item name="bankCode" label="银行行号">
              <Input placeholder="请输入银行行号" />
            </Form.Item>
            <div style={{ display: 'flex', gap: 16, paddingTop: 24, borderTop: '1px solid #f0f0f0', marginTop: 16 }}>
              <Button type="primary" size="large" onClick={() => handleModalOk(false)} style={{ minWidth: 120 }}>
                {editing ? '保存' : '提交'}
              </Button>
              <Button size="large" onClick={() => handleModalOk(true)} style={{ minWidth: 120 }}>保存草稿</Button>
            </div>
          </Form>
        </div>
      </Modal>
      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="收款信息"
        matchKeys={['payeeUnit', 'payeeAccount']}
        onImport={handleImportRows}
      />
    </div>
  );
}
