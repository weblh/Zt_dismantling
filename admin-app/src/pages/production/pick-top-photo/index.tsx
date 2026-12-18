import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Card,
  Table,
  Button,
  Space,
  message,
  Modal,
  Form,
  Select,
  Upload,
  Image,
  Input,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  PictureOutlined,
  SearchOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile, UploadProps } from 'antd';
import CameraUpload from '@/components/CameraUpload';
import QrPhotoUpload from '@/components/QrPhotoUpload';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import BizFormMetaFooter, { bizRecordKey } from '@/components/BizFormMetaFooter';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import { makeEditColumn } from '@/components/TableEditColumn';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { getJdyBusinessData, syncJdyPickTopPhoto } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import { loadMergedBizRows } from '@/utils/loadMergedBizRows';
import { loadPickTopSelectableRows } from '@/utils/loadPickTopSelectable';
import { collectUploadImages } from '@/utils/h5Upload';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import {
  type ExcelColumn,
  type ImportMode,
  exportListRows,
  mergeImportedRows,
} from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import { getStoredUser } from '@/config/apps';
import { confirmMoveToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const BIZ_KEY = 'pick-top-photo';
const PAGE_LIST_KEY = 'production.pick-top-photo';
const DEFAULT_SORT = { key: 'submitTime', order: 'descend' as const };

const PICK_TOP_EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'entryCode', title: '入场编号' },
  {
    key: 'pickTopPhotos',
    title: '挑顶照片数量',
    exportValue: (r) => (Array.isArray(r.pickTopPhotos) ? r.pickTopPhotos.length : 0),
    importParse: () => [],
  },
  {
    key: 'inspectionPhotos',
    title: '查验照片数量',
    exportValue: (r) => (Array.isArray(r.inspectionPhotos) ? r.inspectionPhotos.length : 0),
    importParse: () => [],
  },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

interface PickTopPhotoItem {
  id: number;
  dataId?: string;
  entryCode: string;
  pickTopPhotos: string[];
  inspectionPhotos: string[];
  submitter: string;
  submitTime: string;
  updateTime?: string;
}

interface ScrappedEntryOption {
  value: string;
  label: string;
  submitter?: string;
  submitTime?: string;
  updateTime?: string;
  weighDate?: string;
  vehicleModel?: string;
  supplier?: string;
  images?: string[];
}

/** 已入库可选行（选择数据弹窗） */
interface PendingPickRow {
  key: string;
  entryCode: string;
  images: string[];
  weighDate: string;
  vehicleModel: string;
  supplier: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const FILTER_FIELDS = [
  { key: 'entryCode', label: '入场编号' },
  { key: 'submitter', label: '提交人' },
  { key: 'submitTime', label: '提交时间' },
];

const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  FILTER_FIELDS.map(({ key, label }) => [key, label]),
);

function buildChangeSummary(before: PickTopPhotoItem | null, after: Record<string, unknown>) {
  if (!before) {
    return `创建挑顶照片：${after.entryCode || ''}`.trim();
  }
  const parts: string[] = [];
  Object.keys(FIELD_LABELS).forEach((key) => {
    const prevStr = String((before as unknown as Record<string, unknown>)[key] ?? '');
    const nextStr = String(after[key] ?? '');
    if (prevStr !== nextStr) {
      parts.push(`${FIELD_LABELS[key]}：${prevStr || '空'} → ${nextStr || '空'}`);
    }
  });
  const prevPick = (before.pickTopPhotos || []).length;
  const nextPick = Array.isArray(after.pickTopPhotos) ? after.pickTopPhotos.length : 0;
  if (prevPick !== nextPick) {
    parts.push(`挑顶照片：${prevPick}张 → ${nextPick}张`);
  }
  return parts.length ? parts.join('；') : '保存挑顶照片（无字段变更）';
}

const PhotoThumbnails = ({ photos }: { photos?: string[] | null }) => (
  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
    {(photos || []).map((url, index) => (
      <div
        key={index}
        style={{
          width: 36,
          height: 36,
          borderRadius: 4,
          overflow: 'hidden',
          background: '#f0f0f0',
        }}
      >
        {url ? (
          <Image src={url} width={36} height={36} style={{ objectFit: 'cover' }} />
        ) : (
          <PictureOutlined style={{ color: '#999', fontSize: 14, margin: 11 }} />
        )}
      </div>
    ))}
  </div>
);

