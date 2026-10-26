import { useEffect, useMemo, useState } from 'react';
import {
  DatePicker,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  addLocalBizRow,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const BIZ_KEY = 'recycle-certificate-ledger';
const LIST = '/agriculture/recycle-certificate-ledger';
const { TextArea } = Input;

const vehicleTypeOptions = [
  '2厢', '3厢', '面包', '大面包', '旅行车', '小商务', '商务', '越野', '小越野',
  '单排', '双排', '皮卡', '轻卡', '客车', '中型客车', '重型货车', '摩托',
  '三轮摩托', '五轮农用车', '箱货', '二轮蹦蹦', '油罐车', '自行车', '奥拓', '其他',
];

const yesNoOptions = [
  { label: '是', value: '是' },
  { label: '否', value: '否' },
];

const openStatusOptions = [
  { label: '已开', value: '已开' },
  { label: '未开', value: '未开' },
];

const handoverOptions = [
  { label: '已移交', value: '已移交' },
  { label: '未移交', value: '未移交' },
];

const ternaryBatteryOptions = [
  { label: '√', value: '√' },
  { label: '×', value: '×' },
];

type Item = {
  id: number;
  dataId?: string;
  no: string;
  closeOrNegotiate: string;
  weighDate: string;
  plateNo: string;
  returnDate: string;
  vehicleType: string;
  vehicleModel: string;
  supplier: string;
  salesperson: string;
  returnPlace: string;
  tonnage: number | string;
  flatten: string;
  operation: string;
  bLevel: string;
  iron: string;
  aluminum: string;
  ternary: string;
  battery: string;
  remark: string;
  cancelForm: string;
  cancelFormRemark: string;
  handover: string;
  handoverRemark: string;
  recycleCert: string;
  recycleCertNo: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

export default function H5RecycleCertificateLedgerFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const fromState = (location.state as { record?: Item } | null)?.record;
  const editing = useMemo(() => {
    if (fromState && (!isEdit || Number(fromState.id) === id)) return fromState;
    if (!isEdit) return null;
    return getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null;
  }, [fromState, isEdit, id]);

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        ...editing,
        weighDate: editing.weighDate ? dayjs(editing.weighDate) : undefined,
        returnDate: editing.returnDate ? dayjs(editing.returnDate) : undefined,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        flatten: '是',
        operation: '是',
        bLevel: '是',
        ternary: '√',
        battery: '√',
        cancelForm: '已开',
        handover: '已移交',
        recycleCert: '已开',
      });
    }
  }, [editing, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const now = formatBizDateTime();
      const payload = {
        ...values,
        weighDate: values.weighDate?.format?.('YYYY-MM-DD') || values.weighDate || '',
        returnDate: values.returnDate?.format?.('YYYY-MM-DD') || values.returnDate || '',
        updateTime: now,
        submitter: editing?.submitter || '系统',
        submitTime: editing?.submitTime || now,
      };
      if (editing) {
        upsertLocalBizRow<Item>(BIZ_KEY, { ...editing, ...payload });
        message.success('修改成功（仅本地预览，请以简道云同步数据为准）');
      } else {
        addLocalBizRow<Item>(BIZ_KEY, payload as Item);
        message.success('提交成功（仅本地预览，请以简道云同步数据为准）');
      }
      h5BackToList(navigate, LIST);
    } catch {
      /* validate */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage
      submitText={isEdit ? '保存' : '提交'}
      submitting={submitting}
      onSubmit={() => void handleSubmit()}
      onCancel={() => h5BackToList(navigate, LIST)}
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item label="编号" name="no" rules={[{ required: true, message: '请选择编号' }]}>
          <Select placeholder="请选择" />
        </Form.Item>
        <Form.Item
          label="销户/议价"
          name="closeOrNegotiate"
          rules={[{ required: true, message: '请输入销户/议价' }]}
        >
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item
          label="过磅日期"
          name="weighDate"
          rules={[{ required: true, message: '请选择过磅日期' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          label="车牌号"
          name="plateNo"
          rules={[{ required: true, message: '请选择车牌号' }]}
        >
          <Select placeholder="请选择" />
        </Form.Item>
        <Form.Item
          label="回车日期"
          name="returnDate"
          rules={[{ required: true, message: '请选择回车日期' }]}
        >
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          label="车辆类型"
          name="vehicleType"
          rules={[{ required: true, message: '请选择车辆类型' }]}
        >
          <Radio.Group>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {vehicleTypeOptions.map((opt) => (
                <Radio key={opt} value={opt} style={{ marginRight: 0 }}>
                  {opt}
                </Radio>
              ))}
            </div>
          </Radio.Group>
        </Form.Item>
        <Form.Item
          label="车辆型号"
          name="vehicleModel"
          rules={[{ required: true, message: '请选择车辆型号' }]}
        >
          <Select placeholder="请选择" />
        </Form.Item>
        <Form.Item label="供应商" name="supplier">
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item label="业务员" name="salesperson">
          <Select placeholder="请选择" />
        </Form.Item>
        <Form.Item label="回车地" name="returnPlace">
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item label="吨位" name="tonnage" rules={[{ required: true, message: '请填写吨位' }]}>
          <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
        </Form.Item>
        <Form.Item label="压扁" name="flatten">
          <Radio.Group options={yesNoOptions} />
        </Form.Item>
        <Form.Item label="营运" name="operation">
          <Radio.Group options={yesNoOptions} />
        </Form.Item>
        <Form.Item label="B级" name="bLevel">
          <Radio.Group options={yesNoOptions} />
        </Form.Item>
        <Form.Item label="铁" name="iron">
          <Select>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <Select.Option key={n} value={String(n)}>
                {n}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item label="铝" name="aluminum">
          <Select>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <Select.Option key={n} value={String(n)}>
                {n}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item label="三元" name="ternary" rules={[{ required: true }]}>
          <Radio.Group options={ternaryBatteryOptions} />
        </Form.Item>
        <Form.Item label="电瓶" name="battery" rules={[{ required: true }]}>
          <Radio.Group options={ternaryBatteryOptions} />
        </Form.Item>
        <Form.Item label="备注" name="remark">
          <TextArea rows={3} placeholder="请输入" />
        </Form.Item>
        <Form.Item label="注销单" name="cancelForm">
          <Radio.Group options={openStatusOptions} />
        </Form.Item>
        <Form.Item label="注销单备注" name="cancelFormRemark">
          <TextArea rows={2} placeholder="请输入" />
        </Form.Item>
        <Form.Item label="移交手续" name="handover">
          <Radio.Group options={handoverOptions} />
        </Form.Item>
        <Form.Item label="移交手续备注" name="handoverRemark">
          <TextArea rows={2} placeholder="请输入" />
        </Form.Item>
        <Form.Item label="回收证明" name="recycleCert">
          <Radio.Group options={openStatusOptions} />
        </Form.Item>
        <Form.Item label="回收证明编号" name="recycleCertNo">
          <TextArea rows={2} placeholder="请输入" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
