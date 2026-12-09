import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, Table, Button, Form, Input, Row, Col, Tag, message, Modal, Tooltip } from 'antd';
import { ReloadOutlined, SearchOutlined, ColumnWidthOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { makeEditColumn } from '@/components/TableEditColumn';
import {
  getKingdeeSupplierPage,
  type SupplierDetailVO,
} from '@/api/kingdee';
import KingdeeAccountSelect from '@/components/kingdee/KingdeeAccountSelect';
import {
  applyKingdeeAccountToSupplierForm,
  useKingdeeAccountSelect,
} from '@/hooks/useKingdeeAccountSelect';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { withMobilePagination } from '@/utils/mobileUi';

const PAGE_LIST_KEY = 'kingdee.supplier';

interface SearchForm {
  accountId?: number;
  supplierNumber?: string;
  supplierName?: string;
  useOrgCode?: string;
}

const documentStatusMap: Record<string, { color: string; label: string }> = {
  A: { color: 'default', label: '创建' },
  B: { color: 'processing', label: '审核中' },
  C: { color: 'success', label: '已审核' },
  D: { color: 'warning', label: '重新审核' },
};

const forbidStatusMap: Record<string, { color: string; label: string }> = {
  A: { color: 'success', label: '未禁用' },
  B: { color: 'error', label: '已禁用' },
};

export default function KingdeeSupplierPage() {
  const isMobile = useIsMobile();
  const [items, setItems] = useState<SupplierDetailVO[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchParams, setSearchParams] = useState<SearchForm>({});
  const [form] = Form.useForm<SearchForm>();
  const {
    accounts,
    loading: accountsLoading,
    selectedAccountId,
    setSelectedAccountId,
    selectedAccount,
  } = useKingdeeAccountSelect();

  useEffect(() => {
    if (!selectedAccountId) return;
    applyKingdeeAccountToSupplierForm(selectedAccount, form);
    setSearchParams((prev) => ({
      ...prev,
      accountId: selectedAccountId,
      useOrgCode: selectedAccount?.useOrgCode || prev.useOrgCode || '',
    }));
  }, [selectedAccountId, selectedAccount, form]);

  const fetchItems = useCallback(async () => {
    if (!searchParams.accountId) {
      setItems([]);
      setTotal(0);
      return;
    }
    setLoading(true);
    try {
      const res = await getKingdeeSupplierPage({
        pageNo,
        pageSize,
        accountId: searchParams.accountId,
        supplierNumber: searchParams.supplierNumber,
        supplierName: searchParams.supplierName,
        useOrgCode: searchParams.useOrgCode,
      });
      setItems(res.data.records);
      setTotal(res.data.total);
    } catch {
      message.error('加载金蝶供应商失败');
    } finally {
      setLoading(false);
    }
  }, [pageNo, pageSize, searchParams]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleSearch = async () => {
    const values = await form.validateFields();
    setPageNo(1);
    setSearchParams(values);
  };

  const handleReset = () => {
    form.resetFields();
    applyKingdeeAccountToSupplierForm(selectedAccount, form);
    setPageNo(1);
    setSearchParams({
      accountId: selectedAccountId,
      useOrgCode: selectedAccount?.useOrgCode || '',
    });
  };

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierDetailVO | null>(null);
  const [editForm] = Form.useForm();

  const handleEdit = useCallback((record: SupplierDetailVO) => {
    setEditing(record);
    editForm.setFieldsValue(record);
    setEditOpen(true);
  }, [editForm]);

  const handleEditOk = async () => {
    const values = await editForm.validateFields();
    setItems((prev) =>
      prev.map((r) =>
        r.fnumber === editing?.fnumber ? { ...r, ...values } : r,
      ),
    );
    message.success('修改成功（本地）');
    setEditOpen(false);
    setEditing(null);
  };

  const defaultColumns: ColumnsType<SupplierDetailVO> = useMemo(
    () => [
      { title: '供应商编码', dataIndex: 'fnumber', width: 140, fixed: 'left' },
      { title: '供应商名称', dataIndex: 'fname', width: 200, ellipsis: true },
      { title: '简称', dataIndex: 'fshortName', width: 120, ellipsis: true },
      { title: '分组', dataIndex: 'fgroupName', width: 120 },
      {
        title: '单据状态',
        dataIndex: 'fdocumentStatus',
        width: 100,
        render: (value?: string) => {
          const status = value ? documentStatusMap[value] : undefined;
          return status ? <Tag color={status.color}>{status.label}</Tag> : value || '-';
        },
      },
      {
        title: '禁用状态',
        dataIndex: 'fforbidStatus',
        width: 100,
        render: (value?: string) => {
          const status = value ? forbidStatusMap[value] : undefined;
          return status ? <Tag color={status.color}>{status.label}</Tag> : value || '-';
        },
      },
      { title: '使用组织', dataIndex: 'fuseOrgName', width: 140, ellipsis: true },
      { title: '联系人', dataIndex: 'fcontact', width: 100 },
      { title: '电话', dataIndex: 'ftel', width: 130 },
      { title: '纳税人识别号', dataIndex: 'ftaxRegisterCode', width: 180, ellipsis: true },
      { title: '地址', dataIndex: 'faddress', width: 200, ellipsis: true },
      { title: '创建日期', dataIndex: 'fcreateDate', width: 170 },
      makeEditColumn<SupplierDetailVO>(handleEdit),
    ],
    [handleEdit],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<SupplierDetailVO>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 1600,
  });

  return (
    <div className="page-container">
      <Card title="金蝶供应商" style={{ marginBottom: 16 }}>
        <Form form={form} layout="vertical">
          <KingdeeAccountSelect
            accounts={accounts}
            loading={accountsLoading}
            onChange={(id, account) => {
              setSelectedAccountId(id);
              applyKingdeeAccountToSupplierForm(account, form);
            }}
          />
          <Row gutter={16}>
            <Col xs={24} sm={12} md={8}>
              <Form.Item label="供应商编码" name="supplierNumber">
                <Input allowClear placeholder="支持模糊查询" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} md={8}>
              <Form.Item label="供应商名称" name="supplierName">
                <Input allowClear placeholder="支持模糊查询" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} md={8}>
              <Form.Item label="使用组织编码" name="useOrgCode">
                <Input allowClear placeholder="默认取账套配置" />
              </Form.Item>
            </Col>
          </Row>
          <SpaceActions
            onSearch={handleSearch}
            onReset={handleReset}
            onReload={fetchItems}
            loading={loading}
            onResetColumns={() => {
              resetColumnSettings();
              message.success('已重置列设置');
            }}
          />
        </Form>
      </Card>

      <Card>
        {columnVisibilityButton}
          <Table
          rowKey={(record) => `${record.fnumber || ''}-${record.fname || ''}-${record.fuseOrgName || ''}`}
          columns={columns}
          components={tableComponents}
          dataSource={applyHeaderSort(items)}
          loading={loading}
          scroll={{ x: scrollX }}
          sticky={sticky}
          pagination={withMobilePagination(isMobile, {
            current: pageNo,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条`,
            responsive: true,
            onChange: (page, size) => {
              setPageNo(page);
              setPageSize(size);
            },
          })}
        />
      </Card>

      <Modal
        title="编辑供应商"
        open={editOpen}
        onOk={handleEditOk}
        onCancel={() => { setEditOpen(false); setEditing(null); }}
        width={720}
        destroyOnClose
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="fnumber" label="供应商编码"><Input disabled /></Form.Item>
          <Form.Item name="fname" label="供应商名称" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="fshortName" label="简称"><Input /></Form.Item>
          <Form.Item name="fcontact" label="联系人"><Input /></Form.Item>
          <Form.Item name="ftel" label="电话"><Input /></Form.Item>
          <Form.Item name="faddress" label="地址"><Input /></Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

function SpaceActions({
  onSearch,
  onReset,
  onReload,
  onResetColumns,
  loading,
}: {
  onSearch: () => void;
  onReset: () => void;
  onReload: () => void;
  onResetColumns: () => void;
  loading: boolean;
}) {
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <Button type="primary" icon={<SearchOutlined />} onClick={onSearch} loading={loading}>
        查询
      </Button>
      <Button onClick={onReset}>重置</Button>
      <Button icon={<ReloadOutlined />} onClick={onReload} loading={loading}>
        刷新
      </Button>
      <Tooltip title="恢复默认列宽与列顺序">
        <Button icon={<ColumnWidthOutlined />} onClick={onResetColumns}>
          重置列设置
        </Button>
      </Tooltip>
    </div>
  );
}
