import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import { moveBizRowsToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import DictSelect from '@/components/DictSelect';
import { makeEditColumn } from '@/components/TableEditColumn';
import BizLinkDataModal, { mapLinkedRowToFormValues } from '@/components/BizLinkDataModal';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import EntryRelatedProductionView from '@/components/EntryRelatedProductionView';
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
  Switch,
  Dropdown,
  Tabs,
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
  exportListRows,
  mergeImportedRows,
} from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import type { ColumnsType } from 'antd/es/table';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import EditableCell from '@/components/EditableCell';
import { useListTableConfig, getColumnKey } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import {
  buildActiveFieldFilters,
  filterRowsByFieldConditions,
  type FieldFilterOp,
} from '@/utils/fieldFilterOps';
import type { FieldOpsChange, FieldValuesChange } from '@/hooks/useListTableConfig';
import {
  calcSettlementTotalPrice,
  TOTAL_PRICE_FACTOR_KEYS,
} from '@/utils/settlementTotalPrice';
import {
  formatTernaryBatteryMark,
  normalizeTernaryBatteryMark,
  TERNARY_BATTERY_OPTIONS,
} from '@/utils/ternaryBatteryMark';
import { repairSettlementMarksFromWeighing } from '@/utils/repairSettlementMarksFromWeighing';
import {
  repairSettlementTotalPrice,
  TOTAL_PRICE_FP_REPAIR_FLAG,
} from '@/utils/repairSettlementTotalPrice';

const BIZ_KEY = 'settlement';
const PAGE_LIST_KEY = 'business.settlement';
const MARKS_REPAIR_FLAG = 'settlement.ternaryBattery.repaired.v1';

function isSettlementSettled(val: unknown) {
  const s = String(val ?? '').trim();
  return s === 'settled' || s === '已结账';
}

/** 成员控件 / JSON → 展示姓名 */
function extractPersonName(raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'string') {
    const s = raw.trim();
    if ((s.startsWith('{') || s.startsWith('[')) && (s.includes('name') || s.includes('username'))) {
      try {
        return extractPersonName(JSON.parse(s));
      } catch {
        return s;
      }
    }
    return s;
  }
  if (Array.isArray(raw)) {
    return raw.map(extractPersonName).filter(Boolean).join('、');
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.name != null) return String(obj.name).trim();
    if (obj.nickname != null) return String(obj.nickname).trim();
    if (obj.username != null) return String(obj.username).trim();
    if (obj.value != null) return extractPersonName(obj.value);
  }
  return String(raw).trim();
}

function settlementStatusLabel(val: unknown) {
  if (isSettlementSettled(val)) return '已结账';
  if (val == null || val === '') return '未结账';
  const s = String(val).trim();
  if (s === 'unsettled' || s === '未结账') return '未结账';
  return s;
}

