import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Table, Button, Space, Tag, Input, Select, DatePicker, Modal, Form, Radio,
  InputNumber, message, Tooltip,
} from 'antd';
import {
  PlusOutlined, ExportOutlined, DeleteOutlined,
  HistoryOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import { type ExcelColumn, exportListRows, parseNumberCell } from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import type { ColumnsType } from 'antd/es/table';
import { makeEditColumn } from '@/components/TableEditColumn';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import EditableCell from '@/components/EditableCell';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import { getJdyBusinessData, syncJdyFinishedProductLedger } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getStoredUser } from '@/config/apps';
import {
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  setLocalBizRows,
  hydrateLocalBizRowsFromServer,
} from '@/utils/localBizStore';
import { dedupeSalesApprovalRows, mergeLocalRemoteSalesRows, upsertSalesLocalRow } from '@/utils/salesApprovalRows';
import { resolveSalesApprovalRecordKey } from '@/utils/salesApprovalRecordKey';
import { useListTableConfig, getColumnKey } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import dayjs from 'dayjs';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { resolveNextSalesCode } from '@/utils/salesCode';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const BIZ_KEY = 'finished-product-ledger';
const PAGE_LIST_KEY = 'sales.finished-product-ledger';
const DEFAULT_SORT = { key: 'submitTime', order: 'descend' as const };

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'code', title: '编号', aliases: ['流水号', '单据编号'], optional: true },
  { key: 'deliveryDate', title: '出货日期', aliases: ['出库日期', '销售日期', '日期'] },
  { key: 'syncDate', title: '过磅同步日期', aliases: ['过磅司称日期', '司称日期'], optional: true },
  { key: 'carNo', title: '车号', aliases: ['车牌号', '车牌'] },
  { key: 'receiver', title: '收货单位', aliases: ['收货方'], optional: true },
  { key: 'warehouse', title: '仓库', aliases: ['库房'], optional: true },
  { key: 'productName', title: '品名', aliases: ['产品名称', '物料名称'] },
  { key: 'model', title: '型号', aliases: ['规格', '规格型号'], optional: true },
  { key: 'grossWeight', title: '毛重', importParse: parseNumberCell, optional: true },
  { key: 'tareWeight', title: '皮重', importParse: parseNumberCell, optional: true },
  { key: 'netWeight', title: '净重', importParse: parseNumberCell, optional: true },
  { key: 'contractNo', title: '合同号', aliases: ['合同编号', '合同'], optional: true },
  {
    key: 'unitPrice',
    title: '单价',
    aliases: ['单价 (RMB/吨不含税)', '单价(RMB/吨不含税)', '单价 (RMB/吨含税)', '单价(RMB/吨含税)', 'RMB/吨'],
    importParse: parseNumberCell,
    optional: true,
  },
  {
    key: 'totalPrice',
    title: '总价',
    aliases: ['总价 （含税）', '总价(含税)', '总价 （不含税）', '总价(不含税)', '合价'],
    importParse: parseNumberCell,
    optional: true,
  },
  { key: 'customer', title: '客户', aliases: ['客户名称'], optional: true },
  { key: 'address', title: '地址', aliases: ['收货地址'], optional: true },
  { key: 'contact', title: '联系方式', aliases: ['电话', '手机号', '联系电话'], optional: true },
  { key: 'paymentStatus', title: '回款情况', aliases: ['回款状态'], optional: true },
  {
    key: 'outWeight',
    title: '出库吨重',
    aliases: ['出库重量', '出库吨'],
    importParse: parseNumberCell,
    optional: true,
  },
  {
    key: 'actualAmount',
    title: '实际到账金额',
    aliases: ['时间到账金额', '到账金额', '实收金额'],
    importParse: parseNumberCell,
    optional: true,
  },
  { key: 'description', title: '情况说明', aliases: ['说明', '备注'], optional: true },
  { key: 'submitter', title: '提交人', optional: true },
  { key: 'submitTime', title: '提交时间', optional: true },
  { key: 'updateTime', title: '更新时间', optional: true },
];


