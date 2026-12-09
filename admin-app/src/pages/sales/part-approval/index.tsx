import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Table, Button, Space, Tag, Input, Select, DatePicker, Modal, Form, Radio, Upload,
  InputNumber, message, Image, Tooltip,
} from 'antd';
import {
  PlusOutlined, ImportOutlined, ExportOutlined, DeleteOutlined,
  HistoryOutlined, UploadOutlined, ColumnWidthOutlined,
} from '@ant-design/icons';
import {
  type ExcelColumn,
  type ImportMode,
  exportListRows,
  mergeImportedRows,
  parseNumberCell,
} from '@/utils/excelIo';
import { fetchAllFilteredBizRows } from '@/utils/fetchAllFilteredBizRows';
import type { ColumnsType } from 'antd/es/table';
import { makeEditColumn } from '@/components/TableEditColumn';
import BusinessJdySyncButtons from '@/components/BusinessJdySyncButtons';
import BasicFuzzyFilter from '@/components/BasicFuzzyFilter';
import EditableCell from '@/components/EditableCell';
import BizRecordSidePanel from '@/components/BizRecordSidePanel';
import BizExcelImportModal, { type BizExcelImportOptions } from '@/components/BizExcelImportModal';
import PartApprovalDetailDrawer from '@/components/PartApprovalDetailDrawer';
import { getJdyBusinessData, syncJdyPartApproval } from '@/api/jdy';
import { appendBizDataLog } from '@/api/bizRecordMeta';
import { getStoredUser } from '@/config/apps';
import {
  formatBizDateTime,
  getLocalBizRows,
  setLocalBizRows,
} from '@/utils/localBizStore';
import {
  batchStartImportProcesses,
  resolveImportRecordKey,
  withImportProcessFields,
} from '@/utils/bizImportProcess';
import { resolveSalesApprovalRecordKey } from '@/utils/salesApprovalRecordKey';
import {
  collectUsedSalesCodes,
  dedupeSalesApprovalRows,
  mergeLocalRemoteSalesRows,
  upsertSalesLocalRow,
} from '@/utils/salesApprovalRows';
import { useListTableConfig, getColumnKey } from '@/hooks/useListTableConfig';
import { useServerListQuery } from '@/hooks/useServerListQuery';
import { getPageListConfig, setPageSearchFieldKeys } from '@/utils/listUiConfig';
import dayjs from 'dayjs';
import type { UploadFile, UploadProps } from 'antd/es/upload/interface';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { nextSalesCodeFromList, resolveNextSalesCode } from '@/utils/salesCode';
import { collectUploadImages } from '@/utils/h5Upload';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const BIZ_KEY = 'part-approval';
const PAGE_LIST_KEY = 'sales.part-approval';
const DEFAULT_SORT = { key: 'submitTime', order: 'descend' as const };

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'dataId', title: 'data_id', aliases: ['dataId', '数据ID', '简道云ID'], optional: true },
  { key: 'code', title: '编号', aliases: ['流水号', '单据编号'], optional: true },
  {
    key: 'deliveryDate',
    title: '出货日期',
    aliases: ['出库日期', '销售日期', '日期'],
  },
  {
    key: 'syncDate',
    title: '过磅同步日期',
    aliases: ['过磅司称日期', '司称日期'],
    optional: true,
  },
  { key: 'carNo', title: '车号', aliases: ['车牌号', '车牌'] },
  { key: 'receiver', title: '收货单位', aliases: ['收货方'], optional: true },
  { key: 'warehouse', title: '仓库', aliases: ['库房'], optional: true },
  { key: 'productName', title: '品名', aliases: ['产品名称', '物料名称'] },
  { key: 'model', title: '型号', aliases: ['规格', '规格型号'], optional: true },
  { key: 'grossWeight', title: '毛重', importParse: parseNumberCell, optional: true },
  { key: 'tareWeight', title: '皮重', importParse: parseNumberCell, optional: true },
  { key: 'netWeight', title: '净重', importParse: parseNumberCell, optional: true },
  {
    key: 'contractNo',
    title: '合同号',
    aliases: ['合同编号', '合同'],
    optional: true,
  },
  {
    key: 'unitPrice',
    title: '单价',
    aliases: [
      '单价 (RMB/吨不含税)',
      '单价(RMB/吨不含税)',
      '单价 (RMB/吨含税)',
      '单价(RMB/吨含税)',
      '单价 (RMB/吨)',
      '单价(RMB/吨)',
      'RMB/吨',
    ],
    importParse: parseNumberCell,
    optional: true,
  },
  {
    key: 'totalPrice',
    title: '总价',
    aliases: [
      '总价 （不含税）',
      '总价(不含税)',
      '总价 （含税）',
      '总价(含税)',
      '合价 (含税)',
      '合价(含税)',
      '合价',
      '价 (含税)',
      '价(含税)',
    ],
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
  'customer',
  'address',
  'contact',
  'contractNo',
  'paymentStatus',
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
const PRODUCT_OPTIONS = Object.keys({
  撕碎料: 1,
  废钢: 1,
  底盘料: 1,
  铜线: 1,
  组件: 1,
  塑料: 1,
  小件: 1,
  橡胶: 1,
  其他1: 1,
  其他2: 1,
  其他3垃圾: 1,
  其他4: 1,
  其他5: 1,
  其他6: 1,
}).map((v) => ({ label: v, value: v }));
const PAYMENT_STATUS_OPTIONS = [
  { label: '已回款', value: '已回款' },
  { label: '未回款', value: '未回款' },
];

interface ApprovalItem {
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
  image?: string[] | string;
  attachment?: string[] | string;
  hasImage: boolean;
  hasAttachment: boolean;
  submitter: string;
  submitTime: string;
  updateTime: string;
  processStatus: string;
  processStatusColor: string;
  currentNode: string;
  currentHandler: string;
}

function toUrlList(value?: string[] | string | null): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u) || u.startsWith('/images/'));
}

