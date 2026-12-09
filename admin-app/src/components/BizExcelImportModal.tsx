import { useMemo, useState } from 'react';
import { Modal, Upload, Button, Space, Select, Table, Alert, Checkbox } from 'antd';
import { CloudUploadOutlined } from '@ant-design/icons';
import type { UploadFile } from 'antd/es/upload/interface';
import {
  type ExcelColumn,
  type ImportMode,
  downloadExcelTemplate,
  parseExcelFileDetailed,
} from '@/utils/excelIo';
import { appMessage as message } from '@/components/AntdAppBridge';

/** 导入确认时的附加选项（兼容旧版只传 rows + mode） */
export type BizExcelImportOptions = {
  /** 导入后批量发起审批流程 */
  triggerProcess: boolean;
};

type Props = {
  open: boolean;
  onCancel: () => void;
  columns: ExcelColumn[];
  /** 模板/默认文件名前缀 */
  fileName: string;
  /** 更新模式下用于匹配已有行的字段 key */
  matchKeys?: string[];
  /**
   * 是否展示「导入触发流程」并在确认时传入 options.triggerProcess。
   * 审批类单据建议开启；基础资料等无流程的模块保持默认 false。
   */
  enableTriggerProcess?: boolean;
  /** 打开弹窗时是否默认勾选触发流程 */
  defaultTriggerProcess?: boolean;
  /** 勾选触发流程时的最大导入行数（与简道云一致默认 300） */
  processRowLimit?: number;
  /** 可选：静态标准模板地址（优先于按列生成的空模板） */
  templateUrl?: string;
  /** 提示文案（补充业务规则，如散户/大板车） */
  tipExtra?: string;
  onImport: (
    rows: Record<string, unknown>[],
    mode: ImportMode,
    options?: BizExcelImportOptions,
  ) => void | Promise<void>;
};

export default function BizExcelImportModal({
  open,
  onCancel,
  columns,
  fileName,
  matchKeys = [],
  enableTriggerProcess = false,
  defaultTriggerProcess = true,
  processRowLimit = 300,
  templateUrl,
  tipExtra,
  onImport,
}: Props) {
  const [mode, setMode] = useState<ImportMode>('only_add');
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[]>([]);
  const [matchedKeys, setMatchedKeys] = useState<string[]>([]);
  const [missingRequiredTitles, setMissingRequiredTitles] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [triggerProcess, setTriggerProcess] = useState(defaultTriggerProcess);

  const reset = () => {
    setFileList([]);
    setPreviewRows([]);
    setMatchedKeys([]);
    setMissingRequiredTitles([]);
    setMode('only_add');
    setParsing(false);
    setImporting(false);
    setTriggerProcess(defaultTriggerProcess);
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
      const result = await parseExcelFileDetailed(file, columns);
      if (!result.rows.length) {
        message.warning('未解析到有效数据行，请检查表头是否与模板一致');
      }
      setPreviewRows(result.rows);
      setMatchedKeys(result.matchedKeys);
      setMissingRequiredTitles(result.missingRequiredTitles);
      setFileList([{ uid: '-1', name: file.name, status: 'done' }]);
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '解析 Excel 失败');
      setPreviewRows([]);
      setMatchedKeys([]);
      setMissingRequiredTitles([]);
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
    const willTrigger = enableTriggerProcess && triggerProcess;
    if (willTrigger && previewRows.length > processRowLimit) {
      message.error(`导入触发流程时最多 ${processRowLimit} 条，当前 ${previewRows.length} 条，请拆分后导入`);
      return;
    }
    setImporting(true);
    try {
      await onImport(previewRows, mode, { triggerProcess: willTrigger });
      handleClose();
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '导入失败');
    } finally {
      setImporting(false);
    }
  };

  const matchedColumns = useMemo(
    () => columns.filter((c) => matchedKeys.includes(c.key)),
    [columns, matchedKeys],
  );

  /** 预览：展示全部已匹配表头的列（含空值列如磅单号），横向滚动查看 */
  const previewColumns = (matchedColumns.length ? matchedColumns : columns.slice(0, 8)).map(
    (c) => ({
      title: c.title,
      dataIndex: c.key,
      key: c.key,
      ellipsis: true,
      width: 120,
      render: (v: unknown) => (v == null || v === '' ? '-' : String(v)),
    }),
  );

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
            {enableTriggerProcess && triggerProcess ? '并发起流程' : ''}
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

      {enableTriggerProcess && (
        <div style={{ marginBottom: 12 }}>
          <Checkbox
            checked={triggerProcess}
            onChange={(e) => setTriggerProcess(e.target.checked)}
          >
            导入触发流程
          </Checkbox>
          <div style={{ marginTop: 4, color: '#8c8c8c', fontSize: 12 }}>
            勾选后将为每条新增数据自动发起审批；单次最多 {processRowLimit} 条。
          </div>
        </div>
      )}

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title={
          <span>
            请使用标准模板填写后上传。表头可与简道云导出名称兼容。
            {tipExtra ? <span style={{ marginLeft: 4 }}>{tipExtra}</span> : null}
            <a
              style={{ marginLeft: 8 }}
              href={templateUrl || undefined}
              download={templateUrl ? `${fileName}-数据模板.xlsx` : undefined}
              onClick={(e) => {
                if (templateUrl) return;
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
          setMatchedKeys([]);
          setMissingRequiredTitles([]);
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
            已匹配表头 {matchedKeys.length} 列；预览前 {Math.min(50, previewRows.length)} 行（共{' '}
            {previewRows.length} 行）
            {enableTriggerProcess && triggerProcess && previewRows.length > processRowLimit && (
              <span style={{ color: '#ff4d4f', marginLeft: 8 }}>
                已超过流程导入上限 {processRowLimit} 条
              </span>
            )}
          </div>
          {missingRequiredTitles.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 8 }}
              title={`缺少必要列表头：${missingRequiredTitles.join('、')}`}
            />
          ) : (
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 8 }}
              title="业务字段已匹配。编号/提交人/时间等可由系统自动补齐；空单元格（如磅单号）导入后仍为空。"
            />
          )}
          <Table
            size="small"
            rowKey="__previewKey"
            columns={previewColumns}
            dataSource={previewRows.slice(0, 50).map((row, i) => ({
              ...row,
              __previewKey: `preview-${i}`,
            }))}
            pagination={false}
            scroll={{ x: Math.max(720, previewColumns.length * 120), y: 280 }}
          />
        </>
      )}
    </Modal>
  );
}