const INLINE_TEXT_KEYS = new Set([
  'carNo',
  'receiver',
  'warehouse',
  'model',
  'contractNo',
  'customer',
  'address',
  'contact',
  'description',
]);
const INLINE_NUMBER_KEYS = new Set([
  'grossWeight',
  'tareWeight',
  'netWeight',
  'unitPrice',
  'totalPrice',
  'outWeight',
  'actualAmount',
]);
const PAYMENT_STATUS_OPTIONS = [
  { label: '已回款', value: '已回款' },
  { label: '未回款', value: '未回款' },
];

const productNameColors: Record<string, string> = {
  撕碎料: 'red',
  废钢: 'green',
  底盘料: 'orange',
  铜线: 'blue',
  铝件: 'cyan',
  塑料: 'purple',
  小件: 'magenta',
  橡胶: 'gold',
  其他1: 'geekblue',
  其他3: 'lime',
};
const PRODUCT_OPTIONS = Object.keys(productNameColors).map((v) => ({ label: v, value: v }));

interface LedgerItem {
  key: string;
  dataId?: string;
  id?: number | string;
  code: string;
  deliveryDate: string;
  syncDate: string;
  carNo: string;
  receiver: string;
  warehouse: string;
  productName: string;
  productNameColor: string;
  model: string;
  grossWeight: number | string;
  tareWeight: number | string;
  netWeight: number | string;
  contractNo: string;
  unitPrice: number | string;
  totalPrice: number | string;
  customer: string;
  address: string;
  contact: string;
  paymentStatus: string;
  outWeight: number | string;
  actualAmount: number | string;
  description: string;
  submitter: string;
  submitTime: string;
  updateTime: string;
}

