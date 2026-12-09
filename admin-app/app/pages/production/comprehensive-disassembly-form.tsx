import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DatePicker, Form, InputNumber, Spin, Tabs, Upload, message } from 'antd';
import type { UploadFile } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getJdyBusinessData } from '@/api/jdy';
import DictSelect from '@/components/DictSelect';
import EntryRelatedProductionView from '@/components/EntryRelatedProductionView';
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

type WeighEntryOption = {
  value: string;
  label: string;
  weighDate?: string;
  tonnage?: number;
  vehicleModel?: string;
  weighmaster?: string;
};

function toWeighEntryOption(row: Record<string, unknown>): WeighEntryOption | null {
  const code = String(row.code || row.entryCode || '').trim();
  if (!code) return null;
  const tonnageRaw = row.tonnage ?? row.netWeight;
  const tonnage = tonnageRaw == null || tonnageRaw === '' ? undefined : Number(tonnageRaw);
  return {
    value: code,
    label: code,
    weighDate: String(row.weighDate || ''),
    tonnage: Number.isFinite(tonnage as number) ? (tonnage as number) : undefined,
    vehicleModel: String(row.vehicleModel || ''),
    weighmaster: String(row.weighmaster || ''),
  };
}

function normalizeImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>;
        return String(obj.url || obj.previewUrl || '');
      }
      return '';
    })
    .filter(Boolean);
}

function mapRow(r: Record<string, unknown>): Item {
  const photos = normalizeImages(r.photos);
  return {
    id: Number(r.id) || 0,
    dataId: r.dataId ? String(r.dataId) : undefined,
    entryCode: String(r.entryCode || ''),
    weighDate: String(r.weighDate || ''),
    netWeight: (r.netWeight as number | string) ?? '',
    weighmaster: String(r.weighmaster || ''),
    disassemblyDate: String(r.disassemblyDate || ''),
    disassembler: String(r.disassembler || ''),
    vehicleModel: String(r.vehicleModel || ''),
    photos,
    photoCount: photos.length,
    price: (r.price as number | string) ?? '',
    submitter: String(r.submitter || ''),
    submitTime: String(r.submitTime || ''),
    updateTime: String(r.updateTime || ''),
  };
}

function resolveEditingRecord(id: number, fromState?: Item | null): Item | null {
  if (fromState && Number(fromState.id) === id) return mapRow(fromState as unknown as Record<string, unknown>);
  const local = getLocalBizRows<Item>(BIZ_KEY).find((r) => Number(r.id) === id);
  return local ? mapRow(local as unknown as Record<string, unknown>) : null;
}

export default function H5ComprehensiveDisassemblyFormPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const id = Number(searchParams.get('id'));
  const isEdit = Number.isFinite(id) && id > 0;
  const isViewMode = isEdit && searchParams.get('mode') === 'view';
  const [form] = Form.useForm();
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [weighEntryOptions, setWeighEntryOptions] = useState<WeighEntryOption[]>([]);
  const [formTab, setFormTab] = useState<'info' | 'related'>('info');
  const fromState = (location.state as { record?: Item } | null)?.record || null;
  const [editing, setEditing] = useState<Item | null>(() =>
    isEdit ? resolveEditingRecord(id, fromState) : null,
  );

  const loadWeighEntryOptions = useCallback(async (keyword?: string) => {
    setOptionsLoading(true);
    try {
      const rows = await loadWeighingSelectableRows({
        keyword,
        keepEntryCode: editing?.entryCode,
        excludeUsedBizKey: BIZ_KEY,
      });
      const map = new Map<string, WeighEntryOption>();
      rows.forEach((row) => {
        const opt = toWeighEntryOption(row);
        if (opt) map.set(opt.value, opt);
      });
      setWeighEntryOptions(Array.from(map.values()));
    } catch {
      message.warning('入场编号加载失败，可稍后重试');
    } finally {
      setOptionsLoading(false);
    }
  }, [editing?.entryCode]);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handleEntrySearch = useCallback(
    (kw: string) => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchTimerRef.current = setTimeout(() => {
        void loadWeighEntryOptions(kw.trim() || undefined);
      }, 320);
    },
    [loadWeighEntryOptions],
  );

  useEffect(() => {
    void loadWeighEntryOptions();
  }, [loadWeighEntryOptions]);

  useEffect(() => {
    if (!isEdit) {
      setEditing(null);
      return;
    }
    const cached = resolveEditingRecord(id, fromState);
    if (cached) {
      setEditing(cached);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void getJdyBusinessData(BIZ_KEY, { pageNo: 1, pageSize: 1, id })
      .then((res) => {
        if (cancelled) return;
        const row = (res.data?.records || [])[0] as Record<string, unknown> | undefined;
        if (row && Number(row.id) === id) {
          setEditing(mapRow(row));
        } else {
          setEditing(null);
          message.warning('未找到该综合拆解记录，请从列表重新进入');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEditing(null);
          message.error('加载综合拆解详情失败');
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isEdit, id, fromState]);

  const entryCodeSelectOptions = useMemo(() => {
    const list = [...weighEntryOptions];
    const current = editing?.entryCode?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({
        value: current,
        label: current,
        weighDate: editing?.weighDate,
        tonnage:
          editing?.netWeight != null && editing.netWeight !== ''
            ? Number(editing.netWeight)
            : undefined,
        vehicleModel: editing?.vehicleModel,
        weighmaster: editing?.weighmaster,
      });
    }
    return list;
  }, [weighEntryOptions, editing]);

  const handleEntryCodeChange = (code: string | number | undefined) => {
    if (!code) return;
    const hit = entryCodeSelectOptions.find((o) => o.value === String(code));
    if (!hit) return;
    form.setFieldsValue({
      weighDate: hit.weighDate ? dayjs(hit.weighDate) : undefined,
      netWeight: hit.tonnage,
      vehicleModel: hit.vehicleModel || undefined,
      weighmaster: hit.weighmaster || form.getFieldValue('weighmaster') || '齐志江',
    });
  };

  const isEntryCodeAlreadyUsed = (code: string) => {
    const keep = editing?.entryCode?.trim() || '';
    if (!code || code === keep) return false;
    return getLocalBizRows<Item>(BIZ_KEY).some((r) => String(r.entryCode || '').trim() === code);
  };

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
      setFileList(urlsToUploadFileList(editing.photos || [], `zh-${editing.id}`));
    } else if (!isEdit) {
      const user = getStoredUser();
      form.setFieldsValue({
        disassemblyDate: dayjs(),
        weighDate: dayjs(),
        weighmaster: '齐志江',
        disassembler: (user.nickname || user.username || '').trim() || undefined,
      });
    }
  }, [editing, isEdit, form]);

  const handleSubmit = async () => {
    if (isViewMode) return;
    setSubmitting(true);
    try {
      const values = await form.validateFields();
      const entryCode = String(
        (editing ? editing.entryCode : values.entryCode) || editing?.entryCode || '',
      ).trim();
      if (isEntryCodeAlreadyUsed(entryCode)) {
        message.warning('该入场编号已添加过综合拆解，请选择其他编号');
        return;
      }
      const photos = await collectUploadImages(fileList, 9);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const payload = {
        entryCode: entryCode || `ZH${Date.now()}`,
        weighDate: editing
          ? editing.weighDate
          : values.weighDate
            ? dayjs(values.weighDate).format('YYYY-MM-DD')
            : '',
        disassemblyDate: values.disassemblyDate
          ? dayjs(values.disassemblyDate).format('YYYY-MM-DD')
          : '',
        netWeight: editing ? editing.netWeight : values.netWeight ?? '',
        weighmaster: editing ? editing.weighmaster : values.weighmaster || '',
        vehicleModel: editing ? editing.vehicleModel : values.vehicleModel || '',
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
        summary: `${editing ? '更新' : '创建'}综合拆解：${saved.entryCode}`,
        operatorName: operator,
      });
      h5BackToList(navigate, LIST);
    } catch (err) {
      notifyH5SubmitError(err);
    } finally {
      setSubmitting(false);
    }
  };

  if (isEdit && detailLoading && !editing) {
    return (
      <div className="h5-empty" style={{ padding: 48, textAlign: 'center' }}>
        <Spin tip="加载综合拆解详情..." />
      </div>
    );
  }

  const watchedEntryCode = Form.useWatch('entryCode', form) as string | undefined;

  return (
    <H5FormPage
      submitText={isEdit ? '保存' : '提交'}
      submitting={submitting}
      readOnly={isViewMode}
      onSubmit={() => void handleSubmit()}
    >
      <Form form={form} layout="vertical">
        {(() => {
          const infoFields = (
            <>
        <Form.Item
          name="entryCode"
          label="入场编号"
          rules={[{ required: true, message: '请选择入场编号' }]}
          extra={isEdit ? '过磅查验带入，不可修改；关联生产请切「关联信息」' : undefined}
        >
          <MobileSearchSelect
            title="选择入场编号"
            placeholder="请选择或搜索过磅查验编号"
            loading={optionsLoading}
            options={entryCodeSelectOptions}
            onChange={handleEntryCodeChange}
            onSearch={handleEntrySearch}
            disabled={isEdit}
            onOpenChange={(open) => {
              if (open && !isEdit) void loadWeighEntryOptions();
            }}
            notFoundContent={
              optionsLoading ? '加载中…' : '暂无可选编号（可输入搜索；已添加过的不可再选）'
            }
          />
        </Form.Item>
        <Form.Item name="disassemblyDate" label="综合拆解日期" rules={[{ required: true, message: '请选择' }]}>
          <DatePicker style={{ width: '100%' }} disabled={isViewMode} />
        </Form.Item>
        <Form.Item name="weighDate" label="过磅日期" rules={[{ required: true, message: '请选择过磅日期' }]}>
          <DatePicker style={{ width: '100%' }} disabled={isEdit} />
        </Form.Item>
        <Form.Item name="netWeight" label="净重" rules={[{ required: true, message: '请填写净重' }]}>
          <InputNumber style={{ width: '100%' }} min={0} step={0.01} precision={2} disabled={isEdit} />
        </Form.Item>
        <Form.Item name="weighmaster" label="司磅员" rules={[{ required: true, message: '请选择司磅员' }]}>
          <DictSelect dict="staff" placeholder="请选择司磅员（基础资料）" disabled={isEdit} />
        </Form.Item>
        <Form.Item name="vehicleModel" label="车辆型号">
          <DictSelect dict="vehicleModel" placeholder="选择编号后带入 / 基础资料" disabled={isEdit} />
        </Form.Item>
        <Form.Item name="disassembler" label="综合拆解人员">
          <DictSelect dict="staff" placeholder="请选择拆解人员（基础资料）" disabled={isViewMode} />
        </Form.Item>
        <Form.Item name="price" label="价格">
          <InputNumber style={{ width: '100%' }} min={0} step={100} precision={0} disabled={isViewMode} />
        </Form.Item>
        <Form.Item label="车辆照片">
          <Upload
            listType="picture-card"
            fileList={fileList}
            accept="image/*"
            beforeUpload={isViewMode ? () => false : makeH5BeforeUpload(setFileList, 9)}
            onRemove={isViewMode ? () => false : (file) => handleH5UploadRemove(file, setFileList)}
            multiple
            disabled={isViewMode}
            showUploadList={{ showRemoveIcon: !isViewMode }}
          >
            {isViewMode || fileList.length >= 9 ? null : (
              <div>
                <PlusOutlined />
                <div style={{ marginTop: 4 }}>拍照/相册</div>
              </div>
            )}
          </Upload>
        </Form.Item>
            </>
          );

          if (!isEdit) return infoFields;

          return (
            <Tabs
              activeKey={formTab}
              onChange={(k) => setFormTab(k as 'info' | 'related')}
              items={[
                { key: 'info', label: '综合拆解信息', children: infoFields },
                {
                  key: 'related',
                  label: '关联信息',
                  children: (
                    <EntryRelatedProductionView
                      entryCode={watchedEntryCode || editing?.entryCode}
                      excludeBizKey={BIZ_KEY}
                      compact
                    />
                  ),
                },
              ]}
            />
          );
        })()}
      </Form>
    </H5FormPage>
  );
}
