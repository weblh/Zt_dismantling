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
  Image,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  SyncOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd';
import QrPhotoUpload from '@/components/QrPhotoUpload';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import BizFormMetaFooter, { bizRecordKey } from '@/components/BizFormMetaFooter';
import { makeEditColumn } from '@/components/TableEditColumn';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { syncJdyInspectionPhoto } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { loadWeighingSelectableRows } from '@/utils/loadWeighingSelectable';
import {
  loadInspectionListPage,
  normalizeBizImages,
} from '@/utils/productionChainData';
import { collectUploadImages } from '@/utils/h5Upload';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import { cosUrl } from '@/config/api';
import {
  type ExcelColumn,
  type ImportMode,
  exportListRows,
  mergeImportedRows,
} from '@/utils/excelIo';
import { getStoredUser } from '@/config/apps';
import { confirmMoveToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const BIZ_KEY = 'inspection-photo';
const PAGE_LIST_KEY = 'production.inspection-photo';
const DEFAULT_SORT = { key: 'submitTime', order: 'descend' as const };

const PHOTO_EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'entryCode', title: '入场编号' },
  { key: 'plateNumber', title: '车牌号' },
  {
    key: 'images',
    title: '图片数量',
    exportValue: (r) => (Array.isArray(r.images) ? r.images.length : 0),
    importParse: () => [],
  },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

interface InspectionPhotoItem {
  id: number;
  dataId?: string;
  entryCode: string;
  plateNumber?: string;
  images: string[];
  submitter: string;
  submitTime: string;
  updateTime: string;
}

interface InspectionOption {
  value: string;
  label: string;
  plateNumber: string;
}

const FILTER_FIELDS = [
  { key: 'entryCode', label: '入场编号' },
  { key: 'plateNumber', label: '车牌号' },
];

const ImageStack = ({ urls }: { urls?: string[] }) => {
  const list = (urls || []).map((u) => cosUrl(u)).filter(Boolean);
  if (list.length === 0) {
    return <span style={{ color: '#999' }}>-</span>;
  }
  const preview = list.slice(0, 3);
  return (
    <Image.PreviewGroup items={list}>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        {preview.map((url, i) => (
          <Image
            key={`${url}-${i}`}
            src={url}
            width={60}
            height={45}
            style={{
              objectFit: 'cover',
              borderRadius: 4,
              marginLeft: i > 0 ? -12 : 0,
              border: '1px solid #f0f0f0',
            }}
          />
        ))}
        {list.length > 3 && (
          <span style={{ marginLeft: 4, color: '#666', fontSize: 12 }}>+{list.length - 3}</span>
        )}
      </div>
    </Image.PreviewGroup>
  );
};

/** 与挑顶选号共用 productionChainData.normalizeBizImages，禁止再分叉 */
const normalizeImages = normalizeBizImages;

