import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Card,
  Table,
  Input,
  Button,
  Space,
  message,
  Modal,
  Form,
  DatePicker,
  Radio,
  Row,
  Col,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  ExpandOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import DictSelect from '@/components/DictSelect';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import { makeEditColumn } from '@/components/TableEditColumn';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import EditableCell from '@/components/EditableCell';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import { findSupplierByName } from '@/utils/supplierStore';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { getJdyBusinessData, syncJdyReceipt } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { offerSettlementCascadeFromReceipt } from '@/components/SettlementCascadeConfirm';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import {
  type ExcelColumn,
  type ImportMode,
  exportListRows,
  formatBoolCell,
  mergeImportedRows,
  normalizeExcelDateCell,
  parseBoolCell,
} from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import { getStoredUser } from '@/config/apps';
import { confirmMoveToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { useListTableConfig, getColumnKey } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';
import dayjs from 'dayjs';

const BIZ_KEY = 'receipt';
const PAGE_LIST_KEY = 'business.receipt';

/**
 * 对齐「1.业务收货-数据模板.xlsx」：
 * - 大板车：散户可空；大板车数据填大板车车牌号
 * - 车牌号 / 供应商 / 日期 / 销户议价：必填
 */
const RECEIPT_EXCEL_COLUMNS: ExcelColumn[] = [
  {
    key: 'supplierName',
    title: '供应商名称',
    aliases: ['供应商名称(必填)', '供应商'],
  },
  { key: 'returnLocation', title: '回车地', optional: true },
  { key: 'contactPhone', title: '联系电话', aliases: ['电话', '手机号'], optional: true },
  {
    key: 'datetime',
    title: '日期时间',
    aliases: ['日期时间(年-月-日)', '日期时间(年-月-日)(必填)', '日期'],
    importParse: (raw) => normalizeExcelDateCell(raw),
  },
  {
    key: 'bigTruck',
    title: '大板车',
    aliases: ['大板车车牌号', '大板车牌号', '大板车号'],
    optional: true,
  },
  {
    key: 'plateNo',
    title: '车牌号',
    aliases: ['车牌号(必填)', '车牌'],
  },
  {
    key: 'isNegotiated',
    title: '销户/议价',
    aliases: ['销户/议价(必填)', '议价', '销户'],
    exportValue: (r) => formatBoolCell(r.isNegotiated),
    importParse: (raw) => parseBoolCell(raw) ?? false,
  },
  {
    key: 'ownerIdInfo',
    title: '车主身份信息',
    optional: true,
    exportValue: (r) => formatBoolCell(r.ownerIdInfo),
    importParse: (raw) => {
      const b = parseBoolCell(raw);
      if (b === true) return 'pass';
      if (b === false) return 'fail';
      const s = String(raw ?? '').trim();
      return s || 'other';
    },
  },
  {
    key: 'drivingLicense',
    title: '行车本',
    optional: true,
    exportValue: (r) => formatBoolCell(r.drivingLicense),
    importParse: (raw) => parseBoolCell(raw) ?? false,
  },
  {
    key: 'registrationCert',
    title: '登记证书',
    optional: true,
    exportValue: (r) => formatBoolCell(r.registrationCert),
    importParse: (raw) => parseBoolCell(raw) ?? false,
  },
  { key: 'remark', title: '需说明事项', optional: true },
  {
    key: 'isChecked',
    title: '是否查验',
    optional: true,
    exportValue: (r) => formatBoolCell(r.isChecked),
    importParse: (raw) => parseBoolCell(raw) ?? false,
  },
  { key: 'submitter', title: '提交人', optional: true },
  { key: 'submitTime', title: '提交时间', optional: true },
  { key: 'updateTime', title: '更新时间', optional: true },
];

/** 内联可编辑文本（查验标记/流程字段仍走弹窗） */
const INLINE_TEXT_KEYS = new Set([
  'supplierName',
  'returnLocation',
  'contactPhone',
  'bigTruck',
  'plateNo',
  'remark',
]);

interface ReceiptItem {
  id: number;
  dataId?: string;
  supplierName: string;
  returnLocation: string;
  contactPhone: string;
  datetime: string;
  bigTruck: string;
  plateNo: string;
  isNegotiated: boolean;
  ownerIdInfo: string;
  drivingLicense: boolean;
  registrationCert: boolean;
  remark: string;
  isChecked: boolean;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

interface AddFormData {
  supplierName: string;
  returnLocation: string;
  contactPhone: string;
  datetime: string;
  bigTruck: string;
  plateNo: string;
  negotiateType: 'pass' | 'fail' | 'other';
  ownerIdType: 'pass' | 'fail' | 'other';
  drivingLicenseType: 'pass' | 'fail' | 'other';
  registrationCertType: 'pass' | 'fail' | 'other';
  remark: string;
}

const FILTER_FIELDS = [
  { key: 'supplierName', label: '供应商名称' },
  { key: 'returnLocation', label: '回车地' },
  { key: 'contactPhone', label: '联系电话' },
  { key: 'datetime', label: '日期时间' },
  { key: 'bigTruck', label: '大板车' },
  { key: 'plateNo', label: '车牌号' },
  { key: 'remark', label: '需说明事项' },
];

const FIELD_LABELS: Record<string, string> = {
  supplierName: '供应商名称',
  returnLocation: '回车地',
  contactPhone: '联系电话',
  datetime: '日期时间',
  bigTruck: '大板车',
  plateNo: '车牌号',
  isNegotiated: '销户/议价',
  ownerIdInfo: '车主身份信息',
  drivingLicense: '行车本',
  registrationCert: '登记证书',
  remark: '需说明事项',
};

const CheckIcon = () => (
  <CheckCircleFilled style={{ color: '#52c41a', fontSize: 18 }} />
);
const CrossIcon = () => (
  <CloseCircleFilled style={{ color: '#ff4d4f', fontSize: 18 }} />
);

function renderMark(val: unknown) {
  if (val === true || val === '是' || val === '√' || val === '✓' || val === '✔') return <CheckIcon />;
  if (val === false || val === '否' || val === '×' || val === '✕' || val === '✖') return <CrossIcon />;
  if (val == null || val === '') return '-';
  return String(val);
}

function receiptRecordKey(record: Pick<ReceiptItem, 'id' | 'dataId'> | null | undefined) {
  if (!record) return undefined;
  if (record.dataId) return String(record.dataId);
  if (record.id != null) return String(record.id);
  return undefined;
}

function markLabel(val: unknown) {
  if (val === true || val === 'pass' || val === '是' || val === '√') return '通过';
  if (val === false || val === 'fail' || val === '否' || val === '×') return '不通过';
  return String(val ?? '其他');
}

function buildChangeSummary(before: ReceiptItem | null, after: Record<string, unknown>) {
  if (!before) {
    return `创建业务收货：${after.supplierName || ''} ${after.plateNo || ''}`.trim();
  }
  const keys = Object.keys(FIELD_LABELS);
  const parts: string[] = [];
  keys.forEach((key) => {
    const prev = (before as unknown as Record<string, unknown>)[key];
    const next = after[key];
    const prevStr = typeof prev === 'boolean' ? markLabel(prev) : String(prev ?? '');
    const nextStr = typeof next === 'boolean' ? markLabel(next) : String(next ?? '');
    if (prevStr !== nextStr) {
      parts.push(`${FIELD_LABELS[key]}：${prevStr || '空'} → ${nextStr || '空'}`);
    }
  });
  return parts.length ? parts.join('；') : '保存业务收货（无字段变更）';
}

const baseColumns: ColumnsType<ReceiptItem> = [
  { title: '供应商名称', dataIndex: 'supplierName', width: 140, fixed: 'left', ellipsis: true },
  { title: '回车地', dataIndex: 'returnLocation', width: 72 },
  { title: '联系电话', dataIndex: 'contactPhone', width: 110 },
  { title: '日期时间', dataIndex: 'datetime', width: 140 },
  {
    title: '大板车',
    dataIndex: 'bigTruck',
    width: 90,
    render: (val: string) => val || '-',
  },
  { title: '车牌号', dataIndex: 'plateNo', width: 96 },
  {
    title: '销户/议价',
    dataIndex: 'isNegotiated',
    width: 80,
    render: (val: boolean) => renderMark(val),
  },
  {
    title: '车主身份信息',
    dataIndex: 'ownerIdInfo',
    width: 96,
    render: (val: string | boolean) => renderMark(val),
  },
  {
    title: '行车本',
    dataIndex: 'drivingLicense',
    width: 64,
    render: (val: boolean) => renderMark(val),
  },
  {
    title: '登记证书',
    dataIndex: 'registrationCert',
    width: 72,
    render: (val: boolean) => renderMark(val),
  },
  { title: '需说明事项', dataIndex: 'remark', width: 120, render: (val: string) => val || '-' },
  {
    title: '是否查验',
    dataIndex: 'isChecked',
    width: 72,
    render: (val: boolean) => (val ? '是' : '否'),
  },
  {
    title: '提交人',
    dataIndex: 'submitter',
    width: 80,
    render: (val: string) => <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val}</span>,
  },
  { title: '提交时间', dataIndex: 'submitTime', width: 140 },
  { title: '更新时间', dataIndex: 'updateTime', width: 140 },
];

function toPassFail(val: unknown): 'pass' | 'fail' | 'other' {
  if (val === true || val === '是' || val === '√' || val === '✓' || val === '✔' || val === 'pass') return 'pass';
  if (val === false || val === '否' || val === '×' || val === '✕' || val === '✖' || val === 'fail') return 'fail';
  return 'other';
}

const iconRadioStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
};