const SETTLEMENT_EXCEL_COLUMNS: ExcelColumn[] = [
  {
    key: 'settlementStatus',
    title: '结账情况',
    exportValue: (r) => (isSettlementSettled(r.settlementStatus) ? '已结账' : '未结账'),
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
  { key: 'returnLocation', title: '回车地' },
  { key: 'unitPrice', title: '单价' },
  { key: 'tonnage', title: '吨位' },
  { key: 'iron', title: '铁' },
  { key: 'aluminum', title: '铝' },
  {
    key: 'ternary',
    title: '三元',
    exportValue: (r) => formatTernaryBatteryMark(r.ternary),
    importParse: (raw) => normalizeTernaryBatteryMark(raw),
  },
  {
    key: 'battery',
    title: '电瓶',
    exportValue: (r) => formatTernaryBatteryMark(r.battery),
    importParse: (raw) => normalizeTernaryBatteryMark(raw),
  },
  { key: 'deductNetWeight', title: '扣净重' },
  { key: 'kgDiff', title: '公斤差' },
  { key: 'deductBattery', title: '扣电瓶' },
  { key: 'goodCondition', title: '车况较好' },
  { key: 'deductIronRing', title: '扣铁圈' },
  { key: 'deductDiesel', title: '扣柴油' },
  { key: 'deductSmallParts', title: '扣小件' },
  { key: 'selfDelivery', title: '自送' },
  { key: 'totalPrice', title: '总价' },
  { key: 'remark', title: '备注' },
  { key: 'salesperson', title: '业务员' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

/** 列表内联可编辑：数值列 */
const INLINE_NUMBER_KEYS = new Set([
  'tonnage',
  'iron',
  'aluminum',
  'kgDiff',
  'deductNetWeight',
  'deductBattery',
  'goodCondition',
  'deductIronRing',
  'deductDiesel',
  'selfDelivery',
  'deductSmallParts',
  'unitPrice',
  // 总价由公式自动核算，列表不可手改
]);

/** 列表内联可编辑：三元/电瓶标记列 */
const INLINE_MARK_KEYS = new Set(['ternary', 'battery']);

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
  ternary: number | string;
  battery: number | string;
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
  /** 未划价时为 null（列表空白，勿占位 0） */
  unitPrice: number | null;
  totalPrice: number | null;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

/** 普通数值：空值空白；0 仍显示（吨位等）；NaN 不展示 */
function formatFixed(val: unknown, digits = 2): string {
  if (val == null || val === '') return '';
  if (typeof val === 'number' && Number.isNaN(val)) return '';
  const s = String(val).trim();
  if (!s || s === 'NaN') return '';
  const n = Number(s);
  return Number.isFinite(n) ? n.toFixed(digits) : s;
}

/** 扣除项：删空/0 不显示；整数无小数点（扣净重/公斤差走 formatFixed） */
function formatDeductInt(val: unknown): string {
  if (val == null || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n) || n === 0) return '';
  return String(Math.round(n));
}

/** 公斤差/扣净重：0 也不占位显示，避免「删了还是 0.00」 */
function formatDeductDecimal(val: unknown, digits = 2): string {
  if (val == null || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n) || n === 0) return '';
  return n.toFixed(digits);
}

/** 单价/总价未填（空串/null/undefined）；0 视为已划价需正常显示 */
function isPriceEmpty(val: unknown): boolean {
  return val == null || val === '';
}

/** 单价/总价：仅空不显示；0 正常显示（未划价用 null，勿把 0 当空） */
function formatLocale(val: unknown): string {
  if (isPriceEmpty(val)) return '';
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  // 业务结账单价/总价不需要千位符
  return String(n);
}

/** 可切换「显示扣除」的列（扣净重/公斤差始终可显示小数） */
const DEDUCT_TOGGLE_KEYS = [
  'deductBattery',
  'goodCondition',
  'deductIronRing',
  'deductDiesel',
  'deductSmallParts',
  'selfDelivery',
] as const;

const DEDUCT_DECIMAL_KEYS = new Set(['kgDiff', 'deductNetWeight']);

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
  { key: 'returnDate', label: '回车日期', inputType: 'date' as const },
  { key: 'weighDate', label: '过磅日期', inputType: 'date' as const },
  { key: 'plateNumber', label: '车牌号' },
  { key: 'vehicleType', label: '车辆类型' },
  { key: 'vehicleModel', label: '车辆型号' },
  { key: 'supplier', label: '供应商' },
  { key: 'returnLocation', label: '回车地' },
  { key: 'unitPrice', label: '单价' },
  { key: 'tonnage', label: '吨位' },
  { key: 'iron', label: '铁' },
  { key: 'aluminum', label: '铝' },
  { key: 'totalPrice', label: '总价' },
  { key: 'remark', label: '备注' },
  { key: 'salesperson', label: '业务员' },
];

const FILTER_VALUE_LABELS: Record<string, Record<string, string>> = {
  settlementStatus: { settled: '已结账', unsettled: '未结账' },
};

