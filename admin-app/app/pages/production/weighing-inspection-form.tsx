import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { DatePicker, Form, Input, InputNumber, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getJdyBusinessData, updateWeighingSyncStatus } from '@/api/jdy';
import DictSelect from '@/components/DictSelect';
import MobileSearchSelect from '@/components/MobileSearchSelect';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import { offerSettlementCascadeFromWeighing } from '@/components/SettlementCascadeConfirm';
import { ensureSettlementFromWeighing } from '@/utils/ensureSettlementFromWeighing';
import { ensureScrappedVehicleFromWeighing } from '@/utils/ensureScrappedVehicleFromWeighing';
import { loadMergedBizRows } from '@/utils/loadMergedBizRows';
import { compareSelectableNewestFirst, entryCodeOf } from '@/utils/productionChainData';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';
import { notifyH5SubmitError } from '@app/utils/h5SubmitError';

const BIZ_KEY = 'weighing-inspection';
const LIST = '/production/weighing-inspection';

type PendingSyncOption = {
  value: string;
  label: string;
  tonnage?: number;
  negotiation: string;
  /** 过磅同步 dataId，关联后标已同步 */
  dataId?: string;
  submitTime?: string;
  updateTime?: string;
  id?: number;
};

type ReceiptPlateOption = {
  value: string;
  label: string;
  supplier: string;
  returnLocation: string;
  datetime: string;
};

function normalizeSyncStatus(val: unknown): '0' | '1' {
  const s = String(val ?? '').trim();
  if (s === '1' || s === '待同步') return '1';
  return '0';
}

function normalizePlate(val: unknown): string {
  return String(val ?? '').trim().toUpperCase();
}

function toReceiptPlateOption(row: Record<string, unknown>): ReceiptPlateOption | null {
  const plate = String(row.plateNo || row.plateNumber || '').trim();
  if (!plate) return null;
  return {
    value: plate,
    label: plate,
    supplier: String(row.supplierName || row.supplier || ''),
    returnLocation: String(row.returnLocation || ''),
    datetime: String(row.datetime || row.returnDate || row.weighDate || ''),
  };
}

function parseReceiptDate(val: unknown) {
  if (!val) return undefined;
  const d = dayjs(String(val));
  return d.isValid() ? d : undefined;
}

/** 过磅同步 type：√→收车/销户，×→议价 */
function mapNegotiation(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '销户';
  if (s === '×' || s === 'x' || s === 'X' || s === '✕' || s === '✗' || s.includes('×')) return '议价';
  if (s === '√' || s === '✓' || s.includes('√') || s.includes('✓')) return '销户';
  if (s === '议价' || s.includes('议')) return '议价';
  return '销户';
}

function toPendingOption(row: Record<string, unknown>): PendingSyncOption | null {
  const code = String(row.code || '').trim();
  if (!code) return null;
  if (normalizeSyncStatus(row.status) !== '1') return null;
  const tonnageRaw = row.tonnage;
  const tonnage = tonnageRaw == null || tonnageRaw === '' ? undefined : Number(tonnageRaw);
  const dataId = String(row.dataId || row._id || '').trim() || undefined;
  return {
    value: code,
    label: code,
    tonnage: Number.isFinite(tonnage as number) ? (tonnage as number) : undefined,
    negotiation: mapNegotiation(row.negotiation),
    dataId,
    submitTime: String(row.submitTime || row.createTime || ''),
    updateTime: String(row.updateTime || ''),
    id: row.id != null ? Number(row.id) : undefined,
  };
}

function sortPendingOptions(opts: PendingSyncOption[]) {
  return [...opts].sort((a, b) =>
    compareSelectableNewestFirst(
      {
        code: a.value,
        entryCode: a.value,
        submitTime: a.submitTime,
        updateTime: a.updateTime,
        id: a.id,
      },
      {
        code: b.value,
        entryCode: b.value,
        submitTime: b.submitTime,
        updateTime: b.updateTime,
        id: b.id,
      },
    ),
  );
}

