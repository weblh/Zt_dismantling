import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Card,
  Table,
  Input,
  Button,
  Modal,
  Form,
  Select,
  InputNumber,
  Space,
  message,
  Tag,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ExpandOutlined,
  DeleteOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { makeEditColumn } from '@/components/TableEditColumn';
import {
  formatBizDateTime,
  getLocalBizRows,
  addLocalBizRow,
  upsertLocalBizRow,
  setLocalBizRows,
  flushBizLocalServerSync,
} from '@/utils/localBizStore';
import { getStoredUser } from '@/config/apps';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import {
  getJdyBusinessData,
  syncJdyWeighingSync,
  updateWeighingSyncRecord,
  updateWeighingSyncStatus,
} from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import BizFormMetaFooter, { bizRecordKey } from '@/components/BizFormMetaFooter';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';
import { moveBizRowsToRecycleBin } from '@/utils/bizSoftDelete';

const BIZ_KEY = 'weighing-sync';
const PAGE_LIST_KEY = 'kingdee.voucher';
const DEFAULT_SORT = { key: 'submitTime', order: 'descend' as const };
/** 清理误添加的本地重复编号（打开页面时执行一次） */
const DUPLICATE_CODES_TO_PURGE = ['6J0277'];

interface SyncDataItem {
  id: number;
  dataId?: string;
  code: string;
  negotiation: string;
  tonnage: number | string;
  status: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const STATUS_OPTIONS = [
  { value: '0', label: '已同步' },
  { value: '1', label: '待同步' },
] as const;

const FILTER_FIELDS = [
  { key: 'code', label: '编号' },
  { key: 'negotiation', label: '议价/销户' },
  { key: 'tonnage', label: '吨位' },
  {
    key: 'status',
    label: '状态',
    options: [
      { label: '已同步', value: '0' },
      { label: '待同步', value: '1' },
    ],
  },
];

const FILTER_VALUE_LABELS: Record<string, Record<string, string>> = {
  status: { '0': '已同步', '1': '待同步' },
};

const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  FILTER_FIELDS.map(({ key, label }) => [key, label]),
);

function normalizeStatus(val: string | undefined): '0' | '1' {
  if (val === '1' || val === '待同步') return '1';
  return '0';
}

function statusLabel(val: unknown) {
  const n = normalizeStatus(String(val ?? ''));
  return n === '1' ? '待同步' : '已同步';
}

function buildChangeSummary(before: SyncDataItem | null, after: Record<string, unknown>) {
  if (!before) {
    return `创建过磅同步数据：${after.code || ''}`.trim();
  }
  const parts: string[] = [];
  Object.keys(FIELD_LABELS).forEach((key) => {
    const prev = (before as unknown as Record<string, unknown>)[key];
    const next = after[key];
    const prevStr = key === 'status' ? statusLabel(prev) : String(prev ?? '');
    const nextStr = key === 'status' ? statusLabel(next) : String(next ?? '');
    if (prevStr !== nextStr) {
      parts.push(`${FIELD_LABELS[key]}：${prevStr || '空'} → ${nextStr || '空'}`);
    }
  });
  return parts.length ? parts.join('；') : '保存过磅同步数据（无字段变更）';
}

function rowSavingKey(row: SyncDataItem) {
  return row.dataId || String(row.id);
}

