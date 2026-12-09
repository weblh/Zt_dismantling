import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Card,
  Table,
  Button,
  Form,
  Input,
  InputNumber,
  Tag,
  Modal,
  Select,
  Space,
  Upload,
  message,
  DatePicker,
} from 'antd';
import {
  ReloadOutlined,
  SearchOutlined,
  UploadOutlined,
  CopyOutlined,
  ColumnWidthOutlined,
  SendOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd/es/upload/interface';
import { makeEditColumn } from '@/components/TableEditColumn';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import dayjs from 'dayjs';

const PAGE_LIST_KEY = 'kingdee.retail-transfer';
import {
  getRetailTransferItems,
  importRetailTransfer,
  clearRetailTransferImported,
  checkRetailTransferKingdeeExists,
  batchPushRetailTransferToKingdee,
  type RetailTransferItem,
  type RetailTransferExistItem,
} from '@/api/retail-transfer';
import { useIsMobile } from '@/hooks/useIsMobile';

interface SearchForm {
  counterpartyName?: string;
  direction?: string;
  existStatus?: string;
  retailOnly?: boolean;
  tradeDateRange?: [dayjs.Dayjs, dayjs.Dayjs];
}

export default function RetailTransferPage() {
  const isMobile = useIsMobile();
  const [items, setItems] = useState<RetailTransferItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchParams, setSearchParams] = useState<SearchForm>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [importVisible, setImportVisible] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [existVisible, setExistVisible] = useState(false);
  const [existLoading, setExistLoading] = useState(false);
  const [existItems, setExistItems] = useState<RetailTransferExistItem[]>([]);
  const [existSummary, setExistSummary] = useState<string[]>([]);
  const [pushLoading, setPushLoading] = useState(false);
  const [form] = Form.useForm<SearchForm>();

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const range = searchParams.tradeDateRange;
      const res = await getRetailTransferItems({
        pageNo,
        pageSize,
        retailOnly: searchParams.retailOnly === true,
        counterpartyName: searchParams.counterpartyName,
        direction: searchParams.direction,
        existStatus: searchParams.existStatus,
        tradeDateStart: range?.[0]?.format('YYYY-MM-DD'),
        tradeDateEnd: range?.[1]?.format('YYYY-MM-DD'),
      });
      setItems(res.data.records);
      setTotal(res.data.total);
    } catch {
      message.error('加载散户流水失败');
    } finally {
      setLoading(false);
    }
  }, [pageNo, pageSize, searchParams]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleImport = async () => {
    const file = fileList[0]?.originFileObj;
    if (!file) {
      message.warning('请选择散户业务结账台账 Excel');
      return;
    }
    setImportLoading(true);
    try {
      const res = await importRetailTransfer(file);
      message.success(
        `导入完成：${res.data.sheetCount ? `${res.data.sheetCount} 个sheet ` : ''}新增 ${res.data.imported}，更新 ${res.data.updated ?? 0}（散户 ${res.data.retailCount}），跳过 ${res.data.skippedDuplicate}，无效 ${res.data.skippedInvalid}${res.data.sheetNames ? `；表：${res.data.sheetNames}` : ''}`,
      );
      setImportVisible(false);
      setFileList([]);
      setPageNo(1);
      fetchItems();
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '导入失败');
    } finally {
      setImportLoading(false);
    }
  };

  const runReverseWrite = async () => {
    // 未勾选：扫描本次导入的全部散户台账（不限当前页）
    const scopeIds = selectedRowKeys.length > 0 ? selectedRowKeys : undefined;
    if (selectedRowKeys.length === 0 && total <= 0 && items.length === 0) {
      message.warning('请先导入散户流水');
      return;
    }
    setExistVisible(true);
    setExistLoading(true);
    setExistItems([]);
    setExistSummary([]);
    try {
      const res = await checkRetailTransferKingdeeExists({
        ids: scopeIds,
        retailOnly: true,
      });
      const data = res.data;
      setExistItems(data?.items || []);
      setExistSummary(
        [
          `合计 ${data?.total ?? 0} 条：已反写转字号 ${data?.existsCount ?? 0}，未找到 ${data?.notExistsCount ?? 0}`,
          data?.kingdeeEntryCount != null
            ? `拉取金蝶分录 ${data.kingdeeEntryCount} 条` +
              (data?.kingdeeTransferPoolCount != null
                ? `（可匹配转字贷方 ${data.kingdeeTransferPoolCount} 条` +
                  (data?.kingdeePoolUnusedCount != null
                    ? `，用后剩余 ${data.kingdeePoolUnusedCount} 条）`
                    : '）')
                : '')
            : '',
          data?.kingdeePurchaseDays?.length
            ? `金蝶已有采购日：${data.kingdeePurchaseDays.join('、')}`
            : '',
          data?.notFoundByDay?.length
            ? `未找到按日：${data.notFoundByDay.join('、')}`
            : '',
          data?.notFoundBySheet?.length
            ? `未找到按sheet：${data.notFoundBySheet.join('、')}（金蝶无金额接近的采购贷方；请核对该笔是否漏录或用「写入金蝶」）`
            : '',
          data?.periodsQueried?.length ? `查询期间：${data.periodsQueried.join('、')}` : '',
          selectedRowKeys.length === 0
            ? '说明：未勾选扫全部；只按金额对照（不卡人名/日期）；议价可并入同日已入账'
            : `说明：仅反写已勾选 ${selectedRowKeys.length} 条`,
        ].filter(Boolean),
      );
      message.success(`反写完成：已有 ${data?.existsCount ?? 0}，未找到 ${data?.notExistsCount ?? 0}`);
      fetchItems();
    } catch (e: unknown) {
      message.error(e instanceof Error ? e.message : '反写失败');
    } finally {
      setExistLoading(false);
    }
  };

  /** 金蝶已有转字号的不允许再写；仅「未找到/未反写」可写 */
  const alreadyInKingdee = (record: RetailTransferItem) =>
    record.kingdeeExistStatus === 1 ||
    !!(record.kingdeeExistVoucherNo && String(record.kingdeeExistVoucherNo).trim()) ||
    !!(record.kingdeeVoucherNo && String(record.kingdeeVoucherNo).trim()) ||
    !!(record.kingdeeVoucherId && !String(record.kingdeeVoucherId).startsWith('EXIST-'));

  const canPush = (record: RetailTransferItem) =>
    record.amount != null &&
    Number(record.amount) > 0 &&
    !alreadyInKingdee(record);

  const runPushToKingdee = async () => {
    if (selectedRowKeys.length === 0) {
      message.warning('请先勾选「未找到」的台账行，再写入金蝶并反写转字号');
      return;
    }
    const selected = items.filter((i) => selectedRowKeys.includes(i.id));
    const blocked = selected.filter((i) => alreadyInKingdee(i));
    const pushable = selected.filter((i) => canPush(i));
    if (pushable.length === 0) {
      message.warning(
        blocked.length > 0
          ? `勾选的 ${blocked.length} 条金蝶已有转字号（如转19），不允许重复写入；请改勾「未找到」行`
          : '勾选行不可写入，请勾选「未找到」行',
      );
      return;
    }
    const scopeIds = pushable.map((i) => i.id);
    Modal.confirm({
      title: '写入金蝶并反写转字号？',
      content:
        `将写入 ${pushable.length} 条「未找到」台账（按过磅日；摘要=过磅日，凭证日=月末），` +
        `成功后反写转字号到列表` +
        (blocked.length > 0 ? `；已自动排除金蝶已存在 ${blocked.length} 条` : '') +
        '。',
      okText: '写入',
      onOk: async () => {
        setPushLoading(true);
        try {
          const res = await batchPushRetailTransferToKingdee(scopeIds);
          const count = res.data.itemCount ?? 0;
          const voucherLabel =
            res.data.savedMode === 'multi'
              ? res.data.voucherNumber || '-'
              : `${res.data.voucherGroup || '转'}${res.data.voucherNumber || ''}`;
          const suffix = res.data.explanation ? `；${res.data.explanation}` : '';
          message.success(`写入并反写成功：${count} 条，转字号 ${voucherLabel}${suffix}`);
          setSelectedRowKeys([]);
          fetchItems();
        } catch (e: unknown) {
          message.error(e instanceof Error ? e.message : '写入金蝶失败');
          fetchItems();
        } finally {
          setPushLoading(false);
        }
      },
    });
  };

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<RetailTransferItem | null>(null);
  const [editForm] = Form.useForm();

  const handleEdit = useCallback((record: RetailTransferItem) => {
    setEditing(record);
    editForm.setFieldsValue({
      counterpartyName: record.counterpartyName,
      amount: record.amount,
      purpose: record.purpose || record.summary || record.remark,
      direction: record.direction,
    });
    setEditOpen(true);
  }, [editForm]);

  const handleEditOk = async () => {
    const values = await editForm.validateFields();
    setItems((prev) =>
      prev.map((r) =>
        r.id === editing?.id
          ? {
              ...r,
              counterpartyName: values.counterpartyName,
              amount: values.amount,
              purpose: values.purpose,
              direction: values.direction,
            }
          : r,
      ),
    );
    message.success('修改成功（本地）');
    setEditOpen(false);
    setEditing(null);
  };

  const defaultColumns: ColumnsType<RetailTransferItem> = useMemo(
    () => [
      {
        title: '过磅日期',
        dataIndex: 'tradeTime',
        width: 170,
        render: (v?: string) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-'),
      },
      {
        title: '方向',
        dataIndex: 'direction',
        width: 80,
        render: (v: string) =>
          v === 'OUT' ? <Tag color="orange">付款</Tag> : <Tag color="blue">收款</Tag>,
      },
      {
        title: '对方单位',
        dataIndex: 'counterpartyName',
        width: 140,
        ellipsis: true,
        render: (v?: string, r?: RetailTransferItem) => (
          <Space size={4}>
            <span>{v || '-'}</span>
            {r?.retailFlag === 1 ? <Tag color="purple">散户</Tag> : null}
          </Space>
        ),
      },
      {
        title: '金额',
        dataIndex: 'amount',
        width: 110,
        align: 'right',
        render: (v?: number) => (v == null ? '-' : Number(v).toFixed(2)),
      },
      {
        title: '用途/摘要',
        key: 'purposeSummary',
        width: 160,
        ellipsis: true,
        render: (_, r) => r.purpose || r.summary || r.remark || '-',
      },
      {
        title: '转字号',
        key: 'transferVoucher',
        width: 140,
        render: (_, r) => {
          const no = r.kingdeeExistVoucherNo || r.kingdeeVoucherNo;
          if (r.kingdeeExistStatus === 1 || no) {
            return (
              <Tag color="success">
                {r.kingdeeExistVoucherWord || '转'}
                {no || ''}
              </Tag>
            );
          }
          if (r.kingdeeExistStatus === 2) {
            return <Tag color="warning">未找到</Tag>;
          }
          return <Tag>未反写</Tag>;
        },
      },
      makeEditColumn<RetailTransferItem>(handleEdit),
    ],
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
    } = useListTableConfig<RetailTransferItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 900,
  });

  return (
    <div className="page-container">
      <Card title="台账转字号（对照反写 / 写入金蝶转字）">
        <Form
          form={form}
          layout={isMobile ? 'vertical' : 'inline'}
          style={{ marginBottom: 16, rowGap: 12 }}
        >
          <Form.Item name="counterpartyName" label="对方">
            <Input allowClear placeholder="姓名" style={{ width: isMobile ? '100%' : 140 }} />
          </Form.Item>
          <Form.Item name="direction" label="方向">
            <Select
              allowClear
              style={{ width: isMobile ? '100%' : 110 }}
              options={[
                { label: '付款', value: 'OUT' },
                { label: '收款', value: 'IN' },
              ]}
            />
          </Form.Item>
          <Form.Item name="existStatus" label="反写">
            <Select
              allowClear
              style={{ width: isMobile ? '100%' : 120 }}
              options={[
                { label: '已反写', value: 'matched' },
                { label: '未反写/未找到', value: 'unmatched' },
              ]}
            />
          </Form.Item>
          <Form.Item name="retailOnly" label="范围">
            <Select
              allowClear
              placeholder="全部"
              style={{ width: isMobile ? '100%' : 120 }}
              options={[{ label: '仅散户', value: true }]}
            />
          </Form.Item>
          <Form.Item name="tradeDateRange" label="过磅日期">
            <DatePicker.RangePicker style={{ width: isMobile ? '100%' : undefined }} />
          </Form.Item>
          <Form.Item>
            <Space wrap>
              <Button
                type="primary"
                icon={<SearchOutlined />}
                onClick={async () => {
                  const values = await form.validateFields();
                  setPageNo(1);
                  setSearchParams(values);
                }}
              >
                查询
              </Button>
              <Button
                onClick={() => {
                  form.resetFields();
                  setPageNo(1);
                  setSearchParams({});
                }}
              >
                重置
              </Button>
            </Space>
          </Form.Item>
        </Form>

        <Space wrap style={{ width: '100%', marginBottom: 12 }}>
          <Button type="primary" icon={<UploadOutlined />} onClick={() => setImportVisible(true)}>
            导入台账
          </Button>
          <Button
            danger
            onClick={() => {
              Modal.confirm({
                title: '清空已导入散户台账？',
                content: '将删除本页全部导入记录，便于按「散户业务结账台账」重导。不可恢复。',
                okText: '清空',
                okButtonProps: { danger: true },
                onOk: async () => {
                  const res = await clearRetailTransferImported();
                  message.success(`已清空 ${res.data.deleted ?? 0} 条`);
                  setSelectedRowKeys([]);
                  fetchItems();
                },
              });
            }}
          >
            清空导入
          </Button>
          <Button icon={<CopyOutlined />} loading={existLoading} onClick={runReverseWrite}>
            对照转字反写
          </Button>
          <Button
            type="primary"
            icon={<SendOutlined />}
            loading={pushLoading}
            onClick={runPushToKingdee}
          >
            写入金蝶
          </Button>
          <Button icon={<ReloadOutlined />} onClick={fetchItems}>
            刷新
          </Button>
          <Button
            icon={<ColumnWidthOutlined />}
            onClick={() => {
              resetColumnSettings();
              message.success('已重置列设置');
            }}
          >
            重置列设置
          </Button>
        </Space>

        {columnVisibilityButton}
          <Table
          rowKey="id"
          loading={loading}
          columns={columns}
          components={tableComponents}
          dataSource={applyHeaderSort(items)}
          size={isMobile ? 'small' : 'middle'}
          scroll={{ x: scrollX }}
          sticky={sticky}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys as number[]),
            getCheckboxProps: (record) => ({
              disabled: alreadyInKingdee(record),
              title: alreadyInKingdee(record)
                ? `金蝶已有 ${record.kingdeeExistVoucherWord || '转'}${record.kingdeeExistVoucherNo || record.kingdeeVoucherNo || ''}，不可再写`
                : undefined,
            }),
          }}
          pagination={{
            current: pageNo,
            pageSize,
            total,
            showSizeChanger: !isMobile,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (page, size) => {
              setPageNo(page);
              setPageSize(size);
            },
          }}
        />
      </Card>

      <Modal
        title="导入散户业务结账台账"
        open={importVisible}
        onCancel={() => setImportVisible(false)}
        onOk={handleImport}
        confirmLoading={importLoading}
        destroyOnClose
      >
        <p style={{ marginBottom: 12, color: '#666' }}>
          请上传「散户业务结账台账」（含多个日期 sheet）。按单车「总价」导入。建议流程：导入 → 对照转字反写 → 勾选「未找到」→ 写入金蝶（已有转字号不可再写；写入成功后自动反写转字号）。工商/晋商流水请到「银行流水」导入。
        </p>
        <Upload
          beforeUpload={() => false}
          maxCount={1}
          accept=".xlsx,.xls"
          fileList={fileList}
          onChange={({ fileList: next }) => setFileList(next)}
        >
          <Button icon={<UploadOutlined />}>选择文件</Button>
        </Upload>
      </Modal>

      <Modal
        title="对照转字反写结果"
        open={existVisible}
        onCancel={() => setExistVisible(false)}
        footer={null}
        width={isMobile ? '100%' : 1200}
        style={{ top: 24 }}
        styles={{ body: { maxHeight: '78vh', overflow: 'auto' } }}
        destroyOnClose
      >
        {existSummary.length > 0 ? (
          <div style={{ marginBottom: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {existSummary.map((line) => (
              <div key={line} style={{ marginBottom: 4 }}>
                {line}
              </div>
            ))}
          </div>
        ) : null}
        <Table
          rowKey="id"
          loading={existLoading}
          dataSource={existItems}
          pagination={{ pageSize: 20, showTotal: (t) => `共 ${t} 条` }}
          size={isMobile ? 'small' : 'middle'}
          scroll={{ x: 1100 }}
          columns={[
            {
              title: '过磅日期',
              dataIndex: 'tradeTime',
              width: 160,
              render: (v?: string) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '-'),
            },
            { title: '对方', dataIndex: 'counterpartyName', width: 90 },
            {
              title: '金额',
              width: 150,
              render: (_, r) =>
                r.amount != null ? `${r.amountSide || ''} ${r.amount}` : '-',
            },
            {
              title: '结果',
              width: 90,
              render: (_, r) => {
                if (r.kingdeeExistStatus === 1) {
                  return (
                    <Tag color="success">
                      {r.kingdeeExistVoucherWord || '转'}
                      {r.kingdeeExistVoucherNo || ''}
                    </Tag>
                  );
                }
                if (r.kingdeeExistStatus === 2) {
                  return <Tag color="error">未找到</Tag>;
                }
                return <Tag>未检查</Tag>;
              },
            },
            {
              title: '说明',
              dataIndex: 'message',
              width: 560,
              render: (v?: string) => (
                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.5 }}>
                  {v || '-'}
                </div>
              ),
            },
          ]}
        />
      </Modal>

      <Modal
        title="编辑台账转字号"
        open={editOpen}
        onOk={handleEditOk}
        onCancel={() => { setEditOpen(false); setEditing(null); }}
        width={720}
        destroyOnClose
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="counterpartyName" label="对方单位" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="direction" label="方向" rules={[{ required: true }]}>
            <Select options={[{ label: '付款', value: 'OUT' }, { label: '收款', value: 'IN' }]} />
          </Form.Item>
          <Form.Item name="amount" label="金额" rules={[{ required: true }]}>
            <InputNumber style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="purpose" label="用途/摘要">
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