const mockData: LedgerItem[] = [
  {
    key: '1', code: 'XS20260803001', deliveryDate: '2026-08-03 18:34:47', syncDate: '2026-08-03 10:10:38',
    carNo: '晋A6TS98', receiver: '冯张', warehouse: '', productName: '底盘料', productNameColor: 'orange',
    model: '', grossWeight: 25.5, tareWeight: 12.3, netWeight: 13.2, contractNo: 'HT20260801',
    unitPrice: 3200, totalPrice: 42240, customer: '丰驰回收', address: '晋中市榆次区',
    contact: '13800000001', paymentStatus: '已回款', outWeight: 13.2, actualAmount: 42240,
    description: '正常销售', submitter: '张三', submitTime: '2026-08-03 18:34:47', updateTime: '2026-08-03 18:34:47'
  },
  {
    key: '2', code: 'XS20260803002', deliveryDate: '2026-08-03 18:35:44', syncDate: '2026-08-03 10:09:20',
    carNo: '晋A6TS98', receiver: '冯张', warehouse: '', productName: '橡胶', productNameColor: 'gold',
    model: '', grossWeight: 15.8, tareWeight: 8.5, netWeight: 7.3, contractNo: 'HT20260802',
    unitPrice: 2800, totalPrice: 20440, customer: '洪洞废品站', address: '临汾市洪洞县',
    contact: '13800000002', paymentStatus: '已回款', outWeight: 7.3, actualAmount: 20440,
    description: '', submitter: '张三', submitTime: '2026-08-03 18:35:44', updateTime: '2026-08-03 18:35:44'
  },
  {
    key: '3', code: 'XS20260802001', deliveryDate: '2026-08-02 18:33:57', syncDate: '2026-08-02 13:39:24',
    carNo: '晋L73813', receiver: '丰驰', warehouse: '', productName: '撕碎料', productNameColor: 'red',
    model: '', grossWeight: 32.1, tareWeight: 15.6, netWeight: 16.5, contractNo: 'HT20260803',
    unitPrice: 2500, totalPrice: 41250, customer: '华成再生', address: '太原市小店区',
    contact: '13800000003', paymentStatus: '未回款', outWeight: 16.5, actualAmount: 0,
    description: '等待客户付款', submitter: '王五', submitTime: '2026-08-02 18:33:57', updateTime: '2026-08-02 18:33:57'
  },
  {
    key: '4', code: 'XS20260801001', deliveryDate: '2026-08-01 16:34:13', syncDate: '2026-08-01 16:43:14',
    carNo: '晋L3456', receiver: '洪洞', warehouse: '', productName: '废钢', productNameColor: 'green',
    model: '', grossWeight: 28.7, tareWeight: 14.2, netWeight: 14.5, contractNo: 'HT20260804',
    unitPrice: 3800, totalPrice: 55100, customer: '冯张回收站', address: '临汾市尧都区',
    contact: '13800000004', paymentStatus: '已回款', outWeight: 14.5, actualAmount: 55100,
    description: '', submitter: '赵六', submitTime: '2026-08-01 16:34:13', updateTime: '2026-08-01 16:34:13'
  },
  {
    key: '5', code: 'XS20260731001', deliveryDate: '2026-07-31 18:21:38', syncDate: '2026-07-31 17:24:05',
    carNo: '晋JRL297', receiver: '丰驰', warehouse: '', productName: '铜线', productNameColor: 'blue',
    model: '', grossWeight: 18.3, tareWeight: 9.1, netWeight: 9.2, contractNo: 'HT20260805',
    unitPrice: 12000, totalPrice: 110400, customer: '华成再生', address: '太原市小店区',
    contact: '13800000005', paymentStatus: '已回款', outWeight: 9.2, actualAmount: 110400,
    description: '高价铜', submitter: '孙八', submitTime: '2026-07-31 18:21:38', updateTime: '2026-07-31 18:21:38'
  },
  {
    key: '6', code: 'XS20260730001', deliveryDate: '2026-07-30 15:18:03', syncDate: '2026-07-30 15:05:55',
    carNo: '晋L11155', receiver: '丰驰', warehouse: '成品库', productName: '铝件', productNameColor: 'cyan',
    model: '破碎', grossWeight: 22.4, tareWeight: 11.8, netWeight: 10.6, contractNo: 'HT20260806',
    unitPrice: 15000, totalPrice: 159000, customer: '洪洞废品站', address: '临汾市洪洞县',
    contact: '13800000006', paymentStatus: '已回款', outWeight: 10.6, actualAmount: 159000,
    description: '', submitter: '王五', submitTime: '2026-07-30 15:18:03', updateTime: '2026-07-30 15:18:03'
  },
  {
    key: '7', code: 'XS20260714001', deliveryDate: '2026-07-14 11:55:09', syncDate: '2026-07-14 09:35:12',
    carNo: '晋L11155', receiver: '华成', warehouse: '成品库', productName: '塑料', productNameColor: 'purple',
    model: '车', grossWeight: 19.6, tareWeight: 10.2, netWeight: 9.4, contractNo: 'HT20260807',
    unitPrice: 3500, totalPrice: 32900, customer: '冯张回收站', address: '临汾市尧都区',
    contact: '13800000007', paymentStatus: '未回款', outWeight: 9.4, actualAmount: 0,
    description: '等待客户付款', submitter: '孙八', submitTime: '2026-07-14 11:55:09', updateTime: '2026-07-14 11:55:09'
  },
  {
    key: '8', code: 'XS20260710001', deliveryDate: '2026-07-10 14:23:15', syncDate: '2026-07-10 10:21:33',
    carNo: '晋A6TS98', receiver: '冯张', warehouse: '', productName: '小件', productNameColor: 'magenta',
    model: '', grossWeight: 26.3, tareWeight: 13.5, netWeight: 12.8, contractNo: 'HT20260808',
    unitPrice: 4200, totalPrice: 53760, customer: '丰驰回收', address: '晋中市榆次区',
    contact: '13800000008', paymentStatus: '已回款', outWeight: 12.8, actualAmount: 53760,
    description: '', submitter: '张三', submitTime: '2026-07-10 14:23:15', updateTime: '2026-07-10 14:23:15'
  },
  {
    key: '9', code: 'XS20260705001', deliveryDate: '2026-07-05 09:15:22', syncDate: '2026-07-05 08:45:00',
    carNo: '晋L3456', receiver: '洪洞', warehouse: '', productName: '其他1', productNameColor: 'geekblue',
    model: '', grossWeight: 21.7, tareWeight: 11.0, netWeight: 10.7, contractNo: 'HT20260809',
    unitPrice: 3000, totalPrice: 32100, customer: '华成再生', address: '太原市小店区',
    contact: '13800000009', paymentStatus: '已回款', outWeight: 10.7, actualAmount: 32100,
    description: '', submitter: '赵六', submitTime: '2026-07-05 09:15:22', updateTime: '2026-07-05 09:15:22'
  },
  {
    key: '10', code: 'XS20260628001', deliveryDate: '2026-06-28 16:42:33', syncDate: '2026-06-28 14:30:15',
    carNo: '晋JRL297', receiver: '丰驰', warehouse: '', productName: '其他3', productNameColor: 'lime',
    model: '', grossWeight: 24.5, tareWeight: 12.6, netWeight: 11.9, contractNo: 'HT20260810',
    unitPrice: 2800, totalPrice: 33320, customer: '冯张回收站', address: '临汾市尧都区',
    contact: '13800000010', paymentStatus: '未回款', outWeight: 11.9, actualAmount: 0,
    description: '客户验收中', submitter: '王五', submitTime: '2026-06-28 16:42:33', updateTime: '2026-06-28 16:42:33'
  },
];