export default function SyncDataPage() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz(BIZ_KEY);
  const [items, setItems] = useState<SyncDataItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedFields, setSelectedFields] = useState<string[]>(
    () => getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [],
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const keys = getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [];
    return Object.fromEntries(keys.map((key) => [key, '']));
  });
  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});

  const resetToFirstPage = useCallback(() => setPageNo(1), []);
  const { onSortChange, listQuery } = useServerListQuery({
    defaultSort: DEFAULT_SORT,
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage: resetToFirstPage,
  });

  const [reloadKey, setReloadKey] = useState(0);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editing, setEditing] = useState<SyncDataItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [form] = Form.useForm();

  /** 一次性清理误添加的本地重复编号 6J0277 */
  useEffect(() => {
    const flagKey = 'weighing-sync-purged-6J0277';
    if (typeof localStorage === 'undefined' || localStorage.getItem(flagKey)) return;
    const local = getLocalBizRows<SyncDataItem>(BIZ_KEY);
    const dupCodes = new Set(DUPLICATE_CODES_TO_PURGE.map((c) => c.trim().toUpperCase()));
    const next = local.filter(
      (row) => !dupCodes.has(String(row.code || '').trim().toUpperCase()),
    );
    localStorage.setItem(flagKey, '1');
    if (next.length !== local.length) {
      setLocalBizRows(BIZ_KEY, next);
      message.success(`已删除 ${local.length - next.length} 条本地重复编号数据`);
      setReloadKey((k) => k + 1);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData(BIZ_KEY, {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = (res.data?.records || []) as unknown as SyncDataItem[];
        setItems(remote);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          setItems([]);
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

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);

  const handleStatusChange = async (row: SyncDataItem, next: '0' | '1') => {
    const current = normalizeStatus(row.status);
    if (current === next) return;
    const key = rowSavingKey(row);
    setSavingId(key);
    try {
      if (!row.dataId) {
        const updated: SyncDataItem = {
          ...row,
          status: next,
          updateTime: formatBizDateTime(),
        };
        upsertLocalBizRow<SyncDataItem>(BIZ_KEY, updated);
        setItems((prev) =>
          prev.map((item) => (item.id === row.id && !item.dataId ? updated : item)),
        );
        message.success(next === '0' ? '已标记为已同步' : '已标记为待同步');
        return;
      }
      await updateWeighingSyncStatus(row.dataId, next);
      setItems((prev) =>
        prev.map((item) =>
          item.dataId === row.dataId
            ? { ...item, status: next, updateTime: formatBizDateTime() }
            : item,
        ),
      );
      message.success(next === '0' ? '已标记为已同步' : '已标记为待同步');
    } catch {
      // request 拦截器已提示
    } finally {
      setSavingId(null);
    }
  };

  const handleEdit = useCallback((record: SyncDataItem) => {
    setEditing(record);
    form.setFieldsValue(record);
    setAddModalOpen(true);
  }, [form]);

  const defaultColumns: ColumnsType<SyncDataItem> = useMemo(
    () => [
      {
        title: <span style={{ whiteSpace: 'nowrap' }}>编号</span>,
        dataIndex: 'code',
        width: 100,
        render: (val: string, row) => (
          <a
            style={{ color: '#1890ff', cursor: 'pointer' }}
            onClick={(e) => {
              e.preventDefault();
              handleEdit(row);
            }}
          >
            {val || '-'}
          </a>
        ),
      },
      {
        title: <span style={{ whiteSpace: 'nowrap' }}>议价/销户</span>,
        dataIndex: 'negotiation',
        width: 100,
        render: (val: string) => {
          if (!val) return '-';
          const isNegotiated = val.includes('议');
          return <Tag color={isNegotiated ? 'orange' : 'green'}>{val}</Tag>;
        },
      },
      {
        title: <span style={{ whiteSpace: 'nowrap' }}>吨位</span>,
        dataIndex: 'tonnage',
        width: 90,
        align: 'right',
        render: (val: number | string) => {
          const n = Number(val);
          return Number.isFinite(n) ? n.toFixed(2) : val ?? '-';
        },
      },
      {
        title: <span style={{ whiteSpace: 'nowrap' }}>状态</span>,
        dataIndex: 'status',
        width: 130,
        render: (val: string, row) => {
          const key = rowSavingKey(row);
          return (
            <Select
              size="small"
              style={{ width: 108 }}
              value={normalizeStatus(val)}
              options={[...STATUS_OPTIONS]}
              loading={savingId === key}
              disabled={!!savingId && savingId !== key}
              onChange={(v) => handleStatusChange(row, v as '0' | '1')}
            />
          );
        },
      },
      { title: <span style={{ whiteSpace: 'nowrap' }}>提交人</span>, dataIndex: 'submitter', width: 100 },
      { title: <span style={{ whiteSpace: 'nowrap' }}>提交时间</span>, dataIndex: 'submitTime', width: 170 },
      { title: <span style={{ whiteSpace: 'nowrap' }}>更新时间</span>, dataIndex: 'updateTime', width: 170 },
      makeEditColumn<SyncDataItem>(handleEdit),
    ],
    [savingId, handleEdit],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    } = useListTableConfig<SyncDataItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 860,
    defaultSort: DEFAULT_SORT,
    onSortChange,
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
      optionSource: items,
      excludeKeys: ['action'],
    },
  });

  const isCodeDuplicate = async (code: string, excludeId?: number) => {
    const normalized = String(code || '').trim();
    if (!normalized) return false;
    const sameCode = (row: SyncDataItem) =>
      String(row.code || '').trim().toUpperCase() === normalized.toUpperCase()
      && (excludeId == null || row.id !== excludeId);

    if (getLocalBizRows<SyncDataItem>(BIZ_KEY).some(sameCode)) return true;
    if (items.some(sameCode)) return true;

    try {
      const res = await getJdyBusinessData(BIZ_KEY, {
        pageNo: 1,
        pageSize: 50,
        keyword: normalized,
      });
      const records = (res.data?.records || []) as unknown as SyncDataItem[];
      return records.some(sameCode);
    } catch {
      return false;
    }
  };

  const handleAdd = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ negotiation: '销', status: '1' });
    setAddModalOpen(true);
  };

  const handleAddSubmit = async () => {
    try {
      const values = await form.validateFields();
      const code = String(values.code || '').trim();
      if (await isCodeDuplicate(code, editing?.id)) {
        message.error(`编号「${code}」已存在，请勿重复添加`);
        form.setFields([{ name: 'code', errors: ['编号已存在，不能重复添加'] }]);
        return;
      }
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        code,
        negotiation: values.negotiation || '',
        tonnage: values.tonnage,
        status: values.status,
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
        dataId: editing?.dataId,
      };
      const summary = buildChangeSummary(editing, payload);
      let saved: SyncDataItem;
      if (editing?.dataId) {
        // 地磅/镜像行：直接写回 jdy 镜像，避免只写本地日志再读回旧吨位
        await updateWeighingSyncRecord(editing.dataId, {
          code,
          negotiation: payload.negotiation,
          tonnage: payload.tonnage,
          status: payload.status,
        });
        saved = { ...editing, ...payload };
        message.success('修改成功');
      } else if (editing) {
        saved = upsertLocalBizRow<SyncDataItem>(BIZ_KEY, { ...payload, id: editing.id });
        await flushBizLocalServerSync(BIZ_KEY, [saved]);
        message.success('修改成功');
      } else {
        saved = addLocalBizRow<SyncDataItem>(BIZ_KEY, payload);
        await flushBizLocalServerSync(BIZ_KEY, [saved]);
        message.success('已添加（本地）');
      }
      const recordKey = bizRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: editing ? '更新' : '创建',
            summary,
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断主流程
        }
      }
      setReloadKey((k) => k + 1);
      setEditing(null);
      setAddModalOpen(false);
      form.resetFields();
    } catch {
      // form validation / request failed（request 拦截器已提示）
    }
  };

  const handleSaveDraft = () => {
    message.success('草稿保存成功！');
    setAddModalOpen(false);
  };

  const handleDelete = () => {
    if (!canDelete) {
      message.warning('无删除权限');
      return;
    }
    if (selectedRowKeys.length === 0) {
      message.warning('请先勾选要删除的数据');
      return;
    }
    // rowKey 为 dataId || id，需按同一规则匹配勾选行
    const keySet = new Set(selectedRowKeys.map(String));
    const rows = items.filter((row) => keySet.has(String(row.dataId || row.id)));
    if (!rows.length) {
      message.warning('勾选的数据不在当前列表中，请重新勾选');
      return;
    }
    Modal.confirm({
      title: '确认删除',
      content: `将选中的 ${rows.length} 条过磅同步数据移入回收站，可在「系统管理 → 回收站」恢复或彻底删除。`,
      okText: '移入回收站',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        const count = await moveBizRowsToRecycleBin(BIZ_KEY, rows);
        message.success(`已移入回收站 ${count} 条`);
        setSelectedRowKeys([]);
        setItems((prev) =>
          prev.filter((row) => !keySet.has(String(row.dataId || row.id))),
        );
        setTotal((t) => Math.max(0, t - count));
        setReloadKey((k) => k + 1);
      },
    });
  };

  const metaRecordKey = bizRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

  return (
    <div className="page-container">
      <Card title="过磅同步数据">
        <div
          style={{
            marginBottom: 12,
            padding: '8px 12px',
            background: '#fffbe6',
            color: '#ad6800',
            border: '1px solid #ffe58f',
            borderRadius: 6,
          }}
        >
          删除会移入「系统管理 → 回收站」（含地磅/镜像数据），列表不再显示；可在回收站恢复或彻底删除。
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: isMobile ? 'column' : 'row',
            alignItems: isMobile ? 'stretch' : 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
            gap: 12,
          }}
        >
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加
            </Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyWeighingSync}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            {canDelete ? (
              <Button icon={<DeleteOutlined />} danger onClick={handleDelete}>
                删除
              </Button>
            ) : null}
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
          <BasicFuzzyFilter
            fields={FILTER_FIELDS}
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
            onFieldValuesChange={(next) => {
              setFieldValues(next);
              setPageNo(1);
            }}
            optionSource={items}
            valueLabels={FILTER_VALUE_LABELS}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshLoading={loading}
          />
            {columnVisibilityButton}
        </div>

        <Table
          rowKey={(r) => String(r.dataId || r.id)}
          columns={columns}
          components={tableComponents}
          dataSource={items}
          loading={loading}
          size={isMobile ? 'small' : 'middle'}
          scroll={{ x: scrollX }}
          sticky={sticky}
          rowSelection={{
            selectedRowKeys,
            onChange: setSelectedRowKeys,
          }}
          pagination={{
            current: pageNo,
            pageSize,
            total,
            size: isMobile ? 'small' : 'middle',
            simple: isMobile,
            showSizeChanger: !isMobile,
            showTotal: (t) => (isMobile ? `共 ${t} 条` : `共 ${t} 条（本地库 · 地磅直写 / 可同步简道云历史）`),
            onChange: (page, size) => {
              setPageNo(page);
              setPageSize(size);
            },
          }}
        />
      </Card>

      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setAddModalOpen(false);
        }}
        width={isMobile ? '100%' : 1000}
        closable={false}
        centered
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
        footer={
          <div style={{ display: 'flex', gap: 16 }}>
            <Button
              type="primary"
              size="large"
              onClick={handleAddSubmit}
              style={{ flex: 1, background: '#00a884', borderColor: '#00a884', height: 44 }}
            >
              提交
            </Button>
            <Button size="large" onClick={handleSaveDraft} style={{ flex: 1, height: 44 }}>
              保存草稿
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '16px 24px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
                {editing ? '编辑过磅同步数据' : '添加过磅同步数据'}
              </span>
              <Space>
                <ExpandOutlined style={{ fontSize: 16, cursor: 'pointer', color: '#666' }} />
                <span
                  onClick={() => {
                    setEditing(null);
                    setAddModalOpen(false);
                  }}
                  style={{ fontSize: 18, cursor: 'pointer', color: '#999', lineHeight: '20px' }}
                >
                  ×
                </span>
              </Space>
            </div>

            <Form
              form={form}
              layout="vertical"
              requiredMark
              initialValues={{ code: '', negotiation: '销', tonnage: null, status: '1' }}
            >
              <Form.Item
                label="编号"
                name="code"
                validateDebounce={400}
                rules={[
                  { required: true, message: '请输入编号' },
                  {
                    validator: async (_, value) => {
                      const code = String(value || '').trim();
                      if (!code) return;
                      if (await isCodeDuplicate(code, editing?.id)) {
                        throw new Error('编号已存在，不能重复添加');
                      }
                    },
                  },
                ]}
              >
                <Input placeholder="请输入编号" allowClear />
              </Form.Item>
              <Form.Item label="议价/销户" name="negotiation">
                <Select
                  placeholder="请选择"
                  allowClear
                  options={[
                    { value: '销', label: '销户' },
                    { value: '议', label: '议价' },
                  ]}
                />
              </Form.Item>
              <Form.Item label="吨位" name="tonnage" rules={[{ required: true, message: '请输入吨位' }]}>
                <InputNumber placeholder="请填写数值" style={{ width: '100%' }} min={0} precision={2} step={0.01} />
              </Form.Item>
              <Form.Item label="状态" name="status" rules={[{ required: true, message: '请选择状态' }]}>
                <Select placeholder="请选择状态" options={[...STATUS_OPTIONS]} />
              </Form.Item>

              <BizFormMetaFooter
                submitter={formMeta.submitter}
                submitTime={formMeta.submitTime}
                updateTime={formMeta.updateTime}
              />
            </Form>
          </div>

          {!isMobile && (
            <div style={{ width: 280, flexShrink: 0 }} key={`${metaRecordKey || 'new'}-${metaTick}`}>
              <BizRecordSidePanel bizKey={BIZ_KEY} recordKey={metaRecordKey} height={520} />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
