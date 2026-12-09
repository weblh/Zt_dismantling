import { Card, Table, Input, Button, Space, message, Modal, Form, DatePicker, InputNumber, Tooltip } from 'antd';
import { PlusOutlined, ImportOutlined, ExportOutlined, DeleteOutlined, FilterOutlined, ColumnHeightOutlined, CalendarOutlined, CloseOutlined, ColumnWidthOutlined, ReloadOutlined } from '@ant-design/icons';
import { type ExcelColumn, exportListRows } from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { makeEditColumn } from '@/components/TableEditColumn';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { withMobilePagination } from '@/utils/mobileUi';
import { getJdyBusinessData, syncJdyRecycleCertificateDaily } from '@/api/jdy';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  hydrateLocalBizRowsFromServer,
  upsertLocalBizRow,
} from '@/utils/localBizStore';

const BIZ_KEY = 'recycle-certificate-daily';
const PAGE_LIST_KEY = 'agriculture.recycle-certificate-daily';
const DEFAULT_SORT = { key: 'date', order: 'descend' as const };

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'date', title: '日期' },
  { key: 'received', title: '回收证明领取数量' },
  { key: 'issued', title: '回收证明开具数量' },
  { key: 'voided', title: '作废数量' },
  { key: 'other', title: '其他' },
  { key: 'unissued', title: '回收证明未开具数' },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];


const { TextArea } = Input;

interface DailyItem {
  id: number;
  date: string;
  received: number | null;
  issued: number | null;
  voided: number | null;
  other: number | null;
  unissued: number | null;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

function toNumOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mapRemoteRow(row: Record<string, unknown>): DailyItem {
  return {
    id: Number(row.id) || 0,
    date: row.date == null ? '' : String(row.date),
    received: toNumOrNull(row.received),
    issued: toNumOrNull(row.issued),
    voided: toNumOrNull(row.voided),
    other: toNumOrNull(row.other),
    unissued: toNumOrNull(row.unissued),
    remark: row.remark == null ? '' : String(row.remark),
    submitter: row.submitter == null ? '' : String(row.submitter),
    submitTime: row.submitTime == null ? '' : String(row.submitTime),
    updateTime: row.updateTime == null ? '' : String(row.updateTime),
  };
}

const renderNum = (v: number | null) => (v === null || v === undefined ? '' : v);

const nowrap = (text: string) => <span style={{ whiteSpace: 'nowrap' }}>{text}</span>;

const baseColumns: ColumnsType<DailyItem> = [
  { title: nowrap('日期'), dataIndex: 'date', width: 110, fixed: 'left' },
  { title: nowrap('回收证明领取数量'), dataIndex: 'received', width: 150, align: 'right', render: renderNum },
  { title: nowrap('回收证明开具数量'), dataIndex: 'issued', width: 150, align: 'right', render: renderNum },
  { title: nowrap('作废数量'), dataIndex: 'voided', width: 100, align: 'right', render: renderNum },
  { title: nowrap('其他'), dataIndex: 'other', width: 80, align: 'right', render: renderNum },
  { title: nowrap('回收证明未开具数'), dataIndex: 'unissued', width: 150, align: 'right', render: renderNum },
  { title: nowrap('备注'), dataIndex: 'remark', width: 200 },
  { title: nowrap('提交人'), dataIndex: 'submitter', width: 90, render: (v: string) => <span style={{ color: '#1890ff' }}>{v}</span> },
  { title: nowrap('提交时间'), dataIndex: 'submitTime', width: 160 },
  { title: nowrap('更新时间'), dataIndex: 'updateTime', width: 160 },
];

export default function RecycleCertificateDaily() {
  const isMobile = useIsMobile();
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [dataSource, setDataSource] = useState<DailyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedFields] = useState<string[]>([]);
  const [fieldValues] = useState<Record<string, string>>({});
  const [fieldOps] = useState<Record<string, FieldFilterOp>>({});

