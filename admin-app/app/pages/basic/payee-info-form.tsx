import { useEffect, useMemo, useState } from 'react';
import { Form, Input, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createPayee, listPayees, updatePayee } from '@/utils/payeeStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const LIST = '/basic/payee-info';

export default function H5BasicPayeeInfoFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const record = useMemo(() => (isEdit ? listPayees().find((r) => r.id === id) : null), [isEdit, id]);

  useEffect(() => {
    if (record) {
      form.setFieldsValue({
        payeeUnit: record.payeeUnit,
        payeeAccount: record.payeeAccount,
        openingBank: record.openingBank,
        bankCode: record.bankCode,
      });
    }
  }, [record, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const payload = {
        payeeUnit: values.payeeUnit,
        payeeAccount: values.payeeAccount || '',
        openingBank: values.openingBank || '',
        bankCode: values.bankCode || '',
      };
      if (isEdit && record) {
        updatePayee(record.id, payload);
        message.success('修改成功');
      } else {
        createPayee(payload);
        message.success('添加成功');
      }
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
        <Form.Item name="payeeUnit" label="收款单位" rules={[{ required: true, message: '请填写收款单位' }]}>
          <Input placeholder="收款单位" />
        </Form.Item>
        <Form.Item name="payeeAccount" label="账号">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="openingBank" label="开户行">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="bankCode" label="联行号">
          <Input placeholder="选填" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