const renderValue = (val: number | string | null | undefined) => {
  if (val == null || val === '') return '-';
  if (typeof val === 'string') return val;
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(2) : '-';
};

const baseColumns: ColumnsType<LedgerItem> = [
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>编号</span>,
    dataIndex: 'code',
    width: 150,
    fixed: 'left',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>出货日期</span>,
    dataIndex: 'deliveryDate',
    width: 160,
    sorter: true,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>过磅同步日期</span>,
    dataIndex: 'syncDate',
    width: 160,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>车号</span>,
    dataIndex: 'carNo',
    width: 120,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>收货单位</span>,
    dataIndex: 'receiver',
    width: 100,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>仓库</span>,
    dataIndex: 'warehouse',
    width: 100,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>品名</span>,
    dataIndex: 'productName',
    width: 100,
    render: (val: string, record: LedgerItem) => (
      <Tag color={record.productNameColor}>{val}</Tag>
    ),
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>型号</span>,
    dataIndex: 'model',
    width: 80,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>毛重</span>,
    dataIndex: 'grossWeight',
    width: 90,
    align: 'right',
    render: renderValue,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>皮重</span>,
    dataIndex: 'tareWeight',
    width: 90,
    align: 'right',
    render: renderValue,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>净重</span>,
    dataIndex: 'netWeight',
    width: 90,
    align: 'right',
    render: renderValue,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>合同号</span>,
    dataIndex: 'contractNo',
    width: 130,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>单价(RMB/吨不含税)</span>,
    dataIndex: 'unitPrice',
    width: 160,
    align: 'right',
    render: renderValue,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>总价(含税)</span>,
    dataIndex: 'totalPrice',
    width: 130,
    align: 'right',
    render: (val: number | string) => {
      if (typeof val === 'string') return <span style={{ color: '#999' }}>{val}</span>;
      return <span style={{ color: '#f5222d' }}>{val.toLocaleString()}</span>;
    },
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>客户</span>,
    dataIndex: 'customer',
    width: 120,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>地址</span>,
    dataIndex: 'address',
    width: 140,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>联系方式</span>,
    dataIndex: 'contact',
    width: 120,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>回款情况</span>,
    dataIndex: 'paymentStatus',
    width: 100,
    render: (val: string) => (
      <Tag color={val === '已回款' ? 'green' : 'orange'}>{val}</Tag>
    ),
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>出库吨重</span>,
    dataIndex: 'outWeight',
    width: 100,
    align: 'right',
    render: renderValue,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>实际到账金额</span>,
    dataIndex: 'actualAmount',
    width: 130,
    align: 'right',
    render: (val: number | string) => {
      if (typeof val === 'string') return <span style={{ color: '#999' }}>{val}</span>;
      return val > 0 ? <span style={{ color: '#52c41a' }}>{val.toLocaleString()}</span> : '-';
    },
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>情况说明</span>,
    dataIndex: 'description',
    width: 150,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>提交人</span>,
    dataIndex: 'submitter',
    width: 100,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>提交时间</span>,
    dataIndex: 'submitTime',
    width: 160,
    sorter: true,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>更新时间</span>,
    dataIndex: 'updateTime',
    width: 160,
  },
];

