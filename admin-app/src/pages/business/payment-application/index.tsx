import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { findPayeeBySelectValue } from '@/utils/payeeStore';
import DictSelect from '@/components/DictSelect';
import BizLinkDataModal from '@/components/BizLinkDataModal';
import PaymentDetailDrawer, {
  ImageStack,
  type PaymentDetailRecord,
} from '@/components/PaymentDetailDrawer';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import { getStoredUser, isBargainApp } from '@/config/apps';
import { useListTableConfig } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import { getJdyBusinessData, syncJdyPaymentApplication } from '@/api/jdy';
import { submitPaymentApplication } from '@/api/paymentApplication';
import { printPaymentApplication } from '@/utils/printPaymentApplication';
import { calcSettlementTotalPrice } from '@/utils/settlementTotalPrice';
import {
  repairSettlementTotalPrice,
  TOTAL_PRICE_FP_REPAIR_FLAG,
} from '@/utils/repairSettlementTotalPrice';
import BizExcelImportModal from '@/components/BizExcelImportModal';
import {
  batchStartImportProcesses,
  withImportProcessFields,
} from '@/utils/bizImportProcess';
import {
  addLocalBizRow,
  flushBizLocalServerSync,
  formatBizDateTime,
  getLocalBizRows,
  hydrateLocalBizRowsFromServer,
  setLocalBizRows,
  upsertLocalBizRow,
} from '@/utils/localBizStore';
import { moveBizRowsToRecycleBin } from '@/utils/bizSoftDelete';
import { useMenuAccess } from '@/contexts/MenuAccessContext';
import {
  type ExcelColumn,
  type ImportMode,
  exportListRows,
  mergeImportedRows,
} from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import {
  Alert,
  Card,
  Table,
  Input,
  Button,
  Space,
  Tag,
  message,
  Modal,
  Form,
  Select,
  Radio,
  Upload,
  Row,
  Col,
  Tooltip,
} from 'antd';
import {
  PlusOutlined,
  ImportOutlined,
  ExportOutlined,
  DeleteOutlined,
  FullscreenOutlined,
  UploadOutlined,
  MinusCircleOutlined,
  PrinterOutlined,
  ColumnWidthOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import { makeEditColumn } from '@/components/TableEditColumn';
import QrPhotoUpload from '@/components/QrPhotoUpload';
import { collectUploadImages } from '@/utils/h5Upload';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const PAGE_LIST_KEY = 'business.payment-application';
const DEFAULT_SORT = { key: 'date', order: 'descend' as const };
const BIZ_KEY = 'payment-application';

const PAYMENT_EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'processStatus', title: '流程状态' },
  { key: 'date', title: '日期' },
  { key: 'applicant', title: '申请人' },
  { key: 'department', title: '部门' },
  { key: 'totalAmount', title: '合计金额(小写)' },
  { key: 'totalAmountCapital', title: '合计金额(大写)' },
  { key: 'vehicleCount', title: '车辆数量' },
  { key: 'totalTonnage', title: '总吨位' },
  { key: 'paymentAccount', title: '付款账户' },
  { key: 'paymentMethod', title: '付款方式' },
  { key: 'payeeName1', title: '收款单位1' },
  { key: 'payeeAccount1', title: '收款账号1' },
  { key: 'bankName1', title: '开户行1' },
  { key: 'bankAccount1', title: '银行账号1' },
  { key: 'paymentReason', title: '付款事由' },
  { key: 'currentNode', title: '当前节点' },
  { key: 'currentHandler', title: '当前负责人' },
  { key: 'submitter', title: '提交人' },
  { key: 'submitTime', title: '提交时间' },
  { key: 'updateTime', title: '更新时间' },
];

interface PaymentDetailItem {
  key: number;
  serialNo: number;
  /** 关联散户结账本地 id */
  settlementId?: string;
  /** 关联散户结账 dataId（镜像） */
  settlementDataId?: string;
  vehicleVin: string;
  overweightDate: string;
  plateNo: string;
  vehicleType: string;
  vehicleModel: string;
  supplier: string;
  salesman: string;
  returnLocation: string;
  tonnage: string;
  iron: string;
  aluminum: string;
  ternary: string;
  battery: string;
  kgDiff: string;
  deductNetWeight: string;
  deductBattery: string;
  goodCondition: string;
  deductTwoBox: string;
  deductBreadBox: string;
  deductIronRing: string;
  deductDiesel: string;
  selfDelivery: string;
  deductSmallParts: string;
  unitPrice: string;
  totalPrice: string;
  remark: string;
}

interface PaymentApplicationItem {
  id: number;
  dataId?: string;
  date: string;
  applicant: string;
  department: string;
  details: PaymentDetailItem[];
  totalAmount: string;
  totalAmountCapital: string;
  vehicleCount: number;
  totalTonnage: string;
  paymentAccount: string;
  paymentMethod: string;
  payeeName1: string;
  payeeAccount1: string;
  bankName1: string;
  bankAccount1: string;
  image: string;
  images?: string[];
  payeeName2: string;
  payeeAccount2: string;
  bankName2: string;
  bankAccount2: string;
  attachment: string;
  attachments?: string[];
  paymentReason: string;
  paymentReceipt: string | string[];
  submitter: string;
  submitTime: string;
  updateTime: string;
  processStatus: string;
  branch?: string;
  dingtalkProcessInstanceId?: string;
  currentNode: string;
  currentHandler: string;
}

const FILTER_FIELDS = [
  { key: 'processStatus', label: '流程状态' },
  { key: 'date', label: '日期' },
  { key: 'applicant', label: '申请人' },
  { key: 'department', label: '部门单选' },
  { key: 'vehicleVin', label: '编号' },
  { key: 'plateNo', label: '车牌号' },
  { key: 'supplier', label: '供应商' },
  { key: 'totalAmount', label: '合计金额(小写)' },
  { key: 'paymentAccount', label: '付款账户' },
  { key: 'paymentMethod', label: '付款方式' },
  { key: 'payeeName1', label: '收款单位1' },
  { key: 'paymentReason', label: '付款事由' },
  { key: 'currentNode', label: '当前节点' },
  { key: 'currentHandler', label: '当前负责人' },
];

/** 明细字段摊平到行上，便于勾选字段模糊搜索 */
function withFilterFlat(row: PaymentApplicationItem) {
  const details = row.details || [];
  return {
    ...row,
    vehicleVin: details.map((d) => d.vehicleVin).filter(Boolean).join(' '),
    plateNo: details.map((d) => d.plateNo).filter(Boolean).join(' '),
    supplier: details.map((d) => d.supplier).filter(Boolean).join(' '),
    processStatus:
      row.processStatus === 'completed' || row.processStatus === '流转完成'
        ? '流转完成'
        : row.processStatus === 'rejected' || row.processStatus === '已驳回'
          ? '已驳回'
          : row.processStatus === 'processing' || row.processStatus === '处理中'
            ? '进行中'
            : row.processStatus || '进行中',
    paymentAccount:
      row.paymentAccount === 'big'
        ? '大账户'
        : row.paymentAccount === 'small'
          ? '小账户'
          : row.paymentAccount,
    paymentMethod:
      ({ cash: '现金', bank: '电汇', transfer: '承兑' } as Record<string, string>)[
        row.paymentMethod
      ] || row.paymentMethod,
  };
}

