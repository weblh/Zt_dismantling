import { useEffect, useMemo, useState } from 'react';
import { Form, Input, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createVehicleModel, listVehicleModels, updateVehicleModel } from '@/utils/dictStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const LIST = '/basic/vehicle-model';

export default function H5BasicVehicleModelFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const record = useMemo(
    () => (isEdit ? listVehicleModels().find((r) => r.id === id) : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (record) form.setFieldsValue({ vehicleModel: record.vehicleModel });
  }, [record, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (isEdit && record) {
        updateVehicleModel(record.id, values.vehicleModel);
        message.success('修改成功');
      } else {
        createVehicleModel(values.vehicleModel);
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
        <Form.Item name="vehicleModel" label="车辆型号" rules={[{ required: true, message: '请填写型号' }]}>
          <Input placeholder="型号名称" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
