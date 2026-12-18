import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Card,
  Row,
  Col,
  Tag,
  Button,
  Table,
  Form,
  Input,
  Switch,
  Space,
  Modal,
  Typography,
  message,
  Tooltip,
} from 'antd';
import {
  PlayCircleOutlined,
  PauseCircleOutlined,
  ReloadOutlined,
  EyeOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { ColumnsType } from 'antd/es/table';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import {
  getDingtalkStatus,
  updateDingtalkConfig,
  startDingtalkStream,
  stopDingtalkStream,
  getDingtalkEvents,
  getDingtalkEventDetail,
  sendDingtalkTestNotify,
  type DingtalkEvent,
  type DingtalkStatus,
} from '@/api/dingtalk';

const PAGE_LIST_KEY = 'dingtalk.events';

const { Title, Paragraph, Link } = Typography;

export default function DingtalkDataPage() {
  const isMobile = useIsMobile();
  const [status, setStatus] = useState<DingtalkStatus | null>(null);
  const [events, setEvents] = useState<DingtalkEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [detailVisible, setDetailVisible] = useState(false);
  const [detailData, setDetailData] = useState('');
  const [form] = Form.useForm();
  const [notifyForm] = Form.useForm();
  const [notifyLoading, setNotifyLoading] = useState(false);

  const fetchStatus = useCallback(async () => {
    const res = await getDingtalkStatus();
    setStatus(res.data);
  }, []);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getDingtalkEvents({ pageNo, pageSize });
      setEvents(res.data.records);
      setTotal(res.data.total);
    } finally {
      setLoading(false);
    }
  }, [pageNo, pageSize]);

  useEffect(() => {
    fetchStatus();
    fetchEvents();
  }, [fetchStatus, fetchEvents]);

  const handleSaveConfig = async (values: {
    clientId: string;
    clientSecret: string;
    autoStart?: boolean;
  }) => {
    setActionLoading(true);
    try {
      await updateDingtalkConfig(values);
      message.success('配置已保存');
      fetchStatus();
      if (values.autoStart) {
        fetchEvents();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleTestNotify = async (values: {
    dingtalkUserIds?: string;
    phones?: string;
    userIds?: string;
    title?: string;
    content?: string;
  }) => {
    const split = (s?: string) =>
      (s || '')
        .split(/[,，\s]+/)
        .map((x) => x.trim())
        .filter(Boolean);
    const dingtalkUserIds = split(values.dingtalkUserIds);
    const phones = split(values.phones);
    const userIds = split(values.userIds)
      .map((x) => Number(x))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (!dingtalkUserIds.length && !phones.length && !userIds.length) {
      message.warning('请至少填写钉钉 userid / 手机号 / 本系统用户ID 之一');
      return;
    }
    setNotifyLoading(true);
    try {
      const res = await sendDingtalkTestNotify({
        dingtalkUserIds: dingtalkUserIds.length ? dingtalkUserIds : undefined,
        phones: phones.length ? phones : undefined,
        userIds: userIds.length ? userIds : undefined,
        title: values.title,
        content: values.content,
      });
      message.success(
        `${res.data?.message || '已发送'}（taskId=${res.data?.taskId ?? '-'}，agentId=${res.data?.agentId ?? '-'}）`,
      );
      if (res.data?.unresolved?.length) {
        message.warning(`部分未解析：${res.data.unresolved.join('；')}`);
      }
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '发送失败');
    } finally {
      setNotifyLoading(false);
    }
  };

  const handleStart = async () => {
    setActionLoading(true);
    try {
      await startDingtalkStream();
      message.success('Stream 通道已启动');
      fetchStatus();
    } finally {
      setActionLoading(false);
    }
  };

  const handleStop = async () => {
    setActionLoading(true);
    try {
      await stopDingtalkStream();
      message.success('Stream 通道已停止');
      fetchStatus();
    } finally {
      setActionLoading(false);
    }
  };

  const showDetail = async (id: number) => {
    const res = await getDingtalkEventDetail(id);
    const data = res.data.eventData;
    try {
      setDetailData(JSON.stringify(JSON.parse(data), null, 2));
    } catch {
      setDetailData(data || '');
    }
    setDetailVisible(true);
  };

  const defaultColumns: ColumnsType<DingtalkEvent> = useMemo(() => [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '事件ID', dataIndex: 'eventId', ellipsis: true, width: 200 },
    { title: '事件类型', dataIndex: 'eventType', width: 180 },
    {
      title: '产生时间',
      dataIndex: 'eventBornTime',
      width: 180,
      render: (val: number) => (val ? dayjs(val).format('YYYY-MM-DD HH:mm:ss') : '-'),
    },
    {
      title: '接收时间',
      dataIndex: 'createdAt',
      width: 180,
      render: (val: string) => (val ? dayjs(val).format('YYYY-MM-DD HH:mm:ss') : '-'),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (val: string) => (
        <Tag color={val === 'SUCCESS' ? 'green' : 'red'}>{val}</Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      render: (_, record) => (
        <Button type="link" icon={<EyeOutlined />} onClick={() => showDetail(record.id)}>
          详情
        </Button>
      ),
    },
  ], []);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<DingtalkEvent>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 900,
  });

  return (
    <div className="page-container">
      <Title level={isMobile ? 4 : 3}>钉钉数据</Title>
      <Paragraph type="secondary">
        基于钉钉 Stream 模式接入事件推送，无需公网回调地址。
        参考文档：
        <Link
          href="https://open.dingtalk.com/document/development/develop-stream-mode-push-server"
          target="_blank"
        >
          开发 Stream 模式推送服务端
        </Link>
      </Paragraph>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card title="Stream 通道状态">
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              <div>
                连接状态：
                <Tag color={status?.connected ? 'green' : 'default'}>
                  {status?.connected ? '已连接' : '未连接'}
                </Tag>
                {status?.message ? (
                  <span style={{ marginLeft: 8, color: '#888', fontSize: 12 }}>{status.message}</span>
                ) : null}
              </div>
              <div>Client ID：{status?.clientId || '未配置'}</div>
              <div>配置状态：{status?.configured ? '已配置' : '未配置'}</div>
              {status?.orgs && status.orgs.length > 0 ? (
                <div>
                  {status.orgs.map((o) => (
                    <div key={o.key} style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
                      <Tag color={o.connected ? 'green' : 'default'} style={{ marginRight: 6 }}>
                        {o.connected ? '已连' : '未连'}
                      </Tag>
                      {o.name}
                      {o.primary ? '（主）' : ''} · {o.clientId}
                    </div>
                  ))}
                </div>
              ) : null}
              <Space>
                <Button
                  type="primary"
                  icon={<PlayCircleOutlined />}
                  loading={actionLoading}
                  onClick={handleStart}
                >
                  启动通道
                </Button>
                <Button
                  icon={<PauseCircleOutlined />}
                  loading={actionLoading}
                  onClick={handleStop}
                >
                  停止通道
                </Button>
                <Button icon={<ReloadOutlined />} onClick={fetchStatus}>
                  刷新
                </Button>
              </Space>
            </Space>
          </Card>
        </Col>

        <Col xs={24} lg={14}>
          <Card title="应用配置">
            <Form
              form={form}
              layout="vertical"
              onFinish={handleSaveConfig}
              initialValues={{ autoStart: false }}
            >
              <Form.Item
                label="Client ID (AppKey)"
                name="clientId"
                rules={[{ required: true, message: '请输入 Client ID' }]}
              >
                <Input placeholder="钉钉应用 Client ID" />
              </Form.Item>
              <Form.Item
                label="Client Secret (AppSecret)"
                name="clientSecret"
                rules={[{ required: true, message: '请输入 Client Secret' }]}
              >
                <Input.Password placeholder="钉钉应用 Client Secret" />
              </Form.Item>
              <Form.Item label="保存后自动启动" name="autoStart" valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item>
                <Button type="primary" htmlType="submit" loading={actionLoading}>
                  保存配置
                </Button>
              </Form.Item>
            </Form>
          </Card>
        </Col>
      </Row>

      <Card title="工作通知测试（付款申请联调）" style={{ marginTop: 16 }}>
        <Paragraph type="secondary" style={{ marginBottom: 12 }}>
          发包到云环境后，可向具体用户发一条钉钉工作通知，验证 AgentId / 通讯录 userid / 权限是否打通。
          接收人需已在「组织同步」中绑定钉钉 userid。
        </Paragraph>
        <Form form={notifyForm} layout="vertical" onFinish={handleTestNotify}>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item label="钉钉 userid（逗号分隔）" name="dingtalkUserIds">
                <Input placeholder="如：manager123,user456" allowClear />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label="手机号（逗号分隔）" name="phones">
                <Input placeholder="匹配已同步用户" allowClear />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label="本系统用户 ID（逗号分隔）" name="userIds">
                <Input placeholder="如：1,2,3" allowClear />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item label="标题" name="title" initialValue="付款申请流程测试通知">
                <Input allowClear />
              </Form.Item>
            </Col>
            <Col xs={24} md={16}>
              <Form.Item
                label="内容（支持 markdown）"
                name="content"
                initialValue="### 付款申请流程测试\n\n云环境钉钉工作通知测试，请忽略。"
              >
                <Input.TextArea rows={2} allowClear />
              </Form.Item>
            </Col>
          </Row>
          <Button type="primary" htmlType="submit" loading={notifyLoading}>
            发送测试通知
          </Button>
        </Form>
      </Card>

      <Card
        title="事件推送记录"
        style={{ marginTop: 16 }}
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
            <Button icon={<ReloadOutlined />} onClick={fetchEvents}>
              刷新
            </Button>
          </Space>
        }
      >
        {columnVisibilityButton}
          <Table
          rowKey="id"
          columns={columns}
          components={tableComponents}
          dataSource={events}
          loading={loading}
          scroll={{ x: scrollX }}
          sticky={sticky}
          pagination={withMobilePagination(isMobile, {
            current: pageNo,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (page, size) => {
              setPageNo(page);
              setPageSize(size);
            },
          })}
        />
      </Card>

      <Modal
        title="事件详情"
        open={detailVisible}
        onCancel={() => setDetailVisible(false)}
        footer={null}
        width={1000}
      >
        <pre className="event-data-pre">{detailData}</pre>
      </Modal>
    </div>
  );
}