function str(v: unknown): string {
  return v == null ? '' : String(v);
}

function toNumber(v: unknown): number {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

/** 金额转人民币大写 */
function amountToChinese(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) return '人民币零元整';
  const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  const units = ['', '拾', '佰', '仟'];
  const bigUnits = ['', '万', '亿'];
  const neg = amount < 0;
  const abs = Math.abs(amount);
  const yuan = Math.floor(abs + 1e-8);
  const fen = Math.round((abs - yuan) * 100);

  const section = (n: number) => {
    let s = '';
    let zero = false;
    for (let i = 0; i < 4 && n > 0; i++) {
      const d = n % 10;
      if (d === 0) {
        if (!zero && s) {
          s = digits[0] + s;
          zero = true;
        }
      } else {
        s = digits[d] + units[i] + s;
        zero = false;
      }
      n = Math.floor(n / 10);
    }
    return s.replace(/零+$/, '');
  };

  let intPart = '';
  let rest = yuan;
  let bi = 0;
  while (rest > 0) {
    const seg = rest % 10000;
    if (seg === 0) {
      if (intPart && !intPart.startsWith(digits[0])) intPart = digits[0] + intPart;
    } else {
      intPart = section(seg) + bigUnits[bi] + intPart;
    }
    rest = Math.floor(rest / 10000);
    bi++;
  }
  intPart = intPart.replace(/零+/g, '零').replace(/零+$/, '') || '零';

  let out = `人民币${intPart}元`;
  if (fen === 0) {
    out += '整';
  } else {
    const jiao = Math.floor(fen / 10);
    const f = fen % 10;
    if (jiao > 0) out += `${digits[jiao]}角`;
    else if (f > 0) out += '零';
    if (f > 0) out += `${digits[f]}分`;
  }
  return neg ? `负${out}` : out;
}

function summarizeDetails(items: PaymentDetailItem[]) {
  const filled = items.filter(
    (d) =>
      d.vehicleVin ||
      d.plateNo ||
      (d.totalPrice != null && d.totalPrice !== '') ||
      (d.unitPrice != null && d.unitPrice !== ''),
  );
  const totalAmount = filled.reduce((sum, d) => sum + toNumber(d.totalPrice), 0);
  const totalTonnage = filled.reduce((sum, d) => sum + toNumber(d.tonnage), 0);
  // 有明细时合计可为 0（单价为 0 的有效结账）；无明细才空
  const amountStr =
    filled.length === 0
      ? ''
      : Number.isInteger(totalAmount)
        ? String(totalAmount)
        : totalAmount.toFixed(2);
  return {
    totalAmount: amountStr,
    totalAmountCapital: amountStr !== '' ? amountToChinese(totalAmount) : '',
    vehicleCount: filled.length,
    totalTonnage:
      filled.length === 0
        ? ''
        : Number.isInteger(totalTonnage)
          ? String(totalTonnage)
          : totalTonnage.toFixed(2),
  };
}

function normalizeDetail(d: Record<string, unknown>, i: number): PaymentDetailItem {
  return {
    key: Number(d.key) || i + 1,
    serialNo: Number(d.serialNo) || i + 1,
    settlementId: str(d.settlementId) || undefined,
    settlementDataId: str(d.settlementDataId) || undefined,
    vehicleVin: str(d.vehicleVin),
    overweightDate: str(d.overweightDate),
    plateNo: str(d.plateNo),
    vehicleType: str(d.vehicleType),
    vehicleModel: str(d.vehicleModel),
    supplier: str(d.supplier),
    salesman: str(d.salesman),
    returnLocation: str(d.returnLocation),
    tonnage: str(d.tonnage),
    iron: str(d.iron),
    aluminum: str(d.aluminum),
    ternary: str(d.ternary),
    battery: str(d.battery),
    kgDiff: str(d.kgDiff),
    deductNetWeight: str(d.deductNetWeight),
    deductBattery: str(d.deductBattery),
    goodCondition: str(d.goodCondition),
    deductTwoBox: str(d.deductTwoBox),
    deductBreadBox: str(d.deductBreadBox),
    deductIronRing: str(d.deductIronRing),
    deductDiesel: str(d.deductDiesel),
    selfDelivery: str(d.selfDelivery),
    deductSmallParts: str(d.deductSmallParts),
    unitPrice: str(d.unitPrice),
    totalPrice: str(d.totalPrice),
    remark: str(d.remark),
  };
}

function toUrlList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(str).filter(Boolean);
  if (raw == null || raw === '') return [];
  return [str(raw)].filter(Boolean);
}

/** 提交付款申请后：本机散户结账同步标为已结账 */
async function markLocalSettlementsSettled(details: PaymentDetailItem[]) {
  const ids = new Set(
    details.map((d) => str(d.settlementId)).filter(Boolean),
  );
  const dataIds = new Set(
    details.map((d) => str(d.settlementDataId)).filter(Boolean),
  );
  const codes = new Set(
    details.map((d) => str(d.vehicleVin)).filter(Boolean),
  );
  if (!ids.size && !dataIds.size && !codes.size) return;

  const now = formatBizDateTime();
  const rows = getLocalBizRows<{
    id: number;
    dataId?: string;
    code?: string;
    settlementStatus?: string;
  }>('settlement');
  const touched: typeof rows = [];
  for (const row of rows) {
    const hit =
      ids.has(String(row.id)) ||
      (row.dataId != null && dataIds.has(String(row.dataId))) ||
      (row.code != null && codes.has(String(row.code).trim()));
    if (!hit) continue;
    if (row.settlementStatus === 'settled' || row.settlementStatus === '已结账') continue;
    const next = {
      ...row,
      settlementStatus: 'settled',
      updateTime: now,
    };
    upsertLocalBizRow('settlement', next);
    touched.push(next);
  }
  if (touched.length) {
    await flushBizLocalServerSync('settlement', touched);
  }
}