function IconRadioGroup({
  value,
  onChange,
}: {
  value?: 'pass' | 'fail' | 'other';
  onChange?: (val: 'pass' | 'fail' | 'other') => void;
}) {
  return (
    <Radio.Group
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
      style={{ display: 'flex', gap: 24 }}
    >
      <Radio value="pass" style={iconRadioStyle}>
        <CheckCircleFilled style={{ color: '#52c41a', fontSize: 18 }} />
      </Radio>
      <Radio value="fail" style={iconRadioStyle}>
        <CloseCircleFilled style={{ color: '#ff4d4f', fontSize: 18 }} />
      </Radio>
      <Radio value="other" style={iconRadioStyle}>
        其他
      </Radio>
    </Radio.Group>
  );
}

export default function ReceiptPage() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz(BIZ_KEY);
  const [dataSource, setDataSource] = useState<ReceiptItem[]>([]);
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
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage: resetToFirstPage,
  });

  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState<ReceiptItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [addForm] = Form.useForm<AddFormData>();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (pageNo === 1) {
          await hydrateLocalBizRowsFromServer<ReceiptItem>(BIZ_KEY);
        }
        if (cancelled) return;
        const res = await getJdyBusinessData('receipt', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = (res.data?.records || []) as unknown as ReceiptItem[];
        setDataSource(remote);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('业务收货加载失败，请稍后重试');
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

  // 搜索框即时输入；防抖后走服务端关键字；字段筛选在当前结果上再模糊
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);

  const handleAdd = () => {
    setEditing(null);
    addForm.resetFields();
    addForm.setFieldsValue({
      datetime: dayjs() as never,
      negotiateType: 'pass',
      ownerIdType: 'pass',
      drivingLicenseType: 'pass',
      registrationCertType: 'pass',
    });
    setAddModalOpen(true);
  };

  const handleEdit = useCallback((record: ReceiptItem) => {
    setEditing(record);
    addForm.setFieldsValue({
      supplierName: record.supplierName,
      returnLocation: record.returnLocation,
      contactPhone: record.contactPhone,
      datetime: record.datetime ? dayjs(record.datetime) : dayjs(),
      bigTruck: record.bigTruck,
      plateNo: record.plateNo,
      negotiateType: toPassFail(record.isNegotiated),
      ownerIdType: toPassFail(record.ownerIdInfo),
      drivingLicenseType: toPassFail(record.drivingLicense),
      registrationCertType: toPassFail(record.registrationCert),
      remark: record.remark,
    } as never);
    setAddModalOpen(true);
  }, [addForm]);

  const saveInlineField = useCallback(
    async (record: ReceiptItem, field: string, value: unknown) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const prevVal = (record as unknown as Record<string, unknown>)[field];
      const nextRecord: ReceiptItem = {
        ...record,
        [field]: value,
        updateTime: now,
      } as ReceiptItem;
      const label = FIELD_LABELS[field] || field;
      const summary = `${label}：${String(prevVal ?? '') || '空'} → ${String(value ?? '') || '空'}`;
      const saved = upsertLocalBizRow<ReceiptItem>('receipt', nextRecord);
      setDataSource((prev) => prev.map((row) => (row.id === saved.id ? { ...row, ...saved } : row)));
      message.success({ content: '已保存', duration: 1 });
      const recordKey = receiptRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: '更新',
            summary,
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断
        }
      }
    },
    [],
  );

  const defaultColumns: ColumnsType<ReceiptItem> = useMemo(() => {
    const cols = baseColumns.map((col) => {
      const key = getColumnKey(col);
      if (INLINE_TEXT_KEYS.has(key)) {
        return {
          ...col,
          render: (val: unknown, record: ReceiptItem) => (
            <EditableCell
              type="text"
              value={val}
              display={
                key === 'bigTruck' || key === 'remark'
                  ? (val as string) || '-'
                  : val == null || val === ''
                    ? ''
                    : String(val)
              }
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      return col;
    });
    return [...cols, makeEditColumn<ReceiptItem>(handleEdit)];
  }, [handleEdit, saveInlineField]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    groupByKey,
    columnVisibilityButton,
  } = useListTableConfig<ReceiptItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 1800,
    onSortChange,
    headerMenu: {
      fieldValues,
      onFieldValuesChange: (next) => {
        setFieldValues(next);
        setPageNo(1);
      },
      selectedFields,
      onSelectedFieldsChange: (next) => {
        setSelectedFields(next);
        setPageSearchFieldKeys(PAGE_LIST_KEY, next);
        setPageNo(1);
      },
      fieldOps,
      onFieldOpsChange: setFieldOps,
      optionSource: dataSource,
      excludeKeys: ['action'],
    },
  });

  const handleAddSubmit = async () => {
    try {
      const values = await addForm.validateFields();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const datetime = values.datetime ? dayjs(values.datetime).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD');
      const operator = user.nickname || user.username || '系统';
      const payload = {
        supplierName: values.supplierName || '',
        returnLocation: values.returnLocation || '',
        contactPhone: values.contactPhone || '',
        datetime,
        // 散户：大板车可空；大板车数据：填写大板车车牌号
        bigTruck: values.bigTruck || '',
        plateNo: values.plateNo || '',
        isNegotiated: values.negotiateType === 'pass',
        ownerIdInfo: values.ownerIdType || '',
        drivingLicense: values.drivingLicenseType === 'pass',
        registrationCert: values.registrationCertType === 'pass',
        remark: values.remark || '',
        isChecked: editing?.isChecked ?? false,
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      const summary = buildChangeSummary(editing, payload);
      const wasEditing = !!editing;
      const beforeEdit = editing ? { plateNo: editing.plateNo } : null;
      let saved: ReceiptItem;
      if (editing) {
        saved = upsertLocalBizRow<ReceiptItem>('receipt', {
          ...payload,
          id: editing.id,
          dataId: editing.dataId,
        });
      } else {
        saved = addLocalBizRow<ReceiptItem>('receipt', payload);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(wasEditing ? '修改成功！' : '提交成功！');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      const recordKey = receiptRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: wasEditing ? '更新' : '创建',
            summary,
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断主流程
        }
      }
      setPageNo(1);
      setReloadKey((k) => k + 1);
      setEditing(null);
      setAddModalOpen(false);
      if (wasEditing && beforeEdit) {
        try {
          await offerSettlementCascadeFromReceipt({
            before: beforeEdit,
            after: payload as unknown as Record<string, unknown>,
          });
        } catch {
          // 级联失败不回滚源头
        }
      }
    } catch {
      // validation failed
    }
  };

  const handleSaveDraft = () => {
    message.success('草稿保存成功！');
    setAddModalOpen(false);
  };

  const handleImport = () => {
    setImportModalOpen(true);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportListRows({
        allRows: dataSource,
        selectedRowKeys,
        columns: RECEIPT_EXCEL_COLUMNS,
        fileName: '业务收货',
        expectedTotal: total,
        fetchAllRows: () =>
          fetchAllFilteredBizRows<ReceiptItem>(BIZ_KEY, {
            keyword: keyword || undefined,
            ...listQuery,
            expectedTotal: total,
          }),
      });
    } finally {
      setExporting(false);
    }
  };

  const handleImportRows = async (rows: Record<string, unknown>[], mode: ImportMode) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const existing = getLocalBizRows<ReceiptItem>(BIZ_KEY);

    const invalidLines: string[] = [];
    const normalized: Record<string, unknown>[] = [];
    rows.forEach((r, idx) => {
      const supplierName = String(r.supplierName ?? '').trim();
      const datetime = normalizeExcelDateCell(r.datetime);
      const plateNo = String(r.plateNo ?? '').trim();
      // 散户可不填；大板车数据填车牌。字面量「大板车」视为未填
      const bigTruckRaw = String(r.bigTruck ?? '').trim();
      const bigTruck = !bigTruckRaw || bigTruckRaw === '大板车' ? '' : bigTruckRaw;
      const lineNo = idx + 2;
      if (!supplierName || !datetime || !plateNo) {
        invalidLines.push(`第 ${lineNo} 行缺少供应商/日期/车牌号`);
        return;
      }
      normalized.push({
        supplierName,
        returnLocation: String(r.returnLocation ?? '').trim(),
        contactPhone: String(r.contactPhone ?? '').trim(),
        datetime,
        bigTruck,
        plateNo,
        isNegotiated: Boolean(r.isNegotiated),
        ownerIdInfo: (r.ownerIdInfo as string) || '',
        drivingLicense: Boolean(r.drivingLicense),
        registrationCert: Boolean(r.registrationCert),
        remark: String(r.remark ?? '').trim(),
        isChecked: Boolean(r.isChecked),
        submitter: String(r.submitter ?? '').trim() || operator,
        submitTime: String(r.submitTime ?? '').trim() || now,
        updateTime: now,
      });
    });

    if (!normalized.length) {
      throw new Error(
        invalidLines.length
          ? `无可导入数据：${invalidLines.slice(0, 3).join('；')}${invalidLines.length > 3 ? '…' : ''}`
          : '无可导入数据',
      );
    }
    if (invalidLines.length) {
      message.warning(
        `已跳过 ${invalidLines.length} 行无效数据（${invalidLines.slice(0, 2).join('；')}${invalidLines.length > 2 ? '…' : ''}）`,
      );
    }

    let importedRows: ReceiptItem[] = [];
    if (mode === 'overwrite') {
      importedRows = normalized.map((r, i) => ({ ...r, id: Date.now() + i })) as ReceiptItem[];
      setLocalBizRows(BIZ_KEY, importedRows);
      message.success(`已覆盖导入 ${importedRows.length} 条`);
    } else {
      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        ['plateNo', 'datetime'],
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as ReceiptItem;
        return { ...r, id: Date.now() + i } as unknown as ReceiptItem;
      });
      setLocalBizRows(BIZ_KEY, withIds);
      // 仅同步本次触及的车牌+日期行，避免整表回写
      const touchedKeys = new Set(
        normalized.map((r) => `${String(r.plateNo ?? '').trim()}|${String(r.datetime ?? '').trim()}`),
      );
      importedRows = withIds.filter((r) =>
        touchedKeys.has(`${String(r.plateNo ?? '').trim()}|${String(r.datetime ?? '').trim()}`),
      );
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}`
          : `导入完成：新增 ${added} 条`,
      );
    }

    const synced = await flushBizLocalServerSync(BIZ_KEY, importedRows);
    if (!synced) {
      message.warning('已写入本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
    }
    setPageNo(1);
    setReloadKey((k) => k + 1);
  };

  const handleDelete = () => {
    confirmMoveToRecycleBin({
      bizKey: BIZ_KEY,
      selectedKeys: selectedRowKeys as Array<string | number>,
      dataSource,
      label: '业务收货',
      canDelete,
      onDone: () => {
        setSelectedRowKeys([]);
        setReloadKey((k) => k + 1);
      },
    });
  };

  const metaRecordKey = receiptRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

  return (
    <div className="page-container">
      <Card
        styles={{ body: { padding: 0 } }}
      >
        <div
          style={{
            padding: '8px 16px',
            background: '#fffbe6',
            color: '#ad6800',
            borderBottom: '1px solid #ffe58f',
          }}
        >
          本页读本地库，打开即可；「同步」仅拉取上次之后的增量，「重新同步所有」才全量拉取。大板车列：散户可空，大板车数据请填写大板车车牌号；车辆车牌号必填。批量导入请用标准模板（与成品销售相同导入组件）。
        </div>

        {/* 操作工具栏 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            padding: '8px 16px',
            background: '#fff',
            borderBottom: '1px solid #f0f0f0',
            gap: 8,
          }}
        >
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加
            </Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyReceipt}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button icon={<ImportOutlined />} onClick={handleImport}>
              导入
            </Button>
            <Tooltip
              title={
                selectedRowKeys.length && selectedRowKeys.length < dataSource.length
                  ? `导出勾选的 ${selectedRowKeys.length} 条`
                  : '导出当前筛选条件下的全部数据（含跨页；表头全选也按全部筛选导出）'
              }
            >
              <Button icon={<ExportOutlined />} loading={exporting} onClick={() => void handleExport()}>
                {selectedRowKeys.length && selectedRowKeys.length < dataSource.length
                  ? `导出(${selectedRowKeys.length})`
                  : '导出'}
              </Button>
            </Tooltip>
            {canDelete ? (
              <Button icon={<DeleteOutlined />} onClick={handleDelete}>
                删除
              </Button>
            ) : null}
            <Tooltip title="恢复默认列宽、列顺序、隐藏列与冻结列">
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
            {groupByKey ? (
              <span style={{ color: '#08979c', fontSize: 13 }}>
                已按「{FIELD_LABELS[groupByKey] || groupByKey}」分组
              </span>
            ) : null}
          </Space>
          <Space wrap>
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
                setPageNo(1);
              }}
              fieldValues={fieldValues}
              onFieldValuesChange={(next) => {
                setFieldValues(next);
                setPageNo(1);
              }}
              optionSource={dataSource}
              inputWidth={isMobile ? '100%' : 200}
              onRefresh={() => setReloadKey((k) => k + 1)}
              refreshLoading={loading}
            />
            {columnVisibilityButton}
</Space>
        </div>

        {/* 数据表格 */}
        <div style={{ background: '#fff', padding: '0 16px' }}>
          <Table
            rowKey="id"
            size="small"
            columns={columns}
            components={tableComponents}
            dataSource={dataSource}
            loading={loading}
            scroll={{ x: scrollX }}
          sticky={sticky}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
            }}
            pagination={withMobilePagination(isMobile, {
              current: pageNo,
              pageSize,
              total,
              showSizeChanger: true,
              showTotal: (t) => `共 ${t} 条`,
              pageSizeOptions: ['10', '20', '50', '100'],
              onChange: (page, size) => {
                setPageNo(page);
                setPageSize(size);
              },
              onShowSizeChange: (page, size) => {
                setPageNo(page);
                setPageSize(size);
              },
            })}
          />
        </div>
      </Card>

      {/* 添加 / 编辑弹窗 */}
      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setAddModalOpen(false);
        }}
        width={isMobile ? '100%' : 1100}
        closable={false}
        styles={{ body: { padding: 0 } }}
        footer={
          <div style={{ display: 'flex', gap: 16 }}>
            <Button
              type="primary"
              size="large"
              onClick={handleAddSubmit}
              style={{ flex: 1 }}
            >
              提交
            </Button>
            <Button
              size="large"
              onClick={handleSaveDraft}
              style={{ flex: 1 }}
            >
              保存草稿
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '16px 24px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
                {editing ? '编辑业务收货' : '业务收货'}
              </span>
              <Space>
                <ExpandOutlined style={{ fontSize: 16, cursor: 'pointer', color: '#666' }} />
                <span
                  onClick={() => setAddModalOpen(false)}
                  style={{ fontSize: 18, cursor: 'pointer', color: '#999', lineHeight: '20px' }}
                >
                  ×
                </span>
              </Space>
            </div>

            <Form
              form={addForm}
              layout="vertical"
              initialValues={{
                supplierName: undefined,
                returnLocation: '',
                contactPhone: '',
                datetime: dayjs(),
                bigTruck: '',
                plateNo: '',
                negotiateType: 'pass',
                ownerIdType: 'pass',
                drivingLicenseType: 'pass',
                registrationCertType: 'pass',
                remark: '',
              }}
            >
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item
                    label="供应商名称"
                    name="supplierName"
                    rules={[{ required: true, message: '请选择供应商' }]}
                  >
                    <DictSelect
                      dict="supplier"
                      placeholder="请选择供应商（基础资料）"
                      style={{ width: '100%' }}
                      onChange={(v) => {
                        const s = findSupplierByName(String(v || ''));
                        if (s) {
                          addForm.setFieldsValue({
                            supplierName: s.supplierName,
                            contactPhone: s.contactPhone || addForm.getFieldValue('contactPhone'),
                          });
                        }
                      }}
                    />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item label="回车地" name="returnLocation">
                    <Input placeholder="请输入" />
                  </Form.Item>
                </Col>
                <Col span={6}>
                  <Form.Item label="联系电话" name="contactPhone">
                    <Input placeholder="请输入" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item
                    label="日期时间"
                    name="datetime"
                    rules={[{ required: true, message: '请选择日期' }]}
                  >
                    <DatePicker
                      style={{ width: '100%' }}
                      format="YYYY-MM-DD"
                    />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item
                    label="大板车"
                    name="bigTruck"
                    extra="散户可不填；大板车数据请填写大板车车牌号"
                  >
                    <Input placeholder="散户留空，大板车填车牌号" />
                  </Form.Item>
                </Col>
              </Row>

              <div style={{ borderTop: '1px dashed #e8e8e8', margin: '16px 0' }} />

              <div style={{ color: '#1890ff', fontWeight: 500, marginBottom: 16 }}>车辆清单</div>

              <Row gutter={16}>
                <Col span={24}>
                  <Form.Item
                    label="车牌号"
                    name="plateNo"
                    rules={[{ required: true, message: '请输入车牌号' }]}
                  >
                    <Input placeholder="请输入" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item
                    label="销户/议价"
                    name="negotiateType"
                    rules={[{ required: true, message: '请选择销户/议价' }]}
                  >
                    <IconRadioGroup />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="车主身份信息">
                    <Form.Item name="ownerIdType" noStyle>
                      <IconRadioGroup />
                    </Form.Item>
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item label="行车本">
                    <Form.Item name="drivingLicenseType" noStyle>
                      <IconRadioGroup />
                    </Form.Item>
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="登记证书">
                    <Form.Item name="registrationCertType" noStyle>
                      <IconRadioGroup />
                    </Form.Item>
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item label="需说明事项" name="remark">
                <Input.TextArea
                  placeholder="请输入"
                  rows={3}
                />
              </Form.Item>

              {/* 系统字段：提交人 / 提交时间 / 更新时间 */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 24,
                  padding: '12px 0 20px',
                  borderTop: '1px solid #f0f0f0',
                  color: '#666',
                  fontSize: 13,
                }}
              >
                <span>
                  <span style={{ color: '#999' }}>提交人</span>
                  <span style={{ marginLeft: 8, color: '#1890ff' }}>{formMeta.submitter}</span>
                </span>
                <span>
                  <span style={{ color: '#999' }}>提交时间</span>
                  <span style={{ marginLeft: 8 }}>{formMeta.submitTime}</span>
                </span>
                <span>
                  <span style={{ color: '#999' }}>更新时间</span>
                  <span style={{ marginLeft: 8 }}>{formMeta.updateTime}</span>
                </span>
              </div>
            </Form>
          </div>

          {!isMobile && (
            <div style={{ width: 280, flexShrink: 0 }} key={`${metaRecordKey || 'new'}-${metaTick}`}>
              <BizRecordSidePanel
                bizKey={BIZ_KEY}
                recordKey={metaRecordKey}
                height={520}
              />
            </div>
          )}
        </div>
      </Modal>

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={RECEIPT_EXCEL_COLUMNS}
        fileName="业务收货"
        matchKeys={['plateNo', 'datetime']}
        templateUrl={`${String(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}templates/业务收货-数据模板.xlsx`}
        tipExtra="散户可不填「大板车」；大板车数据请填写大板车车牌号；「车牌号」始终必填。"
        onImport={handleImportRows}
      />
    </div>
  );
}
