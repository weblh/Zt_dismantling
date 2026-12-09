import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Form, Upload, message } from 'antd';
import type { UploadFile } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import MobileSearchSelect from '@/components/MobileSearchSelect';
import { getStoredUser } from '@/config/apps';
import {
  collectUploadImages,
  handleH5UploadRemove,
  makeH5BeforeUpload,
  urlsToUploadFileList,
} from '@/utils/h5Upload';
import { loadWeighingSelectableRows } from '@/utils/loadWeighingSelectable';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import H5FormPage from '@app/components/H5FormPage';
import { h5BackToList } from '@app/utils/h5Nav';
import { notifyH5SubmitError } from '@app/utils/h5SubmitError';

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

type EntryOption = {
  value: string;
  label: string;
  plateNumber: string;
};

function toEntryOption(row: Record<string, unknown>): EntryOption | null {
  const code = String(row.code || row.entryCode || '').trim();
  if (!code) return null;
  return {
    value: code,
    label: code,
    plateNumber: String(row.plateNumber || ''),
  };
}

export default function H5InspectionPhotoFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [entryOptions, setEntryOptions] = useState<EntryOption[]>([]);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  const loadEntryOptions = useCallback(
    async (keyword?: string) => {
      setOptionsLoading(true);
      try {
        const keep = editing?.entryCode?.trim() || '';
        const rows = await loadWeighingSelectableRows({
          keyword,
          keepEntryCode: keep,
          excludeUsedBizKey: BIZ_KEY,
          extraUsedCodes: getLocalBizRows<Item>(BIZ_KEY)
            .map((r) => String(r.entryCode || '').trim())
            .filter(Boolean),
        });
        const map = new Map<string, EntryOption>();
        rows.forEach((row) => {
          const opt = toEntryOption(row);
          if (opt) map.set(opt.value, opt);
        });
        setEntryOptions(Array.from(map.values()));
      } catch {
        message.warning('过磅查验编号加载失败，可稍后重试');
      } finally {
        setOptionsLoading(false);
      }
    },
    [editing?.entryCode],
  );

  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 服务端按关键字补全入场编号：老单据可搜索带出；已上传查验照片的编号不再出现 */
  const searchEntryOptions = useCallback(
    (keyword: string) => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchTimer.current = setTimeout(() => {
        void loadEntryOptions(keyword.trim() || undefined);
      }, 300);
    },
    [loadEntryOptions],
  );

  useEffect(() => {
    void loadEntryOptions();
  }, [loadEntryOptions]);

  const entrySelectOptions = useMemo(() => {
    const list = [...entryOptions];
    const current = editing?.entryCode?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({
        value: current,
        label: current,
        plateNumber: editing?.plateNumber || '',
      });
    }
    return list;
  }, [entryOptions, editing]);

  const plateSelectOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
    entrySelectOptions.forEach((o) => {
      const plate = String(o.plateNumber || '').trim();
      if (plate) map.set(plate, { value: plate, label: plate });
    });
    const current = editing?.plateNumber?.trim();
    if (current && !map.has(current)) {
      map.set(current, { value: current, label: current });
    }
    return Array.from(map.values());
  }, [entrySelectOptions, editing]);

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({ entryCode: editing.entryCode, plateNumber: editing.plateNumber });
      setFileList(urlsToUploadFileList(editing.images || [], `ins-${editing.id}`));
    }
  }, [editing, form]);

  const handleEntryChange = (code: string | number | undefined) => {
    if (!code) return;
    const hit = entrySelectOptions.find((o) => o.value === String(code));
    if (hit?.plateNumber) {
      form.setFieldsValue({ plateNumber: hit.plateNumber });
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const values = await form.validateFields();
      const entryCode = String(values.entryCode || editing?.entryCode || '').trim();
      const keep = editing?.entryCode?.trim() || '';
      if (
        entryCode &&
        entryCode !== keep &&
        getLocalBizRows<Item>(BIZ_KEY).some((r) => String(r.entryCode || '').trim() === entryCode)
      ) {
        message.warning('该入场编号已上传过查验照片，请选择其他编号');
        return;
      }
      const images = await collectUploadImages(fileList, 9);
      if (!images.length) {
        message.warning('请至少上传一张照片');
        return;
      }
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: entryCode || `CY${Date.now()}`,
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
      } else {
        saved = addLocalBizRow<Item>(BIZ_KEY, payload as Item);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功，已写入本库' : '添加成功，已写入本库');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}查验照片：${saved.entryCode}`,
        operatorName: operator,
      });
      h5BackToList(navigate, LIST);
    } catch (err) {
      notifyH5SubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <H5FormPage submitText={isEdit ? '保存' : '提交'} submitting={submitting} onSubmit={() => void handleSubmit()}>
      <Form form={form} layout="vertical">
        <Form.Item name="entryCode" label="入场编号" rules={[{ required: true, message: '请选择入场编号' }]}>
          <MobileSearchSelect
            title="选择入场编号"
            placeholder="请选择过磅查验编号"
            loading={optionsLoading}
            options={entrySelectOptions}
            onChange={handleEntryChange}
            onSearch={searchEntryOptions}
            onOpenChange={(open) => {
              if (open) void loadEntryOptions();
            }}
            notFoundContent={
              optionsLoading ? '加载中…' : '暂无可选编号（已上传查验照片的不可再选）'
            }
          />
        </Form.Item>
        <Form.Item name="plateNumber" label="车牌号" rules={[{ required: true, message: '请选择车牌号' }]}>
          <MobileSearchSelect
            title="选择车牌号"
            placeholder="请选择或由编号带出"
            loading={optionsLoading}
            options={plateSelectOptions}
            onSearch={searchEntryOptions}
            onOpenChange={(open) => {
              if (open) void loadEntryOptions();
            }}
            notFoundContent={optionsLoading ? '加载中…' : '暂无可选车牌'}
          />
        </Form.Item>
        <Form.Item label="照片" required>
          <Upload
            listType="picture-card"
            fileList={fileList}
            accept="image/*"
            beforeUpload={makeH5BeforeUpload(setFileList, 9)}
            onRemove={(file) => handleH5UploadRemove(file, setFileList)}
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
