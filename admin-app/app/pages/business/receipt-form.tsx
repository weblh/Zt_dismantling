import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, Radio, message } from 'antd';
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

type ReceiptItem = {
  id: number;
  dataId?: string;
  supplierName: string;
  returnLocation: string;
  contactPhone: string;
  datetime: string;
  bigTruck: string;
  plateNo: string;
  isNegotiated: boolean | string;
  ownerIdInfo: string | boolean;
  drivingLicense: boolean | string;
  registrationCert: boolean | string;
  remark: string;
  isChecked: boolean | string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function markOk(val: unknown) {
  return val === true || val === '是' || val === '√' || val === '✓' || val === 'pass';
}

function markFail(val: unknown) {
  return val === false || val === '否' || val === '×' || val === 'fail';
}

function recordKey(record: Pick<ReceiptItem, 'id' | 'dataId'>) {
  return record.dataId ? String(record.dataId) : String(record.id);
}

export default function H5ReceiptFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const idParam = searchParams.get('id');
  const editingId = idParam ? Number(idParam) : NaN;
  const isEdit = Number.isFinite(editingId) && editingId > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState<ReceiptItem | null>(null);

  const existing = useMemo(() => {
    if (!isEdit) return null;
    return getLocalBizRows<ReceiptItem>('receipt').find((r) => r.id === editingId) || null;
  }, [isEdit, editingId]);

  useEffect(() => {
    if (isEdit && existing) {
      setEditing(existing);
      form.setFieldsValue({
        supplierName: existing.supplierName,
        returnLocation: existing.returnLocation,
        contactPhone: existing.contactPhone,
        datetime: existing.datetime ? dayjs(existing.datetime) : dayjs(),
        bigTruck: existing.bigTruck || '大板车',
        plateNo: existing.plateNo,
        negotiateType: markOk(existing.isNegotiated)
          ? 'pass'
          : markFail(existing.isNegotiated)
            ? 'fail'
            : 'other',
        ownerIdType: markOk(existing.ownerIdInfo)
          ? 'pass'
          : markFail(existing.ownerIdInfo)
            ? 'fail'
            : 'other',
        drivingLicenseType: markOk(existing.drivingLicense)
          ? 'pass'
          : markFail(existing.drivingLicense)
            ? 'fail'
            : 'other',
        registrationCertType: markOk(existing.registrationCert)
          ? 'pass'
          : markFail(existing.registrationCert)
            ? 'fail'
            : 'other',
        remark: existing.remark,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        datetime: dayjs(),
        negotiateType: 'pass',
        ownerIdType: 'pass',
        drivingLicenseType: 'pass',
        registrationCertType: 'pass',
      });
    } else if (isEdit && !existing) {
      message.warning('未找到本地记录，请从列表重新进入编辑');
    }
  }, [isEdit, existing, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const datetime = values.datetime
        ? dayjs(values.datetime).format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD');
      const payload = {
        supplierName: values.supplierName || '',
        returnLocation: values.returnLocation || '',
        contactPhone: values.contactPhone || '',
        datetime,
        bigTruck: values.bigTruck || '大板车',
        plateNo: values.plateNo || '',
        isNegotiated: values.negotiateType === 'pass',
        ownerIdInfo:
          values.ownerIdType === 'pass' ? '是' : values.ownerIdType === 'fail' ? '否' : '其他',
        drivingLicense: values.drivingLicenseType === 'pass',
        registrationCert: values.registrationCertType === 'pass',
        remark: values.remark || '',
        updateTime: now,
      };

      if (editing) {
        const saved = upsertLocalBizRow<ReceiptItem>('receipt', { ...editing, ...payload });
        message.success('修改成功');
        void appendBizDataLog('receipt', recordKey(saved), {
          action: '更新',
          summary: `更新收车单：${saved.supplierName || ''} ${saved.plateNo || ''}`.trim(),
          operatorName: operator,
        });
      } else {
        const saved = addLocalBizRow<ReceiptItem>('receipt', {
          ...payload,
          isChecked: false,
          submitter: operator,
          submitTime: now,
        } as ReceiptItem);
        message.success('添加成功');
        void appendBizDataLog('receipt', recordKey(saved), {
          action: '创建',
          summary: `创建收车单：${saved.supplierName || ''} ${saved.plateNo || ''}`.trim(),
          operatorName: operator,
        });
      }
      h5BackToList(navigate, '/business/receipt');
    } catch {
      // validation
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage
      submitText={isEdit ? '保存' : '提交'}
      submitting={submitting}
      onSubmit={() => void handleSubmit()}
    >
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="supplierName" label="供应商名称" rules={[{ required: true, message: '请填写供应商' }]}>
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item name="plateNo" label="车牌号">
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item name="returnLocation" label="回车地">
          <Input placeholder="请输入" />
        </Form.Item>
        <Form.Item name="contactPhone" label="联系电话">
          <Input placeholder="请输入" inputMode="tel" />
        </Form.Item>
        <Form.Item name="datetime" label="日期时间" rules={[{ required: true, message: '请选择日期' }]}>
          <DatePicker />
        </Form.Item>
        <Form.Item name="bigTruck" label="大板车">
          <Input placeholder="大板车" />
        </Form.Item>
        <Form.Item name="negotiateType" label="销户/议价">
          <Radio.Group optionType="button" buttonStyle="solid">
            <Radio.Button value="pass">通过</Radio.Button>
            <Radio.Button value="fail">不通过</Radio.Button>
            <Radio.Button value="other">其他</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="ownerIdType" label="车主身份信息">
          <Radio.Group optionType="button" buttonStyle="solid">
            <Radio.Button value="pass">通过</Radio.Button>
            <Radio.Button value="fail">不通过</Radio.Button>
            <Radio.Button value="other">其他</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="drivingLicenseType" label="行车本">
          <Radio.Group optionType="button" buttonStyle="solid">
            <Radio.Button value="pass">通过</Radio.Button>
            <Radio.Button value="fail">不通过</Radio.Button>
            <Radio.Button value="other">其他</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="registrationCertType" label="登记证书">
          <Radio.Group optionType="button" buttonStyle="solid">
            <Radio.Button value="pass">通过</Radio.Button>
            <Radio.Button value="fail">不通过</Radio.Button>
            <Radio.Button value="other">其他</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="remark" label="需说明事项">
          <Input.TextArea rows={3} placeholder="选填" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
