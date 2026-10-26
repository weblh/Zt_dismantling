import { useEffect, useMemo, useState } from 'react';
import { Form, Input, Upload, message } from 'antd';
import type { UploadFile } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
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

const BIZ_KEY = 'inspection-photo';
const LIST = '/production/inspection-photo';

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  plateNumber: string;
  images: string[];
  imageCount?: number;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

function isDataOrHttp(url: string) {
  return /^(data:|https?:|blob:)/i.test(url);
}

export default function H5InspectionPhotoFormPage() {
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
      form.setFieldsValue({ entryCode: editing.entryCode, plateNumber: editing.plateNumber });
      setFileList(
        (editing.images || []).map((url, i) => ({
          uid: `${editing.id}-${i}`,
          name: `图片${i + 1}`,
          status: 'done' as const,
          url: isDataOrHttp(url) ? url : undefined,
          thumbUrl: isDataOrHttp(url) ? url : undefined,
        })),
      );
    }
  }, [editing, form]);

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
      const images = await collectImages();
      if (!images.length) {
        message.warning('请至少上传一张照片');
        return;
      }
      setSubmitting(true);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: values.entryCode || editing?.entryCode || `CY${Date.now()}`,
        plateNumber: values.plateNumber || '',
        images,
        imageCount: images.length,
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
        summary: `${editing ? '更新' : '创建'}查验照片：${saved.entryCode}`,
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
        <Form.Item name="plateNumber" label="车牌号">
          <Input />
        </Form.Item>
        <Form.Item label="照片" required>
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
