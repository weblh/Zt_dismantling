import { useEffect, useMemo, useState } from 'react';
import { DatePicker, Form, Input, InputNumber, Upload, message } from 'antd';
import type { UploadFile } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getStoredUser } from '@/config/apps';
import { filesToDataUrls } from '@/utils/fileDataUrl';
import {
  addLocalBizRow,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';

const BIZ_KEY = 'comprehensive-disassembly';
const LIST = '/production/comprehensive-disassembly';

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  weighDate: string;
  netWeight: number | string;
  weighmaster: string;
  disassemblyDate: string;
  disassembler: string;
  vehicleModel: string;
  photos?: string[];
  photoCount?: number;
  price: number | string;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function isDataOrHttp(url: string) {
  return /^(data:|https?:|blob:)/i.test(url);
}

export default function H5ComprehensiveDisassemblyFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        entryCode: editing.entryCode,
        weighDate: editing.weighDate ? dayjs(editing.weighDate) : undefined,
        disassemblyDate: editing.disassemblyDate ? dayjs(editing.disassemblyDate) : dayjs(),
        netWeight: editing.netWeight,
        weighmaster: editing.weighmaster,
        vehicleModel: editing.vehicleModel,
        disassembler: editing.disassembler,
        price: editing.price,
      });
      setFileList(
        (editing.photos || []).map((url, i) => ({
          uid: `${editing.id}-${i}`,
          name: `图片${i + 1}`,
          status: 'done' as const,
          url: isDataOrHttp(url) ? url : undefined,
          thumbUrl: isDataOrHttp(url) ? url : undefined,
        })),
      );
    } else if (!isEdit) {
      form.setFieldsValue({ disassemblyDate: dayjs(), weighDate: dayjs() });
    }
  }, [editing, isEdit, form]);

  const collectImages = async () => {
    const existing = fileList.map((f) => f.url || f.thumbUrl || '').filter((u) => isDataOrHttp(u));
    const fresh = fileList
      .map((f) => f.originFileObj as File | undefined)
      .filter((f): f is File => !!f);
    if (!fresh.length) return existing;
    const urls = await filesToDataUrls(fresh, 9);
    return [...existing.filter((u) => !urls.includes(u)), ...urls].slice(0, 9);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const photos = await collectImages();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: values.entryCode || editing?.entryCode || `ZH${Date.now()}`,
        weighDate: values.weighDate ? dayjs(values.weighDate).format('YYYY-MM-DD') : '',
        disassemblyDate: values.disassemblyDate
          ? dayjs(values.disassemblyDate).format('YYYY-MM-DD')
          : '',
        netWeight: values.netWeight ?? '',
        weighmaster: values.weighmaster || '',
        vehicleModel: values.vehicleModel || '',
        disassembler: values.disassembler || '',
        price: values.price ?? '',
        photos,
        photoCount: photos.length,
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
        summary: `${editing ? '更新' : '创建'}综合拆解：${saved.entryCode}`,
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
        <Form.Item name="entryCode" label="入场编号" rules={[{ required: true, message: '请填写' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="disassemblyDate" label="综合拆解日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期">
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="netWeight" label="净重">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item name="weighmaster" label="司磅员">
          <Input />
        </Form.Item>
        <Form.Item name="vehicleModel" label="车辆型号">
          <Input />
        </Form.Item>
        <Form.Item name="disassembler" label="拆解人员">
          <Input />
        </Form.Item>
        <Form.Item name="price" label="价格">
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} />
        </Form.Item>
        <Form.Item label="照片">
          <Upload
            listType="picture-card"
            fileList={fileList}
            accept="image/*"
            beforeUpload={() => false}
            onChange={({ fileList: next }) => setFileList(next.slice(0, 9))}
            multiple
          >
            {fileList.length >= 9 ? null : (
              <div>
                <PlusOutlined />
                <div style={{ marginTop: 4 }}>拍照/相册</div>
              </div>
            )}
          </Upload>
        </Form.Item>
      </Form>
    </H5FormPage>
  );
}