/** 表头枚举筛选：结账情况等固定选项，可下拉选择 */
const FILTER_FIELD_OPTIONS: Record<string, { label: string; value: string }[]> = Object.fromEntries(
  FILTER_FIELDS.filter((f) => f.options?.length).map((f) => [f.key, f.options!]),
);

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
  deductIronRing: '扣铁圈',
  deductDiesel: '扣柴油',
  selfDelivery: '自送',
  deductSmallParts: '扣小件',
};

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
    width: 84,
    fixed: 'left',
    render: (val: string) => (
      <Tag color={isSettlementSettled(val) ? 'green' : 'red'} style={{ borderRadius: 10, padding: '2px 8px' }}>
        {isSettlementSettled(val) ? '已结账' : '未结账'}
      </Tag>
    ),
  },
  { title: '编号', dataIndex: 'code', width: 84, fixed: 'left' },
  { title: '回车日期', dataIndex: 'returnDate', width: 96 },
  { title: '过磅日期', dataIndex: 'weighDate', width: 96 },
  { title: '车牌号', dataIndex: 'plateNumber', width: 96 },
  { title: '车辆类型', dataIndex: 'vehicleType', width: 80 },
  { title: '车辆型号', dataIndex: 'vehicleModel', width: 80 },
  { title: '供应商', dataIndex: 'supplier', width: 120, ellipsis: true },
  { title: '回车地', dataIndex: 'returnLocation', width: 64 },
  { title: '单价', dataIndex: 'unitPrice', width: 64, align: 'right', render: (val) => formatLocale(val) },
  { title: '吨位', dataIndex: 'tonnage', width: 56, align: 'right', render: (val) => formatFixed(val) },
  { title: '铁', dataIndex: 'iron', width: 48, align: 'right', render: (val) => formatFixed(val) },
  { title: '铝', dataIndex: 'aluminum', width: 48, align: 'right', render: (val) => formatFixed(val) },
  { title: '三元', dataIndex: 'ternary', width: 48, align: 'center', render: (val) => formatTernaryBatteryMark(val) },
  { title: '电瓶', dataIndex: 'battery', width: 48, align: 'center', render: (val) => formatTernaryBatteryMark(val) },
  { title: '扣净重', dataIndex: 'deductNetWeight', width: 56, align: 'right', render: (val) => formatDeductDecimal(val) },
  { title: '公斤差', dataIndex: 'kgDiff', width: 56, align: 'right', render: (val) => formatDeductDecimal(val) },
  { title: '扣电瓶', dataIndex: 'deductBattery', width: 56, align: 'right', render: (val) => formatDeductInt(val) },
  { title: '车况较好', dataIndex: 'goodCondition', width: 64, align: 'right', render: (val) => formatDeductInt(val) },
  { title: '扣铁圈', dataIndex: 'deductIronRing', width: 56, align: 'right', render: (val) => formatDeductInt(val) },
  { title: '扣柴油', dataIndex: 'deductDiesel', width: 56, align: 'right', render: (val) => formatDeductInt(val) },
  { title: '扣小件', dataIndex: 'deductSmallParts', width: 56, align: 'right', render: (val) => formatDeductInt(val) },
  { title: '自送', dataIndex: 'selfDelivery', width: 48, align: 'right', render: (val) => formatDeductInt(val) },
  { title: '总价', dataIndex: 'totalPrice', width: 72, align: 'right', render: (val) => formatLocale(val) },
  { title: '备注', dataIndex: 'remark', width: 96, ellipsis: true },
  { title: '业务员', dataIndex: 'salesperson', width: 72 },
  {
    title: '提交人',
    dataIndex: 'submitter',
    width: 64,
    render: (val: string) => <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val}</span>,
  },
  { title: '提交时间', dataIndex: 'submitTime', width: 120 },
  { title: '更新时间', dataIndex: 'updateTime', width: 120 },
];

