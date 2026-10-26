import { useEffect, useMemo, useState } from 'react';
import { Form, Input, Select, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createStaff, listStaff, updateStaff } from '@/utils/dictStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const LIST = '/basic/staff';
const ROLE_OPTS = [
  { value: '司磅员', label: '司磅员' },
  { value: '拆解员', label: '拆解员' },
  { value: '查验员', label: '查验员' },
  { value: '生产人员', label: '生产人员' },
];

export default function H5BasicStaffFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const record = useMemo(() => (isEdit ? listStaff().find((r) => r.id === id) : null), [isEdit, id]);

  useEffect(() => {
    if (record) {
      form.setFieldsValue({ staffName: record.staffName, roleType: record.roleType || '生产人员' });
    } else if (!isEdit) {
      form.setFieldsValue({ roleType: '生产人员' });
    }
  }, [record, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (isEdit && record) {
        updateStaff(record.id, { staffName: values.staffName, roleType: values.roleType });
        message.success('修改成功');
      } else {
        createStaff({ staffName: values.staffName, roleType: values.roleType });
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
        <Form.Item name="staffName" label="姓名" rules={[{ required: true, message: '请填写姓名' }]}>
          <Input placeholder="姓名" />
        </Form.Item>
        <Form.Item name="roleType" label="岗位">
          <Select options={ROLE_OPTS} />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