const FILTER_FIELDS = [
  { key: 'code', label: '编号' },
  { key: 'deliveryDate', label: '出货日期' },
  { key: 'syncDate', label: '过磅同步日期' },
  { key: 'carNo', label: '车号' },
  { key: 'receiver', label: '收货单位' },
  { key: 'warehouse', label: '仓库' },
  { key: 'productName', label: '品名' },
  { key: 'model', label: '型号' },
  { key: 'contractNo', label: '合同编号' },
  { key: 'customer', label: '客户' },
  {
    key: 'paymentStatus',
    label: '回款情况',
    options: [
      { label: '已回款', value: '已回款' },
      { label: '未回款', value: '未回款' },
    ],
  },
  { key: 'description', label: '情况说明' },
];

const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(FILTER_FIELDS.map(({ key, label }) => [key, label])),
  grossWeight: '毛重',
  tareWeight: '皮重',
  netWeight: '净重',
  unitPrice: '单价',
  totalPrice: '总价',
  address: '地址',
  contact: '联系方式',
  outWeight: '出库吨重',
  actualAmount: '实际到账金额',
};

function salesRecordKey(
  record: Pick<LedgerItem, 'key' | 'dataId' | 'id' | 'code'> | null | undefined,
) {
  const k = resolveSalesApprovalRecordKey(record);
  return k || undefined;
}

function mapSalesRow(r: Record<string, unknown>): LedgerItem {
  const productName = String(r.productName || '');
  const code = String(r.code ?? '').trim();
  const id = r.id as number | string | undefined;
  return {
    ...(r as unknown as LedgerItem),
    key: code || String(r.key ?? id ?? ''),
    code: code || String(r.code ?? ''),
    dataId: r.dataId != null && String(r.dataId).trim() ? String(r.dataId).trim() : undefined,
    id,
    description: String(r.description ?? r.remark ?? ''),
    productName,
    productNameColor: productNameColors[productName] || String(r.productNameColor || 'default'),
  };
}

