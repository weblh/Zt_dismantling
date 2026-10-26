import { useEffect, useMemo, useState } from 'react';
import { Form, Input, InputNumber, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createProductName, listProductNames, updateProductName } from '@/utils/dictStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const LIST = '/basic/product-name';

export default function H5BasicProductNameFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const record = useMemo(
    () => (isEdit ? listProductNames().find((r) => r.id === id) : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (record) {
      form.setFieldsValue({ productName: record.productName, proportion: record.proportion });
    } else if (!isEdit) {
      form.setFieldsValue({ proportion: 0 });
    }
  }, [record, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (isEdit && record) {
        updateProductName(record.id, {
          productName: values.productName,
          proportion: Number(values.proportion) || 0,
        });
        message.success('修改成功');
      } else {
        createProductName({
          productName: values.productName,
          proportion: Number(values.proportion) || 0,
        });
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
        <Form.Item name="productName" label="产品名称" rules={[{ required: true, message: '请填写品名' }]}>
          <Input placeholder="品名" />
        </Form.Item>
        <Form.Item name="proportion" label="占比">
          <InputNumber min={0} max={1} step={0.0001} style={{ width: '100%' }} />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
