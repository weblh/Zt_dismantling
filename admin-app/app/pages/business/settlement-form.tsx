import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, Select, message } from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getStoredUser } from '@/config/apps';
import {
  addLocalBizRow,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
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
  unitPrice: number;
  totalPrice: number;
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
      form.setFieldsValue({
        settlementStatus: status,
        code: editing.code,
        returnDate: editing.returnDate ? dayjs(editing.returnDate) : dayjs(),
        weighDate: editing.weighDate ? dayjs(editing.weighDate) : dayjs(),
        plateNumber: editing.plateNumber,
        vehicleType: editing.vehicleType,
        vehicleModel: editing.vehicleModel,
        supplier: editing.supplier,
        salesperson: editing.salesperson,
        returnLocation: editing.returnLocation,
        tonnage: editing.tonnage,
        unitPrice: editing.unitPrice,
        totalPrice: editing.totalPrice,
        remark: editing.remark,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        weighDate: dayjs(),
        returnDate: dayjs(),
        settlementStatus: 'unsettled',
        code: `JZ${Date.now().toString().slice(-6)}`,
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
      const unitPrice = Number(values.unitPrice || 0);
      const totalPrice =
        values.totalPrice != null && values.totalPrice !== ''
          ? Number(values.totalPrice)
          : Math.round(tonnage * unitPrice * 100) / 100;
      const payload = {
        settlementStatus: values.settlementStatus || 'unsettled',
        code: values.code || `JZ${Date.now().toString().slice(-6)}`,
        returnDate: values.returnDate ? dayjs(values.returnDate).format('YYYY-MM-DD') : '',
        weighDate: values.weighDate ? dayjs(values.weighDate).format('YYYY-MM-DD') : '',
        plateNumber: values.plateNumber || '',
        vehicleType: values.vehicleType || '',
        vehicleModel: values.vehicleModel || '',
        supplier: values.supplier || '',
        salesperson: values.salesperson || '',
        returnLocation: values.returnLocation || '',
        tonnage,
        iron: 0,
        aluminum: 0,
        ternary: 0,
        battery: 0,
        kgDiff: 0,
        deductNetWeight: 0,
        deductBattery: 0,
        goodCondition: 0,
        deductTwoBox: 0,
        deductBreadBox: 0,
        deductIronRing: 0,
        deductDiesel: 0,
        selfDelivery: 0,
        deductSmallParts: 0,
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
        message.success('修改成功');
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as unknown as Item);
        message.success('添加成功');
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
      <Form form={form} layout="vertical">
        <Form.Item name="code" label="编号" rules={[{ required: true, message: '请填写' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="settlementStatus" label="结账状态">
          <Select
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
        <Form.Item name="unitPrice" label="单价">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="totalPrice" label="总价">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
