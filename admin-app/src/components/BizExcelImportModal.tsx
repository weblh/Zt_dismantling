import { useState } from 'react';
import { Modal, Upload, Button, Space, Select, Table, message, Alert } from 'antd';
import { CloudUploadOutlined } from '@ant-design/icons';
import type { UploadFile } from 'antd/es/upload/interface';
import {
  type ExcelColumn,
  type ImportMode,
  downloadExcelTemplate,
  parseExcelToObjects,
} from '@/utils/excelIo';

type Props = {
  open: boolean;
  onCancel: () => void;
  columns: ExcelColumn[];
  /** 模板/默认文件名前缀 */
  fileName: string;
  /** 更新模式下用于匹配已有行的字段 key */
  matchKeys?: string[];
  onImport: (rows: Record<string, unknown>[], mode: ImportMode) => void | Promise<void>;
};

export default function BizExcelImportModal({
  open,
  onCancel,
  columns,
  fileName,
  matchKeys = [],
  onImport,
}: Props) {
  const [mode, setMode] = useState<ImportMode>('only_add');
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const reset = () => {
    setFileList([]);
    setPreviewRows([]);
    setMode('only_add');
    setParsing(false);
    setImporting(false);
  };

  const handleClose = () => {
    reset();
    onCancel();
  };

  const handleFile = async (file: File) => {
    const ok = file.name.endsWith('.xlsx') || file.name.endsWith('.xls');
    if (!ok) {
      message.error('只支持 .xlsx 或 .xls 文件');
      return Upload.LIST_IGNORE;
    }
    setParsing(true);
    try {
      const rows = await parseExcelToObjects(file, columns);
      if (!rows.length) {
        message.warning('未解析到有效数据行，请检查表头是否与模板一致');
      }
      setPreviewRows(rows);
      setFileList([{ uid: '-1', name: file.name, status: 'done' }]);
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '解析 Excel 失败');
      setPreviewRows([]);
      setFileList([]);
    } finally {
      setParsing(false);
    }
    return false;
  };

  const handleConfirm = async () => {
    if (!previewRows.length) {
      message.warning('请先上传并解析 Excel');
      return;
    }
    setImporting(true);
    try {
      await onImport(previewRows, mode);
      handleClose();
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '导入失败');
    } finally {
      setImporting(false);
    }
  };

  const previewColumns = columns.slice(0, 8).map((c) => ({
    title: c.title,
    dataIndex: c.key,
    key: c.key,
    ellipsis: true,
    width: 120,
    render: (v: unknown) => (v == null || v === '' ? '-' : String(v)),
  }));

  return (
    <Modal
      title="导入 Excel 数据"
      open={open}
      onCancel={handleClose}
      width={880}
      destroyOnHidden
      footer={
        <Space>
          <Button onClick={handleClose}>取消</Button>
          <Button
            type="primary"
            loading={importing}
            disabled={!previewRows.length}
            onClick={() => void handleConfirm()}
          >
            确认导入（{previewRows.length} 行）
          </Button>
        </Space>
      }
    >
      <div style={{ marginBottom: 12 }}>
        <span style={{ marginRight: 12, color: '#666' }}>导入模式</span>
        <Select
          value={mode}
          onChange={setMode}
          style={{ width: 220 }}
          options={[
            { value: 'only_add', label: '仅新增数据' },
            {
              value: 'update',
              label: matchKeys.length
                ? `按 ${matchKeys.map((k) => columns.find((c) => c.key === k)?.title || k).join('+')} 更新`
                : '更新已有数据（未配置匹配字段，等同新增）',
              disabled: !matchKeys.length,
            },
            { value: 'overwrite', label: '覆盖本地数据' },
          ]}
        />
      </div>

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={
          <span>
            请使用标准模板填写后上传。表头需与模板一致。
            <a
              style={{ marginLeft: 8 }}
              onClick={(e) => {
                e.preventDefault();
                downloadExcelTemplate(columns, `${fileName}-模板`);
              }}
            >
              下载模板
            </a>
          </span>
        }
      />

      <Upload.Dragger
        accept=".xlsx,.xls"
        maxCount={1}
        fileList={fileList}
        beforeUpload={(file) => {
          void handleFile(file);
          return false;
        }}
        onRemove={() => {
          setFileList([]);
          setPreviewRows([]);
        }}
        disabled={parsing}
        style={{ marginBottom: 16 }}
      >
        <p className="ant-upload-drag-icon">
          <CloudUploadOutlined style={{ fontSize: 40, color: '#52c41a' }} />
        </p>
        <p className="ant-upload-text">将文件拖拽到此区域，或点击添加</p>
        <p className="ant-upload-hint">支持 .xlsx / .xls</p>
      </Upload.Dragger>

      {previewRows.length > 0 && (
        <>
          <div style={{ marginBottom: 8, color: '#666' }}>
            预览前 {Math.min(50, previewRows.length)} 行（共 {previewRows.length} 行）
          </div>
          <Table
            size="small"
            rowKey={(_, i) => String(i)}
            columns={previewColumns}
            dataSource={previewRows.slice(0, 50)}
            pagination={false}
            scroll={{ x: previewColumns.length * 120, y: 280 }}
          />
        </>
      )}
    </Modal>
  );
}