const VEHICLE_TYPE_OPTIONS = [
  { value: '2厢40', bg: '#ffccc7' },
  { value: '3厢50', bg: '#ffd8bf' },
  { value: '三厢B级75', bg: '#ffe7ba' },
  { value: '三厢BBA85', bg: '#fff1b8' },
  { value: '面包30', bg: '#f4ffb8' },
  { value: '大面包50', bg: '#d9f7be' },
  { value: '旅行车', bg: '#b5f5ec' },
  { value: '小商务40', bg: '#bae0ff' },
  { value: '商务55', bg: '#d6e4ff' },
  { value: '越野55', bg: '#efdbff' },
  { value: '小越野40', bg: '#ffd6e7' },
  { value: '单排30', bg: '#ffccc7' },
  { value: '双排30', bg: '#ffd8bf' },
  { value: '皮卡40', bg: '#ffe7ba' },
  { value: '轻卡30', bg: '#d9f7be' },
  { value: '客车', bg: '#b5f5ec' },
  { value: '中型客车', bg: '#bae0ff' },
  { value: '重型货车', bg: '#d6e4ff' },
  { value: '摩托20', bg: '#fff1b8' },
  { value: '三轮摩托20', bg: '#ffe58f' },
  { value: '五轮农用车30', bg: '#bae7ff' },
  { value: '箱货40', bg: '#d3adf7' },
  { value: '二轮蹦蹦20', bg: '#ffadd2' },
  { value: '油罐车', bg: '#ffbb96' },
  { value: '自行车15', bg: '#ffd591' },
  { value: '奥拓40', bg: '#ffe58f' },
  { value: '其他', bg: '#d9d9d9' },
];

const KNOWN_VEHICLE_TYPES = new Set(VEHICLE_TYPE_OPTIONS.map((o) => o.value));
const SCORE_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
  value: n,
  label: String(n),
}));

type Item = {
  id: number;
  dataId?: string;
  code: string;
  negotiation: string;
  weighDate: string;
  plateNumber: string;
  returnDate: string;
  vehicleType: string;
  vehicleModel?: string;
  supplier: string;
  salesperson: string;
  returnLocation?: string;
  tonnage: number;
  flatten: string;
  operation?: string;
  bLevel?: string;
  iron?: number;
  aluminum?: number;
  ternary?: string;
  battery?: string;
  tire?: number;
  remark?: string;
  submitter?: string;
  updateTime: string;
  submitTime: string;
};

function normalizeYesNoMark(val: unknown): string {
  if (val == null || val === '') return '';
  if (typeof val === 'number' && Number.isNaN(val)) return '';
  const s = String(val).trim();
  if (!s || s === 'NaN' || s === 'undefined' || s === 'null') return '';
  if (s === '是' || s === '√' || s === '✓' || s === '✔' || s === 'true' || s === '1') return '是';
  if (s === '否' || s === '×' || s === '✕' || s === '✖' || s === 'x' || s === 'X' || s === 'false' || s === '0') {
    return '否';
  }
  return '';
}

function VehicleTypeField({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  return (
    <div className="weigh-chip-grid">
      {VEHICLE_TYPE_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`weigh-chip${value === opt.value ? ' is-active' : ''}`}
          style={{ background: opt.bg }}
          onClick={() => onChange?.(opt.value)}
        >
          {opt.value}
        </button>
      ))}
    </div>
  );
}

