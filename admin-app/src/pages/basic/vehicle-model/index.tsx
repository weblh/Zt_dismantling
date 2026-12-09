import React, { useCallback, useMemo, useState } from 'react';
import { Table, Button, Space, Input, Modal, Form, message, Tooltip } from 'antd';
import {
  PlusOutlined, ExportOutlined, ImportOutlined, DeleteOutlined,
  HistoryOutlined, EditOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import {
  listVehicleModels,
  createVehicleModel,
  updateVehicleModel,
  type VehicleModelRecord,
} from '@/utils/dictStore';
import { useBasicDictHydrate } from '@/hooks/useBasicDictHydrate';
import BasicJdySyncButton from '@/components/BasicJdySyncButton';
import { deleteBasicDictRows } from '@/utils/basicDictOps';
import BasicFuzzyFilter, { filterBasicRows, filterBasicRowsByFieldValues } from '@/components/BasicFuzzyFilter';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import { type ExcelColumn, type ImportMode, exportListRows } from '@/utils/excelIo';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const PAGE_LIST_KEY = 'basic.vehicle-model';

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'vehicleModel', title: '车辆型号' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

export default function VehicleModel() {
  const isMobile = useIsMobile();
  const [rows, setRows] = useState<VehicleModelRecord[]>([]);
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
  const [editing, setEditing] = useState<VehicleModelRecord | null>(null);
  const [form] = Form.useForm();

  const refresh = useBasicDictHydrate('vehicle-model', listVehicleModels, setRows, setLoading);

  const dataSource = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(rows, fieldValues, selectedFields, undefined, fieldOps);
    }
    return filterBasicRows(rows, searchValue, selectedFields);
  }, [rows, searchValue, selectedFields, fieldValues, fieldOps]);


  const handleExport = () => {
    exportListRows({ allRows: dataSource, selectedRowKeys, columns: EXCEL_COLUMNS, fileName: '车辆型号' });
  };

  const handleImportRows = async (imported: Record<string, unknown>[], _mode: ImportMode) => {
    let added = 0;
    imported.forEach((r) => {
      const name = String(r.vehicleModel ?? '').trim();
      if (!name) return;
      createVehicleModel(name);
      added += 1;
    });
    refresh();
    message.success(`导入完成：新增 ${added} 条`);
  };

  const handleEdit = useCallback((record: VehicleModelRecord) => {
    setEditing(record);
    form.setFieldsValue(record);
    setModalOpen(true);
  }, [form]);

  const defaultColumns: ColumnsType<VehicleModelRecord> = useMemo(() => [
    { title: '车辆型号', dataIndex: 'vehicleModel', width: 150 },
    { title: '提交人', dataIndex: 'submitter', width: 120, render: (t: string) => <a style={{ color: '#1890ff' }}>{t}</a> },
    { title: '提交时间', dataIndex: 'submitTime', width: 180 },
    { title: '更新时间', dataIndex: 'updateTime', width: 180 },
    {
      title: '操作',
      key: 'action',
      width: 90,
      render: (_: unknown, record: VehicleModelRecord) => (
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
    } = useListTableConfig<VehicleModelRecord>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 800,
  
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
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(null); form.resetFields(); setModalOpen(true); }}>添加</Button>
          <BasicJdySyncButton onSynced={refresh} />
          <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>导入</Button>
          <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
            <Button icon={<ExportOutlined />} onClick={handleExport}>
              {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
            </Button>
          </Tooltip>
          <Button icon={<DeleteOutlined />} disabled={!selectedRowKeys.length} onClick={() => {
            void (async () => {
              await deleteBasicDictRows('vehicle-model', selectedRowKeys.map(Number));
              setSelectedRowKeys([]);
              await refresh();
              message.success('删除成功');
            })();
          }}>删除</Button>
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
            fields={[{ key: 'vehicleModel', label: '车辆型号' }]}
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
      <Modal
        title={editing ? '编辑车辆型号' : '添加车辆型号'}
        open={modalOpen}
        onOk={async () => {
          const values = await form.validateFields();
          if (editing) {
            updateVehicleModel(editing.id, values.vehicleModel);
            message.success('修改成功');
          } else {
            createVehicleModel(values.vehicleModel);
            message.success('提交成功');
          }
          refresh();
          setModalOpen(false);
        }}
        onCancel={() => setModalOpen(false)}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="vehicleModel" label="车辆型号" rules={[{ required: true }]}>
            <Input placeholder="请输入车辆型号" />
          </Form.Item>
        </Form>
      </Modal>
      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="车辆型号"
        matchKeys={['vehicleModel']}
        onImport={handleImportRows}
      />
    </div>
  );
}
