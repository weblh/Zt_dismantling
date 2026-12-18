import { useEffect, useState } from 'react';
import { Form, Input, message } from 'antd';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';
import { createBasicDictItem, updateBasicDictItem } from '@/utils/basicDictOps';
import {
  createPayee,
  listPayees,
  payeeSelectValue,
  updatePayee,
  type PayeeRecord,
} from '@/utils/payeeStore';

const LIST = '/basic/payee-info';

type LocState = {
  record?: PayeeRecord;
};

export default function H5PayeeInfoFormPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const fromState = (location.state as LocState | null)?.record;
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const row =
      fromState ||
      (isEdit ? listPayees().find((r) => r.id === id) : null) ||
      null;
    if (row) {
      form.setFieldsValue({
        payeeUnit: row.payeeUnit,
        payeeAccount: row.payeeAccount,
        openingBank: row.openingBank,
        bankCode: row.bankCode,
      });
    }
  }, [form, fromState, id, isEdit]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const payeeUnit = String(values.payeeUnit || '').trim();
      const payeeAccount = String(values.payeeAccount || '').trim();
      const openingBank = String(values.openingBank || '').trim();
      const bankCode = String(values.bankCode || '').trim();
      setSubmitting(true);

      const itemValue = payeeSelectValue({ payeeUnit, payeeAccount });
      const extra = { payeeAccount, openingBank, bankCode, 收款账号: payeeAccount, 开户行: openingBank, 银行行号: bankCode };

      if (isEdit) {
        try {
          await updateBasicDictItem('payee-info', id, payeeUnit, { itemValue, extra });
        } catch {
          updatePayee(id, { payeeUnit, payeeAccount, openingBank, bankCode });
          message.warning('已保存到本机，同步服务器失败，请检查网络');
          h5BackToList(navigate, LIST);
          return;
        }
        message.success('修改成功');
      } else {
        try {
          await createBasicDictItem('payee-info', payeeUnit, { itemValue, extra });
        } catch {
          createPayee({ payeeUnit, payeeAccount, openingBank, bankCode });
          message.warning('已保存到本机，同步服务器失败，请检查网络');
          h5BackToList(navigate, LIST);
          return;
        }
        message.success('添加成功');
      }
      h5BackToList(navigate, LIST);
    } catch {
      // validate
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
      <Form form={form} layout="vertical">
        <Form.Item name="payeeUnit" label="收款单位" rules={[{ required: true, message: '请填写收款单位' }]}>
          <Input placeholder="姓名或单位名称" />
        </Form.Item>
        <Form.Item name="payeeAccount" label="收款账号" rules={[{ required: true, message: '请填写收款账号' }]}>
          <Input placeholder="银行卡号" />
        </Form.Item>
        <Form.Item name="openingBank" label="开户行" rules={[{ required: true, message: '请填写开户行' }]}>
          <Input placeholder="开户银行" />
        </Form.Item>
        <Form.Item name="bankCode" label="银行行号">
          <Input placeholder="选填" />
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
