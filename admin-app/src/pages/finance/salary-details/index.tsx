import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  DatePicker,
  Drawer,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import {
  ColumnWidthOutlined,
  ReloadOutlined,
  SearchOutlined,
  SendOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd/es/upload/interface';
import dayjs from 'dayjs';
import PageHeaderBar from '@/components/PageHeaderBar';
import SalaryPayslipCard, { resolveSalaryTotals } from '@/components/SalaryPayslipCard';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import {
  getSalaryDetail,
  getSalaryDetailItems,
  getSalaryPeriods,
  importSalaryDetails,
  notifySalaryDetails,
  type SalaryDetailItem,
} from '@/api/salary-details';

const PAGE_LIST_KEY = 'finance.salary-details';

interface SearchForm {
  periodYearMonth?: dayjs.Dayjs;
  employeeName?: string;
  department?: string;
  notifyStatus?: number;
}

const notifyTag = (status?: number) => {
  if (status === 1) return <Tag color="success">已发送</Tag>;
  if (status === 2) return <Tag color="error">发送失败</Tag>;
  return <Tag>未发送</Tag>;
};

const money = (v?: number) =>
  v == null
    ? '—'
    : Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SalaryDetailsPage() {
  const isMobile = useIsMobile();
  const [items, setItems] = useState<SalaryDetailItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchParams, setSearchParams] = useState<SearchForm>({});
  const [periods, setPeriods] = useState<string[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [importVisible, setImportVisible] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [importPeriod, setImportPeriod] = useState<dayjs.Dayjs | null>(null);
  const [notifyLoading, setNotifyLoading] = useState(false);
  const [detail, setDetail] = useState<SalaryDetailItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form] = Form.useForm<SearchForm>();

  const fetchPeriods = useCallback(async () => {
    try {
      const res = await getSalaryPeriods();
      setPeriods(res.data || []);
    } catch {
      /* ignore */
    }
  }, []);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getSalaryDetailItems({
        pageNo,
        pageSize,
        periodYearMonth: searchParams.periodYearMonth?.format('YYYY-MM'),
        employeeName: searchParams.employeeName,
        department: searchParams.department,
        notifyStatus: searchParams.notifyStatus,
      });
      setItems(res.data?.records || []);
      setTotal(res.data?.total || 0);
    } catch {
      message.error('加载工资明细失败');
    } finally {
      setLoading(false);
    }
  }, [pageNo, pageSize, searchParams]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  useEffect(() => {
    void fetchPeriods();
  }, [fetchPeriods]);

  const openDetail = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await getSalaryDetail(id);
      setDetail(res.data);
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '加载详情失败');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleImport = async () => {
    const file = fileList[0]?.originFileObj;
    if (!file) {
      message.warning('请选择工资明细 Excel');
      return;
    }
    setImportLoading(true);
    try {
      const res = await importSalaryDetails(
        file,
        importPeriod ? importPeriod.format('YYYY-MM') : undefined,
      );
      message.success(
        `导入完成：新增 ${res.data.imported}，更新 ${res.data.updated}，无效 ${res.data.skippedInvalid}，匹配钉钉用户 ${res.data.matchedUsers}（${res.data.periodLabel || res.data.periodYearMonth}）`,
      );
      setImportVisible(false);
      setFileList([]);
      setImportPeriod(null);
      setPageNo(1);
      void fetchPeriods();
      void fetchItems();
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '导入失败');
    } finally {
      setImportLoading(false);
    }
  };

  const handleNotify = async (ids?: number[]) => {
    const targetIds = ids?.length ? ids : selectedRowKeys;
    if (!targetIds.length && !searchParams.periodYearMonth) {
      message.warning('请勾选记录，或先按期间筛选后发送整月');
      return;
    }
    Modal.confirm({
      title: '发送钉钉工资条通知',
      content: targetIds.length
        ? `将向选中的 ${targetIds.length} 人发送工作通知（山西华成攒碳循环科技有限公司）。`
        : `将向 ${searchParams.periodYearMonth?.format('YYYY年MM月')} 全部未发送人员发送工作通知。`,
      okText: '发送',
      onOk: async () => {
        setNotifyLoading(true);
        try {
          const res = await notifySalaryDetails({
            ids: targetIds.length ? targetIds : undefined,
            periodYearMonth: targetIds.length
              ? undefined
              : searchParams.periodYearMonth?.format('YYYY-MM'),
            onlyUnsent: !targetIds.length,
          });
          message.success(res.data?.message || '已发送');
          setSelectedRowKeys([]);
          void fetchItems();
        } catch (e: unknown) {
          message.error(e instanceof Error ? e.message : '发送失败');
        } finally {
          setNotifyLoading(false);
        }
      },
    });
  };

  const baseColumns: ColumnsType<SalaryDetailItem> = useMemo(
    () => [
      {
        title: '期间',
        dataIndex: 'periodLabel',
        key: 'periodLabel',
        width: 110,
        render: (v, r) => v || r.periodYearMonth || '—',
      },
      { title: '部门', dataIndex: 'department', key: 'department', width: 100, ellipsis: true },
      { title: '岗位', dataIndex: 'position', key: 'position', width: 100, ellipsis: true },
      { title: '姓名', dataIndex: 'employeeName', key: 'employeeName', width: 90 },
      {
        title: '应发工资',
        dataIndex: 'grossSalary',
        key: 'grossSalary',
        width: 110,
        align: 'right',
        render: (_, r) => money(resolveSalaryTotals(r).grossSalary),
      },
      {
        title: '实发工资',
        dataIndex: 'netSalary',
        key: 'netSalary',
        width: 110,
        align: 'right',
        render: (_, r) => (
          <span style={{ color: '#cf1322', fontWeight: 600 }}>
            {money(resolveSalaryTotals(r).netSalary)}
          </span>
        ),
      },
      {
        title: '钉钉匹配',
        key: 'matched',
        width: 90,
        render: (_, r) =>
          r.matchedUserId || r.dingtalkUserid ? (
            <Tag color="blue">已匹配</Tag>
          ) : (
            <Tag>未匹配</Tag>
          ),
      },
      {
        title: '通知',
        dataIndex: 'notifyStatus',
        key: 'notifyStatus',
        width: 100,
        render: (v, r) => (
          <Space direction="vertical" size={0}>
            {notifyTag(v)}
            {r.notifyError ? (
              <Tooltip title={r.notifyError}>
                <span
                  style={{
                    fontSize: 12,
                    color: '#ff4d4f',
                    maxWidth: 120,
                    display: 'inline-block',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    verticalAlign: 'bottom',
                  }}
                >
                  {r.notifyError}
                </span>
              </Tooltip>
            ) : null}
          </Space>
        ),
      },
      {
        title: '操作',
        key: 'action',
        width: 160,
        fixed: isMobile ? undefined : 'right',
        render: (_, r) => (
          <Space size="small">
            <Button type="link" size="small" onClick={() => void openDetail(r.id)}>
              明细
            </Button>
            <Button
              type="link"
              size="small"
              onClick={() => void handleNotify([r.id])}
              disabled={notifyLoading}
            >
              发送
            </Button>
          </Space>
        ),
      },
    ],
    [isMobile, notifyLoading],
  );

  const { columns, components, scrollX, sticky, resetColumnSettings,
    columnVisibilityButton,applyHeaderSort,
    } = useListTableConfig<SalaryDetailItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns: baseColumns,
    minScrollX: 1100,
  });

  return (
    <div>
      <PageHeaderBar
        title="工资明细"
        description="导入固定格式工资表，并向员工钉钉账号发送智能工资条工作通知"
        extra={
          <Space wrap>
            <Button icon={<UploadOutlined />} type="primary" onClick={() => setImportVisible(true)}>
              导入工资表
            </Button>
            <Button
              icon={<SendOutlined />}
              loading={notifyLoading}
              onClick={() => void handleNotify()}
            >
              发送通知
            </Button>
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                void fetchItems();
                void fetchPeriods();
              }}
            >
              刷新
            </Button>
            <Button icon={<ColumnWidthOutlined />} onClick={resetColumnSettings}>
              重置列宽
            </Button>
          </Space>
        }
      />

      <Card size="small" style={{ marginBottom: 12 }}>
        <Form
          form={form}
          layout="inline"
          onFinish={(values) => {
            setPageNo(1);
            setSearchParams(values);
          }}
          style={{ rowGap: 8 }}
        >
          <Form.Item name="periodYearMonth" label="期间">
            <DatePicker picker="month" allowClear placeholder="选择月份" style={{ width: 140 }} />
          </Form.Item>
          <Form.Item name="employeeName" label="姓名">
            <Input allowClear placeholder="姓名" style={{ width: 120 }} />
          </Form.Item>
          <Form.Item name="department" label="部门">
            <Input allowClear placeholder="部门" style={{ width: 120 }} />
          </Form.Item>
          <Form.Item name="notifyStatus" label="通知状态">
            <Select
              allowClear
              placeholder="全部"
              style={{ width: 120 }}
              options={[
                { label: '未发送', value: 0 },
                { label: '已发送', value: 1 },
                { label: '发送失败', value: 2 },
              ]}
            />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>
                查询
              </Button>
              <Button
                onClick={() => {
                  form.resetFields();
                  setPageNo(1);
                  setSearchParams({});
                }}
              >
                重置
              </Button>
            </Space>
          </Form.Item>
        </Form>
        {periods.length > 0 ? (
          <div style={{ marginTop: 8, color: '#8c8c8c', fontSize: 13 }}>
            已有期间：{periods.join('、')}
          </div>
        ) : null}
      </Card>

      <Card
        size="small"
        extra={<Space wrap>{columnVisibilityButton}</Space>}
      >
        <Table<SalaryDetailItem>
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={applyHeaderSort(items)}
          components={components}
          scroll={{ x: scrollX }}
          sticky={sticky}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys as number[]),
          }}
          pagination={{
            current: pageNo,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p, s) => {
              setPageNo(p);
              setPageSize(s);
            },
          }}
        />
      </Card>

      <Modal
        title="导入工资明细"
        open={importVisible}
        onCancel={() => setImportVisible(false)}
        onOk={() => void handleImport()}
        confirmLoading={importLoading}
        okText="开始导入"
        destroyOnClose
      >
        <p style={{ color: '#595959', marginBottom: 12 }}>
          请上传「山西华成攒碳×月工资明细表」Excel，表头固定无需改动。同期间同姓名将覆盖更新。
        </p>
        <Form layout="vertical">
          <Form.Item label="工资期间（可选，留空则从文件名/表头识别）">
            <DatePicker
              picker="month"
              value={importPeriod}
              onChange={setImportPeriod}
              style={{ width: '100%' }}
              placeholder="如 2026-09"
            />
          </Form.Item>
          <Form.Item label="Excel 文件" required>
            <Upload
              accept=".xlsx,.xls"
              maxCount={1}
              fileList={fileList}
              beforeUpload={() => false}
              onChange={({ fileList: fl }) => setFileList(fl)}
            >
              <Button icon={<UploadOutlined />}>选择文件</Button>
            </Upload>
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title="工资条明细"
        open={!!detail || detailLoading}
        onClose={() => setDetail(null)}
        width={isMobile ? '100%' : 460}
        destroyOnClose
      >
        {detail ? <SalaryPayslipCard record={detail} compact /> : null}
      </Drawer>
    </div>
  );
}