export default function FinishedProductLedger() {
  const isMobile = useIsMobile();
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

  const [dataSource, setDataSource] = useState<LedgerItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LedgerItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [form] = Form.useForm();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData('finished-product-ledger', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = ((res.data?.records || []) as Record<string, unknown>[]).map(mapSalesRow);
        setDataSource(remote);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('成品销售台账加载失败，请稍后重试');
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
  }, [keyword, reloadKey, listQuery, pageNo, pageSize]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);

  const handleAdd = async () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
    try {
      const code = await resolveNextSalesCode(
        'finished-product-ledger',
        dataSource.map((r) => r.code),
        dayjs(),
      );
      form.setFieldsValue({ code, deliveryDate: dayjs() });
    } catch {
      // 编号失败不阻断打开表单，提交时再试
    }
  };

  const toPickerDate = (value?: string | null) => {
    if (!value) return undefined;
    const d = dayjs(value);
    return d.isValid() ? d : undefined;
  };

  const handleEdit = useCallback((record: LedgerItem) => {
    setEditing(record);
    setModalOpen(true);
    // destroyOnHidden 下先打开再赋值，避免 Form 未挂载；DatePicker 必须传 dayjs
    queueMicrotask(() => {
      form.setFieldsValue({
        ...record,
        deliveryDate: toPickerDate(record.deliveryDate),
        syncDate: toPickerDate(record.syncDate),
      });
    });
  }, [form]);

  const saveInlineField = useCallback(
    async (record: LedgerItem, field: string, value: unknown) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const prevVal = (record as unknown as Record<string, unknown>)[field];
      const patch: Partial<LedgerItem> = {
        [field]: value,
        updateTime: now,
      } as Partial<LedgerItem>;
      if (field === 'productName') {
        const name = String(value ?? '');
        patch.productNameColor = productNameColors[name] || 'default';
      }
      const saved: LedgerItem = { ...record, ...patch };
      setDataSource((prev) => prev.map((row) => (row.key === record.key ? saved : row)));
      message.success({ content: '已保存', duration: 1 });
      const label = FIELD_LABELS[field] || field;
      const summary = `${label}：${String(prevVal ?? '') || '空'} → ${String(value ?? '') || '空'}`;
      const recordKey = salesRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: '更新',
            summary,
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断
        }
      }
    },
    [],
  );

  const defaultColumns: ColumnsType<LedgerItem> = useMemo(() => {
    const cols = baseColumns.map((col) => {
      const key = getColumnKey(col);
      if (key === 'productName') {
        return {
          ...col,
          render: (val: string, record: LedgerItem) => (
            <EditableCell
              type="select"
              value={val}
              options={PRODUCT_OPTIONS}
              display={<Tag color={record.productNameColor}>{val}</Tag>}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (key === 'paymentStatus') {
        return {
          ...col,
          render: (val: string, record: LedgerItem) => (
            <EditableCell
              type="select"
              value={val}
              options={PAYMENT_STATUS_OPTIONS}
              display={<Tag color={val === '已回款' ? 'green' : 'orange'}>{val}</Tag>}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (INLINE_NUMBER_KEYS.has(key)) {
        return {
          ...col,
          render: (val: number | string, record: LedgerItem) => (
            <EditableCell
              type="number"
              value={val === '' || val == null ? null : Number(val)}
              precision={2}
              display={
                key === 'totalPrice' && typeof val === 'number'
                  ? <span style={{ color: '#f5222d' }}>{val.toLocaleString()}</span>
                  : key === 'actualAmount' && typeof val === 'number' && val > 0
                    ? <span style={{ color: '#52c41a' }}>{val.toLocaleString()}</span>
                    : renderValue(val)
              }
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (INLINE_TEXT_KEYS.has(key)) {
        return {
          ...col,
          render: (val: unknown, record: LedgerItem) => (
            <EditableCell
              type="text"
              value={val}
              display={val == null || val === '' ? '' : String(val)}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      return col;
    });
    return [...cols, makeEditColumn<LedgerItem>(handleEdit)];
  }, [handleEdit, saveInlineField]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    } = useListTableConfig<LedgerItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 3600,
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

  const handleModalOk = async (saveDraft: boolean) => {
    try {
      const values = await form.validateFields();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      let code = String(values.code || '').trim();
      if (!editing) {
        code = await resolveNextSalesCode(
          'finished-product-ledger',
          dataSource.map((r) => r.code),
          values.deliveryDate || dayjs(),
        );
      }
      const payload = {
        ...values,
        code,
        deliveryDate: values.deliveryDate?.format?.('YYYY-MM-DD HH:mm:ss') || values.deliveryDate || '',
        syncDate: values.syncDate?.format?.('YYYY-MM-DD HH:mm:ss') || values.syncDate || '',
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
      };
      let saved: LedgerItem;
      if (editing) {
        saved = { ...editing, ...payload, key: code || editing.key };
        setLocalBizRows(BIZ_KEY, upsertSalesLocalRow(getLocalBizRows<LedgerItem>(BIZ_KEY), saved));
        setDataSource((prev) =>
          dedupeSalesApprovalRows(
            prev.map((r) =>
              r.key === editing.key || r.id === editing.id || (editing.code && r.code === editing.code)
                ? saved
                : r,
            ),
          ),
        );
      } else {
        const id = Date.now();
        saved = {
          ...payload,
          id,
          key: code || String(id),
        } as LedgerItem;
        setLocalBizRows(BIZ_KEY, upsertSalesLocalRow(getLocalBizRows<LedgerItem>(BIZ_KEY), saved));
        setDataSource((prev) => dedupeSalesApprovalRows([saved, ...prev]));
      }
      const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
      if (synced) {
        message.success(saveDraft ? '草稿保存成功' : editing ? '修改成功' : '提交成功');
      } else {
        message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
      }
      const recordKey = salesRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: editing ? '更新' : '创建',
            summary: `${editing ? '更新' : '创建'}成品销售台账：${saved.code || ''} ${saved.productName || ''}`.trim(),
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断主流程
        }
      }
      setEditing(null);
      setModalOpen(false);
    } catch {
      message.error('请填写必要信息');
    }
  };

  const metaRecordKey = salesRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

  
  const handleExport = () => {
    void exportListRows({
      allRows: dataSource,
      selectedRowKeys,
      columns: EXCEL_COLUMNS,
      fileName: '成品销售台账',
      fetchAllRows: () =>
        fetchAllFilteredBizRows(
          BIZ_KEY,
          { keyword: keyword || undefined, ...listQuery },
          mapSalesRow,
        ),
    });
  };


  return (
    <div className="page-container">
      <div
        style={{
          padding: '8px 16px',
          background: '#fffbe6',
          color: '#ad6800',
          borderBottom: '1px solid #ffe58f',
        }}
      >
        成品销售审批单流程「已通过」后自动写入本台账。也可手动添加；「同步」从简道云增量/全量拉取。
      </div>
      {/* 工具栏 */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '12px 16px',
        background: '#fff',
        borderBottom: '1px solid #f0f0f0',
        flexWrap: 'wrap',
        gap: 8,
      }}>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>添加</Button>
          <BusinessJdySyncButtons
            syncFn={syncJdyFinishedProductLedger}
            onSynced={() => {
              setPageNo(1);
              setReloadKey((k) => k + 1);
            }}
          />
          <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button icon={<ExportOutlined />} onClick={handleExport}>
                {selectedRowKeys.length ? `导出(${selectedRowKeys.length})` : '导出'}
              </Button>
            </Tooltip>
          <Button icon={<DeleteOutlined />} disabled={selectedRowKeys.length === 0}>删除</Button>
          <Button icon={<HistoryOutlined />}>操作记录</Button>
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

      <div style={{ padding: 16 }}>
        <Table
          columns={columns}
          components={tableComponents}
          rowKey={(r) => String(r.code || r.key || r.id)}
          dataSource={dataSource}
          loading={loading}
          rowSelection={{
            selectedRowKeys,
            onChange: setSelectedRowKeys,
          }}
          pagination={withMobilePagination(isMobile, {
            current: pageNo,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p, s) => {
              setPageNo(p);
              setPageSize(s || pageSize);
            },
          })}
          bordered
          size="middle"
          scroll={{ x: scrollX }}
          sticky={sticky}
        />
      </div>

      {/* 添加表单弹窗 */}
      <Modal
        title={null}
        open={modalOpen}
        onCancel={() => { setEditing(null); setModalOpen(false); }}
        footer={null}
        width={isMobile ? '100%' : 1280}
        destroyOnHidden
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '16px 24px' }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 24, color: '#333' }}>{editing ? '编辑成品销售台账' : '成品销售台账'}</h2>
          <Form
            form={form}
            layout="vertical"
          >
            {/* 第一行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="code"
                label="编号"
                style={{ flex: 1 }}
              >
                <Input placeholder="自动生成无需填写" disabled />
              </Form.Item>
              <Form.Item
                name="deliveryDate"
                label="出货日期"
                rules={[{ required: true, message: '请选择出货日期' }]}
                style={{ flex: 1 }}
              >
                <DatePicker showTime style={{ width: '100%' }} placeholder="请选择" />
              </Form.Item>
            </div>

            {/* 第二行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="syncDate"
                label="过磅同步日期"
                style={{ flex: 1 }}
              >
                <DatePicker showTime style={{ width: '100%' }} placeholder="请选择" />
              </Form.Item>
              <Form.Item
                name="carNo"
                label="车号"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第三行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="receiver"
                label="收货单位"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item
                name="warehouse"
                label="仓库"
                style={{ flex: 1 }}
              >
                <Select placeholder="请选择" options={[{ label: '成品库', value: '成品库' }]} />
              </Form.Item>
            </div>

            {/* 品名和型号 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="productName"
                label="品名"
                rules={[{ required: true, message: '请选择品名' }]}
                style={{ flex: 2 }}
              >
                <Radio.Group>
                  <Space orientation="vertical" size={[8, 8]}>
                    <Space wrap>
                      <Radio value="撕碎料"><Tag color="red">撕碎料</Tag></Radio>
                      <Radio value="废钢"><Tag color="green">废钢</Tag></Radio>
                      <Radio value="底盘料"><Tag color="orange">底盘料</Tag></Radio>
                      <Radio value="铜线"><Tag color="blue">铜线</Tag></Radio>
                      <Radio value="铝件"><Tag color="cyan">铝件</Tag></Radio>
                    </Space>
                    <Space wrap>
                      <Radio value="塑料"><Tag color="purple">塑料</Tag></Radio>
                      <Radio value="小件"><Tag color="magenta">小件</Tag></Radio>
                      <Radio value="橡胶"><Tag color="gold">橡胶</Tag></Radio>
                      <Radio value="其他1"><Tag color="geekblue">其他1</Tag></Radio>
                      <Radio value="其他2"><Tag color="volcano">其他2</Tag></Radio>
                    </Space>
                    <Space wrap>
                      <Radio value="其他3"><Tag color="lime">其他3</Tag></Radio>
                      <Radio value="其他4"><Tag color="amber">其他4</Tag></Radio>
                      <Radio value="其他5"><Tag color="yellow">其他5</Tag></Radio>
                      <Radio value="其他6"><Tag color="pink">其他6</Tag></Radio>
                    </Space>
                  </Space>
                </Radio.Group>
              </Form.Item>
              <Form.Item
                name="model"
                label="型号"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第四行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="grossWeight"
                label="毛重"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="tareWeight"
                label="皮重"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="netWeight"
                label="净重"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="contractNo"
                label="合同编号"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第五行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="unitPrice"
                label="单价(RMB/吨不含税)"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="totalPrice"
                label="总价(含税)"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="customer"
                label="客户"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item
                name="address"
                label="地址"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第六行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="contact"
                label="联系方式"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item
                name="paymentStatus"
                label="回款情况"
                style={{ flex: 1 }}
              >
                <Select placeholder="请选择" options={[
                  { label: '已回款', value: '已回款' },
                  { label: '未回款', value: '未回款' },
                ]} />
              </Form.Item>
              <Form.Item
                name="outWeight"
                label="出库吨重"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="actualAmount"
                label="实际到账金额"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
            </div>

            {/* 情况说明 */}
            <Form.Item
              name="description"
              label="情况说明"
              style={{ marginBottom: 24 }}
            >
              <Input.TextArea rows={4} placeholder="请输入情况说明" />
            </Form.Item>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 24,
                padding: '12px 0 20px',
                borderTop: '1px solid #f0f0f0',
                color: '#666',
                fontSize: 13,
              }}
            >
              <span>
                <span style={{ color: '#999' }}>提交人</span>
                <span style={{ marginLeft: 8, color: '#1890ff' }}>{formMeta.submitter}</span>
              </span>
              <span>
                <span style={{ color: '#999' }}>提交时间</span>
                <span style={{ marginLeft: 8 }}>{formMeta.submitTime}</span>
              </span>
              <span>
                <span style={{ color: '#999' }}>更新时间</span>
                <span style={{ marginLeft: 8 }}>{formMeta.updateTime}</span>
              </span>
            </div>

            {/* 底部按钮 */}
            <div style={{ display: 'flex', gap: 16, paddingTop: 8, borderTop: '1px solid #f0f0f0' }}>
              <Button type="primary" size="large" onClick={() => handleModalOk(false)}>提交</Button>
              <Button size="large" onClick={() => handleModalOk(true)}>保存草稿</Button>
            </div>
          </Form>
          </div>
          {!isMobile && (
            <div style={{ width: 280, flexShrink: 0, padding: '16px 16px 16px 0' }} key={`${metaRecordKey || 'new'}-${metaTick}`}>
              <BizRecordSidePanel bizKey={BIZ_KEY} recordKey={metaRecordKey} height={520} />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