export default function InspectionPhoto() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz(BIZ_KEY);
  const [dataSource, setDataSource] = useState<InspectionPhotoItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchValue, setSearchValue] = useState('');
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

  const [keyword, setKeyword] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editing, setEditing] = useState<InspectionPhotoItem | null>(null);
  const [form] = Form.useForm();
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [entryOptions, setEntryOptions] = useState<InspectionOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [metaTick, setMetaTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // 与挑顶选号共用 loadInspectionListPage，保证列表有的编号选号一定能同源拿到
        const { records, total: nextTotal } = await loadInspectionListPage({
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        setDataSource(records as InspectionPhotoItem[]);
        setTotal(nextTotal);
      } catch {
        if (!cancelled) {
          message.error('查验照片加载失败，请稍后重试');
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



  const loadEntryOptions = async (keyword?: string, keepCode?: string) => {
    setOptionsLoading(true);
    try {
      const keep = (keepCode ?? editing?.entryCode)?.trim() || '';
      const rows = await loadWeighingSelectableRows({
        keyword,
        keepEntryCode: keep,
        excludeUsedBizKey: BIZ_KEY,
        extraUsedCodes: dataSource.map((r) => String(r.entryCode || '').trim()).filter(Boolean),
      });
      const map = new Map<string, InspectionOption>();
      rows.forEach((row) => {
        const code = String(row.code || row.entryCode || '').trim();
        if (!code) return;
        map.set(code, {
          value: code,
          label: code,
          plateNumber: String(row.plateNumber || ''),
        });
      });
      setEntryOptions(Array.from(map.values()));
    } catch {
      message.warning('过磅查验编号加载失败，可稍后重试');
    } finally {
      setOptionsLoading(false);
    }
  };

  const entrySearchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 服务端按关键字补全入场编号：老单据可搜索带出；已上传查验照片的编号不再出现 */
  const handleEntrySearch = useCallback(
    (keyword: string) => {
      if (entrySearchTimer.current) clearTimeout(entrySearchTimer.current);
      entrySearchTimer.current = setTimeout(() => {
        void loadEntryOptions(keyword.trim() || undefined, editing?.entryCode);
      }, 300);
    },
    // loadEntryOptions 每次渲染新建；仅随编辑编号 / 列表变化重建搜索防抖
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing?.entryCode, dataSource],
  );

  const handleAdd = () => {
    setEditing(null);
    form.resetFields();
    setFileList([]);
    setAddModalOpen(true);
    void loadEntryOptions(undefined, '');
  };

  const handleEdit = useCallback((record: InspectionPhotoItem) => {
    setEditing(record);
    form.setFieldsValue({
      entryCode: record.entryCode,
      plateNumber: record.plateNumber,
    });
    setFileList(
      (record.images || []).map((url, i) => ({
        uid: `${i}-${url}`,
        name: `img-${i}`,
        status: 'done' as const,
        url,
      })),
    );
    setAddModalOpen(true);
    void loadEntryOptions(undefined, record.entryCode);
  }, [form]);

  const defaultColumns: ColumnsType<InspectionPhotoItem> = useMemo(() => [
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>入场编号</span>,
      dataIndex: 'entryCode',
      width: 120,
      render: (val: string, record) => (
        <a onClick={() => handleEdit(record)} style={{ color: '#1890ff' }}>{val || '-'}</a>
      ),
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>图片</span>,
      dataIndex: 'images',
      width: 220,
      render: (val: string[]) => <ImageStack urls={val} />,
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>提交人</span>,
      dataIndex: 'submitter',
      width: 100,
      render: (val: string) => (
        <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val || '-'}</span>
      ),
    },
    { title: <span style={{ whiteSpace: 'nowrap' }}>提交时间</span>, dataIndex: 'submitTime', width: 170 },
    { title: <span style={{ whiteSpace: 'nowrap' }}>更新时间</span>, dataIndex: 'updateTime', width: 170 },
    makeEditColumn<InspectionPhotoItem>(handleEdit),
  ], [handleEdit]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
  } = useListTableConfig<InspectionPhotoItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 720,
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

  const saveRow = async (
    values: { entryCode?: string; plateNumber?: string },
    images: string[],
  ) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const payload = {
      entryCode: values.entryCode || editing?.entryCode || `CY${Date.now()}`,
      plateNumber: values.plateNumber || '',
      images,
      submitter: editing?.submitter || operator,
      submitTime: editing?.submitTime || now,
      updateTime: now,
      dataId: editing?.dataId,
    };
    let saved: InspectionPhotoItem;
    if (editing) {
      saved = upsertLocalBizRow<InspectionPhotoItem>('inspection-photo', { ...payload, id: editing.id });
    } else {
      saved = addLocalBizRow<InspectionPhotoItem>('inspection-photo', payload);
    }
    const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
    const recordKey = bizRecordKey(saved);
    if (recordKey) {
      try {
        await appendBizDataLog(BIZ_KEY, recordKey, {
          action: editing ? '更新' : '创建',
          summary: editing
            ? `更新查验照片：${payload.entryCode}`
            : `创建查验照片：${payload.entryCode}`,
          operatorName: operator,
        });
        setMetaTick((t) => t + 1);
      } catch {
        // ignore
      }
    }
    setPageNo(1);
    setReloadKey((k) => k + 1);
    return synced;
  };

  const isEntryCodeUsed = (entryCode: string) => {
    const code = entryCode.trim();
    const keep = editing?.entryCode?.trim() || '';
    if (!code || code === keep) return false;
    return (
      getLocalBizRows<InspectionPhotoItem>(BIZ_KEY).some(
        (r) => String(r.entryCode || '').trim() === code,
      ) || dataSource.some((r) => String(r.entryCode || '').trim() === code && r.id !== editing?.id)
    );
  };

  const handleAddSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (isEntryCodeUsed(String(values.entryCode || ''))) {
        message.warning('该入场编号已上传过查验照片，请选择其他编号');
        return;
      }
      if (fileList.length === 0) {
        message.error('请拍照或上传至少一张查验照片');
        return;
      }
      const images = await collectUploadImages(fileList, 9);
      if (!images.length) {
        message.error('请拍照或上传至少一张查验照片');
        return;
      }
      const synced = await saveRow(values, images);
      if (synced) {
        message.success(editing ? '修改成功，已写入本库' : '提交成功，已写入本库');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      setEditing(null);
      setAddModalOpen(false);
      form.resetFields();
      setFileList([]);
    } catch {
      // validation / upload error already toasted
    }
  };

  const handleSaveDraft = async () => {
    try {
      const values = await form.validateFields();
      if (isEntryCodeUsed(String(values.entryCode || ''))) {
        message.warning('该入场编号已上传过查验照片，请选择其他编号');
        return;
      }
      if (fileList.length === 0) {
        message.warning('草稿保存不完整：请添加照片');
        return;
      }
      const images = await collectUploadImages(fileList, 9);
      if (!images.length) {
        message.warning('草稿保存不完整：请添加照片');
        return;
      }
      const synced = await saveRow(values, images);
      if (synced) {
        message.success(editing ? '修改成功' : '保存草稿成功');
      } else {
        message.warning('已写入本机；写入本库失败，其它端暂时看不到（与「同步简道云」无关），请检查网络后重试');
      }
      setEditing(null);
      setAddModalOpen(false);
      form.resetFields();
      setFileList([]);
    } catch {
      message.warning('草稿保存不完整');
    }
  };

  const handleImport = () => setImportModalOpen(true);
  const handleExport = () => {
    void exportListRows({
      allRows: dataSource,
      selectedRowKeys,
      columns: PHOTO_EXCEL_COLUMNS,
      fileName: '查验照片',
      fetchAllRows: async () => {
        const all: InspectionPhotoItem[] = [];
        let pageNo = 1;
        let total = Number.POSITIVE_INFINITY;
        while (all.length < total && pageNo <= 500) {
          const { records, total: nextTotal } = await loadInspectionListPage({
            pageNo,
            pageSize: 100,
            keyword: keyword || undefined,
            ...listQuery,
          });
          total = nextTotal;
          if (!records.length) break;
          all.push(...(records as InspectionPhotoItem[]));
          if (records.length < 100) break;
          pageNo += 1;
        }
        return all;
      },
    });
  };
  const handleImportRows = async (rows: Record<string, unknown>[], mode: ImportMode) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const existing = getLocalBizRows<InspectionPhotoItem>(BIZ_KEY);
    const normalized = rows.map((r) => ({
      entryCode: String(r.entryCode ?? ''),
      plateNumber: String(r.plateNumber ?? ''),
      images: [] as string[],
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
        if (r.id != null) return r as unknown as InspectionPhotoItem;
        return { ...r, id: Date.now() + i } as unknown as InspectionPhotoItem;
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
      label: '查验照片',
      canDelete,
      onDone: () => {
        setSelectedRowKeys([]);
        setReloadKey((k) => k + 1);
      },
    });
  };

  const metaRecordKey = bizRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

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

  return (
    <div className="page-container">
      <Card styles={{ body: { padding: 0 } }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 16px',
            background: '#fff',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>添加</Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyInspectionPhoto}
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button icon={<ImportOutlined />} onClick={handleImport}>导入</Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button icon={<ExportOutlined />} onClick={handleExport}>
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
            {canDelete ? (
              <Button icon={<DeleteOutlined />} onClick={handleDelete}>删除</Button>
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

        <div style={{ background: '#fff', padding: '0 16px' }}>
          <Table
            rowKey="id"
            columns={columns}
            components={tableComponents}
            dataSource={dataSource}
            loading={loading}
            scroll={{ x: scrollX }}
          sticky={sticky}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
            }}
            pagination={withMobilePagination(isMobile, {
              current: pageNo,
              pageSize,
              total,
              showSizeChanger: true,
              showTotal: (t) => `${Math.floor(pageSize * (pageNo - 1))}条/共 ${t} 条`,
              pageSizeOptions: ['10', '20', '50', '100'],
              onChange: (page, size) => {
                setPageNo(page);
                setPageSize(size);
              },
              onShowSizeChange: (page, size) => {
                setPageNo(page);
                setPageSize(size);
              },
            })}
          />
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            padding: '12px 0',
            borderTop: '1px solid #f0f0f0',
            background: '#fff',
          }}
        >
          <Button
            icon={<SyncOutlined />}
            style={{ color: '#1890ff', borderColor: '#1890ff' }}
            onClick={() => message.info(`当前共 ${total} 条数据`)}
          >
            统计数据量
          </Button>
        </div>
      </Card>

      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setAddModalOpen(false);
        }}
        width={isMobile ? '100%' : 1100}
        closable={false}
        centered
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
        footer={
          <div style={{ display: 'flex', gap: 16 }}>
            <Button
              type="primary"
              size="large"
              onClick={handleAddSubmit}
              style={{ flex: 1, background: '#00a884', borderColor: '#00a884', height: 44 }}
            >
              提交
            </Button>
            <Button size="large" onClick={handleSaveDraft} style={{ flex: 1, height: 44 }}>
              保存草稿
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '16px 24px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
              <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
                {editing ? '编辑查验照片' : '添加查验照片'}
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

            <Form form={form} layout="vertical" requiredMark>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '0 16px' }}>
                <Form.Item
                  label="入场编号"
                  name="entryCode"
                  rules={[{ required: true, message: '请选择入场编号' }]}
                >
                  <Select
                    placeholder="请选择过磅查验编号"
                    options={entrySelectOptions}
                    showSearch
                    optionFilterProp="label"
                    onSearch={handleEntrySearch}
                    loading={optionsLoading}
                    notFoundContent={
                      optionsLoading ? '加载中…' : '暂无可选编号（已上传查验照片的不可再选）'
                    }
                    onChange={(code: string) => {
                      const hit = entrySelectOptions.find((o) => o.value === code);
                      if (hit?.plateNumber) {
                        form.setFieldsValue({ plateNumber: hit.plateNumber });
                      }
                    }}
                  />
                </Form.Item>

                <Form.Item
                  label="车牌号"
                  name="plateNumber"
                  rules={[{ required: true, message: '请输入车牌号' }]}
                >
                  <Select
                    placeholder="请选择或由编号带出"
                    options={entrySelectOptions
                      .filter((o) => o.plateNumber)
                      .map((o) => ({ value: o.plateNumber, label: o.plateNumber }))}
                    showSearch
                    allowClear
                    optionFilterProp="label"
                    onSearch={handleEntrySearch}
                  />
                </Form.Item>
              </div>

              <Form.Item label="查验照片" required>
                <QrPhotoUpload
                  fileList={fileList}
                  onFiles={setFileList}
                  label="拍照上传查验照片"
                  active={addModalOpen}
                  title="查验照片上传"
                  bizKey="inspection-photo"
                />
              </Form.Item>

              <BizFormMetaFooter
                submitter={formMeta.submitter}
                submitTime={formMeta.submitTime}
                updateTime={formMeta.updateTime}
              />
            </Form>
          </div>

          {!isMobile && (
            <div style={{ width: 280, flexShrink: 0 }} key={`${metaRecordKey || 'new'}-${metaTick}`}>
              <BizRecordSidePanel bizKey={BIZ_KEY} recordKey={metaRecordKey} height={520} />
            </div>
          )}
        </div>
      </Modal>

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={PHOTO_EXCEL_COLUMNS}
        fileName="查验照片"
        matchKeys={['entryCode']}
        onImport={handleImportRows}
      />
    </div>
  );
}