function FlagField({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  return (
    <div className="weigh-flag-row">
      {(['是', '否'] as const).map((opt) => (
        <button
          key={opt}
          type="button"
          className={`weigh-flag${opt === '否' ? ' is-no' : ''}${value === opt ? ' is-active' : ''}`}
          onClick={() => onChange?.(opt)}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

function MarkField({ value, onChange }: { value?: string; onChange?: (v: string) => void }) {
  return (
    <div className="weigh-mark-row">
      <button
        type="button"
        className={`weigh-mark is-yes${value === '是' ? ' is-active' : ''}`}
        onClick={() => onChange?.('是')}
        aria-label="是"
      >
        <CheckOutlined />
      </button>
      <button
        type="button"
        className={`weigh-mark is-no${value === '否' ? ' is-active' : ''}`}
        onClick={() => onChange?.('否')}
        aria-label="否"
      >
        <CloseOutlined />
      </button>
    </div>
  );
}

function ScoreSelect(props: {
  value?: string | number | null;
  onChange?: (value: string | number | undefined) => void;
}) {
  return (
    <MobileSearchSelect
      placeholder="请选择"
      options={SCORE_OPTIONS.map((o) => ({
        value: o.value,
        label: <span className="weigh-score-tag">{o.label}</span>,
        searchText: o.label,
      }))}
      {...props}
    />
  );
}

export default function H5WeighingInspectionFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [linkLoading, setLinkLoading] = useState(false);
  const [pendingSyncOptions, setPendingSyncOptions] = useState<PendingSyncOption[]>([]);
  const [receiptPlateOptions, setReceiptPlateOptions] = useState<ReceiptPlateOption[]>([]);
  const usedWeighingCodesRef = useRef<Set<string>>(new Set());
  const watchedVehicleType = Form.useWatch('vehicleType', form);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  const loadLinkOptions = useCallback(async () => {
    setLinkLoading(true);
    try {
      const keep = editing?.code?.trim() || '';
      const used = new Set<string>();
      const markUsed = (row: Record<string, unknown>) => {
        const code = entryCodeOf(row);
        if (code && code !== keep) used.add(code);
      };
      getLocalBizRows<Record<string, unknown>>(BIZ_KEY).forEach(markUsed);
      (await loadMergedBizRows(BIZ_KEY, { maxPages: 5, skipHydrate: true })).forEach(markUsed);
      usedWeighingCodesRef.current = used;

      const pendingMap = new Map<string, PendingSyncOption>();
      const pushPending = (row: Record<string, unknown>) => {
        const opt = toPendingOption(row);
        if (opt && !used.has(opt.value)) pendingMap.set(opt.value, opt);
      };
      getLocalBizRows<Record<string, unknown>>('weighing-sync').forEach(pushPending);
      for (let page = 1; page <= 3; page += 1) {
        const res = await getJdyBusinessData('weighing-sync', { pageNo: page, pageSize: 100 });
        const records = (res.data?.records || []) as Record<string, unknown>[];
        if (records.length === 0) break;
        records.forEach(pushPending);
        if (page * 100 >= Number(res.data?.total || 0)) break;
      }

      // 车牌只从来源「业务收货」带入；预载最近一批，输入时再按关键字补查
      const receiptRes = await getJdyBusinessData('receipt', { pageNo: 1, pageSize: 500 });

      const plateMap = new Map<string, ReceiptPlateOption>();
      const pushPlate = (row: Record<string, unknown>) => {
        const opt = toReceiptPlateOption(row);
        if (opt) plateMap.set(normalizePlate(opt.value), opt);
      };
      getLocalBizRows<Record<string, unknown>>('receipt').forEach(pushPlate);
      ((receiptRes.data?.records || []) as Record<string, unknown>[]).forEach(pushPlate);

      setPendingSyncOptions(sortPendingOptions(Array.from(pendingMap.values())));
      setReceiptPlateOptions(Array.from(plateMap.values()));
    } catch {
      message.warning('联动选项加载失败，可稍后重试');
      setPendingSyncOptions([]);
      setReceiptPlateOptions([]);
    } finally {
      setLinkLoading(false);
    }
  }, [editing?.code]);

  useEffect(() => {
    void loadLinkOptions();
  }, [loadLinkOptions]);

  const codeSelectOptions = useMemo(() => {
    const list = [...pendingSyncOptions];
    const current = editing?.code?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({
        value: current,
        label: current,
        tonnage: editing?.tonnage,
        negotiation: mapNegotiation(editing?.negotiation),
      });
    }
    return list;
  }, [pendingSyncOptions, editing]);

  const plateSelectOptions = useMemo(() => {
    const list = [...receiptPlateOptions];
    const current = editing?.plateNumber?.trim();
    if (current && !list.some((o) => normalizePlate(o.value) === normalizePlate(current))) {
      list.unshift({
        value: current,
        label: current,
        supplier: editing?.supplier || '',
        returnLocation: editing?.returnLocation || '',
        datetime: editing?.returnDate || editing?.weighDate || '',
      });
    }
    return list;
  }, [receiptPlateOptions, editing]);

  const handleCodeChange = (code: string | number | undefined) => {
    if (!code) {
      form.setFieldsValue({ tonnage: undefined });
      return;
    }
    const hit = codeSelectOptions.find((o) => o.value === String(code));
    if (!hit) return;
    form.setFieldsValue({
      tonnage: hit.tonnage,
      negotiation: hit.negotiation || form.getFieldValue('negotiation') || '销户',
    });
  };

  const handlePlateChange = (plate: string | number | undefined) => {
    if (!plate) return;
    const hit = plateSelectOptions.find(
      (o) => normalizePlate(o.value) === normalizePlate(plate),
    );
    if (!hit) return;
    const dateVal = parseReceiptDate(hit.datetime);
    // 仅回填回车日期/供应商等；过磅日期保持新建默认「今天」，避免被收货日带偏一天
    form.setFieldsValue({
      returnDate: dateVal,
      supplier: hit.supplier || undefined,
      returnLocation: hit.returnLocation || undefined,
    });
  };

  const handleCodeSearch = useCallback(async (text: string) => {
    const kw = text.trim();
    if (kw.length < 2) return;
    try {
      const res = await getJdyBusinessData('weighing-sync', {
        pageNo: 1,
        pageSize: 50,
        keyword: kw,
      });
      const rows = (res.data?.records || []) as Record<string, unknown>[];
      const used = usedWeighingCodesRef.current;
      setPendingSyncOptions((prev) => {
        const map = new Map(prev.map((o) => [o.value, o]));
        rows.forEach((row) => {
          const opt = toPendingOption(row);
          if (opt && !used.has(opt.value)) map.set(opt.value, opt);
        });
        return sortPendingOptions(Array.from(map.values()));
      });
    } catch {
      // 本地已加载选项仍可筛选
    }
  }, []);

  const handlePlateSearch = useCallback(async (text: string) => {
    const kw = text.trim();
    if (kw.length < 2) return;
    try {
      const res = await getJdyBusinessData('receipt', {
        pageNo: 1,
        pageSize: 50,
        keyword: kw,
      });
      const rows = (res.data?.records || []) as Record<string, unknown>[];
      setReceiptPlateOptions((prev) => {
        const map = new Map(prev.map((o) => [normalizePlate(o.value), o]));
        rows.forEach((row) => {
          const opt = toReceiptPlateOption(row);
          if (opt) map.set(normalizePlate(opt.value), opt);
        });
        return Array.from(map.values());
      });
    } catch {
      // 本地已加载选项仍可筛选
    }
  }, []);

  useEffect(() => {
    const toFormDate = (raw?: string) => {
      if (!raw) return undefined;
      const m = String(raw).trim().match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? dayjs(m[1]) : undefined;
    };
    if (editing) {
      const rawType = String(editing.vehicleType || '').trim();
      const isKnown = KNOWN_VEHICLE_TYPES.has(rawType);
      form.setFieldsValue({
        code: editing.code,
        negotiation: mapNegotiation(editing.negotiation) || '销户',
        weighDate: toFormDate(editing.weighDate) || dayjs(),
        plateNumber: editing.plateNumber,
        returnDate: toFormDate(editing.returnDate) || dayjs(),
        vehicleType: isKnown ? rawType : '其他',
        vehicleTypeOther: isKnown || !rawType ? undefined : rawType,
        vehicleModel: editing.vehicleModel,
        supplier: editing.supplier,
        salesperson: editing.salesperson,
        returnLocation: editing.returnLocation,
        tonnage: editing.tonnage,
        flatten: editing.flatten || '否',
        operation: editing.operation || '否',
        bLevel: editing.bLevel || '否',
        iron: editing.iron ?? 4,
        aluminum: editing.aluminum ?? 4,
        ternary: normalizeYesNoMark(editing.ternary) || undefined,
        battery: normalizeYesNoMark(editing.battery) || undefined,
        tire: editing.tire ?? 4,
        remark: editing.remark,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        weighDate: dayjs(),
        returnDate: dayjs(),
        negotiation: '销户',
        flatten: '否',
        operation: '否',
        bLevel: '否',
        iron: 4,
        aluminum: 4,
        tire: 4,
      });
    }
  }, [editing, isEdit, form]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const values = await form.validateFields();
      const linkedCode = String(values.code || '').trim();
      const keepCode = editing?.code?.trim() || '';
      if (
        linkedCode &&
        linkedCode !== keepCode &&
        (usedWeighingCodesRef.current.has(linkedCode) ||
          getLocalBizRows<Item>(BIZ_KEY).some(
            (r) => String(r.code || '').trim() === linkedCode,
          ))
      ) {
        message.warning('该编号已做过磅查验，请选择其他编号');
        return;
      }
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const otherText = String(values.vehicleTypeOther || '').trim();
      const vehicleType =
        values.vehicleType === '其他' ? otherText || '其他' : values.vehicleType || '';
      const payload = {
        code: values.code || '',
        negotiation: values.negotiation || '',
        weighDate: values.weighDate ? dayjs(values.weighDate).format('YYYY-MM-DD') : '',
        plateNumber: values.plateNumber || '',
        returnDate: values.returnDate ? dayjs(values.returnDate).format('YYYY-MM-DD') : '',
        vehicleType,
        vehicleModel: values.vehicleModel || '',
        supplier: values.supplier || '',
        salesperson: values.salesperson || '',
        returnLocation: values.returnLocation || '',
        tonnage: Number(values.tonnage || 0),
        flatten: values.flatten || '',
        operation: values.operation || '',
        bLevel: values.bLevel || '',
        iron: Number(values.iron ?? 0),
        aluminum: Number(values.aluminum ?? 0),
        ternary: normalizeYesNoMark(values.ternary),
        battery: normalizeYesNoMark(values.battery),
        tire: Number(values.tire ?? 0),
        remark: values.remark || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      const wasEditing = !!editing;
      let saved: Item;
      if (editing) {
        saved = upsertLocalBizRow<Item>(BIZ_KEY, { ...editing, ...payload });
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as unknown as Item);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(wasEditing ? '修改成功' : '添加成功');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      if (linkedCode) {
        const hit = pendingSyncOptions.find((o) => o.value === linkedCode);
        const syncDataId = hit?.dataId;
        if (syncDataId) {
          try {
            await updateWeighingSyncStatus(syncDataId, '0');
          } catch {
            message.warning('查验已保存，但过磅同步状态未改为已同步，可稍后在过磅同步页手动标记');
          }
        }
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: wasEditing ? '更新' : '创建',
        summary: `${wasEditing ? '更新' : '创建'}过磅查验：${saved.plateNumber || ''} ${saved.code || ''}`.trim(),
        operatorName: operator,
      });
      if (!wasEditing) {
        try {
          const flow = await ensureSettlementFromWeighing(saved);
          if (flow.created) {
            message.info('已自动流转到散户业务结账（未结账）');
          }
        } catch {
          message.warning('过磅已保存，但自动流转散户结账失败');
        }
        try {
          const scrap = await ensureScrappedVehicleFromWeighing(saved);
          if (scrap.created) {
            message.info('已自动流转到报废车入库');
          }
        } catch {
          message.warning('过磅已保存，但自动流转报废车入库失败');
        }
      } else if (editing) {
        try {
          await offerSettlementCascadeFromWeighing({
            before: {
              code: editing.code,
              plateNumber: editing.plateNumber,
            },
            after: payload as unknown as Record<string, unknown>,
          });
        } catch {
          // 级联失败不回滚源头
        }
      }
      h5BackToList(navigate, LIST);
    } catch (err) {
      notifyH5SubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage submitText={isEdit ? '保存' : '提交'} submitting={submitting} onSubmit={() => void handleSubmit()}>
      <Form form={form} layout="vertical" className="weigh-form">
        <Form.Item name="code" label="编号" rules={[{ required: true, message: '请选择编号' }]}>
          <MobileSearchSelect
            title="选择编号"
            placeholder="搜索过磅同步（待同步）编号"
            loading={linkLoading}
            options={codeSelectOptions}
            onChange={handleCodeChange}
            onSearch={handleCodeSearch}
            onOpenChange={(open) => {
              if (open) void loadLinkOptions();
            }}
            notFoundContent={
              linkLoading ? '加载中…' : '暂无待同步编号（已过磅查验的不可再选）'
            }
          />
        </Form.Item>
        <Form.Item name="negotiation" label="销户/议价" rules={[{ required: true, message: '请选择销户/议价' }]}>
          <MobileSearchSelect
            options={[
              { value: '销户', label: '销户' },
              { value: '议价', label: '议价' },
            ]}
          />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期" rules={[{ required: true, message: '请选择过磅日期' }]}>
          <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
        </Form.Item>
        <Form.Item name="plateNumber" label="车牌号" rules={[{ required: true, message: '请选择车牌号' }]}>
          <MobileSearchSelect
            title="选择车牌号"
            placeholder="搜索业务收货车牌"
            loading={linkLoading}
            options={plateSelectOptions}
            onChange={handlePlateChange}
            onSearch={handlePlateSearch}
            onOpenChange={(open) => {
              if (open) void loadLinkOptions();
            }}
            notFoundContent={linkLoading ? '加载中…' : '暂无可选车牌'}
          />
        </Form.Item>
        <Form.Item name="returnDate" label="回车日期" rules={[{ required: true, message: '请选择回车日期' }]}>
          <DatePicker style={{ width: '100%' }} format="YYYY-MM-DD" />
        </Form.Item>

        <Form.Item name="vehicleType" label="车辆类型" rules={[{ required: true, message: '请选择车辆类型' }]}>
          <VehicleTypeField />
        </Form.Item>
        {watchedVehicleType === '其他' && (
          <Form.Item name="vehicleTypeOther" label="其他车辆类型" rules={[{ required: true, message: '请填写此内容' }]}>
            <Input placeholder="请填写此内容" />
          </Form.Item>
        )}

        <Form.Item name="vehicleModel" label="车辆型号" rules={[{ required: true, message: '请选择车辆型号' }]}>
          <DictSelect dict="vehicleModel" placeholder="请选择车辆型号（基础资料）" />
        </Form.Item>
        <Form.Item name="supplier" label="供应商">
          <DictSelect dict="supplier" placeholder="请选择供应商（基础资料）" />
        </Form.Item>
        <Form.Item name="salesperson" label="业务员" rules={[{ required: true, message: '请选择业务员' }]}>
          <DictSelect dict="salesman" placeholder="请选择业务员（基础资料）" />
        </Form.Item>
        <Form.Item name="returnLocation" label="回车地">
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item name="tonnage" label="吨位" rules={[{ required: true, message: '请输入吨位' }]}>
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} placeholder="请填写数值" />
        </Form.Item>
        <Form.Item name="flatten" label="压扁">
          <FlagField />
        </Form.Item>
        <Form.Item name="operation" label="营运">
          <FlagField />
        </Form.Item>
        <Form.Item name="bLevel" label="B级">
          <FlagField />
        </Form.Item>

        <div className="weigh-section-title">车辆情况</div>

        <Form.Item name="iron" label="铁">
          <ScoreSelect />
        </Form.Item>
        <Form.Item name="aluminum" label="铝">
          <ScoreSelect />
        </Form.Item>
        <Form.Item name="ternary" label="三元" rules={[{ required: true, message: '请选择三元' }]}>
          <MarkField />
        </Form.Item>
        <Form.Item name="battery" label="电瓶" rules={[{ required: true, message: '请选择电瓶' }]}>
          <MarkField />
        </Form.Item>
        <Form.Item name="tire" label="轮胎">
          <ScoreSelect />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} placeholder="请输入备注内容" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
