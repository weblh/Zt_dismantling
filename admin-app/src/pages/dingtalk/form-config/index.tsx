import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Card,
  Table,
  Form,
  Input,
  Button,
  Tag,
  Space,
  Modal,
  message,
  Popconfirm,
  Select,
  Tooltip,
  Typography,
  Alert,
} from 'antd';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  CheckCircleOutlined,
  StopOutlined,
  ColumnWidthOutlined,
  ReloadOutlined,
  PartitionOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import {
  getDingtalkFormConfigs,
  createDingtalkFormConfig,
  updateDingtalkFormConfig,
  deleteDingtalkFormConfig,
  toggleDingtalkFormConfigStatus,
  getDingtalkFormFieldMapping,
  type DingtalkFormConfig,
} from '@/api/dingtalk';

const PAGE_LIST_KEY = 'dingtalk.form-config';

const { Text, Paragraph } = Typography;

type FieldMappingRow = {
  id?: number;
  oaFieldName: string;
  bizFieldKey?: string;
  bizFieldLabel?: string;
  bizSource?: string;
  transformHint?: string;
  remark?: string;
  sortOrder?: number;
};

export default function DingtalkFormConfigPage() {
  const isMobile = useIsMobile();
  const [configs, setConfigs] = useState<DingtalkFormConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form] = Form.useForm();

  const [mappingOpen, setMappingOpen] = useState(false);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [mappingTitle, setMappingTitle] = useState('');
  const [mappingMeta, setMappingMeta] = useState<{
    formId?: string;
    formKind?: string;
    bizSource?: string;
    message?: string;
  }>({});
  const [mappingRows, setMappingRows] = useState<FieldMappingRow[]>([]);

  const fetchConfigs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getDingtalkFormConfigs();
      setConfigs(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const handleAdd = () => {
    setEditingId(null);
    form.resetFields();
    setModalVisible(true);
  };

  const handleEdit = (config: DingtalkFormConfig) => {
    setEditingId(config.id);
    form.setFieldsValue({
      formId: config.formId,
      formName: config.formName,
      status: config.status,
      description: config.description,
    });
    setModalVisible(true);
  };

  const handleSave = async (values: {
    formId: string;
    formName?: string;
    status?: number;
    description?: string;
  }) => {
    try {
      if (editingId) {
        await updateDingtalkFormConfig(editingId, values);
        message.success('配置已更新');
      } else {
        await createDingtalkFormConfig(values);
        message.success('配置已添加');
      }
      setModalVisible(false);
      fetchConfigs();
    } catch {
      message.error('保存失败');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteDingtalkFormConfig(id);
      message.success('配置已删除');
      fetchConfigs();
    } catch {
      message.error('删除失败');
    }
  };

  const handleToggleStatus = async (id: number) => {
    try {
      await toggleDingtalkFormConfigStatus(id);
      message.success('状态已切换');
      fetchConfigs();
    } catch {
      message.error('切换失败');
    }
  };

  const handlePreviewMapping = async (config: DingtalkFormConfig) => {
    setMappingOpen(true);
    setMappingLoading(true);
    setMappingTitle(`${config.formName || '表单'} · 字段映射预览`);
    setMappingMeta({ formId: config.formId });
    setMappingRows([]);
    try {
      const res = await getDingtalkFormFieldMapping(config.id);
      setMappingMeta({
        formId: res.data?.formId || config.formId,
        formKind: res.data?.formKind,
        bizSource: res.data?.bizSource,
        message: res.data?.message,
      });
      setMappingRows(res.data?.mappings || []);
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '加载字段映射失败');
    } finally {
      setMappingLoading(false);
    }
  };

  const defaultColumns: ColumnsType<DingtalkFormConfig> = useMemo(
    () => [
      { title: 'ID', dataIndex: 'id', width: 80 },
      { title: '表单ID', dataIndex: 'formId', ellipsis: true, width: 250 },
      { title: '表单名称', dataIndex: 'formName', width: 180 },
      {
        title: '状态',
        dataIndex: 'status',
        width: 100,
        render: (val: number) => (
          <Tag color={val === 1 ? 'green' : 'red'}>{val === 1 ? '启用' : '禁用'}</Tag>
        ),
      },
      { title: '描述', dataIndex: 'description', width: 160, ellipsis: true },
      {
        title: '创建时间',
        dataIndex: 'createdAt',
        width: 180,
      },
      {
        title: '操作',
        key: 'action',
        width: 300,
        fixed: 'right',
        render: (_, record) => (
          <Space wrap size={0}>
            <Button
              type="link"
              icon={<PartitionOutlined />}
              onClick={() => handlePreviewMapping(record)}
            >
              字段映射
            </Button>
            <Button type="link" icon={<EditOutlined />} onClick={() => handleEdit(record)}>
              编辑
            </Button>
            <Button
              type="link"
              icon={record.status === 1 ? <StopOutlined /> : <CheckCircleOutlined />}
              onClick={() => handleToggleStatus(record.id)}
            >
              {record.status === 1 ? '禁用' : '启用'}
            </Button>
            <Popconfirm
              title="确定删除此配置？"
              onConfirm={() => handleDelete(record.id)}
              okText="确定"
              cancelText="取消"
            >
              <Button type="link" danger icon={<DeleteOutlined />}>
                删除
              </Button>
            </Popconfirm>
          </Space>
        ),
      },
    ],
    [],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<DingtalkFormConfig>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 1100,
  });

  const mappingColumns: ColumnsType<FieldMappingRow> = [
    {
      title: '钉钉OA控件名',
      dataIndex: 'oaFieldName',
      width: 140,
      render: (v: string) => <Text strong>{v}</Text>,
    },
    {
      title: '本系统字段',
      dataIndex: 'bizFieldLabel',
      width: 140,
      render: (_, row) => (
        <span>
          {row.bizFieldLabel || '-'}
          {row.bizFieldKey ? (
            <Text type="secondary" style={{ marginLeft: 6, fontSize: 12 }}>
              ({row.bizFieldKey})
            </Text>
          ) : null}
        </span>
      ),
    },
    {
      title: '填写转换',
      dataIndex: 'transformHint',
      width: 200,
      ellipsis: true,
      render: (v?: string) => v || '—',
    },
    {
      title: '说明',
      dataIndex: 'remark',
      ellipsis: true,
      render: (v?: string) => v || '—',
    },
  ];

  return (
    <div className="page-container">
      <Card
        title="表单ID管理"
        extra={
          <Space>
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
            <Button icon={<ReloadOutlined />} onClick={fetchConfigs} loading={loading}>
              刷新
            </Button>
            <Button type="primary" icon={<PlusOutlined />} block={isMobile} onClick={handleAdd}>
              添加配置
            </Button>
          </Space>
        }
      >
        <Paragraph type="secondary" style={{ marginBottom: 12 }}>
          已登记资金使用申请（工商银行 / 其他）、散户收车付款申请（晋商银行）等钉钉
          OA。列表字段不变；在操作列点「字段映射」可预览发起审批时本系统字段如何填入 OA 控件。
        </Paragraph>
        {columnVisibilityButton}
          <Table
          rowKey="id"
          columns={columns}
          components={tableComponents}
          dataSource={configs}
          loading={loading}
          scroll={{ x: scrollX }}
          sticky={sticky}
          pagination={false}
        />
      </Card>

      <Modal
        title={editingId ? '编辑表单配置' : '添加表单配置'}
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        footer={null}
        width={720}
      >
        <Form form={form} layout="vertical" onFinish={handleSave} initialValues={{ status: 1 }}>
          <Form.Item
            label="表单ID"
            name="formId"
            rules={[{ required: true, message: '请输入表单ID' }]}
          >
            <Input placeholder="钉钉OA表单ID（processCode）" />
          </Form.Item>
          <Form.Item label="表单名称" name="formName">
            <Input placeholder="表单名称（可选）" />
          </Form.Item>
          <Form.Item label="描述" name="description">
            <Input.TextArea placeholder="描述信息（可选）" rows={3} />
          </Form.Item>
          <Form.Item label="状态" name="status">
            <Select
              options={[
                { value: 1, label: '启用' },
                { value: 0, label: '禁用' },
              ]}
            />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">
                {editingId ? '保存修改' : '添加'}
              </Button>
              <Button onClick={() => setModalVisible(false)}>取消</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={mappingTitle}
        open={mappingOpen}
        onCancel={() => setMappingOpen(false)}
        footer={
          <Button type="primary" onClick={() => setMappingOpen(false)}>
            关闭
          </Button>
        }
        width={880}
        destroyOnClose
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={mappingMeta.message || '发起钉钉OA时按下表对照填写'}
          description={
            <div>
              <div>表单ID：{mappingMeta.formId || '-'}</div>
              <div>
                业务来源：{mappingMeta.bizSource || '-'}
                {mappingMeta.formKind ? ` · 类型 ${mappingMeta.formKind}` : ''}
              </div>
              <div style={{ marginTop: 4, color: '#666' }}>
                此映射独立维护，不调整业务结账付款申请等业务列表字段。
              </div>
            </div>
          }
        />
        <Table
          rowKey={(r) => String(r.id ?? `${r.oaFieldName}-${r.bizFieldKey}`)}
          size="small"
          loading={mappingLoading}
          columns={mappingColumns}
          dataSource={mappingRows}
          pagination={false}
          scroll={{ y: 420 }}
          locale={{ emptyText: '暂无映射数据' }}
        />
      </Modal>
    </div>
  );
}