export default function SettlementPage() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz('settlement');
  const [dataSource, setDataSource] = useState<SettlementItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  /** 工具栏：多字段并行模糊搜索（勾选几列就几个输入框） */
  const [selectedFields, setSelectedFields] = useState<string[]>(
    () => getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [],
  );
  const [toolbarValues, setToolbarValues] = useState<Record<string, string>>(() => {
    const keys = getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [];
    return Object.fromEntries(keys.map((key) => [key, '']));
  });
  const [toolbarOps, setToolbarOps] = useState<Record<string, FieldFilterOp>>({});
  /** 表头列筛选：独立状态，不写入上方工具栏输入框 */
  const [headerValues, setHeaderValues] = useState<Record<string, string>>({});
  const [headerOps, setHeaderOps] = useState<Record<string, FieldFilterOp>>({});

  // 接口查询：工具栏 + 表头条件合并（同字段表头优先），多条件 AND
  const fieldValues = useMemo(
    () => ({ ...toolbarValues, ...headerValues }),
    [toolbarValues, headerValues],
  );
  const fieldOps = useMemo(
    () => ({ ...toolbarOps, ...headerOps }),
    [toolbarOps, headerOps],
  );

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
  const [editing, setEditing] = useState<SettlementItem | null>(null);
  const [formTab, setFormTab] = useState<'info' | 'related'>('info');
  const [metaTick, setMetaTick] = useState(0);
  const [addForm] = Form.useForm();
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [repairingMarks, setRepairingMarks] = useState(false);
  const repairingMarksRef = useRef(false);
  /** 显示扣除列（扣电瓶/扣两厢等）；关闭时隐藏，避免占宽 */
  const [showDeduct, setShowDeduct] = useState(true);
  const watchedEntryCode = Form.useWatch('code', addForm);

  const handleRepairMarks = useCallback(async (opts?: { silent?: boolean }) => {
    if (repairingMarksRef.current) return;
    repairingMarksRef.current = true;
    setRepairingMarks(true);
    try {
      const result = await repairSettlementMarksFromWeighing();
      try {
        localStorage.setItem(MARKS_REPAIR_FLAG, '1');
      } catch {
        // ignore
      }
      if (result.updated > 0) {
        message.success(`已从过磅回填三元/电瓶 ${result.updated} 条`);
        setReloadKey((k) => k + 1);
      } else if (!opts?.silent) {
        message.info(
          `无需修复（扫描 ${result.scanned}，已正确 ${result.skippedOk}，无过磅源 ${result.skippedNoWeighing}）`,
        );
      }
    } catch (e: unknown) {
      if (!opts?.silent) {
        message.error(e instanceof Error ? e.message : '修复三元/电瓶失败');
      }
    } finally {
      repairingMarksRef.current = false;
      setRepairingMarks(false);
    }
  }, []);

  // 线上脏数据：首次打开本页自动按过磅编号回填 √/×（只跑一次）
  useEffect(() => {
    try {
      if (localStorage.getItem(MARKS_REPAIR_FLAG) === '1') return;
    } catch {
      // continue
    }
    void handleRepairMarks({ silent: true });
  }, [handleRepairMarks]);

  // 首次打开：修正浮点截断导致的总价少 1 元，并写数据日志
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (localStorage.getItem(TOTAL_PRICE_FP_REPAIR_FLAG) === '1') return;
      } catch {
        // continue
      }
      try {
        const result = await repairSettlementTotalPrice();
        try {
          localStorage.setItem(TOTAL_PRICE_FP_REPAIR_FLAG, '1');
        } catch {
          // ignore
        }
        if (cancelled) return;
        const n = result.settlementUpdated + result.paymentUpdated;
        if (n > 0) {
          message.success(
            `已修正总价 ${n} 条（结账 ${result.settlementUpdated} / 付款 ${result.paymentUpdated}）`,
          );
          setReloadKey((k) => k + 1);
          setMetaTick((t) => t + 1);
        }
      } catch {
        // 静默：不阻断列表
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (pageNo === 1) {
          await hydrateLocalBizRowsFromServer<SettlementItem>(BIZ_KEY);
        }
        if (cancelled) return;
        const res = await getJdyBusinessData('settlement', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = ((res.data?.records || []) as Record<string, unknown>[]).map((row) => {
          const unitRaw = row.unitPrice;
          const unitEmpty = isPriceEmpty(unitRaw);
          const unitN = unitEmpty ? NaN : Number(unitRaw);
          const unitOk = !unitEmpty && Number.isFinite(unitN);
          // 业务员等成员字段可能残留 JSON；展示与筛选统一成姓名
          const salespersonRaw = row.salesperson ?? row['业务员'];
          const salesperson =
            typeof salespersonRaw === 'string'
              ? salespersonRaw
              : salespersonRaw == null
                ? ''
                : extractPersonName(salespersonRaw);
          return {
            ...(row as unknown as SettlementItem),
            settlementStatus: isSettlementSettled(row.settlementStatus) ? 'settled' : 'unsettled',
            salesperson,
            ternary: normalizeTernaryBatteryMark(row.ternary),
            battery: normalizeTernaryBatteryMark(row.battery),
            // 0 保留为已划价；仅空/非法为 null
            unitPrice: unitOk ? unitN : null,
            // 列表展示按因子重算，修正历史浮点截断少 1 元
            totalPrice: unitOk ? calcSettlementTotalPrice(row as object) : null,
          };
        });
        // 服务端筛选兜底：当前页再按全部分字段条件（多条件 AND）过滤
        const activeFilters = buildActiveFieldFilters(selectedFields, fieldValues, fieldOps);
        const guardValues = Object.fromEntries(activeFilters.map((f) => [f.field, f.value]));
        const guardOps = Object.fromEntries(activeFilters.map((f) => [f.field, f.op]));
        const guarded = filterRowsByFieldConditions(
          remote,
          guardValues,
          guardOps,
          activeFilters.map((f) => f.field),
          FILTER_VALUE_LABELS,
        ) as SettlementItem[];
        setDataSource(guarded);
        const serverTotal = res.data?.total || 0;
        if (guarded.length < remote.length && remote.length > 0) {
          const drop = remote.length - guarded.length;
          setTotal(Math.max(guarded.length, serverTotal - drop));
        } else {
          setTotal(serverTotal);
        }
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
  }, [pageNo, pageSize, keyword, reloadKey, listQuery, fieldValues, fieldOps, selectedFields]);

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
    setFormTab('info');
    addForm.resetFields();
    setAddModalOpen(true);
  };

  const handleEdit = useCallback((record: SettlementItem) => {
    setEditing(record);
    setFormTab('info');
    // 取日期前缀，避免 ISO/带时区字符串被 dayjs 解析后偏一天
    const toFormDate = (raw: string | undefined) => {
      if (!raw) return undefined;
      const m = String(raw).trim().match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? dayjs(m[1]) : undefined;
    };
    addForm.setFieldsValue({
      ...record,
      returnDate: toFormDate(record.returnDate),
      weighDate: toFormDate(record.weighDate),
      ternary: normalizeTernaryBatteryMark(record.ternary) || undefined,
      battery: normalizeTernaryBatteryMark(record.battery) || undefined,
      totalPrice: isPriceEmpty(record.unitPrice) ? null : calcSettlementTotalPrice(record),
    });
    setAddModalOpen(true);
  }, [addForm]);

  const saveInlineField = useCallback(
    async (record: SettlementItem, field: string, value: unknown) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const prevVal = (record as unknown as Record<string, unknown>)[field];
      // 三元/电瓶禁止落成 Number(×)→NaN
      const nextVal = INLINE_MARK_KEYS.has(field) ? normalizeTernaryBatteryMark(value) : value;
      const nextRecord: SettlementItem = {
        ...record,
        [field]: nextVal,
        updateTime: now,
      } as SettlementItem;
      const summaryParts: string[] = [];
      const label = FIELD_LABELS[field] || field;
      const prevStr = field === 'settlementStatus'
        ? settlementStatusLabel(prevVal)
        : INLINE_MARK_KEYS.has(field)
          ? formatTernaryBatteryMark(prevVal)
          : String(prevVal ?? '');
      const nextStr = field === 'settlementStatus'
        ? settlementStatusLabel(nextVal)
        : INLINE_MARK_KEYS.has(field)
          ? formatTernaryBatteryMark(nextVal)
          : String(nextVal ?? '');
      summaryParts.push(`${label}：${prevStr || '空'} → ${nextStr || '空'}`);
      if (TOTAL_PRICE_FACTOR_KEYS.has(field)) {
        const prevTotal = record.totalPrice;
        const nextTotal = isPriceEmpty(nextRecord.unitPrice)
          ? null
          : calcSettlementTotalPrice(nextRecord);
        nextRecord.totalPrice = nextTotal;
        if (prevTotal !== nextTotal) {
          summaryParts.push(`总价：${prevTotal ?? '空'} → ${nextTotal ?? '空'}`);
        }
      }
      const summary = summaryParts.join('；');
      const saved = upsertLocalBizRow<SettlementItem>('settlement', nextRecord);
      setDataSource((prev) => prev.map((row) => (row.id === saved.id ? { ...row, ...saved } : row)));
      void flushBizLocalServerSync(BIZ_KEY, [saved]);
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
    const cols = baseColumns
      .filter((col) => {
        const key = getColumnKey(col);
        if (!showDeduct && (DEDUCT_TOGGLE_KEYS as readonly string[]).includes(key)) return false;
        return true;
      })
      .map((col) => {
        const key = getColumnKey(col);
        if (key === 'settlementStatus') {
          return {
            ...col,
            render: (val: SettlementItem['settlementStatus'], record: SettlementItem) => {
              const settled = isSettlementSettled(val);
              const normalized: SettlementItem['settlementStatus'] = settled ? 'settled' : 'unsettled';
              return (
                <EditableCell
                  type="select"
                  value={normalized}
                  options={[
                    { label: '已结账', value: 'settled' },
                    { label: '未结账', value: 'unsettled' },
                  ]}
                  display={(
                    <Tag color={settled ? 'green' : 'red'} style={{ borderRadius: 10, padding: '2px 8px' }}>
                      {settled ? '已结账' : '未结账'}
                    </Tag>
                  )}
                  onSave={(next) => saveInlineField(record, key, next)}
                />
              );
            },
          };
        }
        if (key === 'totalPrice') {
          return {
            ...col,
            render: (cellVal: unknown) => formatLocale(cellVal),
          };
        }
        if (INLINE_MARK_KEYS.has(key)) {
          return {
            ...col,
            render: (cellVal: unknown, record: SettlementItem) => {
              const mark = formatTernaryBatteryMark(cellVal);
              return (
                <EditableCell
                  type="select"
                  value={mark || undefined}
                  options={TERNARY_BATTERY_OPTIONS}
                  display={mark || ''}
                  onSave={(next) => saveInlineField(record, key, next)}
                />
              );
            },
          };
        }
        if (INLINE_NUMBER_KEYS.has(key)) {
          const isPrice = key === 'unitPrice';
          const isDeductDecimal = DEDUCT_DECIMAL_KEYS.has(key);
          const isDeductInt =
            (DEDUCT_TOGGLE_KEYS as readonly string[]).includes(key) ||
            (key.startsWith('deduct') && !isDeductDecimal);
          const isDeduct = isDeductInt || isDeductDecimal;
          // 扣除项：0 视为空；单价：0 是有效值，仅清空为 null
          const emptyAsNull = isDeduct || isPrice;
          const precision = isDeductInt || isPrice ? 0 : 2;
          return {
            ...col,
            render: (cellVal: unknown, record: SettlementItem) => {
              const cellDisplay = isPrice
                ? formatLocale(cellVal)
                : isDeductInt
                  ? formatDeductInt(cellVal)
                  : isDeductDecimal
                    ? formatDeductDecimal(cellVal)
                    : formatFixed(cellVal);
              const editorValue =
                isDeduct && (cellVal === 0 || cellVal === '0') ? null : cellVal;
              return (
                <EditableCell
                  type="number"
                  value={editorValue}
                  precision={precision}
                  emptyNumberValue={emptyAsNull ? null : 0}
                  display={cellDisplay}
                  onSave={(next) =>
                    saveInlineField(record, key, emptyAsNull && next == null ? null : next)
                  }
                />
              );
            },
          };
        }
        if (key === 'code') {
          return {
            ...col,
            render: (val: unknown, record: SettlementItem) => (
              <a
                onClick={(e) => {
                  e.preventDefault();
                  handleEdit(record);
                }}
                style={{ color: '#1677ff' }}
              >
                {val == null || val === '' ? '—' : String(val)}
              </a>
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
  }, [handleEdit, saveInlineField, showDeduct]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
  } = useListTableConfig<SettlementItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: showDeduct ? 2000 : 1600,
    onSortChange,
    headerMenu: {
      // 表头筛选只用 headerValues，不进工具栏输入框
      fieldValues: headerValues,
      onFieldValuesChange: (next: FieldValuesChange) => {
        setHeaderValues((prev) => (typeof next === 'function' ? next(prev) : next));
        setPageNo(1);
      },
      selectedFields: [],
      onSelectedFieldsChange: () => {
        /* 表头筛选不改工具栏勾选 */
      },
      fieldOps: headerOps,
      onFieldOpsChange: (next: FieldOpsChange) => {
        setHeaderOps((prev) => (typeof next === 'function' ? next(prev) : next));
      },
      optionSource: dataSource,
      valueLabels: FILTER_VALUE_LABELS,
      fieldOptions: FILTER_FIELD_OPTIONS,
      excludeKeys: ['action'],
    },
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
        ternary: normalizeTernaryBatteryMark(values.ternary),
        battery: normalizeTernaryBatteryMark(values.battery),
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
        unitPrice: isPriceEmpty(values.unitPrice)
          ? null
          : Number(values.unitPrice),
        totalPrice: (() => {
          if (isPriceEmpty(values.unitPrice)) return null;
          const n = Number(values.unitPrice);
          if (!Number.isFinite(n)) return null;
          return calcSettlementTotalPrice({
            unitPrice: values.unitPrice,
            tonnage: values.tonnage,
            deductNetWeight: values.deductNetWeight,
            kgDiff: values.kgDiff,
            deductBattery: values.deductBattery,
            goodCondition: values.goodCondition,
            deductIronRing: values.deductIronRing,
            deductDiesel: values.deductDiesel,
            deductSmallParts: values.deductSmallParts,
            selfDelivery: values.selfDelivery,
          });
        })(),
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
      } else {
        saved = addLocalBizRow<SettlementItem>('settlement', payload);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功！' : '提交成功！');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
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
      await exportListRows({
        allRows: dataSource,
        selectedRowKeys,
        columns: SETTLEMENT_EXCEL_COLUMNS,
        fileName: '业务结账',
        fetchAllRows: () =>
          fetchAllFilteredBizRows<SettlementItem>(BIZ_KEY, {
            keyword: keyword || undefined,
            ...listQuery,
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
    const existing = getLocalBizRows<SettlementItem>(BIZ_KEY);
    const numKeys = [
      'tonnage', 'iron', 'aluminum', 'deductNetWeight', 'kgDiff',
      'deductBattery', 'goodCondition', 'deductIronRing',
      'deductDiesel', 'deductSmallParts', 'selfDelivery', 'unitPrice', 'totalPrice',
    ] as const;
    const normalized = rows.map((r) => {
      const base: Record<string, unknown> = {
        settlementStatus: isSettlementSettled(r.settlementStatus) ? 'settled' : 'unsettled',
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
        ternary: normalizeTernaryBatteryMark(r.ternary),
        battery: normalizeTernaryBatteryMark(r.battery),
      };
      numKeys.forEach((k) => {
        const raw = String(r[k] ?? '').replace(/,/g, '').trim();
        if (!raw) {
          // 单价/总价未填保持空；其它数值缺省为 0
          base[k] = k === 'unitPrice' || k === 'totalPrice' ? null : 0;
          return;
        }
        const n = Number(raw);
        if (!Number.isFinite(n)) {
          base[k] = k === 'unitPrice' || k === 'totalPrice' ? null : 0;
          return;
        }
        // 单价/总价为 0 保留（已划价）；仅空单元格导入为 null
        base[k] = n;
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
    if (!canDelete) {
      message.warning('无删除权限');
      return;
    }
    if (selectedRowKeys.length === 0) {
      message.warning('请先选择要删除的数据');
      return;
    }
    const idSet = new Set(selectedRowKeys.map(String));
    const rows = dataSource.filter((r) => idSet.has(String(r.id)));
    if (!rows.length) {
      message.warning('勾选的数据不在当前列表中，请重新勾选');
      return;
    }
    Modal.confirm({
      title: '确认删除',
      content: `将选中的 ${rows.length} 条业务结账移入回收站，可在「系统管理 → 回收站」恢复。`,
      okText: '移入回收站',
      okType: 'danger',
      cancelText: '取消',
      onOk: async () => {
        const count = await moveBizRowsToRecycleBin('settlement', rows);
        const ids = rows.map((r) => r.id);
        setDataSource((prev) => prev.filter((r) => !ids.includes(r.id)));
        message.success(`已移入回收站 ${count} 条`);
        setSelectedRowKeys([]);
        setReloadKey((k) => k + 1);
      },
    });
  };

  const handleBatchSettlementStatus = async (status: 'settled' | 'unsettled') => {
    if (selectedRowKeys.length === 0) {
      message.warning('请先勾选要批量修改的数据');
      return;
    }
    const keySet = new Set(selectedRowKeys.map(String));
    const targets = dataSource.filter((r) => keySet.has(String(r.id)));
    if (!targets.length) {
      message.warning('勾选的数据不在当前列表中，请重新勾选');
      return;
    }
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const savedRows: SettlementItem[] = [];
    for (const row of targets) {
      const current: SettlementItem['settlementStatus'] = isSettlementSettled(row.settlementStatus)
        ? 'settled'
        : 'unsettled';
      if (current === status) continue;
      const next: SettlementItem = {
        ...row,
        settlementStatus: status,
        updateTime: now,
      };
      const saved = upsertLocalBizRow<SettlementItem>('settlement', next);
      savedRows.push(saved);
      const recordKey = settlementRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: '更新',
            summary: `结账情况：${settlementStatusLabel(row.settlementStatus)} → ${settlementStatusLabel(status)}（批量）`,
            operatorName: operator,
          });
        } catch {
          // ignore
        }
      }
    }
    if (!savedRows.length) {
      message.info('所选数据结账状态已是目标值，无需修改');
      return;
    }
    const synced = await flushBizLocalServerSync(BIZ_KEY, savedRows);
    setDataSource((prev) =>
      prev.map((row) => {
        const hit = savedRows.find((s) => s.id === row.id);
        return hit ? { ...row, ...hit } : row;
      }),
    );
    setMetaTick((t) => t + 1);
    if (synced) {
      message.success(`已批量修改 ${savedRows.length} 条为「${settlementStatusLabel(status)}」`);
    } else {
      message.warning('已保存在本机，但同步服务器失败，请检查网络后重试');
    }
    setSelectedRowKeys([]);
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
          流程：过磅查验保存后自动流入本页（未结账）→ 划价（填单价/扣除）→ 发起业务结账付款申请后变为已结账。上游过磅/收货改主数据后会自动同步本页（单价与扣款不改；吨位变化会重算总价）。点编号可看结账详情与关联信息。「同步」仅拉简道云。「添加」已禁用。大板车请到「大板车业务结账」。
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
            <Tooltip title="将结账里误存为 0/空/NaN 的三元、电瓶，按编号从过磅查验回填为 √/×">
              <Button loading={repairingMarks} onClick={() => void handleRepairMarks()}>
                修复三元/电瓶
              </Button>
            </Tooltip>
            <Button onClick={() => setLinkModalOpen(true)}>从过磅/收货带入</Button>
            <Button icon={<ImportOutlined />} onClick={handleImport}>
              导入
            </Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button icon={<ExportOutlined />} loading={exporting} onClick={() => void handleExport()}>
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
            {canDelete ? (
              <Button icon={<DeleteOutlined />} onClick={handleDelete}>
                删除
              </Button>
            ) : null}
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'settled',
                    label: '批量设为已结账',
                    onClick: () => {
                      void handleBatchSettlementStatus('settled');
                    },
                  },
                  {
                    key: 'unsettled',
                    label: '批量设为未结账',
                    onClick: () => {
                      void handleBatchSettlementStatus('unsettled');
                    },
                  },
                ],
              }}
            >
              <Button disabled={!selectedRowKeys.length}>
                批量修改结账{selectedRowKeys.length ? `(${selectedRowKeys.length})` : ''}
              </Button>
            </Dropdown>
            <Space size={6}>
              <span style={{ color: '#666', fontSize: 13 }}>显示扣除</span>
              <Switch checked={showDeduct} onChange={setShowDeduct} size="small" />
            </Space>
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
              const keySet = new Set(next);
              setToolbarOps((opsPrev) => {
                const nextOps = { ...opsPrev };
                Object.keys(nextOps).forEach((k) => {
                  if (!keySet.has(k)) delete nextOps[k];
                });
                return nextOps;
              });
            }}
            fieldValues={toolbarValues}
            onFieldValuesChange={(next) => {
              setToolbarValues((prev) => (typeof next === 'function' ? next(prev) : next));
              setPageNo(1);
            }}
            optionSource={dataSource}
            valueLabels={FILTER_VALUE_LABELS}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshLoading={loading}
          />
            {columnVisibilityButton}
        </div>

        {/* 数据表格 */}
        <div style={{ background: '#fff', padding: '0 16px' }}>
          <Table
            className="settlement-table"
            rowKey="id"
            size="small"
            bordered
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
              total: total,
              showSizeChanger: true,
              showTotal: (t) => `共 ${t} 条`,
              pageSizeOptions: ['10', '20', '50', '100', '200'],
              onChange: (page, size) => {
                setPageNo(page);
                setPageSize(size);
              },
              onShowSizeChange: (_page, size) => {
                setPageNo(1);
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

            <Form
              form={addForm}
              layout="vertical"
              initialValues={{ settlementStatus: 'unsettled' }}
              onValuesChange={(changed, all) => {
                if (Object.keys(changed).some((k) => TOTAL_PRICE_FACTOR_KEYS.has(k))) {
                  addForm.setFieldsValue({
                    totalPrice: isPriceEmpty(all.unitPrice) ? null : calcSettlementTotalPrice(all),
                  });
                }
              }}
            >
              {(() => {
                const infoFields = (
                  <>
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
                  <Radio.Group options={TERNARY_BATTERY_OPTIONS} optionType="button" />
                </Form.Item>
                <Form.Item name="battery" label="电瓶">
                  <Radio.Group options={TERNARY_BATTERY_OPTIONS} optionType="button" />
                </Form.Item>
              </div>

              <Divider titlePlacement="left" style={{ borderColor: '#1890ff', fontSize: 14, fontWeight: 500 }}>
                车辆情况
              </Divider>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductNetWeight" label="扣净重">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} precision={2} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="kgDiff" label="公斤差">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={0.01} precision={2} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductBattery" label="扣电瓶">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} precision={0} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="goodCondition" label="车况较好">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} precision={0} />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductIronRing" label="扣铁圈">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} precision={0} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductDiesel" label="扣柴油">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} precision={0} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="deductSmallParts" label="扣小件">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} precision={0} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="selfDelivery" label="自送">
                    <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} step={1} precision={0} />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item
                    name="unitPrice"
                    label="单价"
                    extra="空=未划价；0 为有效单价会正常显示"
                  >
                    <InputNumber style={{ width: '100%' }} placeholder="空=未划价，可填 0" min={0} step={1} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12} md={6}>
                  <Form.Item name="totalPrice" label="总价" extra="单价×(吨位+扣净重+公斤差)+各项扣除，截断取整">
                    <InputNumber style={{ width: '100%' }} placeholder="自动核算" disabled min={0} step={1} precision={0} />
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
                  </>
                );

                if (!editing) return infoFields;

                return (
                  <Tabs
                    activeKey={formTab}
                    onChange={(k) => setFormTab(k as 'info' | 'related')}
                    items={[
                      { key: 'info', label: '结账信息', children: infoFields },
                      {
                        key: 'related',
                        label: '关联信息',
                        children: (
                          <div style={{ paddingBottom: 16 }}>
                            <EntryRelatedProductionView
                              entryCode={watchedEntryCode || editing?.code}
                            />
                          </div>
                        ),
                      },
                    ]}
                  />
                );
              })()}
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
          const linked = mapLinkedRowToFormValues(row);
          addForm.setFieldsValue({
            ...linked,
            plateNumber: row.plateNumber,
            supplier: row.supplier,
            salesperson: row.salesperson,
            vehicleModel: row.vehicleModel,
            vehicleType: row.vehicleType,
            ternary: normalizeTernaryBatteryMark(linked.ternary),
            battery: normalizeTernaryBatteryMark(linked.battery),
          });
          setLinkModalOpen(false);
          setAddModalOpen(true);
        }}
      />
    </div>
  );
}
