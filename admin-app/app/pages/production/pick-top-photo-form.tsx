import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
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
  isPersistableImageUrl,
  makeH5BeforeUpload,
  urlsToUploadFileList,
} from '@/utils/h5Upload';
import { loadPickTopSelectableRows } from '@/utils/loadPickTopSelectable';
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

const BIZ_KEY = 'pick-top-photo';
const LIST = '/production/pick-top-photo';

type Item = {
  id: number;
  dataId?: string;
  entryCode: string;
  pickTopPhotos: string[];
  inspectionPhotos: string[];
  pickTopCount?: number;
  inspectionCount?: number;
  submitter: string;
  submitTime: string;
  updateTime: string;
};

type EntryOption = {
  value: string;
  label: string;
  searchText?: string;
  images: string[];
  weighDate?: string;
  vehicleModel?: string;
  supplier?: string;
  submitter?: string;
};

export default function H5PickTopPhotoFormPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const [form] = Form.useForm();
  const [pickTopFiles, setPickTopFiles] = useState<UploadFile[]>([]);
  const [inspectionFiles, setInspectionFiles] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [entryOptions, setEntryOptions] = useState<EntryOption[]>([]);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editing = useMemo(
    () => (isEdit ? getLocalBizRows<Item>(BIZ_KEY).find((r) => r.id === id) || null : null),
    [isEdit, id],
  );

  const mapSelectableToOptions = useCallback((rows: Awaited<ReturnType<typeof loadPickTopSelectableRows>>) => {
    return rows.map((r) => {
      const who = String(r.submitter || '').trim();
      return {
        value: r.entryCode,
        label: who ? `${r.entryCode}（${who}）` : r.entryCode,
        searchText: `${r.entryCode} ${who} ${r.submitTime || ''}`.trim(),
        images: (r.images || []).filter((u) => isPersistableImageUrl(u)),
        weighDate: r.weighDate,
        vehicleModel: r.vehicleModel,
        supplier: r.supplier,
        submitter: who,
      };
    });
  }, []);

  const loadEntryOptions = useCallback(async (keyword?: string) => {
    setOptionsLoading(true);
    try {
      const rows = await loadPickTopSelectableRows({
        keepEntryCode: editing?.entryCode,
        keyword,
        // 打开默认近 2 天未挑顶；搜索时不限天数
        recentDays: keyword?.trim() ? 0 : 2,
        maxPages: 1,
      });
      setEntryOptions(mapSelectableToOptions(rows));
    } catch {
      message.warning('可选入场编号加载失败');
    } finally {
      setOptionsLoading(false);
    }
  }, [editing?.entryCode, mapSelectableToOptions]);

  const handleEntrySearch = useCallback(
    (kw: string) => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      const text = kw.trim();
      if (!text) {
        searchTimerRef.current = setTimeout(() => {
          void loadEntryOptions();
        }, 200);
        return;
      }
      searchTimerRef.current = setTimeout(() => {
        void loadEntryOptions(text);
      }, 400);
    },
    [loadEntryOptions],
  );

  const entrySelectOptions = useMemo(() => {
    const list = [...entryOptions];
    const current = editing?.entryCode?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({
        value: current,
        label: current,
        searchText: current,
        images: editing?.inspectionPhotos || [],
      });
    }
    return list;
  }, [entryOptions, editing]);

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({ entryCode: editing.entryCode });
      setPickTopFiles(urlsToUploadFileList(editing.pickTopPhotos || [], `pt-${editing.id}`));
      setInspectionFiles(urlsToUploadFileList(editing.inspectionPhotos || [], `ins-${editing.id}`));
    }
  }, [editing, form]);

  const handleEntryChange = (code: string | number | undefined) => {
    if (!code) return;
    const hit = entrySelectOptions.find((o) => o.value === String(code));
    if (!hit) return;
    if (hit.images?.length) {
      setInspectionFiles(urlsToUploadFileList(hit.images, `bring-${hit.value}`));
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const values = await form.validateFields();
      const pickTopPhotos = await collectUploadImages(pickTopFiles, 9);
      const inspectionPhotos = await collectUploadImages(inspectionFiles, 9);
      if (!pickTopPhotos.length && !inspectionPhotos.length) {
        message.warning('请至少上传一张挑顶或查验照片');
        return;
      }
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: values.entryCode || editing?.entryCode || `TD${Date.now()}`,
        pickTopPhotos,
        inspectionPhotos,
        pickTopCount: pickTopPhotos.length,
        inspectionCount: inspectionPhotos.length,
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
        message.success(editing ? '修改成功' : '添加成功');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      void appendBizDataLog(BIZ_KEY, saved.dataId || String(saved.id), {
        action: editing ? '更新' : '创建',
        summary: `${editing ? '更新' : '创建'}挑顶照片：${saved.entryCode}`,
        operatorName: operator,
      });
      h5BackToList(navigate, LIST);
    } catch (err) {
      notifyH5SubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const renderUpload = (
    files: UploadFile[],
    setFiles: Dispatch<SetStateAction<UploadFile[]>>,
    label: string,
  ) => (
    <Form.Item label={label}>
      <Upload
        listType="picture-card"
        fileList={files}
        accept="image/*"
        beforeUpload={makeH5BeforeUpload(setFiles, 9)}
        onRemove={(file) => handleH5UploadRemove(file, setFiles)}
        multiple
      >
        {files.length >= 9 ? null : (
          <div>
            <PlusOutlined />
            <div style={{ marginTop: 4 }}>拍照/相册</div>
          </div>
        )}
      </Upload>
    </Form.Item>
  );

  return (
    <H5FormPage submitText={isEdit ? '保存' : '提交'} submitting={submitting} onSubmit={() => void handleSubmit()}>
      <Form form={form} layout="vertical">
        <Form.Item
          name="entryCode"
          label="入场编号"
          rules={[{ required: true, message: '请选择入场编号' }]}
          extra="默认近 2 天过磅/入库/查验且未再挑顶；先入库或先查验均可选；更早请搜编号/提交人"
        >
          <MobileSearchSelect
            title="选择入场编号（近2天）"
            placeholder="搜索入场编号 / 提交人"
            loading={optionsLoading}
            options={entrySelectOptions}
            onChange={handleEntryChange}
            onSearch={handleEntrySearch}
            onOpenChange={(open) => {
              // 每次打开轻量刷新，避免漏掉刚做的查验（如 6K0573）
              if (open && !optionsLoading) void loadEntryOptions();
            }}
            notFoundContent={
              optionsLoading
                ? '加载中…'
                : '近 2 天暂无可选：可搜入场编号或提交人；过磅/入库/查验有记录即可'
            }
          />
        </Form.Item>
        {renderUpload(pickTopFiles, setPickTopFiles, '挑顶照片')}
        {renderUpload(inspectionFiles, setInspectionFiles, '查验照片')}
      </Form>
    </H5FormPage>
  );
}
