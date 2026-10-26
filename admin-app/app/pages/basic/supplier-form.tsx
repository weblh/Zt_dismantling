import { useEffect, useMemo, useState } from 'react';
import { Form, Input, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createSupplier, listSuppliers, updateSupplier } from '@/utils/supplierStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const LIST = '/basic/supplier';

export default function H5BasicSupplierFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const record = useMemo(
    () => (isEdit ? listSuppliers().find((r) => r.id === id) : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (record) {
      form.setFieldsValue({
        supplierName: record.supplierName,
        contactPhone: record.contactPhone,
      });
    }
  }, [record, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const payload = {
        supplierName: values.supplierName,
        contactPhone: values.contactPhone || '',
      };
      if (isEdit && record) {
        updateSupplier(record.id, payload);
        message.success('修改成功');
      } else {
        createSupplier(payload);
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
        <Form.Item name="supplierName" label="供应商名称" rules={[{ required: true, message: '请填写名称' }]}>
          <Input placeholder="供应商名称" />
        </Form.Item>
        <Form.Item name="contactPhone" label="联系电话">
          <Input placeholder="选填" inputMode="tel" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
