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

const BIZ_KEY = 'weighing-inspection';
const LIST = '/production/weighing-inspection';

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
  remark?: string;
  submitter?: string;
  updateTime: string;
  submitTime: string;
};

export default function H5WeighingInspectionFormPage() {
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
      form.setFieldsValue({
        code: editing.code,
        negotiation: editing.negotiation || '议价',
        weighDate: editing.weighDate ? dayjs(editing.weighDate) : dayjs(),
        plateNumber: editing.plateNumber,
        returnDate: editing.returnDate ? dayjs(editing.returnDate) : dayjs(),
        vehicleType: editing.vehicleType,
        vehicleModel: editing.vehicleModel,
        supplier: editing.supplier,
        salesperson: editing.salesperson,
        returnLocation: editing.returnLocation,
        tonnage: editing.tonnage,
        flatten: editing.flatten || '否',
        remark: editing.remark,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        weighDate: dayjs(),
        returnDate: dayjs(),
        negotiation: '议价',
        flatten: '否',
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
      const payload = {
        code: values.code || '',
        negotiation: values.negotiation || '',
        weighDate: values.weighDate ? dayjs(values.weighDate).format('YYYY-MM-DD') : '',
        plateNumber: values.plateNumber || '',
        returnDate: values.returnDate ? dayjs(values.returnDate).format('YYYY-MM-DD') : '',
        vehicleType: values.vehicleType || '',
        vehicleModel: values.vehicleModel || '',
        supplier: values.supplier || '',
        salesperson: values.salesperson || '',
        returnLocation: values.returnLocation || '',
        tonnage: Number(values.tonnage || 0),
        flatten: values.flatten || '',
        operation: '',
        bLevel: '',
        iron: 0,
        aluminum: 0,
        ternary: '否',
        battery: '否',
        tire: 0,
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
        summary: `${editing ? '更新' : '创建'}过磅查验：${saved.plateNumber || ''} ${saved.code || ''}`.trim(),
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
        <Form.Item name="code" label="编号" rules={[{ required: true, message: '请填写编号' }]}>
          <Input placeholder="编号" />
        </Form.Item>
        <Form.Item name="plateNumber" label="车牌号" rules={[{ required: true, message: '请填写车牌' }]}>
          <Input placeholder="车牌号" />
        </Form.Item>
        <Form.Item name="negotiation" label="销户/议价">
          <Select
            options={[
              { value: '议价', label: '议价' },
              { value: '销户', label: '销户' },
            ]}
          />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="returnDate" label="回车日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="vehicleType" label="车辆类型">
          <Input placeholder="如：货车" />
        </Form.Item>
        <Form.Item name="vehicleModel" label="车辆型号">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="supplier" label="供应商">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="salesperson" label="业务员">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="returnLocation" label="回车地">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="tonnage" label="吨位" rules={[{ required: true, message: '请输入吨位' }]}>
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="flatten" label="压扁">
          <Select
            options={[
              { value: '是', label: '是' },
              { value: '否', label: '否' },
            ]}
          />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} placeholder="选填" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