function normalizeRow(raw: Record<string, unknown>): PaymentApplicationItem {
  const detailsRaw = Array.isArray(raw.details) ? raw.details : [];
  const images = toUrlList(raw.images ?? raw.image);
  const paymentReceipt = toUrlList(raw.paymentReceipt);
  const status = str(raw.processStatus);
  return {
    id: Number(raw.id) || 0,
    dataId: raw.dataId ? str(raw.dataId) : undefined,
    date: str(raw.date).slice(0, 10),
    applicant: str(raw.applicant),
    department: str(raw.department),
    details: detailsRaw.map((d, i) => normalizeDetail((d || {}) as Record<string, unknown>, i)),
    totalAmount: str(raw.totalAmount),
    totalAmountCapital: str(raw.totalAmountCapital),
    vehicleCount: Number(raw.vehicleCount) || detailsRaw.length,
    totalTonnage: str(raw.totalTonnage),
    paymentAccount: str(raw.paymentAccount),
    paymentMethod: str(raw.paymentMethod),
    payeeName1: str(raw.payeeName1),
    payeeAccount1: str(raw.payeeAccount1),
    bankName1: str(raw.bankName1),
    bankAccount1: str(raw.bankAccount1),
    image: images[0] || '',
    images,
    payeeName2: str(raw.payeeName2),
    payeeAccount2: str(raw.payeeAccount2),
    bankName2: str(raw.bankName2),
    bankAccount2: str(raw.bankAccount2),
    attachment: str(raw.attachment),
    attachments: toUrlList(raw.attachments ?? raw.attachment),
    paymentReason: str(raw.paymentReason),
    paymentReceipt,
    submitter: str(raw.submitter),
    submitTime: str(raw.submitTime),
    updateTime: str(raw.updateTime),
    processStatus:
      status === 'completed' || status === '1' || status === '流转完成' ? 'completed' : status || 'processing',
    currentNode: str(raw.currentNode),
    currentHandler: str(raw.currentHandler),
    branch: str(raw.branch) || undefined,
    dingtalkProcessInstanceId: str(raw.dingtalkProcessInstanceId) || undefined,
  };
}

const paymentDetailColumns: ColumnsType<PaymentDetailItem> = [
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>序号</span>,
    dataIndex: 'serialNo',
    width: 80,
    fixed: 'left',
    render: (_: unknown, record: PaymentDetailItem) => (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span>{record.serialNo}</span>
        <MinusCircleOutlined
          style={{ color: '#ff4d4f', cursor: 'pointer', fontSize: 14 }}
          onClick={() => {}}
        />
      </div>
    ),
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>编号</span>, dataIndex: 'vehicleVin', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>过磅日期</span>, dataIndex: 'overweightDate', width: 110 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>车牌号</span>, dataIndex: 'plateNo', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>车辆类型</span>, dataIndex: 'vehicleType', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>车辆型号</span>, dataIndex: 'vehicleModel', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>供应商</span>, dataIndex: 'supplier', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>业务员</span>, dataIndex: 'salesman', width: 90 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>回车地</span>, dataIndex: 'returnLocation', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>吨位</span>, dataIndex: 'tonnage', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>铁</span>, dataIndex: 'iron', width: 70 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>铝</span>, dataIndex: 'aluminum', width: 70 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>三元</span>, dataIndex: 'ternary', width: 70 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>电瓶</span>, dataIndex: 'battery', width: 70 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>公斤差</span>, dataIndex: 'kgDiff', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣净重</span>, dataIndex: 'deductNetWeight', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣电瓶</span>, dataIndex: 'deductBattery', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>车况较好</span>, dataIndex: 'goodCondition', width: 90 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣两厢</span>, dataIndex: 'deductTwoBox', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣面包斗斗</span>, dataIndex: 'deductBreadBox', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣铁圈</span>, dataIndex: 'deductIronRing', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣柴油</span>, dataIndex: 'deductDiesel', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>自送</span>, dataIndex: 'selfDelivery', width: 70 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>扣小件</span>, dataIndex: 'deductSmallParts', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>单价</span>, dataIndex: 'unitPrice', width: 80 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>总价</span>, dataIndex: 'totalPrice', width: 90 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>备注</span>, dataIndex: 'remark', width: 100 },
];

function renderProcessStatusTag(val?: string) {
  if (val === 'completed' || val === '流转完成') {
    return (
      <Tag color="green" style={{ borderRadius: 10, padding: '2px 10px', marginInlineEnd: 0 }}>
        流转完成
      </Tag>
    );
  }
  if (val === 'rejected' || val === '已驳回') {
    return (
      <Tag color="red" style={{ borderRadius: 10, padding: '2px 10px', marginInlineEnd: 0 }}>
        已驳回
      </Tag>
    );
  }
  return (
    <Tag color="orange" style={{ borderRadius: 10, padding: '2px 10px', marginInlineEnd: 0 }}>
      进行中
    </Tag>
  );
}

const baseColumns: ColumnsType<PaymentApplicationItem> = [
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>流程状态</span>,
    dataIndex: 'processStatus',
    width: 100,
    fixed: 'left',
    render: (val: string) => renderProcessStatusTag(val),
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>日期</span>, dataIndex: 'date', width: 110, fixed: 'left' },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>申请人</span>,
    dataIndex: 'applicant',
    width: 120,
    fixed: 'left',
    render: (val: string) => <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val}</span>,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>部门单选</span>,
    dataIndex: 'department',
    width: 120,
    fixed: 'left',
    render: (val: string) => <span style={{ color: '#1890ff', cursor: 'pointer' }}>{val}</span>,
  },
  {
    title: '付款明细',
    dataIndex: 'details',
    width: 2600,
    render: (details: PaymentDetailItem[]) => (
      <div style={{ overflowX: 'auto' }}>
        <Table
          rowKey="key"
          columns={paymentDetailColumns}
          dataSource={details}
          pagination={false}
          size="small"
          scroll={{ x: 2600 }}
          bordered
        />
      </div>
    ),
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>合计金额(小写)</span>, dataIndex: 'totalAmount', width: 120, align: 'right' },
  { title: <span style={{ whiteSpace: 'nowrap' }}>合计金额(大写)</span>, dataIndex: 'totalAmountCapital', width: 180 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>车辆数量</span>, dataIndex: 'vehicleCount', width: 90 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>总吨位</span>, dataIndex: 'totalTonnage', width: 90 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>付款账户</span>,
    dataIndex: 'paymentAccount',
    width: 100,
    render: (val: string) => {
      if (val === 'big' || val === '大账户') return '大账户';
      if (val === 'small' || val === '小账户') return '小账户';
      return val || '-';
    },
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>付款方式</span>,
    dataIndex: 'paymentMethod',
    width: 100,
    render: (val: string) => {
      const map: Record<string, string> = { cash: '现金', bank: '电汇', transfer: '承兑' };
      return map[val] || val || '-';
    },
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>收款单位1</span>, dataIndex: 'payeeName1', width: 140 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>收款账号1</span>, dataIndex: 'payeeAccount1', width: 120 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>开户行1</span>, dataIndex: 'bankName1', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>银行账号1</span>, dataIndex: 'bankAccount1', width: 120 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>图片</span>,
    dataIndex: 'images',
    width: 140,
    render: (_: unknown, record: PaymentApplicationItem) => (
      <ImageStack urls={record.images?.length ? record.images : record.image} />
    ),
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>附件</span>,
    dataIndex: 'attachment',
    width: 100,
    render: (_: unknown, record: PaymentApplicationItem) => {
      const list = record.attachments?.length ? record.attachments : toUrlList(record.attachment);
      return list.length ? `${list.length} 个` : '-';
    },
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>付款事由</span>, dataIndex: 'paymentReason', width: 120 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>付款回执单</span>,
    dataIndex: 'paymentReceipt',
    width: 140,
    render: (val: string | string[]) => <ImageStack urls={val} />,
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>提交人</span>, dataIndex: 'submitter', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>提交时间</span>, dataIndex: 'submitTime', width: 170 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>更新时间</span>, dataIndex: 'updateTime', width: 170 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>当前节点</span>, dataIndex: 'currentNode', width: 120 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>当前负责人</span>, dataIndex: 'currentHandler', width: 120 },
];

