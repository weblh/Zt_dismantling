import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DictSelect from '@/components/DictSelect';
import {
  Card,
  Table,
  Button,
  Space,
  Dropdown,
  message,
  Modal,
  Form,
  Select,
  DatePicker,
  InputNumber,
  Input,
  Image,
  Tooltip,
  Tabs,
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  MoreOutlined,
  DownOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import BizFormMetaFooter, { bizRecordKey } from '@/components/BizFormMetaFooter';
import EntryRelatedProductionView from '@/components/EntryRelatedProductionView';
import QrPhotoUpload from '@/components/QrPhotoUpload';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import { makeEditColumn } from '@/components/TableEditColumn';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { getJdyBusinessData, syncJdyDisassembly } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { loadWeighingSelectableRows } from '@/utils/loadWeighingSelectable';
import { collectUploadImages } from '@/utils/h5Upload';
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
  mergeImportedRows,
} from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import { getStoredUser } from '@/config/apps';
import { confirmMoveToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import dayjs from 'dayjs';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const BIZ_KEY = 'disassembly';
const PAGE_LIST_KEY = 'production.disassembly';
const DEFAULT_SORT = { key: 'disassemblyDate', order: 'descend' as const };

const DISASSEMBLY_EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'entryCode', title: '入场编号' },
  { key: 'weighDate', title: '过磅日期' },
  { key: 'netWeight', title: '净重' },
  { key: 'weighmaster', title: '司磅员' },
  { key: 'operation', title: '营运' },
  { key: 'bLevel', title: 'B级' },
  { key: 'flatten', title: '压扁' },
  { key: 'iron', title: '铁' },
  { key: 'aluminum', title: '铝' },
  { key: 'ternary', title: '三元' },
  { key: 'battery', title: '电瓶' },
  { key: 'tire', title: '轮胎' },
  { key: 'disassemblyDate', title: '拆解日期' },
  { key: 'vehicleType', title: '车辆类型' },
  { key: 'vehicleModel', title: '车辆型号' },
  {
    key: 'photos',
    title: '照片数量',
    exportValue: (r) => (Array.isArray(r.photos) ? r.photos.length : 0),
    importParse: () => [],
  },
  { key: 'disassembler', title: '拆解人员' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

interface DisassemblyItem {
  id: number;
  dataId?: string;
  entryCode: string;
  weighDate: string;
  netWeight: number | string;
  weighmaster: string;
  operation: string;
  bLevel: string;
  flatten: string;
  iron: number | string;
  aluminum: number | string;
  ternary: number | string;
  battery: number | string;
  tire: number | string;
  disassemblyDate: string;
  vehicleType: string;
  vehicleModel: string;
  photos: string[];
  disassembler: string;
  submitter: string;
  submitTime: string;
  updateTime?: string;
}

interface WeighingEntryOption {
  value: string;
  label: string;
  weighDate?: string;
  tonnage?: number;
  vehicleType?: string;
  vehicleModel?: string;
  operation?: string;
  bLevel?: string;
  flatten?: string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: number | string;
  battery?: number | string;
  tire?: number | string;
  supplier?: string;
  weighmaster?: string;
}

const FILTER_FIELDS = [
  { key: 'entryCode', label: '入场编号' },
  { key: 'weighDate', label: '过磅日期' },
  { key: 'netWeight', label: '净重' },
  { key: 'weighmaster', label: '司磅员' },
  { key: 'operation', label: '营运' },
  { key: 'bLevel', label: 'B级' },
  { key: 'flatten', label: '压扁' },
  { key: 'disassemblyDate', label: '拆解日期' },
  { key: 'vehicleType', label: '车辆类型' },
  { key: 'vehicleModel', label: '车辆型号' },
  { key: 'disassembler', label: '拆解人员' },
  { key: 'submitter', label: '提交人' },
];

const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  FILTER_FIELDS.map(({ key, label }) => [key, label]),
);

function buildChangeSummary(before: DisassemblyItem | null, after: Record<string, unknown>) {
  if (!before) {
    return `创建拆解：${after.entryCode || ''}`.trim();
  }
  const parts: string[] = [];
  Object.keys(FIELD_LABELS).forEach((key) => {
    const prevStr = String((before as unknown as Record<string, unknown>)[key] ?? '');
    const nextStr = String(after[key] ?? '');
    if (prevStr !== nextStr) {
      parts.push(`${FIELD_LABELS[key]}：${prevStr || '空'} → ${nextStr || '空'}`);
    }
  });
  return parts.length ? parts.join('；') : '保存拆解（无字段变更）';
}

