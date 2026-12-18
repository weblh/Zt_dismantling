import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import MobileSearchSelect from '@/components/MobileSearchSelect';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import {
  calcSettlementTotalPrice,
  TOTAL_PRICE_FACTOR_KEYS,
} from '@/utils/settlementTotalPrice';
import { normalizeTernaryBatteryMark } from '@/utils/ternaryBatteryMark';
import { parseBizDate, toBizDateString } from '@/utils/bizDate';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const BIZ_KEY = 'settlement';
const LIST = '/business/settlement';

type Item = {
  id: number;
  dataId?: string;
  settlementStatus: string;
  code: string;
  returnDate: string;
  weighDate: string;
  plateNumber: string;
  vehicleType: string;
  vehicleModel?: string;
  supplier: string;
  salesperson: string;
  returnLocation?: string;
  tonnage: number;
  unitPrice: number | null;
  totalPrice: number | null;
  remark?: string;
  submitter?: string;
  submitTime: string;
  updateTime: string;
  [k: string]: unknown;
};

export default function H5SettlementFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (editing) {
      const status =
        editing.settlementStatus === 'settled' || editing.settlementStatus === '已结账'
          ? 'settled'
          : 'unsettled';
      const unitEmpty = editing.unitPrice == null;
      form.setFieldsValue({
        settlementStatus: status,
        code: editing.code,
        returnDate: parseBizDate(editing.returnDate) || dayjs(),
        weighDate: parseBizDate(editing.weighDate) || dayjs(),
        plateNumber: editing.plateNumber,
        vehicleType: editing.vehicleType,
        vehicleModel: editing.vehicleModel,
        supplier: editing.supplier,
        salesperson: editing.salesperson,
        returnLocation: editing.returnLocation,
        tonnage: editing.tonnage,
        iron: editing.iron,
        aluminum: editing.aluminum,
        deductNetWeight: editing.deductNetWeight,
        kgDiff: editing.kgDiff,
        deductBattery: editing.deductBattery,
        goodCondition: editing.goodCondition,
        deductIronRing: editing.deductIronRing,
        deductDiesel: editing.deductDiesel,
        deductSmallParts: editing.deductSmallParts,
        selfDelivery: editing.selfDelivery,
        unitPrice: unitEmpty ? null : editing.unitPrice,
        totalPrice: unitEmpty ? null : calcSettlementTotalPrice(editing),
        remark: editing.remark,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        weighDate: dayjs(),
        returnDate: dayjs(),
        settlementStatus: 'unsettled',
        code: `JZ${Date.now().toString().slice(-6)}`,
        iron: null,
        aluminum: null,
        deductIronRing: null,
        unitPrice: null,
        totalPrice: null,
      });
    }
  }, [editing, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const tonnage = Number(values.tonnage || 0);
      const unitEmpty = values.unitPrice == null || values.unitPrice === '';
      const unitPrice = unitEmpty ? null : Number(values.unitPrice as number);
      const merged = {
        ...(editing || {}),
        ...values,
        tonnage,
        unitPrice,
      };
      const totalPrice =
        unitEmpty || unitPrice == null || !Number.isFinite(unitPrice)
          ? null
          : calcSettlementTotalPrice(merged);
      const payload = {
        settlementStatus: values.settlementStatus || 'unsettled',
        code: values.code || `JZ${Date.now().toString().slice(-6)}`,
        returnDate: toBizDateString(values.returnDate),
        weighDate: toBizDateString(values.weighDate),
        plateNumber: values.plateNumber || '',
        vehicleType: values.vehicleType || '',
        vehicleModel: values.vehicleModel || '',
        supplier: values.supplier || '',
        salesperson: values.salesperson || '',
        returnLocation: values.returnLocation || '',
        tonnage,
        iron: Number(values.iron ?? editing?.iron ?? 0),
        aluminum: Number(values.aluminum ?? editing?.aluminum ?? 0),
        // 三元/电瓶为 √/× 标记，禁止 Number() 写成 0
        ternary: normalizeTernaryBatteryMark(editing?.ternary),
        battery: normalizeTernaryBatteryMark(editing?.battery),
        kgDiff: Number(values.kgDiff ?? editing?.kgDiff ?? 0),
        deductNetWeight: Number(values.deductNetWeight ?? editing?.deductNetWeight ?? 0),
        deductBattery: Number(values.deductBattery ?? editing?.deductBattery ?? 0),
        goodCondition: Number(values.goodCondition ?? editing?.goodCondition ?? 0),
        deductTwoBox: Number(editing?.deductTwoBox || 0),
        deductBreadBox: Number(editing?.deductBreadBox || 0),
        deductIronRing: Number(values.deductIronRing ?? editing?.deductIronRing ?? 0),
        deductDiesel: Number(values.deductDiesel ?? editing?.deductDiesel ?? 0),
        selfDelivery: Number(values.selfDelivery ?? editing?.selfDelivery ?? 0),
        deductSmallParts: Number(values.deductSmallParts ?? editing?.deductSmallParts ?? 0),
        unitPrice,
        totalPrice,
        remark: values.remark || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      let saved: Item;
      if (editing) {
        saved = upsertLocalBizRow<Item>(BIZ_KEY, { ...editing, ...payload });
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as unknown as Item);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功' : '添加成功');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}结账：${saved.plateNumber || ''} ${saved.code || ''}`.trim(),
        operatorName: operator,
      });
      h5BackToList(navigate, LIST);
    } catch {
      //
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage submitText={isEdit ? '保存' : '提交'} submitting={submitting} onSubmit={() => void handleSubmit()}>
      <Form
        form={form}
        layout="vertical"
        onValuesChange={(changed, all) => {
          if (Object.keys(changed).some((k) => TOTAL_PRICE_FACTOR_KEYS.has(k))) {
            const unitEmpty = all.unitPrice == null || all.unitPrice === '';
            form.setFieldsValue({
              totalPrice: unitEmpty
                ? null
                : calcSettlementTotalPrice({ ...(editing || {}), ...all }),
            });
          }
        }}
      >
        <Form.Item name="code" label="编号" rules={[{ required: true, message: '请填写' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="settlementStatus" label="结账状态">
          <MobileSearchSelect
            options={[
              { value: 'unsettled', label: '未结账' },
              { value: 'settled', label: '已结账' },
            ]}
          />
        </Form.Item>
        <Form.Item name="plateNumber" label="车牌号" rules={[{ required: true, message: '请填写' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期">
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="returnDate" label="回车日期">
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="supplier" label="供应商">
          <Input />
        </Form.Item>
        <Form.Item name="salesperson" label="业务员">
          <Input />
        </Form.Item>
        <Form.Item name="vehicleType" label="车辆类型">
          <Input />
        </Form.Item>
        <Form.Item name="vehicleModel" label="车辆型号">
          <Input />
        </Form.Item>
        <Form.Item name="returnLocation" label="回车地">
          <Input />
        </Form.Item>
        <Form.Item name="tonnage" label="吨位">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="iron" label="铁 / 铁圈">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="aluminum" label="铝 / 铝圈">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="deductIronRing" label="扣铁圈">
          <InputNumber style={{ width: '100%' }} min={0} step={1} precision={0} />
        </Form.Item>
        <Form.Item name="unitPrice" label="单价">
          <InputNumber style={{ width: '100%' }} min={0} step={1} precision={0} />
        </Form.Item>
        <Form.Item name="totalPrice" label="总价" extra="自动核算，截断取整">
          <InputNumber style={{ width: '100%' }} min={0} step={1} precision={0} disabled />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
