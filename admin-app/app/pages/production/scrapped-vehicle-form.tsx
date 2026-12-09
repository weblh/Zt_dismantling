import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import DictSelect from '@/components/DictSelect';
import MobileSearchSelect from '@/components/MobileSearchSelect';
import { getStoredUser } from '@/config/apps';
import { loadWeighingSelectableRows } from '@/utils/loadWeighingSelectable';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';
import { notifyH5SubmitError } from '@app/utils/h5SubmitError';

const BIZ_KEY = 'scrapped-vehicle';
const LIST = '/production/scrapped-vehicle';
const yesNo = [
  { value: '是', label: '是' },
  { value: '否', label: '否' },
];
const SCORE_OPTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
  value: n,
  label: String(n),
}));
const MARK_OPTS = [
  { value: '是', label: '√' },
  { value: '否', label: '×' },
];

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  negotiation: string;
  weighDate: string;
  netWeight: number | string;
  supplier: string;
  vehicleType: string;
  vehicleModel: string;
  weighmaster: string;
  flatten: string;
  operation: string;
  bLevel: string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: string;
  battery?: string;
  tire?: number | string;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
  [k: string]: unknown;
};

type WeighInspectionOption = {
  value: string;
  label: string;
  negotiation?: string;
  weighDate?: string;
  tonnage?: number | string;
  supplier?: string;
  vehicleType?: string;
  vehicleModel?: string;
  weighmaster?: string;
  flatten?: string;
  operation?: string;
  bLevel?: string;
  iron?: number | string;
  aluminum?: number | string;
  ternary?: string;
  battery?: string;
  tire?: number | string;
  remark?: string;
};

function toWeighInspectionOption(row: Record<string, unknown>): WeighInspectionOption | null {
  const code = String(row.code || row.entryCode || '').trim();
  if (!code) return null;
  const tonnage = row.tonnage ?? row.netWeight;
  return {
    value: code,
    label: code,
    negotiation: row.negotiation != null ? String(row.negotiation) : undefined,
    weighDate: row.weighDate != null ? String(row.weighDate) : undefined,
    tonnage: tonnage as number | string | undefined,
    supplier: row.supplier != null ? String(row.supplier) : undefined,
    vehicleType: row.vehicleType != null ? String(row.vehicleType) : undefined,
    vehicleModel: row.vehicleModel != null ? String(row.vehicleModel) : undefined,
    weighmaster: row.weighmaster != null ? String(row.weighmaster) : undefined,
    flatten: row.flatten != null ? String(row.flatten) : undefined,
    operation: row.operation != null ? String(row.operation) : undefined,
    bLevel: row.bLevel != null ? String(row.bLevel) : undefined,
    iron: row.iron as number | string | undefined,
    aluminum: row.aluminum as number | string | undefined,
    ternary: row.ternary != null ? String(row.ternary) : undefined,
    battery: row.battery != null ? String(row.battery) : undefined,
    tire: row.tire as number | string | undefined,
    remark: row.remark != null ? String(row.remark) : undefined,
  };
}

function normalizeMark(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (s === '是' || s === '√' || s === '✓' || s === '✔') return '是';
  if (s === '否' || s === '×' || s === '✕' || s === '✖') return '否';
  return s;
}