function normalizeImages(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          return String(obj.url || obj.previewUrl || '');
        }
        return '';
      })
      .filter(Boolean);
  }
  return [];
}

function urlsToFileList(urls: string[] = []): UploadFile[] {
  return urls.filter(Boolean).map((url, i) => ({
    uid: `${i}-${url}`,
    name: `img-${i}`,
    status: 'done' as const,
    url,
  }));
}

function renderNum(val: unknown) {
  if (val == null || val === '') return '';
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val);
  return <span style={{ textAlign: 'right', display: 'block' }}>{n.toFixed(2)}</span>;
}

function renderYes(val: unknown) {
  const s = String(val || '');
  return s === '是' || s === '√' || s === '✓' ? '是' : s === '否' ? '否' : s;
}

const PhotoThumbnails = ({ photos }: { photos?: string[] | null }) => {
  const list = (photos || []).filter(Boolean);
  if (!list.length) return <span style={{ color: '#999' }}>-</span>;
  return (
    <Image.PreviewGroup items={list}>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {list.slice(0, 3).map((url, index) => (
          <Image
            key={`${url}-${index}`}
            src={url}
            width={28}
            height={28}
            style={{ objectFit: 'cover', borderRadius: 4 }}
          />
        ))}
        {list.length > 3 && <span style={{ color: '#666', fontSize: 12 }}>+{list.length - 3}</span>}
      </div>
    </Image.PreviewGroup>
  );
};

function mapRow(row: Record<string, unknown>): DisassemblyItem {
  return {
    id: Number(row.id),
    dataId: row.dataId ? String(row.dataId) : undefined,
    entryCode: String(row.entryCode || ''),
    weighDate: String(row.weighDate || ''),
    netWeight: (row.netWeight as number | string) ?? '',
    weighmaster: String(row.weighmaster || ''),
    operation: String(row.operation || ''),
    bLevel: String(row.bLevel || ''),
    flatten: String(row.flatten || ''),
    iron: (row.iron as number | string) ?? '',
    aluminum: (row.aluminum as number | string) ?? '',
    ternary: (row.ternary as number | string) ?? '',
    battery: (row.battery as number | string) ?? '',
    tire: (row.tire as number | string) ?? '',
    disassemblyDate: String(row.disassemblyDate || ''),
    vehicleType: String(row.vehicleType || ''),
    vehicleModel: String(row.vehicleModel || ''),
    photos: normalizeImages(row.photos),
    disassembler: String(row.disassembler || ''),
    submitter: String(row.submitter || ''),
    submitTime: String(row.submitTime || ''),
    updateTime: String(row.updateTime || ''),
  };
}

function toWeighingOption(row: Record<string, unknown>): WeighingEntryOption | null {
  const code = String(row.code || row.entryCode || '').trim();
  if (!code) return null;
  const tonnageRaw = row.tonnage ?? row.netWeight;
  const tonnage =
    tonnageRaw == null || tonnageRaw === '' ? undefined : Number(tonnageRaw);
  return {
    value: code,
    label: code,
    weighDate: String(row.weighDate || ''),
    tonnage: Number.isFinite(tonnage as number) ? (tonnage as number) : undefined,
    vehicleType: String(row.vehicleType || ''),
    vehicleModel: String(row.vehicleModel || ''),
    operation: String(row.operation || ''),
    bLevel: String(row.bLevel || ''),
    flatten: String(row.flatten || ''),
    iron: (row.iron as number | string) ?? '',
    aluminum: (row.aluminum as number | string) ?? '',
    ternary: (row.ternary as number | string) ?? '',
    battery: (row.battery as number | string) ?? '',
    tire: (row.tire as number | string) ?? '',
    supplier: String(row.supplier || ''),
    weighmaster: String(row.weighmaster || ''),
  };
}

