import { useEffect, useMemo, useState } from 'react';
import { Form, Input, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createSalesman, listSalesmen, updateSalesman } from '@/utils/dictStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const LIST = '/basic/salesman';

export default function H5BasicSalesmanFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const record = useMemo(
    () => (isEdit ? listSalesmen().find((r) => r.id === id) : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (record) form.setFieldsValue({ salesman: record.salesman });
  }, [record, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (isEdit && record) {
        updateSalesman(record.id, values.salesman);
        message.success('修改成功');
      } else {
        createSalesman(values.salesman);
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
        <Form.Item name="salesman" label="业务员" rules={[{ required: true, message: '请填写姓名' }]}>
          <Input placeholder="姓名" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
