import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, message } from 'antd';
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

const BIZ_KEY = 'recycle-certificate-daily';
const LIST = '/agriculture/recycle-certificate-daily';

type Item = {
  id: number;
  dataId?: string;
  date: string;
  received: number;
  issued: number;
  voided: number;
  other: number;
  unissued: number;
  remark: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

export default function H5RecycleCertificateDailyFormPage() {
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
        date: editing.date ? dayjs(editing.date) : dayjs(),
        received: editing.received,
        issued: editing.issued,
        voided: editing.voided,
        other: editing.other,
        unissued: editing.unissued,
        remark: editing.remark,
      });
    } else if (!isEdit) {
      form.setFieldsValue({
        date: dayjs(),
        received: 0,
        issued: 0,
        voided: 0,
        other: 0,
        unissued: 0,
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
        date: values.date ? dayjs(values.date).format('YYYY-MM-DD') : '',
        received: Number(values.received) || 0,
        issued: Number(values.issued) || 0,
        voided: Number(values.voided) || 0,
        other: Number(values.other) || 0,
        unissued: Number(values.unissued) || 0,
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
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as Item);
        message.success('添加成功');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}回收证明日报：${saved.date}`,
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
        <Form.Item name="date" label="日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="received" label="领取">
          <InputNumber style={{ width: '100%' }} min={0} />
        </Form.Item>
        <Form.Item name="issued" label="开具">
          <InputNumber style={{ width: '100%' }} min={0} />
        </Form.Item>
        <Form.Item name="voided" label="作废">
          <InputNumber style={{ width: '100%' }} min={0} />
        </Form.Item>
        <Form.Item name="other" label="其他">
          <InputNumber style={{ width: '100%' }} min={0} />
        </Form.Item>
        <Form.Item name="unissued" label="未开具">
          <InputNumber style={{ width: '100%' }} min={0} />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