export default function H5ScrappedVehicleFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [inspectionOptions, setInspectionOptions] = useState<WeighInspectionOption[]>([]);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  const loadInspectionOptions = useCallback(async (keyword?: string) => {
    setOptionsLoading(true);
    try {
      const rows = await loadWeighingSelectableRows({ keyword });
      const map = new Map<string, WeighInspectionOption>();
      rows.forEach((row) => {
        const opt = toWeighInspectionOption(row);
        if (opt) map.set(opt.value, opt);
      });
      setInspectionOptions(Array.from(map.values()));
    } catch {
      message.warning('过磅查验编号加载失败，可稍后重试');
    } finally {
      setOptionsLoading(false);
    }
  }, []);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleEntrySearch = useCallback(
    (kw: string) => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchTimerRef.current = setTimeout(() => {
        void loadInspectionOptions(kw.trim() || undefined);
      }, 320);
    },
    [loadInspectionOptions],
  );

  useEffect(() => {
    void loadInspectionOptions();
  }, [loadInspectionOptions]);

  const entryCodeSelectOptions = useMemo(() => {
    const list = [...inspectionOptions];
    const current = editing?.entryCode?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({
        value: current,
        label: current,
        negotiation: editing?.negotiation,
        weighDate: editing?.weighDate,
        tonnage: editing?.netWeight,
        supplier: editing?.supplier,
        vehicleType: editing?.vehicleType,
        vehicleModel: editing?.vehicleModel,
        weighmaster: editing?.weighmaster,
        flatten: editing?.flatten,
        operation: editing?.operation,
        bLevel: editing?.bLevel,
        iron: editing?.iron,
        aluminum: editing?.aluminum,
        ternary: editing?.ternary,
        battery: editing?.battery,
        tire: editing?.tire,
        remark: editing?.remark,
      });
    }
    return list;
  }, [inspectionOptions, editing]);

  const handleEntryCodeChange = (code: string | number | undefined) => {
    if (!code) return;
    const hit = entryCodeSelectOptions.find((o) => o.value === String(code));
    if (!hit) return;
    const weighDate = hit.weighDate ? dayjs(String(hit.weighDate)) : undefined;
    const patch: Record<string, unknown> = {
      entryCode: String(code),
      negotiation: hit.negotiation ?? undefined,
      weighDate: weighDate?.isValid() ? weighDate : undefined,
      netWeight: hit.tonnage != null && hit.tonnage !== '' ? Number(hit.tonnage) : undefined,
      supplier: hit.supplier ?? undefined,
      vehicleType: hit.vehicleType ?? undefined,
      vehicleModel: hit.vehicleModel ?? undefined,
      flatten: hit.flatten || form.getFieldValue('flatten') || '否',
      operation: hit.operation || form.getFieldValue('operation') || '否',
      bLevel: hit.bLevel || form.getFieldValue('bLevel') || '否',
      iron: hit.iron ?? undefined,
      aluminum: hit.aluminum ?? undefined,
      ternary: normalizeMark(hit.ternary) || undefined,
      battery: normalizeMark(hit.battery) || undefined,
      tire: hit.tire ?? undefined,
      remark: hit.remark ?? undefined,
    };
    if (hit.weighmaster) patch.weighmaster = hit.weighmaster;
    form.setFieldsValue(patch);
  };

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        ...editing,
        weighDate: editing.weighDate ? dayjs(editing.weighDate) : dayjs(),
        negotiation: editing.negotiation || '议价',
        flatten: editing.flatten || '否',
        operation: editing.operation || '否',
        bLevel: editing.bLevel || '否',
        ternary: normalizeMark(editing.ternary) || undefined,
        battery: normalizeMark(editing.battery) || undefined,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        weighDate: dayjs(),
        negotiation: '议价',
        flatten: '否',
        operation: '否',
        bLevel: '否',
      });
    }
  }, [editing, isEdit, form]);

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const values = await form.validateFields();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: values.entryCode || editing?.entryCode || `RK${Date.now()}`,
        negotiation: values.negotiation || '',
        weighDate: values.weighDate ? dayjs(values.weighDate).format('YYYY-MM-DD') : '',
        netWeight: values.netWeight ?? '',
        supplier: values.supplier || '',
        vehicleType: values.vehicleType || '',
        vehicleModel: values.vehicleModel || '',
        weighmaster: values.weighmaster || '',
        flatten: values.flatten || '',
        operation: values.operation || '',
        bLevel: values.bLevel || '',
        iron: values.iron ?? '',
        aluminum: values.aluminum ?? '',
        ternary: normalizeMark(values.ternary),
        battery: normalizeMark(values.battery),
        tire: values.tire ?? '',
        remark: values.remark || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      let saved: Item;
      if (editing) {
        saved = upsertLocalBizRow<Item>(BIZ_KEY, { ...editing, ...payload });
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as Item);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功' : '添加成功');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}报废车辆：${saved.entryCode}`,
        operatorName: operator,
      });
      h5BackToList(navigate, LIST);
    } catch (err) {
      notifyH5SubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage submitText={isEdit ? '保存' : '提交'} submitting={submitting} onSubmit={() => void handleSubmit()}>
      <Form form={form} layout="vertical">
        <Form.Item
          name="entryCode"
          label="入场编号"
          rules={[{ required: true, message: '请选择入场编号' }]}
          extra="从过磅查验选择后自动带入字段"
        >
          <MobileSearchSelect
            title="选择入场编号"
            placeholder="搜索过磅查验编号"
            loading={optionsLoading}
            options={entryCodeSelectOptions}
            onChange={handleEntryCodeChange}
            onSearch={handleEntrySearch}
            onOpenChange={(open) => {
              if (open) void loadInspectionOptions();
            }}
            notFoundContent={optionsLoading ? '加载中…' : '暂无过磅查验编号，可输入编号搜索'}
          />
        </Form.Item>
        <Form.Item name="negotiation" label="销户/议价">
          <MobileSearchSelect
            options={[
              { value: '议价', label: '议价' },
              { value: '销户', label: '销户' },
            ]}
          />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="netWeight" label="净重" rules={[{ required: true, message: '请输入净重' }]}>
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} precision={2} placeholder="选择编号后带入" />
        </Form.Item>
        <Form.Item name="supplier" label="供应商" rules={[{ required: true, message: '请选择供应商' }]}>
          <DictSelect dict="supplier" placeholder="选择编号后带入 / 基础资料" />
        </Form.Item>
        <Form.Item name="vehicleType" label="车辆类型" rules={[{ required: true, message: '请填写车辆类型' }]}>
          <Input placeholder="选择编号后带入" />
        </Form.Item>
        <Form.Item name="vehicleModel" label="车辆型号">
          <DictSelect dict="vehicleModel" placeholder="选择编号后带入 / 基础资料" />
        </Form.Item>
        <Form.Item name="weighmaster" label="司磅员" rules={[{ required: true, message: '请选择司磅员' }]}>
          <DictSelect dict="staff" placeholder="请选择司磅员（生产人员）" />
        </Form.Item>
        <Form.Item name="flatten" label="压扁">
          <MobileSearchSelect options={yesNo} />
        </Form.Item>
        <Form.Item name="operation" label="营运">
          <MobileSearchSelect options={yesNo} />
        </Form.Item>
        <Form.Item name="bLevel" label="B级">
          <MobileSearchSelect options={yesNo} />
        </Form.Item>
        <Form.Item name="iron" label="铁">
          <MobileSearchSelect options={SCORE_OPTS} placeholder="请选择" />
        </Form.Item>
        <Form.Item name="aluminum" label="铝">
          <MobileSearchSelect options={SCORE_OPTS} placeholder="请选择" />
        </Form.Item>
        <Form.Item name="ternary" label="三元">
          <MobileSearchSelect options={MARK_OPTS} placeholder="请选择" />
        </Form.Item>
        <Form.Item name="battery" label="电瓶">
          <MobileSearchSelect options={MARK_OPTS} placeholder="请选择" />
        </Form.Item>
        <Form.Item name="tire" label="轮胎">
          <MobileSearchSelect options={SCORE_OPTS} placeholder="请选择" />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} placeholder="请输入" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
