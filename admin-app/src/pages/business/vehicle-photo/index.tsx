import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  Card,
  Table,
  Button,
  Space,
  message,
  Modal,
  Form,
  DatePicker,
  Upload,
  Tooltip,
  Image,
  Input,
} from 'antd';
import type { UploadFile, UploadProps } from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  FullscreenOutlined,
  MoreOutlined,
  CameraOutlined,
  PictureOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import {
  type ExcelColumn,
  type ImportMode,
  exportRowsToExcel,
  mergeImportedRows,
} from '@/utils/excelIo';
import type { ColumnsType } from 'antd/es/table';
import { makeEditColumn } from '@/components/TableEditColumn';
import BasicFuzzyFilter, {
  filterBasicRows,
  filterBasicRowsByFieldValues,
} from '@/components/BasicFuzzyFilter';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { getStoredUser } from '@/config/apps';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import { syncJdyVehiclePhoto } from '@/api/jdy';
import { loadMergedBizRows } from '@/utils/loadMergedBizRows';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import { moveBizRowsToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import { collectUploadImages, resolvePersistableImageUrl } from '@/utils/h5Upload';
import dayjs from 'dayjs';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const PAGE_LIST_KEY = 'business.vehicle-photo';
const BIZ_KEY = 'vehicle-photo';

const PHOTO_EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'photoDate', title: '日期时间' },
  { key: 'plateNo', title: '车牌号' },
  {
    key: 'images',
    title: '图片数量',
    exportValue: (r) => (Array.isArray(r.images) ? r.images.length : 0),
    importParse: () => [],
  },
  { key: 'remark', title: '备注' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

interface PhotoItem {
  id: number;
  dataId?: string;
  photoDate: string;
  images: string[];
  plateNo?: string;
  remark?: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

function mapVehiclePhotoRow(row: Record<string, unknown>): PhotoItem | null {
  const idNum = Number(row.id);
  if (!Number.isFinite(idNum)) return null;
  const images = Array.isArray(row.images)
    ? row.images.map((u) => String(u || '')).filter(Boolean)
    : [];
  const photoDateRaw = String(row.photoDate ?? '');
  return {
    id: idNum,
    dataId: row.dataId != null ? String(row.dataId) : undefined,
    photoDate: photoDateRaw.length >= 10 ? photoDateRaw.slice(0, 10) : photoDateRaw,
    images,
    plateNo: String(row.plateNo ?? '') || undefined,
    remark: String(row.remark ?? '') || undefined,
    submitter: String(row.submitter ?? '') || '-',
    submitTime: String(row.submitTime ?? ''),
    updateTime: String(row.updateTime ?? ''),
  };
}


interface AddFormData {
  photoDate: string;
  plateNo?: string;
  remark?: string;
  images: UploadFile[];
}

const FILTER_FIELDS = [
  { key: 'photoDate', label: '日期时间' },
  { key: 'plateNo', label: '车牌号' },
  { key: 'submitter', label: '提交人' },
  { key: 'submitTime', label: '提交时间' },
  { key: 'updateTime', label: '更新时间' },
];

const photoPlaceholderColors = [
  ['#2d3436', '#636e72', '#b2bec3'],
  ['#6c5ce7', '#a29bfe', '#dfe6e9'],
  ['#e17055', '#fab1a0', '#fdcb6e'],
  ['#00b894', '#55efc4', '#81ecec'],
  ['#0984e3', '#74b9ff', '#a29bfe'],
  ['#d63031', '#e17055', '#fd79a8'],
  ['#fdcb6e', '#ffeaa7', '#fab1a0'],
  ['#00cec9', '#81ecec', '#74b9ff'],
];

const TruckPlaceholder = ({ index }: { index: number }) => {
  const colors = photoPlaceholderColors[index % photoPlaceholderColors.length];
  return (
    <div
      style={{
        width: 88,
        height: 66,
        borderRadius: 6,
        background: `linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 50%, ${colors[2]} 100%)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
        border: '1px solid #f0f0f0',
        cursor: 'pointer',
      }}
    >
      <svg
        width="50"
        height="36"
        viewBox="0 0 60 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ opacity: 0.9 }}
      >
        <rect x="2" y="4" width="28" height="22" rx="2" fill="#2d3436" />
        <rect x="30" y="10" width="18" height="16" rx="1" fill="#636e72" />
        <rect x="48" y="14" width="10" height="12" rx="1" fill="#b2bec3" />
        <circle cx="14" cy="28" r="5" fill="#2d3436" />
        <circle cx="14" cy="28" r="2.5" fill="#636e72" />
        <circle cx="40" cy="28" r="5" fill="#2d3436" />
        <circle cx="40" cy="28" r="2.5" fill="#636e72" />
      </svg>
      <div
        style={{
          position: 'absolute',
          bottom: 2,
          right: 4,
          fontSize: 10,
          color: '#fff',
          opacity: 0.7,
        }}
      >
        <CameraOutlined />
      </div>
    </div>
  );
};

const baseColumns: ColumnsType<PhotoItem> = [
  {
    title: '日期时间',
    dataIndex: 'photoDate',
    width: 130,
  },
  {
    title: '车牌号',
    dataIndex: 'plateNo',
    width: 110,
    render: (v?: string) => v || '—',
  },
  {
    title: '图片',
    dataIndex: 'images',
    width: 220,
    render: (images: string[] = [], record: PhotoItem) => {
      const urls = (images || []).map((u) => resolvePersistableImageUrl(u)).filter(Boolean);
      if (urls.length === 0) {
        return (
          <div style={{ display: 'flex', gap: 8 }}>
            <TruckPlaceholder index={record.id * 2} />
            <TruckPlaceholder index={record.id * 2 + 1} />
          </div>
        );
      }
      return (
        <Image.PreviewGroup>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {urls.slice(0, 4).map((src, i) => (
              <Image
                key={`${record.id}-${i}`}
                src={src}
                width={72}
                height={54}
                style={{ objectFit: 'cover', borderRadius: 4 }}
              />
            ))}
          </div>
        </Image.PreviewGroup>
      );
    },
  },
  {
    title: '提交人',
    dataIndex: 'submitter',
    width: 100,
    render: (val: string) => (
      <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val}</span>
    ),
  },
  {
    title: '提交时间',
    dataIndex: 'submitTime',
    width: 170,
  },
  {
    title: '更新时间',
    dataIndex: 'updateTime',
    width: 170,
  },
];

export default function VehiclePhotoPage() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz('vehicle-photo');
  const [dataSource, setDataSource] = useState<PhotoItem[]>([]);

  const handleRefreshList = async () => {
    const rows = await loadMergedBizRows(BIZ_KEY, { maxPages: 10, pageSize: 100 });
    setDataSource(
      rows
        .map((r) => mapVehiclePhotoRow(r))
        .filter((r): r is PhotoItem => r != null),
    );
  };

  useEffect(() => {
    void handleRefreshList();
  }, []);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [searchValue, setSearchValue] = useState('');
  const [selectedFields, setSelectedFields] = useState<string[]>(
    () => getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [],
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const keys = getPageListConfig(PAGE_LIST_KEY).searchFieldKeys || [];
    return Object.fromEntries(keys.map((key) => [key, '']));
  });
  const [fieldOps, setFieldOps] = useState<Record<string, FieldFilterOp>>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editing, setEditing] = useState<PhotoItem | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [addForm] = Form.useForm<AddFormData>();
  const [fileList, setFileList] = useState<UploadFile[]>([]);

  const displayData = useMemo(() => {
    if (selectedFields.length > 0) {
      return filterBasicRowsByFieldValues(dataSource, fieldValues, selectedFields, undefined, fieldOps);
    }
    return filterBasicRows(dataSource, searchValue, selectedFields);
  }, [dataSource, searchValue, selectedFields, fieldValues, fieldOps]);


  const handleAdd = () => {
    setEditing(null);
    addForm.resetFields();
    setFileList([]);
    setAddModalOpen(true);
  };

  const handleEdit = useCallback((record: PhotoItem) => {
    setEditing(record);
    addForm.setFieldsValue({
      photoDate: record.photoDate ? dayjs(record.photoDate) : undefined,
      plateNo: record.plateNo,
      remark: record.remark,
    } as never);
    setFileList(
      (record.images || []).map((img, idx) => {
        const url = resolvePersistableImageUrl(img);
        return {
          uid: `${record.id}-${idx}`,
          name: `图片${idx + 1}`,
          status: 'done' as const,
          url: url || undefined,
        };
      }),
    );
    setAddModalOpen(true);
  }, [addForm]);

  const defaultColumns: ColumnsType<PhotoItem> = useMemo(
    () => [...baseColumns, makeEditColumn<PhotoItem>(handleEdit)],
    [handleEdit],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    applyHeaderSort,
    } = useListTableConfig<PhotoItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 800,
  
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

  const collectImages = async (): Promise<string[]> => collectUploadImages(fileList, 9);

  const handleAddSubmit = async () => {
    try {
      const values = await addForm.validateFields();
      const images = await collectImages();
      if (images.length === 0) {
        message.warning('请至少上传一张照片');
        return;
      }
      const photoDate = values.photoDate ? dayjs(values.photoDate).format('YYYY-MM-DD') : '';
      const now = formatBizDateTime();
      const plateNo = values.plateNo || '';
      const remark = values.remark || '';
      let saved: PhotoItem;
      if (editing) {
        saved = upsertLocalBizRow<PhotoItem>(BIZ_KEY, {
          ...editing,
          photoDate,
          images,
          plateNo,
          remark,
          updateTime: now,
        });
        setDataSource((prev) => prev.map((row) => (row.id === saved.id ? saved : row)));
      } else {
        const user = getStoredUser();
        const operator = user.nickname || user.username || '系统';
        saved = addLocalBizRow<PhotoItem>(BIZ_KEY, {
          photoDate,
          images,
          plateNo,
          remark,
          submitter: operator,
          submitTime: now,
          updateTime: now,
        } as PhotoItem);
        setDataSource((prev) => [saved, ...prev]);
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(editing ? '修改成功！' : '提交成功！');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      setEditing(null);
      setFileList([]);
      setAddModalOpen(false);
    } catch {
      // validation failed
    }
  };

  const handleSaveDraft = () => {
    message.success('草稿保存成功！');
    setEditing(null);
    setAddModalOpen(false);
  };

  const handleImport = () => setImportModalOpen(true);

  const handleExport = () => {
    setExporting(true);
    try {
      let rows: PhotoItem[];
      let selectedOnly = false;
      if (selectedRowKeys.length > 0) {
        const keySet = new Set(selectedRowKeys.map(String));
        rows = displayData.filter((r) => keySet.has(String(r.id)));
        selectedOnly = true;
        if (!rows.length) {
          message.warning('勾选的数据不在当前列表中，请重新勾选');
          return;
        }
      } else {
        rows = displayData;
        if (!rows.length) {
          message.warning('没有可导出的数据');
          return;
        }
      }
      const stamp = dayjs().format('YYYYMMDD-HHmmss');
      exportRowsToExcel(
        rows as unknown as Record<string, unknown>[],
        PHOTO_EXCEL_COLUMNS,
        `异地车回填照片-${stamp}`,
      );
      message.success(selectedOnly ? `已导出勾选 ${rows.length} 条` : `已导出 ${rows.length} 条`);
    } finally {
      setExporting(false);
    }
  };

  const handleImportRows = async (rows: Record<string, unknown>[], mode: ImportMode) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const existing = getLocalBizRows<PhotoItem>(BIZ_KEY);
    const normalized = rows.map((r) => ({
      photoDate: String(r.photoDate ?? ''),
      plateNo: String(r.plateNo ?? ''),
      images: [] as string[],
      remark: String(r.remark ?? ''),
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
        ['plateNo', 'photoDate'],
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as PhotoItem;
        return { ...r, id: Date.now() + i } as unknown as PhotoItem;
      });
      setLocalBizRows(BIZ_KEY, withIds);
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}（图片需另行上传）`
          : `导入完成：新增 ${added} 条（图片需另行上传）`,
      );
    }
    handleRefreshList();
  };

  const handleDelete = () => {
    if (!canDelete) {
      message.warning('无删除权限');
      return;
    }
    if (selectedRowKeys.length === 0) {
      message.warning('请先选择要删除的数据');
      return;
    }
    const idSet = new Set(selectedRowKeys.map(String));
    const rows = dataSource.filter((r) => idSet.has(String(r.id)));
    if (!rows.length) {
      message.warning('勾选的数据不在当前列表中，请重新勾选');
      return;
    }
    Modal.confirm({
      title: '确认删除',
      content: `将选中的 ${rows.length} 条数据移入回收站，可在「系统管理 → 回收站」恢复。`,
      okText: '移入回收站',
      okType: 'danger',
      onOk: async () => {
        const count = await moveBizRowsToRecycleBin(BIZ_KEY, rows);
        message.success(`已移入回收站 ${count} 条`);
        setSelectedRowKeys([]);
        void handleRefreshList();
      },
    });
  };

  const handleUploadChange: UploadProps['onChange'] = ({ fileList: newList }) => {
    setFileList(newList);
  };

  const beforeUpload: UploadProps['beforeUpload'] = (file) => {
    const isLt20M = file.size / 1024 / 1024 < 20;
    if (!isLt20M) {
      message.error('图片大小不能超过20MB!');
    }
    return false;
  };

  const uploadDraggerProps: UploadProps = {
    fileList,
    beforeUpload,
    onChange: handleUploadChange,
    accept: 'image/*',
    listType: 'picture',
  };

  return (
    <div className="page-container">
      <Card styles={{ body: { padding: 0 } }}>
        {/* 操作工具栏 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 16px',
            background: '#fff',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Space wrap>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加
            </Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyVehiclePhoto}
              overwriteLocalBizKey={BIZ_KEY}
              onSynced={() => {
                setPageNo(1);
                void handleRefreshList();
              }}
            />
            <Button icon={<ImportOutlined />} onClick={handleImport}>
              导入
            </Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button icon={<ExportOutlined />} loading={exporting} onClick={handleExport}>
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
            {canDelete ? (
              <Button icon={<DeleteOutlined />} onClick={handleDelete}>
                删除
              </Button>
            ) : null}
            <Button
              icon={<MoreOutlined />}
              type="text"
              style={{ border: 'none', padding: '0 8px' }}
            />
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
            onKeywordChange={(value) => {
              setSearchValue(value);
              setPageNo(1);
            }}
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
            includeMetaFields={false}
            onRefresh={handleRefreshList}
          />
            {columnVisibilityButton}
        </div>

        {/* 数据表格 */}
        <div style={{ background: '#fff', padding: '0 16px' }}>
          <Table
            rowKey="id"
            columns={columns}
            components={tableComponents}
            dataSource={applyHeaderSort(displayData)}
            scroll={{ x: scrollX }}
          sticky={sticky}
            rowSelection={{
              selectedRowKeys,
              onChange: setSelectedRowKeys,
            }}
            pagination={withMobilePagination(isMobile, {
              current: pageNo,
              pageSize,
              total: displayData.length,
              showSizeChanger: true,
              showTotal: (t) => `共 ${t} 条`,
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
      </Card>

      {/* 添加弹窗 */}
      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => setAddModalOpen(false)}
        width={960}
        closable={false}
        styles={{ body: { padding: 0 } }}
        footer={
          <div style={{ display: 'flex', gap: 16 }}>
            <Button
              type="primary"
              size="large"
              onClick={handleAddSubmit}
              style={{ flex: 1, background: '#00a884', borderColor: '#00a884' }}
            >
              提交
            </Button>
            <Button
              size="large"
              onClick={handleSaveDraft}
              style={{ flex: 1 }}
            >
              保存草稿
            </Button>
          </div>
        }
      >
        <div style={{ padding: '16px 32px 0' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 24,
            }}
          >
            <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
              异地车回车照片
            </span>
            <Space wrap>
              <FullscreenOutlined
                style={{ fontSize: 16, cursor: 'pointer', color: '#666' }}
              />
              <span
                onClick={() => setAddModalOpen(false)}
                style={{
                  fontSize: 18,
                  cursor: 'pointer',
                  color: '#999',
                  lineHeight: '20px',
                }}
              >
                ×
              </span>
            </Space>
          </div>

          <Form
            form={addForm}
            layout="vertical"
            initialValues={{
              photoDate: undefined,
            }}
          >
            <Form.Item
              label="日期时间"
              name="photoDate"
              rules={[{ required: true, message: '请选择日期' }]}
            >
              <DatePicker
                style={{ width: '100%' }}
                format="YYYY-MM-DD"
              />
            </Form.Item>

            <Form.Item label="车牌号" name="plateNo">
              <Input placeholder="选填" />
            </Form.Item>

            <Form.Item label="备注" name="remark">
              <Input.TextArea rows={2} placeholder="选填" />
            </Form.Item>

            <Form.Item label="图片" name="images">
              <Upload.Dragger {...uploadDraggerProps} style={{ padding: '12px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ color: '#00a884', cursor: 'pointer', fontSize: 14 }}>
                    选择
                  </span>
                  <span style={{ color: '#999', fontSize: 13 }}>
                    拖拽或单击后粘贴图片，单张20MB以内（与手机端共用本机库）
                  </span>
                  <PictureOutlined style={{ fontSize: 24, color: '#666' }} />
                </div>
              </Upload.Dragger>
            </Form.Item>
          </Form>
        </div>
      </Modal>

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={PHOTO_EXCEL_COLUMNS}
        fileName="异地车回填照片"
        matchKeys={['plateNo', 'photoDate']}
        onImport={handleImportRows}
      />
    </div>
  );
}