function urlsToFileList(urls: string[] = []): UploadFile[] {
  return urls.map((url, i) => ({
    uid: `${i}-${url}`,
    name: url.split('/').pop() || `file-${i + 1}`,
    status: 'done' as const,
    url,
  }));
}

function ImageStack({ urls }: { urls?: string[] | string | null }) {
  const list = toUrlList(urls);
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
            width={48}
            height={36}
            style={{
              objectFit: 'cover',
              borderRadius: 4,
              marginLeft: i > 0 ? -10 : 0,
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
}

function AttachmentLinks({ urls }: { urls?: string[] | string | null }) {
  const list = toUrlList(urls);
  if (list.length === 0) {
    return <span style={{ color: '#999' }}>-</span>;
  }
  return (
    <Space size={4} wrap>
      {list.map((url, i) => (
        <a key={`${url}-${i}`} href={url} target="_blank" rel="noreferrer">
          附件{list.length > 1 ? i + 1 : ''}
        </a>
      ))}
    </Space>
  );
}

const productColors: Record<string, string> = {
  '撕碎料': 'red',
  '废钢': 'green',
  '底盘料': 'orange',
  '铜线': 'blue',
  '组件': 'geekblue',
  '塑料': 'purple',
  '小件': 'magenta',
  '橡胶': 'gold',
  '其他1': 'default',
  '其他2': 'green',
  '其他3垃圾': 'lime',
  '其他4': 'green',
  '其他5': 'orange',
  '其他6': 'purple',
};

const mockData: ApprovalItem[] = [
  { key: '1', code: 'XS20260803001', deliveryDate: '2026-08-03 18:03:42', syncDate: '2026.8.3', carNo: '晋LG330M', receiver: '散户', warehouse: '成品库', productName: '塑料', productNameColor: 'purple', model: '尾灯', grossWeight: 0.01, tareWeight: 0, netWeight: 0.01, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: true, hasAttachment: false, submitter: '张三', submitTime: '2026-08-03 18:03:42', updateTime: '2026-08-03 18:03:42', processStatus: '审批中', processStatusColor: 'processing', currentNode: '经理审批', currentHandler: '李四' },
  { key: '2', code: 'XS20260803002', deliveryDate: '2026-08-03 18:02:43', syncDate: '2026.8.3', carNo: '无', receiver: '散户', warehouse: '成品库', productName: '塑料', productNameColor: 'purple', model: '大灯', grossWeight: 0.002, tareWeight: 0, netWeight: 0.002, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: false, submitter: '张三', submitTime: '2026-08-03 18:02:43', updateTime: '2026-08-03 18:02:43', processStatus: '审批中', processStatusColor: 'processing', currentNode: '经理审批', currentHandler: '李四' },
  { key: '3', code: 'XS20260803003', deliveryDate: '2026-08-03 08:55:20', syncDate: '2026.8.3', carNo: '无', receiver: '散户', warehouse: '成品库', productName: '其他6', productNameColor: 'purple', model: '其他1', grossWeight: 0, tareWeight: 0, netWeight: 0, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: false, submitter: '王五', submitTime: '2026-08-03 08:55:20', updateTime: '2026-08-03 08:55:20', processStatus: '已通过', processStatusColor: 'green', currentNode: '已完成', currentHandler: '-' },
  { key: '4', code: 'XS20260803004', deliveryDate: '2026-08-03 08:54:12', syncDate: '2026.8.3', carNo: '无', receiver: '散户', warehouse: '成品库', productName: '其他3垃圾', productNameColor: 'lime', model: '其他3', grossWeight: 0.07, tareWeight: 0, netWeight: 0.07, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: true, hasAttachment: true, submitter: '王五', submitTime: '2026-08-03 08:54:12', updateTime: '2026-08-03 08:54:12', processStatus: '审批中', processStatusColor: 'processing', currentNode: '经理审批', currentHandler: '李四' },
  { key: '5', code: 'XS20260802001', deliveryDate: '2026-08-02 18:15:34', syncDate: '2026.8.2', carNo: '无', receiver: '散户', warehouse: '成品库', productName: '其他6', productNameColor: 'purple', model: '三元切割费', grossWeight: 0, tareWeight: 0, netWeight: 0, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: false, submitter: '赵六', submitTime: '2026-08-02 18:15:34', updateTime: '2026-08-02 18:15:34', processStatus: '已通过', processStatusColor: 'green', currentNode: '已完成', currentHandler: '-' },
  { key: '6', code: 'XS20260802002', deliveryDate: '2026-08-02 18:14:41', syncDate: '2026.8.2', carNo: '晋LG330M', receiver: '散户', warehouse: '成品库', productName: '塑料', productNameColor: 'purple', model: '尾灯', grossWeight: 0.014, tareWeight: 0, netWeight: 0.014, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: false, submitter: '赵六', submitTime: '2026-08-02 18:14:41', updateTime: '2026-08-02 18:14:41', processStatus: '已驳回', processStatusColor: 'red', currentNode: '已驳回', currentHandler: '-' },
  { key: '7', code: 'XS20260802003', deliveryDate: '2026-08-02 18:13:42', syncDate: '2026.8.2', carNo: '晋LG330M', receiver: '散户', warehouse: '成品库', productName: '铜线', productNameColor: 'blue', model: '电脑板', grossWeight: 0.001, tareWeight: 0, netWeight: 0.001, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: true, hasAttachment: false, submitter: '赵六', submitTime: '2026-08-02 18:13:42', updateTime: '2026-08-02 18:13:42', processStatus: '审批中', processStatusColor: 'processing', currentNode: '经理审批', currentHandler: '李四' },
  { key: '8', code: 'XS20260802004', deliveryDate: '2026-08-02 18:12:16', syncDate: '2026.8.2', carNo: '晋LG330M', receiver: '散户', warehouse: '成品库', productName: '小件', productNameColor: 'magenta', model: 'CD机', grossWeight: 0.002, tareWeight: 0, netWeight: 0.002, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: false, submitter: '孙八', submitTime: '2026-08-02 18:12:16', updateTime: '2026-08-02 18:12:16', processStatus: '已通过', processStatusColor: 'green', currentNode: '已完成', currentHandler: '-' },
  { key: '9', code: 'XS20260801001', deliveryDate: '2026-08-01 16:41:09', syncDate: '2026.8.1', carNo: '无', receiver: '散户', warehouse: '成品库', productName: '塑料', productNameColor: 'purple', model: '大灯', grossWeight: 0.011, tareWeight: 0, netWeight: 0.011, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: false, submitter: '孙八', submitTime: '2026-08-01 16:41:09', updateTime: '2026-08-01 16:41:09', processStatus: '审批中', processStatusColor: 'processing', currentNode: '经理审批', currentHandler: '李四' },
  { key: '10', code: 'XS20260730001', deliveryDate: '2026-07-30 18:37:04', syncDate: '2026.7.30', carNo: '晋L155N5', receiver: '散户', warehouse: '成品库', productName: '其他2', productNameColor: 'green', model: '废汽油', grossWeight: 0.024, tareWeight: 0, netWeight: 0.024, contractNo: '', unitPrice: '', totalPrice: '', customer: '散户', address: '', contact: '', paymentStatus: '未回款', outWeight: '', actualAmount: '', description: '', hasImage: false, hasAttachment: true, submitter: '王五', submitTime: '2026-07-30 18:37:04', updateTime: '2026-07-30 18:37:04', processStatus: '已通过', processStatusColor: 'green', currentNode: '已完成', currentHandler: '-' },
];

const formatVal = (val: number | string | null | undefined) => {
  if (val == null || val === '') return '-';
  if (typeof val === 'string') return val;
  const n = Number(val);
  if (!Number.isFinite(n)) return '-';
  return n.toFixed(n % 1 === 0 ? 0 : 3);
};

const baseColumns: ColumnsType<ApprovalItem> = [
  { title: <span style={{ whiteSpace: 'nowrap' }}>编号</span>, dataIndex: 'code', width: 140, fixed: 'left' },
  { title: <span style={{ whiteSpace: 'nowrap' }}>出货日期</span>, dataIndex: 'deliveryDate', width: 160, sorter: true },
  { title: <span style={{ whiteSpace: 'nowrap' }}>过磅同步日期</span>, dataIndex: 'syncDate', width: 120 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>车号</span>, dataIndex: 'carNo', width: 120 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>收货单位</span>, dataIndex: 'receiver', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>仓库</span>, dataIndex: 'warehouse', width: 90 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>品名</span>,
    dataIndex: 'productName',
    width: 110,
    render: (val: string, record: ApprovalItem) => (
      <Tag color={record.productNameColor}>{val}</Tag>
    ),
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>型号</span>, dataIndex: 'model', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>毛重</span>, dataIndex: 'grossWeight', width: 90, align: 'right', render: formatVal },
  { title: <span style={{ whiteSpace: 'nowrap' }}>皮重</span>, dataIndex: 'tareWeight', width: 90, align: 'right', render: formatVal },
  { title: <span style={{ whiteSpace: 'nowrap' }}>净重</span>, dataIndex: 'netWeight', width: 90, align: 'right', render: formatVal },
  { title: <span style={{ whiteSpace: 'nowrap' }}>合同号</span>, dataIndex: 'contractNo', width: 120 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>单价(RMB/吨不含税)</span>, dataIndex: 'unitPrice', width: 160, align: 'right', render: formatVal },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>总价(不含税)</span>,
    dataIndex: 'totalPrice',
    width: 130,
    align: 'right',
    render: (val: number | string) => {
      if (typeof val === 'string' || !val) return '-';
      return <span style={{ color: '#f5222d' }}>{Number(val).toLocaleString()}</span>;
    },
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>客户</span>, dataIndex: 'customer', width: 100 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>地址</span>, dataIndex: 'address', width: 120 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>联系方式</span>, dataIndex: 'contact', width: 120 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>回款情况</span>,
    dataIndex: 'paymentStatus',
    width: 100,
    render: (val: string) => <Tag color={val === '已回款' ? 'green' : 'orange'}>{val}</Tag>,
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>出库吨重</span>, dataIndex: 'outWeight', width: 100, align: 'right', render: formatVal },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>实际到账金额</span>,
    dataIndex: 'actualAmount',
    width: 130,
    align: 'right',
    render: (val: number | string) => {
      if (typeof val === 'string' || !val) return '-';
      return <span style={{ color: '#52c41a' }}>{Number(val).toLocaleString()}</span>;
    },
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>情况说明</span>, dataIndex: 'description', width: 150 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>图片</span>,
    dataIndex: 'image',
    width: 140,
    render: (val: string[] | string) => <ImageStack urls={val} />,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>附件</span>,
    dataIndex: 'attachment',
    width: 100,
    render: (val: string[] | string) => <AttachmentLinks urls={val} />,
  },
  { title: <span style={{ whiteSpace: 'nowrap' }}>提交人</span>, dataIndex: 'submitter', width: 90 },
  { title: <span style={{ whiteSpace: 'nowrap' }}>提交时间</span>, dataIndex: 'submitTime', width: 160, sorter: true },
  { title: <span style={{ whiteSpace: 'nowrap' }}>更新时间</span>, dataIndex: 'updateTime', width: 160 },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>流程状态</span>,
    dataIndex: 'processStatus',
    width: 100,
    fixed: 'right',
    render: (val: string) => {
      const colorMap: Record<string, string> = {
        已通过: 'green',
        审批中: 'blue',
        已驳回: 'red',
      };
      return <Tag color={colorMap[val] || 'default'}>{val || '—'}</Tag>;
    },
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>当前节点</span>,
    dataIndex: 'currentNode',
    width: 110,
    render: (val: string) => (val && val !== '-' ? val : ''),
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>当前负责人</span>,
    dataIndex: 'currentHandler',
    width: 100,
    render: (val: string) => (val && val !== '-' ? val : ''),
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
  {
    key: 'processStatus',
    label: '流程状态',
    options: [
      { label: '审批中', value: '审批中' },
      { label: '已通过', value: '已通过' },
      { label: '已驳回', value: '已驳回' },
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
  processStatus: '流程状态',
  currentNode: '当前节点',
  currentHandler: '当前负责人',
};

function salesRecordKey(
  record: Pick<ApprovalItem, 'key' | 'dataId' | 'id' | 'code'> | null | undefined,
) {
  const k = resolveSalesApprovalRecordKey(record);
  return k || undefined;
}

function normalizeProcessStatus(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '审批中';
  if (text === 'completed' || text === '已完成' || text === '流转完成') return '已通过';
  if (text === 'rejected') return '已驳回';
  if (text === 'processing' || text === '进行中') return '审批中';
  return text;
}

function mapSalesRow(r: Record<string, unknown>): ApprovalItem {
  const productName = String(r.productName || '');
  const processStatus = normalizeProcessStatus(r.processStatus);
  const processStatusColor =
    processStatus === '已通过'
      ? 'green'
      : processStatus === '已驳回'
        ? 'red'
        : 'blue';
  const image = toUrlList(r.image as string[] | string | null);
  const attachment = toUrlList(r.attachment as string[] | string | null);
  const code = String(r.code ?? '').trim();
  const id = r.id as number | string | undefined;
  // 列表 key 必须唯一：优先编号，绝不用可能重复的 dataId
  const key = code || String(r.key ?? '').trim() || (id != null ? `id:${id}` : '');
  return {
    ...(r as unknown as ApprovalItem),
    key,
    code,
    dataId: r.dataId != null && String(r.dataId).trim() ? String(r.dataId).trim() : undefined,
    id,
    description: String(r.description ?? r.remark ?? ''),
    productName,
    productNameColor: productColors[productName] || String(r.productNameColor || 'default'),
    processStatus,
    processStatusColor: String(r.processStatusColor || processStatusColor),
    currentNode: String(r.currentNode || ''),
    currentHandler: String(r.currentHandler || ''),
    image,
    attachment,
    hasImage: image.length > 0,
    hasAttachment: attachment.length > 0,
  };
}

export default function PartApproval() {
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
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

  const [dataSource, setDataSource] = useState<ApprovalItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ApprovalItem | null>(null);
  const [metaTick, setMetaTick] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<ApprovalItem | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [form] = Form.useForm();

  const [imageFileList, setImageFileList] = useState<UploadFile[]>([]);
  const [attachmentFileList, setAttachmentFileList] = useState<UploadFile[]>([]);

  const openDetail = useCallback((record: ApprovalItem) => {
    setDetailRecord(record);
    setDetailOpen(true);
  }, []);

  useEffect(() => {
    const local = getLocalBizRows<ApprovalItem>(BIZ_KEY);
    const cleaned = dedupeSalesApprovalRows(local);
    if (cleaned.length !== local.length) {
      setLocalBizRows(BIZ_KEY, cleaned);
      setReloadKey((k) => k + 1);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData('part-approval', {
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
          message.error('配件销售审批单加载失败，请稍后重试');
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
    setImageFileList([]);
    setAttachmentFileList([]);
    setModalOpen(true);
    try {
      const code = await resolveNextSalesCode(
        'part-approval',
        dataSource.map((r) => r.code),
        dayjs(),
      );
      form.setFieldsValue({ code, deliveryDate: dayjs() });
    } catch {
      // 编号失败不阻断打开表单，提交时再试
    }
  };

  /** 工作台「发起流程」带 ?create=1 时自动打开新建 */
  useEffect(() => {
    if (searchParams.get('create') !== '1') return;
    void handleAdd();
    const next = new URLSearchParams(searchParams);
    next.delete('create');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅响应 create 参数
  }, [searchParams.get('create')]);

  const handleEdit = useCallback((record: ApprovalItem) => {
    setEditing(record);
    form.setFieldsValue({
      ...record,
      deliveryDate: record.deliveryDate ? dayjs(record.deliveryDate) : undefined,
    });
    setImageFileList(urlsToFileList(toUrlList(record.image)));
    setAttachmentFileList(urlsToFileList(toUrlList(record.attachment)));
    setModalOpen(true);
  }, [form]);

  const saveInlineField = useCallback(
    async (record: ApprovalItem, field: string, value: unknown) => {
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const prevVal = (record as unknown as Record<string, unknown>)[field];
      const patch: Partial<ApprovalItem> = {
        [field]: value,
        updateTime: now,
      } as Partial<ApprovalItem>;
      if (field === 'productName') {
        const name = String(value ?? '');
        patch.productNameColor = productColors[name] || 'default';
      }
      const saved: ApprovalItem = { ...record, ...patch };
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

  const defaultColumns: ColumnsType<ApprovalItem> = useMemo(() => {
    const cols = baseColumns.map((col) => {
      const key = getColumnKey(col);
      if (key === 'code') {
        return {
          ...col,
          render: (val: string, record: ApprovalItem) => (
            <span
              style={{ color: '#1890ff', cursor: 'pointer' }}
              onClick={() => openDetail(record)}
            >
              {val}
            </span>
          ),
        };
      }
      if (key === 'productName') {
        return {
          ...col,
          render: (val: string, record: ApprovalItem) => (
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
          render: (val: string, record: ApprovalItem) => (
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
          render: (val: number | string, record: ApprovalItem) => (
            <EditableCell
              type="number"
              value={val === '' || val == null ? null : Number(val)}
              precision={3}
              display={
                key === 'totalPrice' && typeof val === 'number' && val
                  ? <span style={{ color: '#f5222d' }}>{Number(val).toLocaleString()}</span>
                  : key === 'actualAmount' && typeof val === 'number' && val
                    ? <span style={{ color: '#52c41a' }}>{Number(val).toLocaleString()}</span>
                    : formatVal(val)
              }
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (INLINE_TEXT_KEYS.has(key)) {
        return {
          ...col,
          render: (val: unknown, record: ApprovalItem) => (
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
    return [
      ...cols,
      {
        title: '详情',
        key: 'detail',
        width: 80,
        fixed: 'right' as const,
        render: (_: unknown, record: ApprovalItem) => (
          <Button type="link" size="small" onClick={() => openDetail(record)}>
            详情
          </Button>
        ),
      },
      makeEditColumn<ApprovalItem>(handleEdit),
    ];
  }, [handleEdit, openDetail, saveInlineField]);

  const {
    columns,
    components: tableComponents,
    scrollX,
    sticky,
    resetColumnSettings,
    columnVisibilityButton,
    } = useListTableConfig<ApprovalItem>({
    pageKey: PAGE_LIST_KEY,
    defaultColumns,
    minScrollX: 4000,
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
    if (savingForm) return;
    setSavingForm(true);
    try {
      const values = await form.validateFields();
      const user = getStoredUser();
      const now = formatBizDateTime();
      const operator = user.nickname || user.username || '系统';
      const image = await collectUploadImages(imageFileList, 9);
      const attachment = await collectUploadImages(attachmentFileList, 9);
      let code = String(values.code || '').trim();
      if (!editing) {
        const usedCodes = collectUsedSalesCodes(
          dataSource,
          getLocalBizRows<ApprovalItem>(BIZ_KEY),
        );
        code = await resolveNextSalesCode(
          'part-approval',
          usedCodes,
          values.deliveryDate || dayjs(),
        );
        const used = new Set(usedCodes);
        if (used.has(code)) {
          code = nextSalesCodeFromList('part-approval', [...usedCodes, code], values.deliveryDate || dayjs());
        }
      }
      const wasRejected =
        !!editing &&
        (String(editing.processStatus || '').includes('驳回') ||
          String(editing.processStatus || '') === 'rejected');
      const processFields = saveDraft
        ? {
            processStatus: editing?.processStatus || '草稿',
            processStatusColor: editing?.processStatusColor || 'default',
            currentNode: editing?.currentNode || '-',
            currentHandler: editing?.currentHandler || '-',
          }
        : wasRejected || !editing
          ? {
              processStatus: '审批中',
              processStatusColor: 'blue',
              currentNode: '库管',
              currentHandler: '库管员',
            }
          : {
              processStatus: editing?.processStatus || '审批中',
              processStatusColor: editing?.processStatusColor || 'blue',
              currentNode: editing?.currentNode || '库管',
              currentHandler: editing?.currentHandler || '库管员',
            };
      const payload = {
        ...values,
        code,
        deliveryDate: values.deliveryDate?.format?.('YYYY-MM-DD HH:mm:ss') || values.deliveryDate || '',
        image,
        attachment,
        hasImage: image.length > 0,
        hasAttachment: attachment.length > 0,
        submitter: editing?.submitter || operator,
        submitTime: editing?.submitTime || now,
        updateTime: now,
        ...processFields,
      };
      let saved: ApprovalItem;
      if (editing) {
        saved = { ...editing, ...payload };
        setLocalBizRows(BIZ_KEY, upsertSalesLocalRow(getLocalBizRows<ApprovalItem>(BIZ_KEY), saved));
        setDataSource((prev) =>
          dedupeSalesApprovalRows(
            prev.map((r) =>
              r.key === editing.key || r.id === editing.id || (editing.code && r.code === editing.code)
                ? saved
                : r,
            ),
          ),
        );
        message.success(
          saveDraft ? '草稿保存成功' : wasRejected ? '已重新提交' : '修改成功',
        );
        if (!saveDraft && wasRejected) {
          const rk = salesRecordKey(saved);
          if (rk) {
            await batchStartImportProcesses({
              bizKey: BIZ_KEY,
              recordKeys: [rk],
              operatorName: operator,
              notify: false,
            });
          }
        }
      } else {
        const id = Date.now();
        saved = {
          ...payload,
          dataId: undefined,
          id,
          key: code || String(id),
        } as ApprovalItem;
        setLocalBizRows(BIZ_KEY, upsertSalesLocalRow(getLocalBizRows<ApprovalItem>(BIZ_KEY), saved));
        setDataSource((prev) => dedupeSalesApprovalRows([saved, ...prev]));
        message.success(saveDraft ? '草稿保存成功' : '提交成功');
        if (!saveDraft) {
          await batchStartImportProcesses({
            bizKey: BIZ_KEY,
            recordKeys: [salesRecordKey(saved) || String(id)],
            operatorName: operator,
            notify: false,
          });
        }
      }
      const recordKey = salesRecordKey(saved);
      if (recordKey) {
        try {
          await appendBizDataLog(BIZ_KEY, recordKey, {
            action: editing ? '更新' : '创建',
            summary: `${editing ? '更新' : '创建'}配件销售审批单：${saved.code || ''} ${saved.productName || ''}`.trim(),
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断主流程
        }
      }
      setEditing(null);
      setImageFileList([]);
      setAttachmentFileList([]);
      setModalOpen(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      message.error(msg && !/validat/i.test(msg) ? msg : '请填写必要信息');
    } finally {
      setSavingForm(false);
    }
  };

  const metaRecordKey = salesRecordKey(editing);
  const formMeta = {
    submitter: editing?.submitter || getStoredUser().nickname || getStoredUser().username || '-',
    submitTime: editing?.submitTime || '-',
    updateTime: editing?.updateTime || '-',
  };

  const imageUploadProps: UploadProps = {
    listType: 'picture',
    fileList: imageFileList,
    onChange: ({ fileList }) => setImageFileList(fileList),
    beforeUpload: () => false,
  };

  const attachmentUploadProps: UploadProps = {
    fileList: attachmentFileList,
    onChange: ({ fileList }) => setAttachmentFileList(fileList),
    beforeUpload: () => false,
  };

  
  const handleExport = () => {
    void exportListRows({
      allRows: dataSource,
      selectedRowKeys,
      columns: EXCEL_COLUMNS,
      fileName: '配件销售审批单',
      rowKey: (r) => r.key || String(r.id ?? r.code ?? ''),
      fetchAllRows: () =>
        fetchAllFilteredBizRows(
          BIZ_KEY,
          { keyword: keyword || undefined, ...listQuery },
          mapSalesRow,
        ),
    });
  };

  const handleImportRows = async (
    rows: Record<string, unknown>[],
    mode: ImportMode,
    options?: BizExcelImportOptions,
  ) => {
    const user = getStoredUser();
    const now = formatBizDateTime();
    const operator = user.nickname || user.username || '系统';
    const triggerProcess = Boolean(options?.triggerProcess);
    const existing = getLocalBizRows<ApprovalItem>(BIZ_KEY);
    const baseTs = Date.now();
    const codeSeed = [
      ...dataSource.map((r) => r.code),
      ...existing.map((r) => r.code),
    ].filter(Boolean);
    const normalized: Record<string, unknown>[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const productName = String(r.productName ?? '');
      const dataId = String(r.dataId ?? '').trim() || undefined;
      const id = baseTs + i;
      let code = String(r.code ?? '').trim();
      if (!code) {
        try {
          code = await resolveNextSalesCode(
            'part-approval',
            codeSeed,
            r.deliveryDate ? dayjs(String(r.deliveryDate)) : dayjs(),
          );
        } catch {
          code = `IMP${dayjs().format('YYYYMMDD')}${String(i + 1).padStart(4, '0')}`;
        }
        codeSeed.push(code);
      }
      const processStatus = triggerProcess ? '审批中' : '草稿';
      const processStatusColor = triggerProcess ? 'blue' : 'default';
      normalized.push(
        withImportProcessFields(
          {
            dataId,
            code,
            deliveryDate: String(r.deliveryDate ?? ''),
            syncDate: String(r.syncDate ?? ''),
            carNo: String(r.carNo ?? ''),
            receiver: String(r.receiver ?? ''),
            warehouse: String(r.warehouse ?? ''),
            productName,
            productNameColor: productColors[productName] || 'default',
            model: String(r.model ?? ''),
            grossWeight: Number(r.grossWeight) || 0,
            tareWeight: Number(r.tareWeight) || 0,
            netWeight: Number(r.netWeight) || 0,
            contractNo: String(r.contractNo ?? ''),
            unitPrice: Number(r.unitPrice) || 0,
            totalPrice: Number(r.totalPrice) || 0,
            customer: String(r.customer ?? ''),
            address: String(r.address ?? ''),
            contact: String(r.contact ?? ''),
            paymentStatus: String(r.paymentStatus ?? ''),
            outWeight: Number(r.outWeight) || 0,
            actualAmount: Number(r.actualAmount) || 0,
            description: String(r.description ?? ''),
            image: [],
            attachment: [],
            hasImage: false,
            hasAttachment: false,
            submitter: String(r.submitter ?? '') || operator,
            submitTime: String(r.submitTime ?? '') || now,
            updateTime: now,
            processStatusColor,
            id,
            key: code || dataId || String(id),
          },
          {
            triggerProcess,
            operator,
            currentHandler: '库管员',
            currentNode: '库管',
            processStatus,
          },
        ),
      );
    }

    let savedRows: ApprovalItem[] = [];
    if (mode === 'overwrite') {
      savedRows = dedupeSalesApprovalRows(normalized as unknown as ApprovalItem[]);
      setLocalBizRows(BIZ_KEY, savedRows);
      message.success(`已覆盖导入 ${savedRows.length} 条（仅影响本地库）`);
    } else {
      const { next, added, updated } = mergeImportedRows(
        existing as unknown as Record<string, unknown>[],
        normalized,
        mode,
        ['carNo', 'deliveryDate', 'productName', 'model'],
      );
      savedRows = dedupeSalesApprovalRows(
        next.map((r, i) => {
          if (r.id != null) return r as unknown as ApprovalItem;
          const id = baseTs + 10000 + i;
          return { ...r, id, key: String(r.key || id) } as unknown as ApprovalItem;
        }),
      );
      setLocalBizRows(BIZ_KEY, savedRows);
      message.success(
        mode === 'update'
          ? `导入完成：新增 ${added}，更新 ${updated}`
          : `导入完成：新增 ${added} 条`,
      );
    }

    if (triggerProcess) {
      const keys = normalized
        .map((r) => String(r.code || resolveImportRecordKey(r as Record<string, unknown>) || '').trim())
        .filter(Boolean);
      await batchStartImportProcesses({
        bizKey: BIZ_KEY,
        recordKeys: keys,
        operatorName: operator,
      });
      const keySet = new Set(keys);
      const fixed = getLocalBizRows<ApprovalItem>(BIZ_KEY).map((row) => {
        const rk = salesRecordKey(row);
        if (!rk || !keySet.has(rk)) return row;
        if (String(row.processStatus || '') !== '审批中') return row;
        return {
          ...row,
          currentNode: '库管',
          currentHandler: '库管员',
          processStatusColor: 'blue',
        };
      });
      setLocalBizRows(BIZ_KEY, fixed);
      savedRows = fixed;
    }

    const latestLocal = dedupeSalesApprovalRows(savedRows);
    setLocalBizRows(BIZ_KEY, latestLocal);
    setDataSource(mergeLocalRemoteSalesRows(latestLocal, dataSource));
    setTotal((prev) => Math.max(prev, latestLocal.length));
    setPageNo(1);
    setSelectedRowKeys([]);
    setReloadKey((k) => k + 1);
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
        本页读本地库，打开即可。「同步」有数据时增量、无数据时全量；「重新同步所有」仅全量拉取本菜单数据（与空数据时同步相同）。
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
            syncFn={syncJdyPartApproval}
            onSynced={() => {
              setPageNo(1);
              setReloadKey((k) => k + 1);
            }}
          />
          <Button icon={<ImportOutlined />} onClick={() => setImportModalOpen(true)}>
            导入
          </Button>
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
          rowKey={(r) => String(r.code || r.key || r.id)}
          columns={columns}
          components={tableComponents}
          dataSource={dataSource}
          loading={loading}
          rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }}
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

      {/* 添加表单弹窗：保留 Form 挂载，避免 useForm 未连接告警 */}
      <Modal
        title={null}
        open={modalOpen}
        onCancel={() => {
          setEditing(null);
          setImageFileList([]);
          setAttachmentFileList([]);
          setModalOpen(false);
        }}
        footer={null}
        width={isMobile ? '100%' : 1280}
        destroyOnHidden={false}
        forceRender
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '16px 24px' }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 24, color: '#333' }}>{editing ? '编辑配件销售审批单' : '配件销售审批单'}</h2>
          <Form form={form} layout="vertical">
            {/* 第一行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item name="code" label="编号" style={{ flex: 1 }}>
                <Input placeholder="自动生成无需填写" disabled />
              </Form.Item>
              <Form.Item name="deliveryDate" label="出货日期" rules={[{ required: true, message: '请选择出货日期' }]} style={{ flex: 1 }}>
                <DatePicker showTime style={{ width: '100%' }} placeholder="请选择" />
              </Form.Item>
              <Form.Item name="syncDate" label="过磅同步日期" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item name="carNo" label="车号" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第二行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item name="receiver" label="收货单位" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item name="warehouse" label="仓库" style={{ flex: 1 }}>
                <Select placeholder="请选择" options={[{ label: '成品库', value: '成品库' }]} />
              </Form.Item>
            </div>

            {/* 品名和型号 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item name="productName" label="品名" rules={[{ required: true, message: '请选择品名' }]} style={{ flex: 2 }}>
                <Radio.Group>
                  <Space orientation="vertical" size={[8, 8]}>
                    <Space wrap>
                      <Radio value="撕碎料"><Tag color="red">撕碎料</Tag></Radio>
                      <Radio value="废钢"><Tag color="green">废钢</Tag></Radio>
                      <Radio value="底盘料"><Tag color="orange">底盘料</Tag></Radio>
                      <Radio value="铜线"><Tag color="blue">铜线</Tag></Radio>
                      <Radio value="组件"><Tag color="geekblue">组件</Tag></Radio>
                    </Space>
                    <Space wrap>
                      <Radio value="塑料"><Tag color="purple">塑料</Tag></Radio>
                      <Radio value="小件"><Tag color="magenta">小件</Tag></Radio>
                      <Radio value="橡胶"><Tag color="gold">橡胶</Tag></Radio>
                      <Radio value="其他1"><Tag color="default">其他1</Tag></Radio>
                      <Radio value="其他2"><Tag color="green">其他2</Tag></Radio>
                    </Space>
                    <Space wrap>
                      <Radio value="其他3垃圾"><Tag color="lime">其他3垃圾</Tag></Radio>
                      <Radio value="其他4"><Tag color="green">其他4</Tag></Radio>
                      <Radio value="其他5"><Tag color="orange">其他5</Tag></Radio>
                      <Radio value="其他6"><Tag color="purple">其他6</Tag></Radio>
                    </Space>
                  </Space>
                </Radio.Group>
              </Form.Item>
              <Form.Item name="model" label="型号" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第三行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item name="grossWeight" label="毛重" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item name="tareWeight" label="皮重" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item name="netWeight" label="净重" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item name="contractNo" label="合同编号" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第四行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item name="unitPrice" label="单价(RMB/吨不含税)" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item name="totalPrice" label="总价(不含税)" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item name="customer" label="客户" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item name="address" label="地址" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
            </div>

            {/* 第五行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item name="contact" label="联系方式" style={{ flex: 1 }}>
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item name="paymentStatus" label="回款情况" style={{ flex: 1 }}>
                <Select placeholder="请选择" options={[
                  { label: '已回款', value: '已回款' },
                  { label: '未回款', value: '未回款' },
                ]} />
              </Form.Item>
              <Form.Item name="outWeight" label="出库吨重" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item name="actualAmount" label="实际到账金额" style={{ flex: 1 }}>
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
            </div>

            {/* 情况说明 */}
            <Form.Item name="description" label="情况说明" style={{ marginBottom: 24 }}>
              <Input.TextArea rows={4} placeholder="请输入情况说明" />
            </Form.Item>

            {/* 图片和附件 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 24 }}>
              <Form.Item label="图片" style={{ flex: 1, marginBottom: 0 }}>
                <Upload {...imageUploadProps}>
                  <Button icon={<UploadOutlined />}>选择</Button>
                  <div style={{ fontSize: 12, color: '#999', marginTop: 4 }}>拖拽或单击上传</div>
                </Upload>
              </Form.Item>
              <Form.Item label="附件" style={{ flex: 1, marginBottom: 0 }}>
                <Upload {...attachmentUploadProps}>
                  <Button icon={<UploadOutlined />}>选择</Button>
                  <div style={{ fontSize: 12, color: '#999', marginTop: 4 }}>拖拽或单击后粘贴</div>
                </Upload>
              </Form.Item>
            </div>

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
              <Button type="primary" size="large" loading={savingForm} onClick={() => handleModalOk(false)}>提交</Button>
              <Button size="large" loading={savingForm} onClick={() => handleModalOk(true)}>保存草稿</Button>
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

      <PartApprovalDetailDrawer
        open={detailOpen}
        record={detailRecord}
        onClose={() => {
          setDetailOpen(false);
          setDetailRecord(null);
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
          setDataSource((prev) =>
            prev.map((row) =>
              row.key === next.key ||
              row.id === next.id ||
              (next.dataId && row.dataId === next.dataId)
                ? { ...row, ...next }
                : row,
            ),
          );
          try {
            const local = getLocalBizRows<typeof next>(BIZ_KEY);
            const idx = local.findIndex(
              (r) =>
                r.key === next.key ||
                r.id === next.id ||
                (next.dataId && r.dataId === next.dataId),
            );
            if (idx >= 0) {
              const copy = [...local];
              copy[idx] = { ...copy[idx], ...next };
              setLocalBizRows(BIZ_KEY, copy);
            }
          } catch {
            // ignore local patch failures
          }
        }}
      />

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="配件销售审批单"
        matchKeys={['carNo', 'deliveryDate', 'productName', 'model']}
        enableTriggerProcess
        defaultTriggerProcess
        onImport={handleImportRows}
      />
    </div>
  );
}
