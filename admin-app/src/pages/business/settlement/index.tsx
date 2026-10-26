import { useCallback, useEffect, useMemo, useState } from 'react';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  deleteLocalBizRows,
  formatBizDateTime,
  getLocalBizRows,
  mergeLocalRemoteRows,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import DictSelect from '@/components/DictSelect';
import { makeEditColumn } from '@/components/TableEditColumn';
import BizLinkDataModal, { mapLinkedRowToFormValues } from '@/components/BizLinkDataModal';
import BasicFuzzyFilter, {
  filterBasicRows,
  filterBasicRowsByFieldValues,
} from '@/components/BasicFuzzyFilter';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import { getJdyBusinessData, syncJdySettlement } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import dayjs from 'dayjs';
import {
  Card,
  Table,
  Input,
  Button,
  Space,
  Tag,
  message,
  Modal,
  Form,
  Radio,
  Select,
  DatePicker,
  InputNumber,
  Divider,
  Row,
  Col,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  ExpandOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import {
  type ExcelColumn,
  type ImportMode,
  exportRowsToExcel,
  mergeImportedRows,
} from '@/utils/excelIo';
import type { ColumnsType } from 'antd/es/table';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import EditableCell from '@/components/EditableCell';
import { useListTableConfig, getColumnKey } from '@/hooks/useListTableConfig';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';

const BIZ_KEY = 'settlement';
const PAGE_LIST_KEY = 'business.settlement';

const SETTLEMENT_EXCEL_COLUMNS: ExcelColumn[] = [
  {
    key: 'settlementStatus',
    title: '结账情况',
    exportValue: (r) => (r.settlementStatus === 'settled' ? '已结账' : '未结账'),
    importParse: (raw) => {
      const s = String(raw ?? '').trim();
      if (['已结账', 'settled'].includes(s)) return 'settled';
      if (['未结账', 'unsettled'].includes(s)) return 'unsettled';
      return 'unsettled';
    },
  },
  { key: 'code', title: '编号' },
  { key: 'returnDate', title: '回车日期' },
  { key: 'weighDate', title: '过磅日期' },
  { key: 'plateNumber', title: '车牌号' },
  { key: 'vehicleType', title: '车辆类型' },
  { key: 'vehicleModel', title: '车辆型号' },
  { key: 'supplier', title: '供应商' },
  { key: 'salesperson', title: '业务员' },
  { key: 'returnLocation', title: '回车地' },
  { key: 'tonnage', title: '吨位' },
  { key: 'iron', title: '铁' },
  { key: 'aluminum', title: '铝' },
  { key: 'ternary', title: '三元' },
  { key: 'battery', title: '电瓶' },
  { key: 'kgDiff', title: '公斤差' },
  { key: 'deductNetWeight', title: '扣净重' },
  { key: 'deductBattery', title: '扣电瓶' },
  { key: 'goodCondition', title: '车况较好' },
  { key: 'deductTwoBox', title: '扣两厢' },
  { key: 'deductBreadBox', title: '扣面包斗斗' },
  { key: 'deductIronRing', title: '扣铁圈' },
  { key: 'deductDiesel', title: '扣柴油' },
  { key: 'selfDelivery', title: '自送' },
  { key: 'deductSmallParts', title: '扣小件' },
  { key: 'unitPrice', title: '单价' },
  { key: 'totalPrice', title: '总价' },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

/** 列表内联可编辑：数值列 */
const INLINE_NUMBER_KEYS = new Set([
  'tonnage',
  'iron',
  'aluminum',
  'ternary',
  'battery',
  'kgDiff',
  'deductNetWeight',
  'deductBattery',
  'goodCondition',
  'deductTwoBox',
  'deductBreadBox',
  'deductIronRing',
  'deductDiesel',
  'selfDelivery',
  'deductSmallParts',
  'unitPrice',
  'totalPrice',
]);

/** 列表内联可编辑：文本列 */
const INLINE_TEXT_KEYS = new Set([
  'plateNumber',
  'vehicleType',
  'vehicleModel',
  'supplier',
  'salesperson',
  'returnLocation',
  'remark',
]);

interface SettlementItem {
  id: number;
  dataId?: string;
  settlementStatus: 'settled' | 'unsettled';
  code: string;
  returnDate: string;
  weighDate: string;
  plateNumber: string;
  vehicleType: string;
  vehicleModel: string;
  supplier: string;
  salesperson: string;
  returnLocation: string;
  tonnage: number;
  iron: number;
  aluminum: number;
  ternary: number;
  battery: number;
  kgDiff: number;
  deductNetWeight: number;
  deductBattery: number;
  goodCondition: number;
  deductTwoBox: number;
  deductBreadBox: number;
  deductIronRing: number;
  deductDiesel: number;
  selfDelivery: number;
  deductSmallParts: number;
  unitPrice: number;
  totalPrice: number;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

/** 接口字段可能是 string，统一安全格式化 */
function formatFixed(val: unknown, digits = 2): string {
  if (val == null || val === '') return '';
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(digits) : String(val);
}

function formatLocale(val: unknown): string {
  if (val == null || val === '') return '';
  const n = Number(val);
  return Number.isFinite(n) ? n.toLocaleString() : String(val);
}

const FILTER_FIELDS = [
  {
    key: 'settlementStatus',
    label: '结账情况',
    options: [
      { label: '已结账', value: 'settled' },
      { label: '未结账', value: 'unsettled' },
    ],
  },
  { key: 'code', label: '编号' },
  { key: 'returnDate', label: '回车日期' },
  { key: 'weighDate', label: '过磅日期' },
  { key: 'plateNumber', label: '车牌号' },
  { key: 'vehicleType', label: '车辆类型' },
  { key: 'vehicleModel', label: '车辆型号' },
  { key: 'supplier', label: '供应商' },
  { key: 'salesperson', label: '业务员' },
  { key: 'returnLocation', label: '回车地' },
  { key: 'tonnage', label: '吨位' },
  { key: 'unitPrice', label: '单价' },
  { key: 'totalPrice', label: '总价' },
  { key: 'remark', label: '备注' },
];

const FILTER_VALUE_LABELS: Record<string, Record<string, string>> = {
  settlementStatus: { settled: '已结账', unsettled: '未结账' },
};

const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(FILTER_FIELDS.map(({ key, label }) => [key, label])),
  iron: '铁',
  aluminum: '铝',
  ternary: '三元',
  battery: '电瓶',
  kgDiff: '公斤差',
  deductNetWeight: '扣净重',
  deductBattery: '扣电瓶',
  goodCondition: '车况较好',
  deductTwoBox: '扣两厢',
  deductBreadBox: '扣面包斗斗',
  deductIronRing: '扣铁圈',
  deductDiesel: '扣柴油',
  selfDelivery: '自送',
  deductSmallParts: '扣小件',
};

function settlementStatusLabel(val: unknown) {
  if (val === 'settled') return '已结账';
  if (val === 'unsettled') return '未结账';
  return String(val ?? '');
}

function settlementRecordKey(record: Pick<SettlementItem, 'id' | 'dataId'> | null | undefined) {
  if (!record) return undefined;
  if (record.dataId) return String(record.dataId);
  if (record.id != null) return String(record.id);
  return undefined;
}

function buildChangeSummary(before: SettlementItem | null, after: Record<string, unknown>) {
  if (!before) {
    return `创建业务结账：${after.code || ''} ${after.plateNumber || ''}`.trim();
  }
  const keys = Object.keys(FIELD_LABELS);
  const parts: string[] = [];
  keys.forEach((key) => {
    const prev = (before as unknown as Record<string, unknown>)[key];
    const next = after[key];
    const prevStr = key === 'settlementStatus' ? settlementStatusLabel(prev) : String(prev ?? '');
    const nextStr = key === 'settlementStatus' ? settlementStatusLabel(next) : String(next ?? '');
    if (prevStr !== nextStr) {
      parts.push(`${FIELD_LABELS[key]}：${prevStr || '空'} → ${nextStr || '空'}`);
    }
  });
  return parts.length ? parts.join('；') : '保存业务结账（无字段变更）';
}

const baseColumns: ColumnsType<SettlementItem> = [
  {
    title: '结账情况',
    dataIndex: 'settlementStatus',
    width: 100,
    fixed: 'left',
    render: (val: string) => (
      <Tag color={val === 'settled' ? 'green' : 'red'} style={{ borderRadius: 10, padding: '2px 10px' }}>
        {val === 'settled' ? '已结账' : '未结账'}
      </Tag>
    ),
  },
  { title: '编号', dataIndex: 'code', width: 100, fixed: 'left' },
  { title: '回车日期', dataIndex: 'returnDate', width: 110 },
  { title: '过磅日期', dataIndex: 'weighDate', width: 110 },
  { title: '车牌号', dataIndex: 'plateNumber', width: 110 },
  { title: '车辆类型', dataIndex: 'vehicleType', width: 100 },
  { title: '车辆型号', dataIndex: 'vehicleModel', width: 90 },
  { title: '供应商', dataIndex: 'supplier', width: 160, ellipsis: true },
  { title: '业务员', dataIndex: 'salesperson', width: 90 },
  { title: '回车地', dataIndex: 'returnLocation', width: 80 },
  { title: '吨位', dataIndex: 'tonnage', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '铁', dataIndex: 'iron', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '铝', dataIndex: 'aluminum', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '三元', dataIndex: 'ternary', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '电瓶', dataIndex: 'battery', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '公斤差', dataIndex: 'kgDiff', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣净重', dataIndex: 'deductNetWeight', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣电瓶', dataIndex: 'deductBattery', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '车况较好', dataIndex: 'goodCondition', width: 90, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣两厢', dataIndex: 'deductTwoBox', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣面包斗斗', dataIndex: 'deductBreadBox', width: 100, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣铁圈', dataIndex: 'deductIronRing', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣柴油', dataIndex: 'deductDiesel', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '自送', dataIndex: 'selfDelivery', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '扣小件', dataIndex: 'deductSmallParts', width: 80, align: 'right', render: (val) => formatFixed(val) },
  { title: '单价', dataIndex: 'unitPrice', width: 90, align: 'right', render: (val) => formatLocale(val) },
  { title: '总价', dataIndex: 'totalPrice', width: 110, align: 'right', render: (val) => formatLocale(val) },
  { title: '备注', dataIndex: 'remark', width: 150, ellipsis: true },
  {
    title: '提交人',
    dataIndex: 'submitter',
    width: 100,
    render: (val: string) => <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val}</span>,
  },
  { title: '提交时间', dataIndex: 'submitTime', width: 170 },
  { title: '更新时间', dataIndex: 'updateTime', width: 170 },
];

export default function SettlementPage() {
  const isMobile = useIsMobile();
  const [dataSource, setDataSource] = useState<SettlementItem[]>([]);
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
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editing, setEditing] = useState<SettlementItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [addForm] = Form.useForm();
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData('settlement', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
        });
        if (cancelled) return;
        const remote = (res.data?.records || []) as unknown as SettlementItem[];
        const local = keyword ? [] : getLocalBizRows<SettlementItem>('settlement');
        const merged = pageNo === 1 ? mergeLocalRemoteRows(local, remote) : remote.map((r) => {
          const hit = local.find((l) => l.id === r.id);
          return hit || r;
        });
        setDataSource(merged);
        setTotal((res.data?.total || 0) + (keyword ? 0 : local.filter((l) => !remote.some((r) => r.id === l.id)).length));
      } catch {
        if (!cancelled) {
          message.error('业务结账加载失败，请稍后重试');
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
  }, [pageNo, pageSize, keyword, reloadKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);

  const displayData = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(
        dataSource,
        fieldValues,
        selectedFields,
        FILTER_VALUE_LABELS,
      );
    }
    return filterBasicRows(dataSource, searchValue, selectedFields, FILTER_VALUE_LABELS);
  }, [dataSource, searchValue, selectedFields, fieldValues]);

  const handleAdd = () => {
    setEditing(null);
    addForm.resetFields();
    setAddModalOpen(true);
  };

  const handleEdit = useCallback((record: SettlementItem) => {
    setEditing(record);
    addForm.setFieldsValue({
      ...record,
      returnDate: record.returnDate ? dayjs(record.returnDate) : undefined,
      weighDate: record.weighDate ? dayjs(record.weighDate) : undefined,
    });
    setAddModalOpen(true);
  }, [addForm]);

  const saveInlineField = useCallback(
    async (record: SettlementItem, field: string, value: unknown) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const prevVal = (record as unknown as Record<string, unknown>)[field];
      const nextRecord: SettlementItem = {
        ...record,
        [field]: value,
        updateTime: now,
      } as SettlementItem;
      const label = FIELD_LABELS[field] || field;
      const prevStr =
        field === 'settlementStatus' ? settlementStatusLabel(prevVal) : String(prevVal ?? '');
      const nextStr =
        field === 'settlementStatus' ? settlementStatusLabel(value) : String(value ?? '');
      const summary = `${label}：${prevStr || '空'} → ${nextStr || '空'}`;
      const saved = upsertLocalBizRow<SettlementItem>('settlement', nextRecord);
      setDataSource((prev) => prev.map((row) => (row.id === saved.id ? { ...row, ...saved } : row)));
      message.success({ content: '已保存', duration: 1 });
      const recordKey = settlementRecordKey(saved);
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

  const defaultColumns: ColumnsType<SettlementItem> = useMemo(() => {
    const cols = baseColumns.map((col) => {
      const key = getColumnKey(col);
      if (key === 'settlementStatus') {
        return {
          ...col,
          render: (val: SettlementItem['settlementStatus'], record: SettlementItem) => (
            <EditableCell
              type="select"
              value={val}
              options={[
                { label: '已结账', value: 'settled' },
                { label: '未结账', value: 'unsettled' },
              ]}
              display={(
                <Tag color={val === 'settled' ? 'green' : 'red'} style={{ borderRadius: 10, padding: '2px 10px' }}>
                  {val === 'settled' ? '已结账' : '未结账'}
                </Tag>
              )}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (INLINE_NUMBER_KEYS.has(key)) {
        const isPrice = key === 'unitPrice' || key === 'totalPrice';
        return {
          ...col,
          render: (val: unknown, record: SettlementItem) => (
            <EditableCell
              type="number"
              value={val}
              precision={2}
              display={isPrice ? formatLocale(val) : formatFixed(val)}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (INLINE_TEXT_KEYS.has(key)) {
        return {
          ...col,
          render: (val: unknown, record: SettlementItem) => (
            <EditableCell
              type="text"
              value={val}
              display={val == null || val === '' ? '' : String(val)}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      return col;
    });
    return [...cols, makeEditColumn<SettlementItem>(handleEdit)];
  }, [handleEdit, saveInlineField]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    resetColumnSettings,
  } = useListTableConfig<SettlementItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 2800,
  });

  const handleAddSubmit = async () => {
    try {
      const values = await addForm.validateFields();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        settlementStatus: (values.settlementStatus || editing?.settlementStatus || 'unsettled') as SettlementItem['settlementStatus'],
        code: values.code || editing?.code || `JZ${Date.now().toString().slice(-6)}`,
        returnDate: values.returnDate?.format?.('YYYY-MM-DD') || values.returnDate || '',
        weighDate: values.weighDate?.format?.('YYYY-MM-DD') || values.weighDate || '',
        plateNumber: values.plateNumber || '',
        vehicleType: values.vehicleType || '',
        vehicleModel: values.vehicleModel || '',
        supplier: values.supplier || '',
        salesperson: values.salesperson || '',
        returnLocation: values.returnLocation || '',
        tonnage: Number(values.tonnage || 0),
        iron: Number(values.iron || 0),
        aluminum: Number(values.aluminum || 0),
        ternary: Number(values.ternary || 0),
        battery: Number(values.battery || 0),
        kgDiff: Number(values.kgDiff || 0),
        deductNetWeight: Number(values.deductNetWeight || 0),
        deductBattery: Number(values.deductBattery || 0),
        goodCondition: Number(values.goodCondition || 0),
        deductTwoBox: Number(values.deductTwoBox || 0),
        deductBreadBox: Number(values.deductBreadBox || 0),
        deductIronRing: Number(values.deductIronRing || 0),
        deductDiesel: Number(values.deductDiesel || 0),
        selfDelivery: Number(values.selfDelivery || 0),
        deductSmallParts: Number(values.deductSmallParts || 0),
        unitPrice: Number(values.unitPrice || 0),
        totalPrice: Number(values.totalPrice || 0),
        remark: values.remark || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      const summary = buildChangeSummary(editing, payload);
      let saved: SettlementItem;
      if (editing) {
        saved = upsertLocalBizRow<SettlementItem>('settlement', {
          ...payload,
          id: editing.id,
          dataId: editing.dataId,
        });
        message.success('修改成功！');
      } else {
        saved = addLocalBizRow<SettlementItem>('settlement', payload);
        message.success('提交成功！');
      }
      const recordKey = settlementRecordKey(saved);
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
      setPageNo(1);
      setReloadKey((k) => k + 1);
      setEditing(null);
      setAddModalOpen(false);
    } catch {
      // validation failed
    }
  };

  const handleSaveDraft = () => {
    message.success('草稿保存成功！');
    setAddModalOpen(false);
  };

  const handleImport = () => setImportModalOpen(true);

  const handleExport = async () => {
    setExporting(true);
    try {
      let rows: SettlementItem[];
      let selectedOnly = false;

      if (selectedRowKeys.length > 0) {
        const keySet = new Set(selectedRowKeys.map(String));
        rows = displayData.filter((r) => keySet.has(String(r.id)));
        selectedOnly = true;
        if (!rows.length) {
          message.warning('勾选的数据不在当前列表中，请重新勾选');
          return;
        }
      } else {
        const res = await getJdyBusinessData(BIZ_KEY, {
          pageNo: 1,
          pageSize: 50000,
          keyword: keyword || undefined,
        });
        const remote = (res.data?.records || []) as unknown as SettlementItem[];
        const local = keyword ? [] : getLocalBizRows<SettlementItem>(BIZ_KEY);
        rows = mergeLocalRemoteRows(local, remote);
        if (selectedFields.length > 0) {
          rows = filterBasicRowsByFieldValues(rows, fieldValues, selectedFields);
        } else if (searchValue.trim()) {
          rows = filterBasicRows(rows, searchValue, selectedFields);
        }
        if (!rows.length) {
          message.warning('没有可导出的数据');
          return;
        }
      }

      const stamp = dayjs().format('YYYYMMDD-HHmmss');
      exportRowsToExcel(
        rows as unknown as Record<string, unknown>[],
        SETTLEMENT_EXCEL_COLUMNS,
        `业务结账-${stamp}`,
      );
      message.success(selectedOnly ? `已导出勾选 ${rows.length} 条` : `已导出 ${rows.length} 条`);
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '导出失败');
    } finally {
      setExporting(false);
    }
  };

  const handleImportRows = async (rows: Record<string, unknown>[], mode: ImportMode) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const existing = getLocalBizRows<SettlementItem>(BIZ_KEY);
    const numKeys = [
      'tonnage', 'iron', 'aluminum', 'ternary', 'battery', 'kgDiff', 'deductNetWeight',
      'deductBattery', 'goodCondition', 'deductTwoBox', 'deductBreadBox', 'deductIronRing',
      'deductDiesel', 'selfDelivery', 'deductSmallParts', 'unitPrice', 'totalPrice',
    ] as const;
    const normalized = rows.map((r) => {
      const base: Record<string, unknown> = {
        settlementStatus: r.settlementStatus === 'settled' ? 'settled' : 'unsettled',
        code: String(r.code ?? ''),
        returnDate: String(r.returnDate ?? ''),
        weighDate: String(r.weighDate ?? ''),
        plateNumber: String(r.plateNumber ?? ''),
        vehicleType: String(r.vehicleType ?? ''),
        vehicleModel: String(r.vehicleModel ?? ''),
        supplier: String(r.supplier ?? ''),
        salesperson: String(r.salesperson ?? ''),
        returnLocation: String(r.returnLocation ?? ''),
        remark: String(r.remark ?? ''),
        submitter: String(r.submitter ?? '') || operator,
        submitTime: String(r.submitTime ?? '') || now,
        updateTime: now,
      };
      numKeys.forEach((k) => {
        const n = Number(String(r[k] ?? '').replace(/,/g, ''));
        base[k] = Number.isFinite(n) ? n : 0;
      });
      return base;
    });

    if (mode === 'overwrite') {
      const next = normalized.map((r, i) => ({ ...r, id: Date.now() + i })) as SettlementItem[];
      setLocalBizRows(BIZ_KEY, next);
      message.success(`已覆盖导入 ${next.length} 条（仅影响本地库）`);
    } else {
      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        ['plateNumber', 'returnDate'],
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as SettlementItem;
        return { ...r, id: Date.now() + i } as unknown as SettlementItem;
      });
      setLocalBizRows(BIZ_KEY, withIds);
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}`
          : `导入完成：新增 ${added} 条`,
      );
    }
    setReloadKey((k) => k + 1);
  };

  const handleDelete = () => {
    if (selectedRowKeys.length === 0) {
      message.warning('请先选择要删除的数据');
      return;
    }
    deleteLocalBizRows('settlement', selectedRowKeys.map(Number));
    message.success(`已删除 ${selectedRowKeys.length} 条数据`);
    setSelectedRowKeys([]);
    setReloadKey((k) => k + 1);
  };

  const metaRecordKey = settlementRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

  return (
    <div className="page-container">
      <Card styles={{ body: { padding: 0 } }}>
        <div
          style={{
            padding: '8px 16px',
            background: '#fffbe6',
            color: '#ad6800',
            borderBottom: '1px solid #ffe58f',
          }}
        >
          散户业务结账：本页读本地库，打开即可；「同步」仅拉取上次之后的增量，「重新同步所有」才全量拉取。大板车请到「大板车业务结账」。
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
            <Tooltip title="查验完成后数据自动流转，不可手动新增">
              <Button type="primary" icon={<PlusOutlined />} disabled onClick={handleAdd}>
                添加
              </Button>
            </Tooltip>
            <BusinessJdySyncButtons
              syncFn={syncJdySettlement}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button onClick={() => setLinkModalOpen(true)}>从过磅/收货带入</Button>
            <Button icon={<ImportOutlined />} onClick={handleImport}>
              导入
            </Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button icon={<ExportOutlined />} loading={exporting} onClick={() => void handleExport()}>
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
            <Button icon={<DeleteOutlined />} onClick={handleDelete}>
              删除
            </Button>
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
              setPageNo(1);
            }}
            fieldValues={fieldValues}
            onFieldValuesChange={(next) => {
              setFieldValues(next);
              setPageNo(1);
            }}
            optionSource={dataSource}
            valueLabels={FILTER_VALUE_LABELS}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshLoading={loading}
          />
        </div>

        {/* 数据表格 */}
        <div style={{ background: '#fff', padding: '0 16px' }}>
          <Table
            rowKey="id"
            columns={columns}
            components={tableComponents}
            dataSource={displayData}
            loading={loading}
            scroll={{ x: scrollX }}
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

      {/* 添加 / 编辑业务结账弹窗 */}
      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setAddModalOpen(false);
        }}
        width={isMobile ? '100%' : 1100}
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
                {editing ? '编辑业务结账' : '业务结账'}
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

            <Form form={addForm} layout="vertical" initialValues={{ settlementStatus: 'unsettled' }}>
              <Divider titlePlacement="left" style={{ borderColor: '#1890ff', fontSize: 14, fontWeight: 500 }}>
                结账情况
              </Divider>

              <Form.Item name="settlementStatus" label="结账情况">
                <Radio.Group>
                  <Radio value="settled">已结账</Radio>
                  <Radio value="unsettled">未结账</Radio>
                </Radio.Group>
              </Form.Item>

              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item name="code" label="编号" rules={[{ required: true, message: '请选择编号' }]}>
                    <Select placeholder="请选择" allowClear showSearch optionFilterProp="children">
                      {dataSource.map((item) => (
                        <Select.Option key={item.id} value={item.code}>{item.code}</Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="returnDate" label="回车日期" rules={[{ required: true, message: '请选择回车日期' }]}>
                    <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" placeholder="请选择日期" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item name="weighDate" label="过磅日期" rules={[{ required: true, message: '请选择过磅日期' }]}>
                    <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" placeholder="请选择日期" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="plateNumber" label="车牌号" rules={[{ required: true, message: '请输入车牌号' }]}>
                    <Input placeholder="请输入车牌号" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col span={24}>
                  <Form.Item name="vehicleType" label="车辆类型" rules={[{ required: true, message: '请输入车辆类型' }]}>
                    <Input placeholder="请输入车辆类型" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="vehicleModel" label="车辆型号">
                    <DictSelect dict="vehicleModel" placeholder="请选择车辆型号（基础资料）" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="supplier" label="供应商">
                    <DictSelect
                      dict="supplier"
                      placeholder="请选择供应商（基础资料）"
                      onChange={(v) => addForm.setFieldsValue({ supplier: v })}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="salesperson" label="业务员">
                    <DictSelect dict="salesman" placeholder="请选择业务员（基础资料）" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="returnLocation" label="回车地">
                    <Input placeholder="请输入回车地" />
                  </Form.Item>
                </Col>
              </Row>

              <Divider titlePlacement="left" style={{ borderColor: '#1890ff', fontSize: 14, fontWeight: 500 }}>
                吨位分解
              </Divider>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(5, 1fr)', gap: '0 16px' }}>
                <Form.Item name="tonnage" label="吨位" rules={[{ required: true, message: '请输入吨位' }]}>
                  <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                </Form.Item>
                <Form.Item name="iron" label="铁">
                  <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                </Form.Item>
                <Form.Item name="aluminum" label="铝">
                  <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                </Form.Item>
                <Form.Item name="ternary" label="三元">
                  <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                </Form.Item>
                <Form.Item name="battery" label="电瓶">
                  <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                </Form.Item>
              </div>

              <Divider titlePlacement="left" style={{ borderColor: '#1890ff', fontSize: 14, fontWeight: 500 }}>
                车辆情况
              </Divider>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="kgDiff" label="公斤差">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductNetWeight" label="扣净重">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductBattery" label="扣电瓶">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="goodCondition" label="车况较好">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductTwoBox" label="扣两厢">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductBreadBox" label="扣面包斗斗">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductIronRing" label="扣铁圈">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductDiesel" label="扣柴油">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="selfDelivery" label="自送">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductSmallParts" label="扣小件">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="unitPrice" label="单价" rules={[{ required: true, message: '请输入单价' }]}>
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="totalPrice" label="总价">
                    <InputNumber style={{ width: '100%' }} placeholder="暂无内容" disabled min={0} step={1} />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item name="remark" label="备注">
                <Input.TextArea rows={3} placeholder="请输入备注内容" />
              </Form.Item>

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
              <BizRecordSidePanel bizKey={BIZ_KEY} recordKey={metaRecordKey} height={520} />
            </div>
          )}
        </div>
      </Modal>

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={SETTLEMENT_EXCEL_COLUMNS}
        fileName="业务结账"
        matchKeys={['plateNumber', 'returnDate']}
        onImport={handleImportRows}
      />

      <BizLinkDataModal
        open={linkModalOpen}
        onCancel={() => setLinkModalOpen(false)}
        sources={['weighing-inspection', 'receipt']}
        title="从过磅查验 / 业务收货带入"
        onSelect={(row) => {
          addForm.setFieldsValue({
            ...mapLinkedRowToFormValues(row),
            plateNumber: row.plateNumber,
            supplier: row.supplier,
            salesperson: row.salesperson,
            vehicleModel: row.vehicleModel,
            vehicleType: row.vehicleType,
          });
          setLinkModalOpen(false);
          setAddModalOpen(true);
        }}
      />
    </div>
  );
}