  const resetToFirstPage = useCallback(() => setPageNo(1), []);
  const { onSortChange, listQuery } = useServerListQuery({
    defaultSort: DEFAULT_SORT,
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage: resetToFirstPage,
  });


  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<DailyItem | null>(null);
  const [form] = Form.useForm();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (pageNo === 1) {
          await hydrateLocalBizRowsFromServer<DailyItem>(BIZ_KEY);
        }
        if (cancelled) return;
        const res = await getJdyBusinessData('recycle-certificate-daily', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRemoteRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('回收证明日报加载失败，请稍后重试');
          setDataSource([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pageNo, pageSize, keyword, reloadKey, listQuery]);

  const handleEdit = useCallback((record: DailyItem) => {
    setEditing(record);
    form.setFieldsValue({
      ...record,
      date: record.date ? dayjs(record.date) : undefined,
    });
    setAddOpen(true);
  }, [form]);

  const defaultColumns: ColumnsType<DailyItem> = useMemo(
    () => [...baseColumns, makeEditColumn<DailyItem>(handleEdit)],
    [handleEdit],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
  } = useListTableConfig<DailyItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 1400,
    defaultSort: DEFAULT_SORT,
    onSortChange,
  });

  const handleSearch = (value?: string) => {
    setPageNo(1);
    setKeyword((value ?? searchValue).trim());
  };

  const handleSubmit = () => {
    void form.validateFields().then(async (values) => {
      const now = formatBizDateTime();
      const user = getStoredUser();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        ...values,
        date: values.date?.format?.('YYYY-MM-DD') || values.date || '',
        updateTime: now,
      };
      let saved: DailyItem;
      if (editing) {
        saved = upsertLocalBizRow<DailyItem>(BIZ_KEY, { ...editing, ...payload });
      } else {
        saved = addLocalBizRow<DailyItem>(BIZ_KEY, {
          ...payload,
          submitter: operator,
          submitTime: now,
        } as DailyItem);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功' : '提交成功');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      setPageNo(1);
      setReloadKey((k) => k + 1);
      setEditing(null);
      setAddOpen(false);
      form.resetFields();
    });
  };

  const handleSaveDraft = () => {
    message.success('保存草稿成功');
    setAddOpen(false);
    form.resetFields();
  };

  
  const handleExport = () => {
    void exportListRows({
      allRows: dataSource,
      selectedRowKeys: [],
      columns: EXCEL_COLUMNS,
      fileName: '回收证明日报',
      fetchAllRows: () =>
        fetchAllFilteredBizRows(
          BIZ_KEY,
          { keyword: keyword || undefined, ...listQuery },
          mapRemoteRow,
        ),
    });
  };


  return (
    <div className="page-container">
      <Card styles={{ body: { padding: 0 } }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '8px 16px', background: '#fff', borderBottom: '1px solid #f0f0f0' }}>
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} style={{ background: '#13c2c2', borderColor: '#13c2c2' }} onClick={() => { setEditing(null); form.resetFields(); setAddOpen(true); }}>添加</Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyRecycleCertificateDaily}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button icon={<ImportOutlined />}>导入</Button>
            <Button icon={<ExportOutlined />} onClick={handleExport}>导出</Button>
            <Button icon={<DeleteOutlined />}>删除</Button>
            <Button>操作记录</Button>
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
          <Space wrap>
            <Input.Search
              placeholder="搜索数据"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              onSearch={handleSearch}
              style={{ width: isMobile ? '100%' : 200 }}
              allowClear
            />
            <Button icon={<FilterOutlined />} style={{ background: '#52c41a', borderColor: '#52c41a', color: '#fff' }}>筛选</Button>
            <Button
              icon={<ReloadOutlined />}
              loading={loading}
              onClick={() => setReloadKey((k) => k + 1)}
            >
              刷新
            </Button>
            <Button icon={<ColumnHeightOutlined />}>排序</Button>
            <Button>更多</Button>
          </Space>
        </div>
        <div style={{ background: '#fff', padding: '0 16px' }}>
          {columnVisibilityButton}
          <Table
            rowKey="id"
            columns={columns}
            components={tableComponents}
            dataSource={dataSource}
            loading={loading}
            scroll={{ x: scrollX }}
          sticky={sticky}
            pagination={withMobilePagination(isMobile, {
              current: pageNo,
              pageSize,
              total,
              showSizeChanger: true,
              showTotal: (t) => `共 ${t} 条`,
              onChange: (p, size) => {
                setPageNo(p);
                setPageSize(size);
              },
            })}
          />
        </div>
      </Card>

      <Modal
        title={editing ? '编辑山西华成攒碳回收证明台账' : '山西华成攒碳回收证明台账'}
        open={addOpen}
        onCancel={() => { setEditing(null); setAddOpen(false); form.resetFields(); }}
        footer={null}
        width={800}
        centered
        closeIcon={<CloseOutlined />}
        styles={{ body: { maxHeight: '70vh', overflowY: 'auto', paddingTop: 16 } }}
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item label="日期" name="date" rules={[{ required: true, message: '请选择日期' }]}>
            <DatePicker style={{ width: '100%' }} suffixIcon={<CalendarOutlined />} />
          </Form.Item>
          <Form.Item label="回收证明领取数量" name="received">
            <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
          </Form.Item>
          <Form.Item label="回收证明开具数量" name="issued">
            <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
          </Form.Item>
          <Form.Item label="作废数量" name="voided">
            <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
          </Form.Item>
          <Form.Item label="其他" name="other">
            <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
          </Form.Item>
          <Form.Item label="回收证明未开具数" name="unissued">
            <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
          </Form.Item>
          <Form.Item label="备注" name="remark">
            <TextArea rows={4} placeholder="请输入" />
          </Form.Item>
          <div style={{ display: 'flex', justifyContent: 'flex-start', gap: 16, marginTop: 16 }}>
            <Button type="primary" onClick={handleSubmit} style={{ background: '#13c2c2', borderColor: '#13c2c2', paddingLeft: 32, paddingRight: 32 }}>提交</Button>
            <Button onClick={handleSaveDraft} style={{ paddingLeft: 32, paddingRight: 32 }}>保存草稿</Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