function normalizeImages(raw: unknown): string[] {
  if (Array.isArray(raw)) {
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
  return [];
}

function urlsToFileList(urls: string[] = []): UploadFile[] {
  return urls.filter(Boolean).map((url, i) => ({
    uid: `${i}-${url}`,
    name: `img-${i}`,
    status: 'done' as const,
    url,
  }));
}

export default function PickTopPhoto() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz(BIZ_KEY);
  const [dataSource, setDataSource] = useState<PickTopPhotoItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedFields, setSelectedFields] = useState<string[]>(
    () => getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [],
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const keys = getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [];
    return Object.fromEntries(keys.map((key) => [key, '']));
  });
  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});

  const resetToFirstPage = useCallback(() => setPageNo(1), []);
  const { onSortChange, listQuery } = useServerListQuery({
    defaultSort: DEFAULT_SORT,
    selectedFields,
    fieldValues,
    fieldOps,
    onFiltersChangeResetPage: resetToFirstPage,
  });

  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editing, setEditing] = useState<PickTopPhotoItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [form] = Form.useForm();
  const [pickTopFileList, setPickTopFileList] = useState<UploadFile[]>([]);
  const [inspectionFileList, setInspectionFileList] = useState<UploadFile[]>([]);
  /** 选择数据带出的查验照片 URL（提交时必带，避免被 Upload 回写清空） */
  const [broughtInspectionUrls, setBroughtInspectionUrls] = useState<string[]>([]);
  const [entryOptionsLoading, setEntryOptionsLoading] = useState(false);
  const [scrappedEntryOptions, setScrappedEntryOptions] = useState<ScrappedEntryOption[]>([]);
  const [selectedScrapped, setSelectedScrapped] = useState<ScrappedEntryOption | null>(null);
  const [selectDataOpen, setSelectDataOpen] = useState(false);
  const [selectDataLoading, setSelectDataLoading] = useState(false);
  const [pendingPickRows, setPendingPickRows] = useState<PendingPickRow[]>([]);
  const [selectDataKeyword, setSelectDataKeyword] = useState('');
  /** 选号请求序号：只采纳最后一次，避免重复打开时旧结果盖住新结果 */
  const selectFetchSeqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (pageNo === 1) {
          await hydrateLocalBizRowsFromServer<PickTopPhotoItem>(BIZ_KEY);
        }
        if (cancelled) return;
        const res = await getJdyBusinessData('pick-top-photo', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
        ...listQuery,
        });
        if (cancelled) return;
        const remote = ((res.data?.records || []) as Record<string, unknown>[]).map((row) => ({
          id: Number(row.id),
          dataId: row.dataId ? String(row.dataId) : undefined,
          entryCode: String(row.entryCode || ''),
          pickTopPhotos: normalizeImages(row.pickTopPhotos),
          inspectionPhotos: normalizeImages(row.inspectionPhotos),
          submitter: String(row.submitter || ''),
          submitTime: String(row.submitTime || ''),
          updateTime: String(row.updateTime || ''),
        }));
        let merged = remote;

        // 列表回填：挑顶单缺查验图或张数偏少时，按入场编号从查验照片补全（最多 9 张）
        const needFillCodes = merged
          .filter((r) => r.entryCode && (r.inspectionPhotos || []).length < 9)
          .map((r) => String(r.entryCode).trim());
        if (needFillCodes.length) {
          const needSet = new Set(needFillCodes);
          const inspMap = new Map<string, string[]>();
          const pushInsp = (row: Record<string, unknown>) => {
            const code = String(row.entryCode || '').trim();
            if (!code || !needSet.has(code)) return;
            const imgs = normalizeImages(row.images);
            if (!imgs.length) return;
            inspMap.set(
              code,
              Array.from(new Set([...(inspMap.get(code) || []), ...imgs])).slice(0, 9),
            );
          };
          (await loadMergedBizRows('inspection-photo', { maxPages: 15 })).forEach(pushInsp);
          merged = merged.map((r) => {
            if (!r.entryCode) return r;
            const imgs = inspMap.get(String(r.entryCode).trim());
            if (!imgs?.length) return r;
            const current = r.inspectionPhotos || [];
            if (current.length >= imgs.length) return r;
            const next = { ...r, inspectionPhotos: imgs };
            try {
              upsertLocalBizRow<PickTopPhotoItem>('pick-top-photo', next);
            } catch {
              // ignore
            }
            return next;
          });
        }

        if (cancelled) return;
        setDataSource(merged);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('挑顶照片加载失败，请稍后重试');
          setDataSource([]);
          setTotal(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pageNo, pageSize, keyword, reloadKey, listQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);



  /**
   * 可选数据 = 查验/过磅/入库本库 ∪ 本机 − 已挑顶。
   * 网络只在打开弹窗时打一套；搜索不再请求接口。
   */
  const fetchUnpickedScrapped = async (keepCode?: string): Promise<PendingPickRow[]> => {
    const rows = await loadPickTopSelectableRows({
      keepEntryCode: keepCode ?? editing?.entryCode,
      maxPages: 1,
      force: true,
    });
    // 仅排除当前挑顶列表页已有编号（不再用 pick-top biz_local 误杀新过磅/查验号）
    const keep = String(keepCode ?? editing?.entryCode ?? '').trim();
    const pagePicked = new Set(
      dataSource
        .map((r) => String(r.entryCode || '').trim())
        .filter((code) => code && code !== keep),
    );
    return rows.filter((r) => !pagePicked.has(r.entryCode));
  };

  const pendingToOption = (r: PendingPickRow): ScrappedEntryOption => ({
    value: r.entryCode,
    label: r.entryCode,
    submitter: r.submitter,
    submitTime: r.submitTime,
    updateTime: r.updateTime,
    weighDate: r.weighDate,
    vehicleModel: r.vehicleModel,
    supplier: r.supplier,
    images: r.images,
  });

  const openSelectData = async () => {
    const seq = ++selectFetchSeqRef.current;
    setSelectDataOpen(true);
    setSelectDataKeyword('');
    setSelectDataLoading(true);
    try {
      const rows = await fetchUnpickedScrapped(editing?.entryCode);
      if (seq !== selectFetchSeqRef.current) return;
      setPendingPickRows(rows);
      setScrappedEntryOptions(rows.map(pendingToOption));
    } catch {
      if (seq !== selectFetchSeqRef.current) return;
      message.warning('可选数据加载失败');
      setPendingPickRows([]);
    } finally {
      if (seq === selectFetchSeqRef.current) setSelectDataLoading(false);
    }
  };

  /** 搜索只过滤已加载数据，不再请求接口 */
  const handleSelectDataKeywordChange = (value: string) => {
    setSelectDataKeyword(value);
  };

  const applyBroughtInspectionPhotos = (urls: string[]) => {
    const list = (urls || []).map((u) => String(u || '').trim()).filter(Boolean);
    setBroughtInspectionUrls(list);
    if (list.length) {
      setInspectionFileList(urlsToFileList(list));
    }
  };

  const applySelectedEntry = (row: PendingPickRow) => {
    form.setFieldsValue({ entryCode: row.entryCode });
    setSelectedScrapped(pendingToOption(row));
    // 选择数据后带出查验照片（灰框 + 表单 + 提交兜底）
    applyBroughtInspectionPhotos(row.images || []);
    setSelectDataOpen(false);
  };

  const filteredPendingPickRows = useMemo(() => {
    const raw = selectDataKeyword.trim();
    if (!raw) return pendingPickRows;
    const norm = (s: unknown) =>
      String(s ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '');
    const kw = norm(raw);
    if (!kw) return pendingPickRows;
    return pendingPickRows.filter((r) => {
      const fields = [r.entryCode, r.vehicleModel, r.supplier, r.submitter, r.weighDate, r.submitTime];
      return fields.some((f) => norm(f).includes(kw)) || fields.join('').toLowerCase().includes(kw);
    });
  }, [pendingPickRows, selectDataKeyword]);

  const entrySelectOptions = useMemo(() => {
    const list = [...scrappedEntryOptions];
    const current = editing?.entryCode?.trim();
    if (current && !list.some((o) => o.value === current)) {
      list.unshift({ value: current, label: current });
    }
    return list;
  }, [scrappedEntryOptions, editing]);

  const handleEntryCodeChange = (code: string | undefined) => {
    if (!code) {
      setSelectedScrapped(null);
      setBroughtInspectionUrls([]);
      return;
    }
    const hit = scrappedEntryOptions.find((o) => o.value === code) || {
      value: code,
      label: code,
    };
    setSelectedScrapped(hit);
    applyBroughtInspectionPhotos(hit.images || []);
  };

  const handleAdd = () => {
    setEditing(null);
    setAddModalOpen(true);
    form.resetFields();
    setPickTopFileList([]);
    setInspectionFileList([]);
    setBroughtInspectionUrls([]);
    setSelectedScrapped(null);
    // 不在此处预拉选号：与「选择数据」并行会重复打 weighing-inspection/rows，且后返回可能盖住正确结果
    setScrappedEntryOptions([]);
  };

  const handleEdit = useCallback((record: PickTopPhotoItem) => {
    setEditing(record);
    form.setFieldsValue({ entryCode: record.entryCode });
    setPickTopFileList(urlsToFileList(record.pickTopPhotos));
    setInspectionFileList(urlsToFileList(record.inspectionPhotos));
    setBroughtInspectionUrls(normalizeImages(record.inspectionPhotos));
    setSelectedScrapped({ value: record.entryCode, label: record.entryCode });
    setAddModalOpen(true);
    void (async () => {
      setEntryOptionsLoading(true);
      try {
        const rows = await fetchUnpickedScrapped(record.entryCode);
        setScrappedEntryOptions(rows.map(pendingToOption));
        const hit = rows.find((r) => r.entryCode === record.entryCode);
        if (hit) {
          setSelectedScrapped(pendingToOption(hit));
        } else {
          // 编辑已挑顶记录：灰框至少带出本单信息
          setSelectedScrapped({
            value: record.entryCode,
            label: record.entryCode,
            images: record.inspectionPhotos || [],
            submitter: record.submitter,
            submitTime: record.submitTime,
            updateTime: record.updateTime,
          });
        }
      } catch {
        message.warning('入库入场编号加载失败，可稍后重试');
      } finally {
        setEntryOptionsLoading(false);
      }
    })();
  }, [form]);

  const defaultColumns: ColumnsType<PickTopPhotoItem> = useMemo(() => [
    {
      title: '入场编号',
      dataIndex: 'entryCode',
      width: 100,
      render: (val: string, record) => (
        <span
          style={{ color: '#1890ff', cursor: 'pointer' }}
          onClick={() => handleEdit(record)}
        >
          {val || '-'}
        </span>
      ),
    },
    {
      title: '挑顶照片',
      dataIndex: 'pickTopPhotos',
      width: 140,
      render: (photos: string[]) => <PhotoThumbnails photos={photos} />,
    },
    {
      title: '查验照片',
      dataIndex: 'inspectionPhotos',
      width: 140,
      render: (photos: string[]) => <PhotoThumbnails photos={photos} />,
    },
    {
      title: '提交人',
      dataIndex: 'submitter',
      width: 100,
      render: (val: string) => <span style={{ color: '#1890ff' }}>{val}</span>,
    },
    { title: '提交时间', dataIndex: 'submitTime', width: 170 },
    makeEditColumn<PickTopPhotoItem>(handleEdit),
  ], [handleEdit]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
  } = useListTableConfig<PickTopPhotoItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 800,
    defaultSort: DEFAULT_SORT,
    onSortChange,
    headerMenu: {
      fieldValues,
      onFieldValuesChange: setFieldValues,
      selectedFields,
      onSelectedFieldsChange: (nextKeys) => {
        setSelectedFields(nextKeys);
        setFieldOps((prev) => {
          const keep: Record<string, FieldFilterOp> = {};
          nextKeys.forEach((k) => {
            if (prev[k]) keep[k] = prev[k];
          });
          return keep;
        });
      },
      fieldOps,
      onFieldOpsChange: setFieldOps,
      optionSource: dataSource,
      excludeKeys: ['action'],
    },
  });

  const handleAddSubmit = async () => {
    try {
      const values = await form.validateFields();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      // 表单上传先上云再存 URL；选择数据带出的 URL 直接合并
      const fromUpload = await collectUploadImages(inspectionFileList, 9);
      const fromBrought = broughtInspectionUrls.length
        ? broughtInspectionUrls
        : selectedScrapped?.images || [];
      const inspectionPhotos = Array.from(new Set([...fromBrought, ...fromUpload].filter(Boolean)));
      const pickTopPhotos = await collectUploadImages(pickTopFileList, 9);
      const payload = {
        entryCode: values.entryCode,
        pickTopPhotos,
        inspectionPhotos,
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      const summary = buildChangeSummary(editing, payload);
      const wasEditing = !!editing;
      let saved: PickTopPhotoItem;
      if (editing) {
        saved = upsertLocalBizRow<PickTopPhotoItem>('pick-top-photo', {
          ...payload,
          id: editing.id,
          dataId: editing.dataId,
        });
      } else {
        saved = addLocalBizRow<PickTopPhotoItem>('pick-top-photo', payload);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(wasEditing ? '修改成功' : '挑顶完成');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      const recordKey = bizRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: editing ? '更新' : '创建',
            summary,
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断主流程
        }
      }
      setEditing(null);
      setAddModalOpen(false);
      form.resetFields();
      setPickTopFileList([]);
      setInspectionFileList([]);
      setBroughtInspectionUrls([]);
      setSelectedScrapped(null);
      setPageNo(1);
      setReloadKey((k) => k + 1);
    } catch {
      message.error('请填写完整信息');
    }
  };

  const handleImportRows = async (rows: Record<string, unknown>[], mode: ImportMode) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const existing = getLocalBizRows<PickTopPhotoItem>(BIZ_KEY);
    const normalized = rows.map((r) => ({
      entryCode: String(r.entryCode ?? ''),
      pickTopPhotos: [] as string[],
      inspectionPhotos: [] as string[],
      submitter: String(r.submitter ?? '') || operator,
      submitTime: String(r.submitTime ?? '') || now,
      updateTime: now,
    }));
    if (mode === 'overwrite') {
      const next = normalized.map((r, i) => ({ ...r, id: Date.now() + i }));
      setLocalBizRows(BIZ_KEY, next);
      message.success(`已覆盖导入 ${next.length} 条（图片需另行上传）`);
    } else {
      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        ['entryCode'],
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as PickTopPhotoItem;
        return { ...r, id: Date.now() + i } as unknown as PickTopPhotoItem;
      });
      setLocalBizRows(BIZ_KEY, withIds);
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}（图片需另行上传）`
          : `导入完成：新增 ${added} 条（图片需另行上传）`,
      );
    }
    setPageNo(1);
    setReloadKey((k) => k + 1);
  };

  const handleDelete = () => {
    confirmMoveToRecycleBin({
      bizKey: BIZ_KEY,
      selectedKeys: selectedRowKeys as Array<string | number>,
      dataSource,
      label: '挑顶照片',
      canDelete,
      onDone: () => {
        setSelectedRowKeys([]);
        setReloadKey((k) => k + 1);
      },
    });
  };

  const inspectionUploadProps: UploadProps = {
    multiple: true,
    listType: 'picture',
    fileList: inspectionFileList,
    beforeUpload: () => false,
    onChange: ({ fileList: newFileList }) => setInspectionFileList(newFileList),
  };

  const metaRecordKey = bizRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

  return (
    <div className="page-container">
      <Card styles={{ body: { padding: 0 } }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 16px',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加
            </Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyPickTopPhoto}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>
              导入
            </Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button
                icon={<ExportOutlined />}
                onClick={() =>
                  void exportListRows({
                    allRows: dataSource,
                    selectedRowKeys,
                    columns: PICK_TOP_EXCEL_COLUMNS,
                    fileName: '挑顶照片',
                    fetchAllRows: () =>
                      fetchAllFilteredBizRows<PickTopPhotoItem>(BIZ_KEY, {
                        keyword: keyword || undefined,
                        ...listQuery,
                      }),
                  })
                }
              >
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
            {canDelete ? (
              <Button icon={<DeleteOutlined />} onClick={handleDelete}>
                删除
              </Button>
            ) : null}
            <Tooltip title="恢复默认列宽与列顺序">
              <Button
                icon={<ColumnWidthOutlined />}
                onClick={() => {
                  resetColumnSettings();
                  message.success('已重置列设置');
                }}
              >
                重置列设置
              </Button>
            </Tooltip>
          </Space>
          <BasicFuzzyFilter
            fields={FILTER_FIELDS}
            keyword={searchValue}
            onKeywordChange={setSearchValue}
            selectedFields={selectedFields}
            onSelectedFieldsChange={(next) => {
              setSelectedFields(next);
              setPageSearchFieldKeys(PAGE_LIST_KEY, next);
              setFieldOps((prev) => {
                const keep: Record<string, FieldFilterOp> = {};
                next.forEach((k) => {
                  if (prev[k]) keep[k] = prev[k];
                });
                return keep;
              });
            }}
            fieldValues={fieldValues}
            onFieldValuesChange={(next) => {
              setFieldValues(next);
              setPageNo(1);
            }}
            optionSource={dataSource}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshLoading={loading}
          />
            {columnVisibilityButton}
        </div>

        <div style={{ padding: '0 16px' }}>
          <Table
            rowKey="id"
            columns={columns}
            components={tableComponents}
            dataSource={dataSource}
            loading={loading}
            scroll={{ x: scrollX }}
          sticky={sticky}
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
            pagination={withMobilePagination(isMobile, {
              current: pageNo,
              pageSize,
              total,
              showSizeChanger: true,
              showTotal: (t) => `共 ${t} 条`,
              onChange: (page, size) => {
                setPageNo(page);
                setPageSize(size);
              },
            })}
          />
        </div>
      </Card>

      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setAddModalOpen(false);
        }}
        width={isMobile ? '100%' : 860}
        closable={false}
        centered
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
        footer={null}
        destroyOnClose
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: isMobile ? '16px 16px 0' : '16px 28px 0' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 16,
              }}
            >
              <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
                {editing ? '编辑挑顶照片' : '挑顶照片'}
              </span>
              <span
                onClick={() => {
                  setEditing(null);
                  setAddModalOpen(false);
                }}
                style={{ fontSize: 18, cursor: 'pointer', color: '#999', lineHeight: '20px' }}
              >
                ×
              </span>
            </div>

            <Form form={form} layout="vertical" style={{ marginTop: 4 }}>
              <Form.Item
                label="入场编号"
                name="entryCode"
                rules={[{ required: true, message: '请选择入场编号' }]}
                extra="可选：过磅/入库/查验本库编号（未挑顶）；有查验图则自动带出"
              >
                <Space.Compact style={{ width: '100%' }}>
                  <Select
                    style={{ width: '100%' }}
                    placeholder="请选择或点击右侧选择数据"
                    options={entrySelectOptions}
                    showSearch
                    allowClear
                    loading={entryOptionsLoading}
                    optionFilterProp="label"
                    onChange={handleEntryCodeChange}
                    notFoundContent={
                      entryOptionsLoading
                        ? '加载中…'
                        : '暂无可选编号：请先上传查验照片，或均已挑顶'
                    }
                  />
                  <Button type="primary" onClick={() => void openSelectData()}>
                    选择数据
                  </Button>
                </Space.Compact>
              </Form.Item>

              {selectedScrapped && (
                <div
                  style={{
                    border: '1px solid #f0f0f0',
                    borderRadius: 6,
                    padding: '12px 16px',
                    marginBottom: 16,
                    background: '#fafafa',
                    lineHeight: 1.8,
                  }}
                >
                  <div>
                    <span style={{ color: '#666' }}>入场编号：</span>
                    {selectedScrapped.value || '-'}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <span style={{ color: '#666', flexShrink: 0 }}>图片：</span>
                    {selectedScrapped.images?.length ? (
                      <PhotoThumbnails photos={selectedScrapped.images} />
                    ) : (
                      <span style={{ color: '#bbb' }}>-</span>
                    )}
                  </div>
                  <div>
                    <span style={{ color: '#666' }}>提交人：</span>
                    <span style={{ color: '#1890ff' }}>{selectedScrapped.submitter || '-'}</span>
                  </div>
                  <div>
                    <span style={{ color: '#666' }}>提交时间：</span>
                    {selectedScrapped.submitTime || '-'}
                  </div>
                  <div>
                    <span style={{ color: '#666' }}>更新时间：</span>
                    {selectedScrapped.updateTime || '-'}
                  </div>
                  {selectedScrapped.weighDate ? (
                    <div>
                      <span style={{ color: '#666' }}>过磅日期：</span>
                      {selectedScrapped.weighDate}
                    </div>
                  ) : null}
                  {selectedScrapped.vehicleModel ? (
                    <div>
                      <span style={{ color: '#666' }}>车辆型号：</span>
                      {selectedScrapped.vehicleModel}
                    </div>
                  ) : null}
                </div>
              )}

              <Form.Item label="挑顶照片（支持拍照 / 扫码）" required>
                <QrPhotoUpload
                  fileList={pickTopFileList}
                  onFiles={setPickTopFileList}
                  label="拍照上传"
                  active={addModalOpen}
                  title="挑顶照片上传"
                  bizKey="pick-top-photo"
                />
              </Form.Item>

              <Form.Item label="查验照片（支持拍照）">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <CameraUpload
                    fileList={inspectionFileList}
                    onFiles={setInspectionFileList}
                    label="拍照上传"
                    showSelect={false}
                    extra={
                      <Upload {...inspectionUploadProps} accept="image/*" showUploadList={false}>
                        <Button icon={<PictureOutlined />}>从相册选择</Button>
                      </Upload>
                    }
                  />
                  {inspectionFileList.length > 0 && (
                    <Upload
                      {...inspectionUploadProps}
                      accept="image/*"
                      listType="picture"
                      openFileDialogOnClick={false}
                    />
                  )}
                </div>
              </Form.Item>

              <BizFormMetaFooter
                submitter={formMeta.submitter}
                submitTime={formMeta.submitTime}
                updateTime={formMeta.updateTime}
              />

              <Form.Item style={{ marginBottom: 16, marginTop: 8 }}>
                <Button
                  type="primary"
                  size="large"
                  block
                  onClick={handleAddSubmit}
                  style={{
                    background: '#52c41a',
                    borderColor: '#52c41a',
                    height: 48,
                    fontSize: 16,
                    borderRadius: 8,
                  }}
                >
                  挑顶完成
                </Button>
              </Form.Item>
            </Form>
          </div>

          {!isMobile && (
            <div style={{ width: 280, flexShrink: 0 }} key={`${metaRecordKey || 'new'}-${metaTick}`}>
              <BizRecordSidePanel bizKey={BIZ_KEY} recordKey={metaRecordKey} height={520} />
            </div>
          )}
        </div>
      </Modal>

      <Modal
        title="选择数据"
        open={selectDataOpen}
        onCancel={() => setSelectDataOpen(false)}
        footer={null}
        width={isMobile ? '100%' : 720}
        destroyOnClose
        centered
      >
        <div style={{ marginBottom: 12 }}>
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: '#bbb' }} />}
            placeholder="搜索数据（入场编号 / 型号 / 供应商 / 提交人）"
            value={selectDataKeyword}
            onChange={(e) => handleSelectDataKeywordChange(e.target.value)}
            onPressEnter={(e) => e.preventDefault()}
          />
        </div>
        <div style={{ marginBottom: 8, color: '#888', fontSize: 12 }}>
          一次查询：过磅/入库/查验合并去重，未挑顶均可选；有查验图则带出。
        </div>
        <Table
          rowKey="key"
          size="small"
          loading={selectDataLoading}
          dataSource={filteredPendingPickRows}
          locale={{
            emptyText: selectDataLoading
              ? '加载中…'
              : selectDataKeyword.trim()
                ? `未找到「${selectDataKeyword.trim()}」相关可选数据`
                : '暂无可选数据：本库无过磅/入库/查验，或均已挑顶',
          }}
          pagination={withMobilePagination(isMobile, {
            pageSize: 20,
            showSizeChanger: false,
            showTotal: (t) => `共 ${t} 条`,
          })}
          columns={[
            {
              title: '入场编号',
              dataIndex: 'entryCode',
              width: 120,
            },
            {
              title: '图片',
              dataIndex: 'images',
              width: 180,
              render: (imgs: string[]) => <PhotoThumbnails photos={imgs} />,
            },
            {
              title: '提交人',
              dataIndex: 'submitter',
              width: 100,
              render: (v: string) => (
                <span style={{ color: '#1890ff' }}>{v || '-'}</span>
              ),
            },
            {
              title: '提交时间',
              dataIndex: 'submitTime',
              width: 170,
              render: (v: string) => v || '-',
            },
            {
              title: '操作',
              width: 90,
              fixed: 'right',
              render: (_: unknown, record: PendingPickRow) => (
                <Button type="link" size="small" onClick={() => applySelectedEntry(record)}>
                  选择
                </Button>
              ),
            },
          ]}
          scroll={{ x: 680 }}
        />
      </Modal>

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={PICK_TOP_EXCEL_COLUMNS}
        fileName="挑顶照片"
        matchKeys={['entryCode']}
        onImport={handleImportRows}
      />
    </div>
  );
}