export default function Disassembly() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz(BIZ_KEY);
  const [dataSource, setDataSource] = useState<DisassemblyItem[]>([]);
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
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  /** create=新增可改选号；edit=改本单字段但锁定过磅带入；view=只读详情+关联生产 */
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [formTab, setFormTab] = useState<'info' | 'related'>('info');
  const [editing, setEditing] = useState<DisassemblyItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [form] = Form.useForm();
  const [photoFileList, setPhotoFileList] = useState<UploadFile[]>([]);
  const [entryOptionsLoading, setEntryOptionsLoading] = useState(false);
  const [weighingEntryOptions, setWeighingEntryOptions] = useState<WeighingEntryOption[]>([]);

  const resetToFirstPage = useCallback(() => setPageNo(1), []);
  const { onSortChange, listQuery } = useServerListQuery({
    defaultSort: DEFAULT_SORT,
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage: resetToFirstPage,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // 本机缓存仍 hydrate，供添加/编辑；列表筛选排序由后端全量处理
        if (pageNo === 1) {
          await hydrateLocalBizRowsFromServer<DisassemblyItem>(BIZ_KEY);
        }
        if (cancelled) return;
        const res = await getJdyBusinessData('disassembly', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('拆解数据加载失败，请稍后重试');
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

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);


  const loadWeighingEntryOptions = async (keepCode?: string, keyword?: string) => {
    setEntryOptionsLoading(true);
    try {
      const keep = (keepCode ?? editing?.entryCode)?.trim() || '';
      const rows = await loadWeighingSelectableRows({
        keyword,
        keepEntryCode: keep || undefined,
        excludeUsedBizKey: BIZ_KEY,
        extraUsedCodes: dataSource.map((r) => String(r.entryCode || '').trim()).filter(Boolean),
      });
      const map = new Map<string, WeighingEntryOption>();
      rows.forEach((row) => {
        const opt = toWeighingOption(row);
        if (opt) map.set(opt.value, opt);
      });
      setWeighingEntryOptions(Array.from(map.values()));
    } catch {
      message.warning('过磅查验编号加载失败，可稍后重试');
    } finally {
      setEntryOptionsLoading(false);
    }
  };

  const entrySearchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleEntrySearch = useCallback(
    (kw: string) => {
      if (entrySearchTimer.current) clearTimeout(entrySearchTimer.current);
      entrySearchTimer.current = setTimeout(() => {
        void loadWeighingEntryOptions(editing?.entryCode, kw.trim() || undefined);
      }, 300);
    },
    // loadWeighingEntryOptions 每次渲染新建；仅随编辑编号变化重建搜索防抖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing?.entryCode],
  );

  const entrySelectOptions = useMemo(() => {
    const list = [...weighingEntryOptions];
    const current = editing?.entryCode?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({ value: current, label: current });
    }
    return list;
  }, [weighingEntryOptions, editing]);

  const handleEntryCodeChange = (code: string | undefined) => {
    if (!code) return;
    const hit = weighingEntryOptions.find((o) => o.value === code);
    if (!hit) return;
    form.setFieldsValue({
      entryCode: hit.value,
      weighDate: hit.weighDate ? dayjs(hit.weighDate) : undefined,
      netWeight: hit.tonnage,
      vehicleType: hit.vehicleType || undefined,
      vehicleModel: hit.vehicleModel || undefined,
      operation: hit.operation || undefined,
      bLevel: hit.bLevel || undefined,
      flatten: hit.flatten || undefined,
      iron: hit.iron,
      aluminum: hit.aluminum,
      ternary: hit.ternary,
      battery: hit.battery,
      tire: hit.tire,
      weighmaster: hit.weighmaster || form.getFieldValue('weighmaster') || '齐志江',
    });
  };

  const defaultDisassembler = () => {
    const user = getStoredUser();
    const name = (user.nickname || user.username || '').trim();
    return name ? [name] : [];
  };

  const openRecordModal = useCallback(
    (record: DisassemblyItem, mode: 'edit' | 'view') => {
      setModalMode(mode);
      setFormTab('info');
      setEditing(record);
      form.setFieldsValue({
        ...record,
        weighDate: record.weighDate ? dayjs(record.weighDate) : undefined,
        disassemblyDate: record.disassemblyDate ? dayjs(record.disassemblyDate) : undefined,
        disassembler: record.disassembler
          ? String(record.disassembler).split(/[、,，]/).filter(Boolean)
          : [],
      });
      setPhotoFileList(urlsToFileList(record.photos));
      setAddModalOpen(true);
      if (mode === 'edit') void loadWeighingEntryOptions(record.entryCode);
    },
    [form],
  );

  const handleAdd = () => {
    setModalMode('create');
    setFormTab('info');
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({
      disassemblyDate: dayjs(),
      weighmaster: '齐志江',
      disassembler: defaultDisassembler(),
    });
    setPhotoFileList([]);
    setAddModalOpen(true);
    void loadWeighingEntryOptions('');
  };

  const handleEdit = useCallback(
    (record: DisassemblyItem) => openRecordModal(record, 'edit'),
    [openRecordModal],
  );

  const handleView = useCallback(
    (record: DisassemblyItem) => openRecordModal(record, 'view'),
    [openRecordModal],
  );

  const lockUpstream = modalMode !== 'create';
  const isViewMode = modalMode === 'view';
  const watchedEntryCode = Form.useWatch('entryCode', form) as string | undefined;

  const defaultColumns: ColumnsType<DisassemblyItem> = useMemo(() => [
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>入场编号</span>,
      dataIndex: 'entryCode',
      width: 100,
      fixed: 'left',
      render: (val: string, record) => (
        <span
          style={{ color: '#1890ff', cursor: 'pointer' }}
          onClick={() => handleView(record)}
        >
          {val || '-'}
        </span>
      ),
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>过磅日期</span>,
      dataIndex: 'weighDate',
      width: 120,
      fixed: 'left',
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>净重</span>,
      dataIndex: 'netWeight',
      width: 90,
      render: renderNum,
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>司磅员</span>,
      dataIndex: 'weighmaster',
      width: 100,
      render: (val: string) => <span style={{ color: '#1890ff' }}>{val || '-'}</span>,
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>营运</span>,
      dataIndex: 'operation',
      width: 70,
      render: renderYes,
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>B级</span>,
      dataIndex: 'bLevel',
      width: 70,
      render: renderYes,
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>压扁</span>,
      dataIndex: 'flatten',
      width: 70,
      render: renderYes,
    },
    { title: <span style={{ whiteSpace: 'nowrap' }}>铁</span>, dataIndex: 'iron', width: 80, render: renderNum },
    { title: <span style={{ whiteSpace: 'nowrap' }}>铝</span>, dataIndex: 'aluminum', width: 80, render: renderNum },
    { title: <span style={{ whiteSpace: 'nowrap' }}>三元</span>, dataIndex: 'ternary', width: 80, render: renderNum },
    { title: <span style={{ whiteSpace: 'nowrap' }}>电瓶</span>, dataIndex: 'battery', width: 80, render: renderNum },
    { title: <span style={{ whiteSpace: 'nowrap' }}>轮胎</span>, dataIndex: 'tire', width: 80, render: renderNum },
    { title: <span style={{ whiteSpace: 'nowrap' }}>拆解日期</span>, dataIndex: 'disassemblyDate', width: 120 },
    { title: <span style={{ whiteSpace: 'nowrap' }}>车辆类型</span>, dataIndex: 'vehicleType', width: 110 },
    { title: <span style={{ whiteSpace: 'nowrap' }}>车辆型号</span>, dataIndex: 'vehicleModel', width: 100 },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>照片</span>,
      dataIndex: 'photos',
      width: 120,
      render: (photos: string[]) => <PhotoThumbnails photos={photos} />,
    },
    { title: <span style={{ whiteSpace: 'nowrap' }}>拆解人员</span>, dataIndex: 'disassembler', width: 100 },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>提交人</span>,
      dataIndex: 'submitter',
      width: 100,
      render: (val: string) => <span style={{ color: '#1890ff' }}>{val || '-'}</span>,
    },
    { title: <span style={{ whiteSpace: 'nowrap' }}>提交时间</span>, dataIndex: 'submitTime', width: 170 },
    makeEditColumn<DisassemblyItem>(handleEdit),
  ], [handleEdit, handleView]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    } = useListTableConfig<DisassemblyItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 2800,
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
      optionSource: dataSource,
      excludeKeys: ['action'],
    },
  });

  const handleAddSubmit = async () => {
    try {
      if (modalMode === 'view') return;
      const values = await form.validateFields();
      const entryCode = String(
        (editing ? editing.entryCode : values.entryCode) || editing?.entryCode || '',
      ).trim();
      const keep = editing?.entryCode?.trim() || '';
      const duplicated =
        !!entryCode &&
        entryCode !== keep &&
        (getLocalBizRows<DisassemblyItem>(BIZ_KEY).some(
          (r) => String(r.entryCode || '').trim() === entryCode,
        ) ||
          dataSource.some((r) => String(r.entryCode || '').trim() === entryCode && r.id !== editing?.id));
      if (duplicated) {
        message.warning('该入场编号已添加过拆解，请选择其他编号');
        return;
      }
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      // 编辑时过磅带入字段以原单为准，避免 disabled 控件未回传导致冲掉
      const upstream = editing
        ? {
            entryCode: editing.entryCode,
            weighDate: editing.weighDate,
            netWeight: editing.netWeight,
            weighmaster: editing.weighmaster,
            operation: editing.operation,
            bLevel: editing.bLevel,
            flatten: editing.flatten,
            iron: editing.iron,
            aluminum: editing.aluminum,
            ternary: editing.ternary,
            battery: editing.battery,
            tire: editing.tire,
            vehicleType: editing.vehicleType,
            vehicleModel: editing.vehicleModel,
          }
        : {};
      const payload = {
        ...values,
        ...upstream,
        entryCode: entryCode || `CJ${Date.now()}`,
        weighDate: editing
          ? editing.weighDate
          : values.weighDate?.format?.('YYYY-MM-DD') || values.weighDate || '',
        disassemblyDate:
          values.disassemblyDate?.format?.('YYYY-MM-DD') || values.disassemblyDate || '',
        disassembler: Array.isArray(values.disassembler)
          ? values.disassembler.join('、')
          : values.disassembler,
        photos: await collectUploadImages(photoFileList, 9),
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      const summary = buildChangeSummary(editing, payload);
      const wasEditing = !!editing;
      let saved: DisassemblyItem;
      if (editing) {
        saved = upsertLocalBizRow<DisassemblyItem>('disassembly', {
          ...payload,
          id: editing.id,
          dataId: editing.dataId,
        });
      } else {
        saved = addLocalBizRow<DisassemblyItem>('disassembly', payload);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(wasEditing ? '修改成功' : '拆解完成，已写入列表');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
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
      setEditing(null);
      setAddModalOpen(false);
      setPhotoFileList([]);
      setPageNo(1);
      setReloadKey((k) => k + 1);
    } catch {
      message.error('请填写完整信息');
    }
  };

  const handleImportRows = async (rows: Record<string, unknown>[], mode: ImportMode) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const existing = getLocalBizRows<DisassemblyItem>(BIZ_KEY);
    const normalized = rows.map((r) => ({
      entryCode: String(r.entryCode ?? ''),
      weighDate: String(r.weighDate ?? ''),
      netWeight: r.netWeight ?? '',
      weighmaster: String(r.weighmaster ?? ''),
      operation: String(r.operation ?? ''),
      bLevel: String(r.bLevel ?? ''),
      flatten: String(r.flatten ?? ''),
      iron: r.iron ?? '',
      aluminum: r.aluminum ?? '',
      ternary: r.ternary ?? '',
      battery: r.battery ?? '',
      tire: r.tire ?? '',
      disassemblyDate: String(r.disassemblyDate ?? ''),
      vehicleType: String(r.vehicleType ?? ''),
      vehicleModel: String(r.vehicleModel ?? ''),
      photos: [] as string[],
      disassembler: String(r.disassembler ?? ''),
      submitter: String(r.submitter ?? '') || operator,
      submitTime: String(r.submitTime ?? '') || now,
      updateTime: now,
    }));
    if (mode === 'overwrite') {
      const next = normalized.map((r, i) => ({ ...r, id: Date.now() + i }));
      setLocalBizRows(BIZ_KEY, next);
      message.success(`已覆盖导入 ${next.length} 条（仅影响本地库）`);
    } else {
      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        ['entryCode'],
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as DisassemblyItem;
        return { ...r, id: Date.now() + i } as unknown as DisassemblyItem;
      });
      setLocalBizRows(BIZ_KEY, withIds);
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}`
          : `导入完成：新增 ${added} 条`,
      );
    }
    setPageNo(1);
    setReloadKey((k) => k + 1);
  };

  const handleDelete = () => {
    confirmMoveToRecycleBin({
      bizKey: BIZ_KEY,
      selectedKeys: selectedRowKeys as Array<string | number>,
      dataSource,
      label: '拆解',
      canDelete,
      onDone: () => {
        setSelectedRowKeys([]);
        setReloadKey((k) => k + 1);
      },
    });
  };

  const moreMenuItems = [
    { key: 'batchUpdate', label: '批量更新' },
    { key: 'batchDelete', label: '批量删除' },
    { key: 'exportAll', label: '导出全部' },
  ];

  const metaRecordKey = bizRecordKey(editing);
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
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 16px',
            background: '#fff',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加
            </Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyDisassembly}
              overwriteLocalBizKey={BIZ_KEY}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>
              导入
            </Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button
                icon={<ExportOutlined />}
                onClick={() =>
                  void exportListRows({
                    allRows: dataSource,
                    selectedRowKeys,
                    columns: DISASSEMBLY_EXCEL_COLUMNS,
                    fileName: '拆解',
                    fetchAllRows: () =>
                      fetchAllFilteredBizRows(
                        BIZ_KEY,
                        { keyword: keyword || undefined, ...listQuery },
                        mapRow,
                      ),
                  })
                }
              >
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
            {canDelete ? (
              <Button icon={<DeleteOutlined />} onClick={handleDelete}>
                删除
              </Button>
            ) : null}
            {!isMobile && (
              <Dropdown menu={{ items: moreMenuItems }}>
                <Button>
                  <MoreOutlined />
                </Button>
              </Dropdown>
            )}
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
            optionSource={dataSource}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshLoading={loading}
          />
            {columnVisibilityButton}
        </div>

        <div style={{ background: '#fff', padding: '0 16px' }}>
          <Table
            rowKey="id"
            columns={columns}
            components={tableComponents}
            dataSource={dataSource}
            loading={loading}
            scroll={{ x: scrollX }}
          sticky={sticky}
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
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
            })}
          />
        </div>
      </Card>

      <Modal
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setModalMode('create');
          setAddModalOpen(false);
        }}
        footer={null}
        width={isMobile ? '100%' : 1180}
        title={null}
        closable={false}
        centered
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
        destroyOnClose
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: isMobile ? '16px 16px 0' : '16px 28px 0' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
                {isViewMode ? '查看拆解' : editing ? '编辑拆解' : '拆解'}
              </span>
              <span
                onClick={() => {
                  setEditing(null);
                  setModalMode('create');
                  setAddModalOpen(false);
                }}
                style={{ fontSize: 18, cursor: 'pointer', color: '#999', lineHeight: '20px' }}
              >
                ×
              </span>
            </div>

            <Form
              form={form}
              layout="vertical"
              requiredMark={!isViewMode}
              initialValues={{
                disassembler: defaultDisassembler(),
                photos: [],
                weighmaster: '齐志江',
              }}
            >
              {(() => {
                const infoFields = (
                  <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, 1fr)',
                  gap: '0 16px',
                }}
              >
                <Form.Item
                  label={<span style={{ fontWeight: 500 }}>入场编号</span>}
                  name="entryCode"
                  rules={[{ required: true, message: '请选择入场编号' }]}
                  extra={
                    lockUpstream
                      ? '过磅查验带入，不可修改；关联生产请切「关联信息」'
                      : '来自过磅查验，选择后自动带入相关字段'
                  }
                >
                  <Select
                    placeholder="请选择或搜索过磅查验编号"
                    showSearch
                    allowClear={!lockUpstream}
                    disabled={lockUpstream}
                    loading={entryOptionsLoading}
                    optionFilterProp="label"
                    filterOption={false}
                    suffixIcon={<DownOutlined style={{ fontSize: 10 }} />}
                    options={entrySelectOptions}
                    onSearch={handleEntrySearch}
                    onChange={handleEntryCodeChange}
                    notFoundContent={
                      entryOptionsLoading
                        ? '加载中…'
                        : '暂无可选编号（可输入搜索；已添加过的不可再选）'
                    }
                  />
                </Form.Item>

                <Form.Item
                  label={<span style={{ fontWeight: 500 }}>过磅日期</span>}
                  name="weighDate"
                  rules={[{ required: true, message: '请选择过磅日期' }]}
                >
                  <DatePicker style={{ width: '100%' }} placeholder="选择日期" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item
                  label={<span style={{ fontWeight: 500 }}>净重</span>}
                  name="netWeight"
                  rules={[{ required: true, message: '请填写净重' }]}
                >
                  <InputNumber
                    placeholder="请填写数值"
                    style={{ width: '100%' }}
                    min={0}
                    precision={2}
                    step={0.01}
                    disabled={lockUpstream}
                  />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>司磅员</span>} name="weighmaster">
                  <DictSelect dict="staff" placeholder="请选择司磅员（基础资料）" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>营运</span>} name="operation">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>B级</span>} name="bLevel">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>压扁</span>} name="flatten">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>铁</span>} name="iron">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>铝</span>} name="aluminum">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>三元</span>} name="ternary">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>电瓶</span>} name="battery">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item label={<span style={{ fontWeight: 500 }}>轮胎</span>} name="tire">
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item
                  label={<span style={{ fontWeight: 500 }}>拆解日期</span>}
                  name="disassemblyDate"
                >
                  <DatePicker style={{ width: '100%' }} placeholder="选择日期" disabled={isViewMode} />
                </Form.Item>

                <Form.Item
                  label={<span style={{ fontWeight: 500 }}>车辆类型</span>}
                  name="vehicleType"
                >
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>

                <Form.Item
                  label={<span style={{ fontWeight: 500 }}>车辆型号</span>}
                  name="vehicleModel"
                >
                  <Input placeholder="" disabled={lockUpstream} />
                </Form.Item>
              </div>

              <Form.Item label={<span style={{ fontWeight: 500 }}>照片</span>}>
                <QrPhotoUpload
                  fileList={photoFileList}
                  onFiles={isViewMode ? () => undefined : setPhotoFileList}
                  label="拍照上传"
                  active={addModalOpen && !isViewMode}
                  title="拆解照片上传"
                  bizKey="disassembly"
                />
              </Form.Item>

              <Form.Item label={<span style={{ fontWeight: 500 }}>拆解人员</span>} name="disassembler">
                <DictSelect
                  dict="staff"
                  mode="multiple"
                  placeholder="请选择拆解人员（基础资料）"
                  disabled={isViewMode}
                />
              </Form.Item>

              <BizFormMetaFooter
                submitter={formMeta.submitter}
                submitTime={formMeta.submitTime}
                updateTime={formMeta.updateTime}
              />

              {!isViewMode ? (
                <Form.Item style={{ marginBottom: 16, marginTop: 16 }}>
                  <Button
                    type="primary"
                    size="large"
                    onClick={handleAddSubmit}
                    style={{
                      background: '#52c41a',
                      borderColor: '#52c41a',
                      color: '#fff',
                      width: 160,
                      height: 48,
                      fontSize: 16,
                      borderRadius: 8,
                    }}
                  >
                    拆解完成
                  </Button>
                </Form.Item>
              ) : (
                <Form.Item style={{ marginBottom: 16, marginTop: 16 }}>
                  <Space>
                    <Button onClick={() => openRecordModal(editing!, 'edit')} type="primary">
                      去编辑
                    </Button>
                    <Button
                      onClick={() => {
                        setEditing(null);
                        setModalMode('create');
                        setAddModalOpen(false);
                      }}
                    >
                      关闭
                    </Button>
                  </Space>
                </Form.Item>
              )}
                  </>
                );

                if (!lockUpstream) return infoFields;

                return (
                  <Tabs
                    activeKey={formTab}
                    onChange={(k) => setFormTab(k as 'info' | 'related')}
                    items={[
                      { key: 'info', label: '拆解信息', children: infoFields },
                      {
                        key: 'related',
                        label: '关联信息',
                        children: (
                          <div style={{ paddingBottom: 16 }}>
                            <EntryRelatedProductionView
                              entryCode={watchedEntryCode || editing?.entryCode}
                              excludeBizKey={BIZ_KEY}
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
        columns={DISASSEMBLY_EXCEL_COLUMNS}
        fileName="拆解"
        matchKeys={['entryCode']}
        onImport={handleImportRows}
      />
    </div>
  );
}