export default function PaymentApplicationPage() {
  const isMobile = useIsMobile();
  const { canDeleteBiz } = useMenuAccess();
  const canDelete = canDeleteBiz('payment-application');
  const [searchParams, setSearchParams] = useSearchParams();
  const [dataSource, setDataSource] = useState<PaymentApplicationItem[]>([]);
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
  const [submitting, setSubmitting] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentApplicationItem | null>(null);
  const [imageFileList, setImageFileList] = useState<UploadFile[]>([]);
  const [receiptFileList, setReceiptFileList] = useState<UploadFile[]>([]);
  const [detailLinkModalOpen, setDetailLinkModalOpen] = useState(false);
  const [settlementPickerRowKey, setSettlementPickerRowKey] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<PaymentApplicationItem | null>(null);
  const [autoShowProcess, setAutoShowProcess] = useState(false);
  const [addForm] = Form.useForm();

  // 首次打开：修正浮点截断少 1 元的历史总价，并写数据日志
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (localStorage.getItem(TOTAL_PRICE_FP_REPAIR_FLAG) === '1') return;
      } catch {
        // continue
      }
      try {
        const result = await repairSettlementTotalPrice();
        try {
          localStorage.setItem(TOTAL_PRICE_FP_REPAIR_FLAG, '1');
        } catch {
          // ignore
        }
        if (cancelled) return;
        const n = result.settlementUpdated + result.paymentUpdated;
        if (n > 0) {
          message.success(
            `已修正总价 ${n} 条（结账 ${result.settlementUpdated} / 付款 ${result.paymentUpdated}）`,
          );
          setReloadKey((k) => k + 1);
        }
      } catch {
        // 静默
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (pageNo === 1) {
          await hydrateLocalBizRowsFromServer<PaymentApplicationItem>(BIZ_KEY);
        }
        if (cancelled) return;
        const res = await getJdyBusinessData('payment-application', {
          pageNo,
          pageSize,
          keyword: keyword || undefined,
          ...listQuery,
        });
        if (cancelled) return;
        const remote = (res.data?.records || []).map((r) =>
          normalizeRow(r as Record<string, unknown>),
        );
        setDataSource(remote);
        setTotal(res.data?.total || 0);
      } catch {
        if (!cancelled) {
          message.error('付款申请加载失败，请稍后重试或先点「同步」');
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

  // 与业务结账一致：输入防抖走服务端 keyword，勾选字段在当前页结果上再模糊
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchValue.trim();
      if (next === keyword) return;
      setPageNo(1);
      setKeyword(next);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchValue, keyword]);

  const filterFlatRows = useMemo(
    () => dataSource.map(withFilterFlat),
    [dataSource],
  );


  const [detailItems, setDetailItems] = useState<PaymentDetailItem[]>([
    {
      key: 1,
      serialNo: 1,
      vehicleVin: '',
      overweightDate: '',
      plateNo: '',
      vehicleType: '',
      vehicleModel: '',
      supplier: '',
      salesman: '',
      returnLocation: '',
      tonnage: '',
      iron: '',
      aluminum: '',
      ternary: '',
      battery: '',
      kgDiff: '',
      deductNetWeight: '',
      deductBattery: '',
      goodCondition: '',
      deductTwoBox: '',
      deductBreadBox: '',
      deductIronRing: '',
      deductDiesel: '',
      selfDelivery: '',
      deductSmallParts: '',
      unitPrice: '',
      totalPrice: '',
      remark: '',
    },
  ]);


  const emptyDetailItem = (): PaymentDetailItem => ({
    key: 1,
    serialNo: 1,
    vehicleVin: '',
    overweightDate: '',
    plateNo: '',
    vehicleType: '',
    vehicleModel: '',
    supplier: '',
    salesman: '',
    returnLocation: '',
    tonnage: '',
    iron: '',
    aluminum: '',
    ternary: '',
    battery: '',
    kgDiff: '',
    deductNetWeight: '',
    deductBattery: '',
    goodCondition: '',
    deductTwoBox: '',
    deductBreadBox: '',
    deductIronRing: '',
    deductDiesel: '',
    selfDelivery: '',
    deductSmallParts: '',
    unitPrice: '',
    totalPrice: '',
    remark: '',
  });

  const urlsToFileList = (urls: string[] = []): UploadFile[] =>
    urls.filter(Boolean).map((url, i) => ({
      uid: `pay-${i}-${url}`,
      name: url.split('/').pop() || `img-${i}`,
      status: 'done' as const,
      url,
      thumbUrl: url,
    }));

  const fileListToUrls = (list: UploadFile[]) => collectUploadImages(list, 9);

  const handleAdd = () => {
    const user = getStoredUser();
    setEditing(null);
    addForm.resetFields();
    addForm.setFieldsValue({
      date: new Date().toISOString().slice(0, 10),
      applicant: user.nickname || user.username || '',
      department: '业务部',
    });
    setImageFileList([]);
    setReceiptFileList([]);
    setDetailItems([emptyDetailItem()]);
    setAddModalOpen(true);
  };

  /** 工作台「发起流程」带 ?create=1 时自动打开新建 */
  useEffect(() => {
    if (searchParams.get('create') !== '1') return;
    handleAdd();
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅响应 create 参数
  }, [searchParams.get('create')]);

  const handleEdit = useCallback((record: PaymentApplicationItem) => {
    setEditing(record);
    addForm.setFieldsValue({
      date: record.date,
      applicant: record.applicant,
      department: '业务部',
      totalAmount: record.totalAmount,
      totalAmountCapital: record.totalAmountCapital,
      vehicleCount: record.vehicleCount,
      totalTonnage: record.totalTonnage,
      paymentAccount: record.paymentAccount,
      paymentMethod: record.paymentMethod,
      payeeName1: record.payeeAccount1
        ? `${record.payeeName1}|${record.payeeAccount1}`
        : record.payeeName1,
      payeeAccount1: record.payeeAccount1,
      bankName1: record.bankName1,
      bankAccount1: record.bankAccount1,
      paymentReason: record.paymentReason,
    });
    const imageUrls = record.images?.length
      ? record.images
      : record.image
        ? [record.image]
        : [];
    setImageFileList(urlsToFileList(imageUrls));
    setReceiptFileList(urlsToFileList(toUrlList(record.paymentReceipt)));
    setDetailItems(
      record.details?.length
        ? record.details.map((d, i) => ({ ...d, key: d.key || i + 1, serialNo: i + 1 }))
        : [emptyDetailItem()],
    );
    setAddModalOpen(true);
  }, [addForm]);

  const openDetail = useCallback((record: PaymentApplicationItem) => {
    setAutoShowProcess(false);
    setDetailRecord(record);
    setDetailOpen(true);
  }, []);

  const defaultColumns: ColumnsType<PaymentApplicationItem> = useMemo(
    () => [
      ...baseColumns.map((col) => {
        if ('dataIndex' in col && col.dataIndex === 'applicant') {
          return {
            ...col,
            render: (val: string, record: PaymentApplicationItem) => (
              <span
                style={{ color: '#1890ff', cursor: 'pointer' }}
                onClick={() => openDetail(record)}
              >
                {val}
              </span>
            ),
          };
        }
        return col;
      }),
      {
        title: '详情',
        key: 'detail',
        width: 80,
        fixed: 'right' as const,
        render: (_: unknown, record: PaymentApplicationItem) => (
          <Button type="link" onClick={() => openDetail(record)}>
            详情
          </Button>
        ),
      },
      {
        title: '打印',
        key: 'print',
        width: 80,
        fixed: 'right' as const,
        render: (_: unknown, record: PaymentApplicationItem) => (
          <Button
            type="link"
            icon={<PrinterOutlined />}
            onClick={() => {
              try {
                printPaymentApplication(record);
              } catch (e) {
                message.error(e instanceof Error ? e.message : '打印失败');
              }
            }}
          >
            打印
          </Button>
        ),
      },
      makeEditColumn<PaymentApplicationItem>(handleEdit),
    ],
    [handleEdit, openDetail],
  );

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
  } = useListTableConfig<PaymentApplicationItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 3800,
    defaultSort: DEFAULT_SORT,
    onSortChange,
    alwaysVisibleKeys: ['processStatus'],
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
      const values = await addForm.validateFields();
      const summary = summarizeDetails(detailItems);
      const user = getStoredUser();
      const now = formatBizDateTime();
      const uploadedImages = await fileListToUrls(imageFileList);
      const uploadedReceipts = await fileListToUrls(receiptFileList);
      const payload = {
        date: values.date || new Date().toISOString().slice(0, 10),
        applicant: values.applicant || '',
        department: '业务部',
        details: detailItems,
        totalAmount: summary.totalAmount,
        totalAmountCapital: summary.totalAmountCapital,
        vehicleCount: summary.vehicleCount,
        totalTonnage: summary.totalTonnage,
        paymentAccount: values.paymentAccount || 'big',
        paymentMethod: values.paymentMethod || 'cash',
        payeeName1: payeeUnitOnly(values.payeeName1),
        payeeAccount1: values.payeeAccount1 || '',
        bankName1: values.bankName1 || '',
        bankAccount1: values.bankAccount1 || '',
        payeeName2: '',
        payeeAccount2: '',
        bankName2: '',
        bankAccount2: '',
        paymentReason: values.paymentReason || '',
        processStatus: editing?.processStatus || 'processing',
        currentNode: editing?.currentNode || '流程发起节点',
        currentHandler: editing?.currentHandler || '',
        image: uploadedImages[0] || '',
        images: uploadedImages,
        attachment: editing?.attachment || '',
        paymentReceipt: uploadedReceipts,
        submitter: user.nickname || user.username || '系统',
        submitTime: editing?.submitTime || now,
        updateTime: now,
        operatorName: user.nickname || user.username || '系统',
      };
      if (editing) {
        const saved = upsertLocalBizRow<PaymentApplicationItem>('payment-application', {
          ...editing,
          ...payload,
        });
        const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
        if (synced) {
          message.success('修改成功！');
        } else {
          message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
        }
        setReloadKey((k) => k + 1);
      } else {
        setSubmitting(true);
        let dataId: string | undefined;
        let processStatus = 'processing';
        let currentNode = '财务审核';
        let currentHandler = '';
        let branch: string | undefined;
        let dingtalkProcessInstanceId: string | undefined;
        try {
          const res = await submitPaymentApplication(payload);
          dataId = res.data?.dataId ? String(res.data.dataId) : undefined;
          processStatus = String(res.data?.processStatus || 'processing');
          currentNode = String(res.data?.currentNode || '财务审核');
          currentHandler = String(res.data?.currentHandler || '');
          branch = res.data?.branch ? String(res.data.branch) : undefined;
          dingtalkProcessInstanceId = res.data?.dingtalkProcessInstanceId
            ? String(res.data.dingtalkProcessInstanceId)
            : undefined;
          message.success(String(res.data?.message || '已在本系统提交（未向简道云发送）'));
          if (dingtalkProcessInstanceId) {
            message.info(`钉钉OA实例：${dingtalkProcessInstanceId}`);
          }
          // 后端已回写结账；本机同步标已结账，避免列表仍显示未结账
          await markLocalSettlementsSettled(detailItems);
        } catch {
          message.warning('提交失败，已先保存到本地');
        } finally {
          setSubmitting(false);
        }
        const saved = addLocalBizRow<PaymentApplicationItem>('payment-application', {
          ...payload,
          dataId,
          processStatus,
          currentNode,
          currentHandler,
          branch,
          dingtalkProcessInstanceId,
        });
        const synced = await flushBizLocalServerSync(BIZ_KEY, [saved]);
        if (!synced) {
          message.warning('已保存在本机，但同步服务器失败，其他端暂时看不到，请检查网络后重试');
        }
        setReloadKey((k) => k + 1);
        // 发起后展示流程图
        setDetailRecord({
          ...saved,
          dataId,
          processStatus,
          currentNode,
          currentHandler,
          branch,
          dingtalkProcessInstanceId,
        });
        setAutoShowProcess(true);
        setDetailOpen(true);
      }
      setEditing(null);
      setImageFileList([]);
      setReceiptFileList([]);
      setAddModalOpen(false);
    } catch (e) {
      if (e instanceof Error && e.message) {
        message.error(e.message);
      }
    }
  };

  const handleSaveDraft = () => {
    message.success('草稿保存成功！');
    setEditing(null);
    setImageFileList([]);
    setReceiptFileList([]);
    setAddModalOpen(false);
  };

  const handleImport = () => setImportModalOpen(true);

  const handleExport = () => {
    void exportListRows({
      allRows: dataSource,
      selectedRowKeys,
      columns: PAYMENT_EXCEL_COLUMNS,
      fileName: '业务结算付款申请',
      fetchAllRows: () =>
        fetchAllFilteredBizRows(
          BIZ_KEY,
          { keyword: keyword || undefined, ...listQuery },
          normalizeRow,
        ),
    });
  };

  const handleImportRows = async (
    rows: Record<string, unknown>[],
    mode: ImportMode,
    options?: { triggerProcess: boolean },
  ) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const triggerProcess = Boolean(options?.triggerProcess);
    const existing = getLocalBizRows<PaymentApplicationItem>(BIZ_KEY);
    const baseTs = Date.now();
    const normalized = rows.map((r, i) =>
      withImportProcessFields(
        {
          date: String(r.date ?? ''),
          applicant: String(r.applicant ?? ''),
          department: '业务部',
          details: [] as PaymentDetailItem[],
          totalAmount: String(r.totalAmount ?? ''),
          totalAmountCapital: String(r.totalAmountCapital ?? ''),
          vehicleCount: Number(r.vehicleCount) || 0,
          totalTonnage: String(r.totalTonnage ?? ''),
          paymentAccount: String(r.paymentAccount ?? ''),
          paymentMethod: String(r.paymentMethod ?? ''),
          payeeName1: String(r.payeeName1 ?? ''),
          payeeAccount1: String(r.payeeAccount1 ?? ''),
          bankName1: String(r.bankName1 ?? ''),
          bankAccount1: String(r.bankAccount1 ?? ''),
          image: '',
          images: [] as string[],
          payeeName2: '',
          payeeAccount2: '',
          bankName2: '',
          bankAccount2: '',
          attachment: '',
          attachments: [] as string[],
          paymentReason: String(r.paymentReason ?? ''),
          paymentReceipt: '',
          submitter: String(r.submitter ?? '') || operator,
          submitTime: String(r.submitTime ?? '') || now,
          updateTime: now,
          id: baseTs + i,
        },
        {
          triggerProcess,
          operator,
          currentNode: '财务审核',
          processStatus: 'processing',
        },
      ),
    );
    let savedForProcess: PaymentApplicationItem[] = [];
    if (mode === 'overwrite') {
      const next = normalized.map((r, i) => ({ ...r, id: baseTs + i })) as PaymentApplicationItem[];
      setLocalBizRows(BIZ_KEY, next);
      savedForProcess = next;
      message.success(`已覆盖导入 ${next.length} 条（仅影响本地库，明细需另行编辑）`);
    } else {
      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        ['date', 'applicant', 'totalAmount'],
      );
      const withIds = next.map((r, i) => {
        if (r.id != null) return r as unknown as PaymentApplicationItem;
        return { ...r, id: baseTs + 10000 + i } as unknown as PaymentApplicationItem;
      });
      setLocalBizRows(BIZ_KEY, withIds);
      savedForProcess = withIds;
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}`
          : `导入完成：新增 ${added} 条`,
      );
    }
    if (triggerProcess) {
      await batchStartImportProcesses({
        bizKey: BIZ_KEY,
        recordKeys: savedForProcess.map((r) => String(r.dataId || r.id)),
        operatorName: operator,
        currentNode: '财务审核',
      });
    }
    setReloadKey((k) => k + 1);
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
      content: `将选中的 ${rows.length} 条付款申请移入回收站，可在「系统管理 → 回收站」恢复。`,
      okText: '移入回收站',
      okType: 'danger',
      onOk: async () => {
        const count = await moveBizRowsToRecycleBin('payment-application', rows);
        message.success(`已移入回收站 ${count} 条`);
        setSelectedRowKeys([]);
        setReloadKey((k) => k + 1);
      },
    });
  };

  const payeeUnitOnly = (selected?: string) => {
    const raw = (selected || '').trim();
    const i = raw.indexOf('|');
    return i > 0 ? raw.slice(0, i) : raw;
  };

  const fillPayeeBank = (selected: string) => {
    const payee = findPayeeBySelectValue(selected);
    if (!payee) return;
    // payeeName 表单值保持下拉唯一键（单位|账号），提交时再截成单位名
    addForm.setFieldsValue({
      payeeAccount1: payee.payeeAccount,
      bankName1: payee.openingBank,
      bankAccount1: payee.payeeAccount,
    });
  };

  // 明细变化后自动汇总红框四项（不可手填）
  useEffect(() => {
    if (!addModalOpen) return;
    const summary = summarizeDetails(detailItems);
    addForm.setFieldsValue(summary);
  }, [detailItems, addModalOpen, addForm]);

  const addFormTotalAmount = useMemo(
    () => Number(String(summarizeDetails(detailItems).totalAmount || '').replace(/,/g, '') || 0),
    [detailItems],
  );
  const needDingtalkOa = !editing && Number.isFinite(addFormTotalAmount) && addFormTotalAmount >= 10000;

  const applySettlementToDetail = (row: Record<string, unknown>, detailKey: number) => {
    // 选取结账行时按因子重算总价，避免历史浮点截断少 1 元带入付款申请
    const recalcedTotal =
      row.unitPrice == null || row.unitPrice === ''
        ? row.totalPrice
        : calcSettlementTotalPrice(row);
    setDetailItems((items) =>
      items.map((item) =>
        item.key === detailKey
          ? {
              ...item,
              settlementId: row.id != null ? String(row.id) : undefined,
              settlementDataId: row.dataId != null ? String(row.dataId) : undefined,
              vehicleVin: String(row.code || ''),
              overweightDate: String(row.weighDate || ''),
              plateNo: String(row.plateNumber || ''),
              vehicleType: String(row.vehicleType || ''),
              vehicleModel: String(row.vehicleModel || ''),
              supplier: String(row.supplier || ''),
              salesman: String(row.salesperson || ''),
              returnLocation: String(row.returnLocation || ''),
              tonnage: String(row.tonnage ?? ''),
              iron: String(row.iron ?? ''),
              aluminum: String(row.aluminum ?? ''),
              ternary: String(row.ternary ?? ''),
              battery: String(row.battery ?? ''),
              kgDiff: String(row.kgDiff ?? ''),
              deductNetWeight: String(row.deductNetWeight ?? ''),
              deductBattery: String(row.deductBattery ?? ''),
              goodCondition: String(row.goodCondition ?? ''),
              deductTwoBox: String(row.deductTwoBox ?? ''),
              deductBreadBox: String(row.deductBreadBox ?? ''),
              deductIronRing: String(row.deductIronRing ?? ''),
              deductDiesel: String(row.deductDiesel ?? ''),
              selfDelivery: String(row.selfDelivery ?? ''),
              deductSmallParts: String(row.deductSmallParts ?? ''),
              unitPrice: String(row.unitPrice ?? ''),
              totalPrice: String(recalcedTotal ?? ''),
              remark: String(row.remark || ''),
            }
          : item,
      ),
    );
  };

  const addDetailItem = () => {
    const newItem: PaymentDetailItem = {
      key: Date.now(),
      serialNo: detailItems.length + 1,
      vehicleVin: '',
      overweightDate: '',
      plateNo: '',
      vehicleType: '',
      vehicleModel: '',
      supplier: '',
      salesman: '',
      returnLocation: '',
      tonnage: '',
      iron: '',
      aluminum: '',
      ternary: '',
      battery: '',
      kgDiff: '',
      deductNetWeight: '',
      deductBattery: '',
      goodCondition: '',
      deductTwoBox: '',
      deductBreadBox: '',
      deductIronRing: '',
      deductDiesel: '',
      selfDelivery: '',
      deductSmallParts: '',
      unitPrice: '',
      totalPrice: '',
      remark: '',
    };
    setDetailItems([...detailItems, newItem]);
  };

  const handleDeleteDetailItem = (key: number) => {
    const newItems = detailItems.filter((item) => item.key !== key);
    newItems.forEach((item, idx) => {
      item.serialNo = idx + 1;
    });
    setDetailItems(newItems);
  };

  const addDetailColumns: ColumnsType<PaymentDetailItem> = [
    {
      title: '序号',
      dataIndex: 'serialNo',
      width: 70,
      fixed: 'left',
      render: (_: unknown, record: PaymentDetailItem) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>{record.serialNo}</span>
          <MinusCircleOutlined
            style={{ color: '#ff4d4f', cursor: 'pointer', fontSize: 14 }}
            onClick={() => handleDeleteDetailItem(record.key)}
          />
        </div>
      ),
    },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>选择数据</span>,
      width: 100,
      fixed: 'left',
      render: (_: unknown, record: PaymentDetailItem) => (
        <Button
          type="dashed"
          size="small"
          onClick={() => {
            setSettlementPickerRowKey(record.key);
            setDetailLinkModalOpen(true);
          }}
        >
          选择数据
        </Button>
      ),
    },
    { title: <span style={{ whiteSpace: 'nowrap' }}>编号</span>, dataIndex: 'vehicleVin', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>过磅日期</span>, dataIndex: 'overweightDate', width: 100, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>车牌号</span>, dataIndex: 'plateNo', width: 90, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>车辆类型</span>, dataIndex: 'vehicleType', width: 90, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>车辆型号</span>, dataIndex: 'vehicleModel', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>供应商</span>, dataIndex: 'supplier', width: 100, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>业务员</span>, dataIndex: 'salesman', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>回车地</span>, dataIndex: 'returnLocation', width: 70, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>吨位</span>, dataIndex: 'tonnage', width: 70, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>铁</span>, dataIndex: 'iron', width: 60, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>铝</span>, dataIndex: 'aluminum', width: 60, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>三元</span>, dataIndex: 'ternary', width: 70, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>电瓶</span>, dataIndex: 'battery', width: 70, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>公斤差</span>, dataIndex: 'kgDiff', width: 70, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣净重</span>, dataIndex: 'deductNetWeight', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣电瓶</span>, dataIndex: 'deductBattery', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>车况较好</span>, dataIndex: 'goodCondition', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣两厢</span>, dataIndex: 'deductTwoBox', width: 70, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣面包斗斗</span>, dataIndex: 'deductBreadBox', width: 90, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣铁圈</span>, dataIndex: 'deductIronRing', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣柴油</span>, dataIndex: 'deductDiesel', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>自送</span>, dataIndex: 'selfDelivery', width: 60, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>扣小件</span>, dataIndex: 'deductSmallParts', width: 80, render: (v: string) => v || '暂无内容' },
    {
      title: <span style={{ whiteSpace: 'nowrap' }}>单价</span>,
      dataIndex: 'unitPrice',
      width: 70,
      render: (v: string) => (v == null || v === '' ? '暂无内容' : v),
    },
    { title: <span style={{ whiteSpace: 'nowrap' }}>总价</span>, dataIndex: 'totalPrice', width: 80, render: (v: string) => v || '暂无内容' },
    { title: <span style={{ whiteSpace: 'nowrap' }}>备注</span>, dataIndex: 'remark', width: 100, render: (v: string) => v || '暂无内容' },
  ];

  return (
    <div className="page-container">
      <Card
        bordered={false}
        styles={{ body: { padding: 0 } }}
        title={
          <span style={{ fontSize: 16, fontWeight: 500 }}>
            业务结账付款申请（散户{isBargainApp() ? '·议价' : ''}）
          </span>
        }
      >
        {/* 操作工具栏 */}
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
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              添加
            </Button>
            <BusinessJdySyncButtons
              syncFn={syncJdyPaymentApplication}
              successExtra="（图片已尝试落盘到 public/images）"
              onSynced={() => {
                setPageNo(1);
                setReloadKey((k) => k + 1);
              }}
            />
            <Button icon={<ImportOutlined />} onClick={handleImport}>
              导入
            </Button>
            <Tooltip title={selectedRowKeys.length ? `导出勾选的 ${selectedRowKeys.length} 条` : '未勾选时导出当前筛选的全部数据'}>
              <Button icon={<ExportOutlined />} onClick={handleExport}>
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
            optionSource={filterFlatRows}
            inputWidth={isMobile ? '100%' : 200}
            onRefresh={() => setReloadKey((k) => k + 1)}
            refreshLoading={loading}
          />
            {columnVisibilityButton}
        </div>

        {/* 数据表格 */}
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

      {/* 添加付款申请弹窗 */}
      <Modal
        title={null}
        open={addModalOpen}
        onCancel={() => {
          setEditing(null);
          setImageFileList([]);
          setReceiptFileList([]);
          setAddModalOpen(false);
        }}
        width={1000}
        closable={false}
        centered
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
        footer={null}
      >
        <div style={{ padding: '16px 32px 24px' }}>
          {/* 标题栏 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 24,
            }}
          >
            <span style={{ fontSize: 18, fontWeight: 600, color: '#333' }}>
              {editing ? '编辑付款申请' : '发起流程'}
            </span>
            <Space>
              <FullscreenOutlined
                style={{ fontSize: 16, cursor: 'pointer', color: '#666' }}
              />
              <span
                onClick={() => {
                  setEditing(null);
                  setImageFileList([]);
                  setReceiptFileList([]);
                  setAddModalOpen(false);
                }}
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

          <Form form={addForm} layout="vertical">
            <Row gutter={16}>
              <Col span={8}>
                <Form.Item label={<span>日期</span>} name="date">
                  <Input
                    type="date"
                    readOnly
                    style={{ cursor: 'pointer' }}
                  />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label={<span><span style={{ color: '#ff4d4f' }}>*</span>申请人</span>} name="applicant" rules={[{ required: true, message: '请输入申请人' }]}>
                  <Input placeholder="申请人" />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label={<span><span style={{ color: '#ff4d4f' }}>*</span>部门</span>} name="department" rules={[{ required: true, message: '请选择部门' }]}>
                  <Select
                    placeholder="业务部"
                    options={[{ label: '业务部', value: '业务部' }]}
                    disabled
                  />
                </Form.Item>
              </Col>
            </Row>

            {/* 付款明细 */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
                <Tag color="orange">付款明细</Tag>
              </div>
              <Table
                rowKey="key"
                columns={addDetailColumns}
                dataSource={detailItems}
                pagination={false}
                scroll={{ x: 2600 }}
                size="small"
                footer={() => (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Button type="dashed" icon={<PlusOutlined />} onClick={addDetailItem}>
                      + 添加
                    </Button>
                    <Button type="dashed" icon={<UploadOutlined />} size="small">快速填报</Button>
                  </div>
                )}
              />
            </div>

            {needDingtalkOa ? (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 16 }}
                message="合计金额已达 1 万元（散户）"
                description="提交后先给赵彩虹发起财务审核待办；她审核通过后再发起钉钉 OA「资金使用申请（工商银行）」。请确认赵彩虹账号与当前登录账号均已同步钉钉。"
              />
            ) : null}

            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={6}>
                <Form.Item label="合计金额(小写)" name="totalAmount">
                  <Input placeholder="暂无内容" readOnly disabled />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="合计金额(大写)" name="totalAmountCapital">
                  <Input placeholder="暂无内容" readOnly disabled />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="车辆数量" name="vehicleCount">
                  <Input placeholder="暂无内容" readOnly disabled />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="总吨位" name="totalTonnage">
                  <Input placeholder="暂无内容" readOnly disabled />
                </Form.Item>
              </Col>
            </Row>

            {/* 付款信息 */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
                <Tag color="blue">付款信息</Tag>
              </div>
              <div style={{ borderTop: '1px dashed #d9d9d9' }} />
            </div>

            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label={<span><span style={{ color: '#ff4d4f' }}>*</span>付款账户</span>} name="paymentAccount" rules={[{ required: true, message: '请选择付款账户' }]}>
                  <Radio.Group defaultValue="big">
                    <Radio value="big"><Tag color="blue">大账户</Tag></Radio>
                    <Radio value="small"><Tag color="orange">小账户</Tag></Radio>
                  </Radio.Group>
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label={<span><span style={{ color: '#ff4d4f' }}>*</span>付款方式</span>} name="paymentMethod" rules={[{ required: true, message: '请选择付款方式' }]}>
                  <Radio.Group defaultValue="cash">
                    <Radio value="cash"><Tag color="red">现金</Tag></Radio>
                    <Radio value="bank"><Tag color="yellow">电汇</Tag></Radio>
                    <Radio value="transfer"><Tag color="green">承兑</Tag></Radio>
                  </Radio.Group>
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="收款单位1" name="payeeName1">
                  <DictSelect
                    dict="payee"
                    placeholder="请选择收款单位（基础资料）"
                    onChange={(v) => fillPayeeBank(String(v || ''))}
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={8}>
                <Form.Item label="开户行1" name="bankName1">
                  <Input placeholder="自动带出开户行" readOnly />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="银行账号1" name="bankAccount1">
                  <Input placeholder="请输入银行账号" />
                </Form.Item>
              </Col>
              <Col span={8}>
                <Form.Item label="收款账号1" name="payeeAccount1">
                  <Input placeholder="请输入收款账号" />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={24}>
                <Form.Item label="图片" required={false}>
                  <QrPhotoUpload
                    fileList={imageFileList}
                    onFiles={setImageFileList}
                    label="拍照/选择图片"
                    active={addModalOpen}
                    title="付款申请图片上传"
                    bizKey="payment-application-image"
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16} style={{ marginBottom: 16 }}>
              <Col span={24}>
                <Form.Item label="附件" name="attachment">
                  <Upload.Dragger
                    action="/upload"
                    accept=".pdf,.doc,.docx,.xls,.xlsx"
                    showUploadList={{ showPreviewIcon: false, showRemoveIcon: true }}
                  >
                    <p className="ant-upload-drag-icon">
                      <UploadOutlined />
                    </p>
                    <p className="ant-upload-text">选择 拖拽或单击后粘贴文件，单个500MB以内</p>
                  </Upload.Dragger>
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col span={12}>
                <Form.Item label="付款事由" name="paymentReason">
                  <Input.TextArea
                    rows={6}
                    placeholder="请输入付款事由"
                  />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col span={24}>
                <Form.Item label="付款回执单" required={false}>
                  <QrPhotoUpload
                    fileList={receiptFileList}
                    onFiles={setReceiptFileList}
                    label="拍照/选择回执单"
                    active={addModalOpen}
                    title="付款回执单上传"
                    bizKey="payment-application-receipt"
                  />
                </Form.Item>
              </Col>
            </Row>

            {/* 底部按钮 */}
            <div style={{ display: 'flex', gap: 16, marginTop: 16 }}>
              <Button
                type="primary"
                size="large"
                loading={submitting}
                onClick={handleAddSubmit}
                style={{
                  flex: 1,
                  background: '#00a884',
                  borderColor: '#00a884',
                  height: 44,
                }}
              >
                {editing
                  ? '保存修改'
                  : needDingtalkOa
                    ? '提交钉钉OA（工商资金使用申请）'
                    : '提交申请（系统内审批）'}
              </Button>
              <Button
                size="large"
                onClick={handleSaveDraft}
                style={{ flex: 1, height: 44 }}
              >
                保存草稿
              </Button>
            </div>
          </Form>
        </div>
      </Modal>

      <BizLinkDataModal
        open={detailLinkModalOpen}
        onCancel={() => setDetailLinkModalOpen(false)}
        sources={['settlement']}
        settlementStatusFilter="unsettled"
        requireUnitPrice
        title="选择数据（未结账且已填单价）"
        onSelect={(row) => {
          if (settlementPickerRowKey != null) {
            applySettlementToDetail(row as Record<string, unknown>, settlementPickerRowKey);
          }
          setDetailLinkModalOpen(false);
        }}
      />

      <PaymentDetailDrawer
        open={detailOpen}
        record={detailRecord as PaymentDetailRecord | null}
        autoShowProcess={autoShowProcess}
        onClose={() => {
          setDetailOpen(false);
          setDetailRecord(null);
          setAutoShowProcess(false);
        }}
        onProcessUpdated={(patch) => {
          if (!detailRecord) return;
          const next = {
            ...detailRecord,
            processStatus: patch.processStatus || detailRecord.processStatus,
            currentNode: patch.currentNode || detailRecord.currentNode,
            currentHandler:
              patch.currentHandler != null ? patch.currentHandler : detailRecord.currentHandler,
          };
          setDetailRecord(next);
          upsertLocalBizRow<PaymentApplicationItem>('payment-application', next);
          setDataSource((prev) =>
            prev.map((row) =>
              row.id === next.id || (next.dataId && row.dataId === next.dataId) ? { ...row, ...next } : row,
            ),
          );
        }}
      />

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={PAYMENT_EXCEL_COLUMNS}
        fileName="业务结算付款申请"
        matchKeys={['date', 'applicant', 'totalAmount']}
        enableTriggerProcess
        defaultTriggerProcess
        onImport={handleImportRows}
      />
    </div>
  );
}
