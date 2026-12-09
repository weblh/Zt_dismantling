import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Table, Button, Space, Tag, Input, Select, DatePicker, Modal, Form, Radio, Upload,
  InputNumber, Image, Tooltip,
} from 'antd';
import { appMessage as message } from '@/components/AntdAppBridge';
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
import FinishedProductApprovalDetailDrawer from '@/components/FinishedProductApprovalDetailDrawer';
import { getJdyBusinessData, syncJdyFinishedProductApproval } from '@/api/jdy';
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
import type { UploadFile } from 'antd/es/upload/interface';
import { useIsMobile } from '@/hooks/useIsMobile';
import { withMobilePagination } from '@/utils/mobileUi';
import { nextSalesCodeFromList, resolveNextSalesCode } from '@/utils/salesCode';
import { collectUploadImages, urlsToUploadFileList } from '@/utils/h5Upload';
import type { FieldFilterOp } from '@/utils/fieldFilterOps';

const BIZ_KEY = 'finished-product-approval';
const PAGE_LIST_KEY = 'sales.finished-product-approval';
const DEFAULT_SORT = { key: 'submitTime', order: 'descend' as const };

const EXCEL_COLUMNS: ExcelColumn[] = [
  { key: 'dataId', title: 'data_id', aliases: ['dataId', '数据ID', '简道云ID'], optional: true },
  { key: 'code', title: '编号', aliases: ['流水号', '单据编号'], optional: true },
  {
    key: 'deliveryDate',
    title: '出货日期',
    aliases: ['出库日期', '销售日期', '日期'],
  },
  { key: 'poundNo', title: '磅单号', aliases: ['提单号', '过磅单号'], optional: true },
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
  {
    key: 'deductWeight',
    title: '扣重',
    aliases: ['扣减重量', '扣吨'],
    importParse: parseNumberCell,
    optional: true,
  },
  { key: 'netWeight', title: '净重', importParse: parseNumberCell, optional: true },
  {
    key: 'unitPrice',
    title: '单价',
    aliases: ['单价 (RMB/吨含税)', '单价(RMB/吨含税)', '单价 (RMB/吨)', '单价(RMB/吨)', 'RMB/吨'],
    importParse: parseNumberCell,
    optional: true,
  },
  {
    key: 'totalPrice',
    title: '总价',
    aliases: ['总价 （含税）', '总价(含税)', '合价 (含税)', '合价(含税)', '合价', '价 (含税)', '价(含税)'],
    importParse: parseNumberCell,
    optional: true,
  },
  {
    key: 'contractNo',
    title: '合同号',
    aliases: ['合同编号', '合同'],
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
    key: 'timeAmount',
    title: '实际到账金额',
    aliases: ['时间到账金额', '到账金额'],
    importParse: parseNumberCell,
    optional: true,
  },
  { key: 'description', title: '情况说明', aliases: ['说明', '备注', 'remark'], optional: true },
  { key: 'submitter', title: '提交人', optional: true },
  { key: 'submitTime', title: '提交时间', optional: true },
  { key: 'updateTime', title: '更新时间', optional: true },
];


const INLINE_TEXT_KEYS = new Set([
  'poundNo',
  'carNo',
  'receiver',
  'warehouse',
  'model',
  'customer',
  'address',
  'contact',
  'paymentStatus',
  'description',
]);

const INLINE_NUMBER_KEYS = new Set([
  'grossWeight',
  'tareWeight',
  'deductWeight',
  'netWeight',
  'unitPrice',
  'totalPrice',
  'outWeight',
  'timeAmount',
]);

interface ApprovalItem {
  key: string;
  dataId?: string;
  id: number;
  code: string;
  deliveryDate: string;
  poundNo: string;
  syncDate: string;
  carNo: string;
  receiver: string;
  warehouse: string;
  productName: string;
  productNameColor: string;
  model: string;
  grossWeight: number;
  tareWeight: number;
  deductWeight: number;
  netWeight: number;
  contractNo?: string;
  unitPrice: number;
  totalPrice: number;
  customer: string;
  address: string;
  contact: string;
  paymentStatus: string;
  outWeight: number;
  timeAmount: number;
  description: string;
  image?: string[] | string;
  attachment?: string[] | string;
  submitter: string;
  submitTime: string;
  updateTime: string;
  processStatus: string;
  currentNode: string;
  currentHandler: string;
}

function toUrlList(value?: string[] | string | null): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u) || u.startsWith('/images/'));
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

const productNameColors: Record<string, string> = {
  '撕碎料': 'red',
  '废钢': 'green',
  '底盘料': 'orange',
  '铜线': 'blue',
  '铝件': 'cyan',
  '塑料': 'purple',
  '小件': 'magenta',
  '橡胶': 'gold',
  '其他1': 'geekblue',
  '其他2': 'volcano',
  '其他3': 'lime',
  '其他4': 'amber',
  '其他5': 'yellow',
  '其他6': 'pink',
};

const mockData = [
  {
    key: '1', code: '202608030...', deliveryDate: '2026-08-03 18:34:47', poundNo: 'XS20260803002',
    syncDate: '2026-08-03 10:10:38', carNo: '晋A6TS98', receiver: '冯张', warehouse: '',
    productName: '底盘料', productNameColor: 'orange', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '张三', submitTime: '2026-08-03 18:34:47', updateTime: '2026-08-03 18:34:47',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '2', code: '202608030...', deliveryDate: '2026-08-03 18:35:44', poundNo: 'XS20260803001',
    syncDate: '2026-08-03 10:09:20', carNo: '晋A6TS98', receiver: '冯张', warehouse: '',
    productName: '橡胶', productNameColor: 'gold', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '张三', submitTime: '2026-08-03 18:35:44', updateTime: '2026-08-03 18:35:44',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '3', code: '202608020...', deliveryDate: '2026-08-02 18:33:57', poundNo: 'XS20260802002',
    syncDate: '2026-08-02 13:39:24', carNo: '晋A6TS98', receiver: '冯张', warehouse: '',
    productName: '底盘料', productNameColor: 'orange', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '张三', submitTime: '2026-08-02 18:33:57', updateTime: '2026-08-02 18:33:57',
    processStatus: '审批中', currentNode: '部门审批', currentHandler: '李四'
  },
  {
    key: '4', code: '202608020...', deliveryDate: '2026-08-02 18:32:13', poundNo: 'XS20260802001',
    syncDate: '2026-08-02 13:37:20', carNo: '晋A6TS98', receiver: '冯张', warehouse: '',
    productName: '橡胶', productNameColor: 'gold', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '张三', submitTime: '2026-08-02 18:32:13', updateTime: '2026-08-02 18:32:13',
    processStatus: '审批中', currentNode: '部门审批', currentHandler: '李四'
  },
  {
    key: '5', code: '202608010...', deliveryDate: '2026-08-01 16:34:13', poundNo: 'XS20260801005',
    syncDate: '2026-08-01 16:43:14', carNo: '晋L73813', receiver: '丰驰', warehouse: '',
    productName: '撕碎料', productNameColor: 'red', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '王五', submitTime: '2026-08-01 16:34:13', updateTime: '2026-08-01 16:34:13',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '6', code: '202608010...', deliveryDate: '2026-08-01 16:15:50', poundNo: 'XS20260801004',
    syncDate: '2026-08-01 16:15:50', carNo: '晋L3456', receiver: '丰驰', warehouse: '',
    productName: '撕碎料', productNameColor: 'red', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '王五', submitTime: '2026-08-01 16:15:50', updateTime: '2026-08-01 16:15:50',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '7', code: '202608010...', deliveryDate: '2026-08-01 18:31:12', poundNo: 'XS20260801003',
    syncDate: '2026-08-01 16:02:10', carNo: '晋JRL297', receiver: '洪洞', warehouse: '',
    productName: '其他3', productNameColor: 'lime', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '赵六', submitTime: '2026-08-01 18:31:12', updateTime: '2026-08-01 18:31:12',
    processStatus: '已驳回', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '8', code: '202608010...', deliveryDate: '2026-08-01 18:30:58', poundNo: 'XS20260801002',
    syncDate: '2026-08-01 13:59:25', carNo: '晋JRL297', receiver: '洪洞', warehouse: '',
    productName: '其他3', productNameColor: 'lime', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '赵六', submitTime: '2026-08-01 18:30:58', updateTime: '2026-08-01 18:30:58',
    processStatus: '已驳回', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '9', code: '202608010...', deliveryDate: '2026-08-01 18:30:43', poundNo: 'XS20260801001',
    syncDate: '2026-08-01 09:12:07', carNo: '晋JRL297', receiver: '洪洞', warehouse: '',
    productName: '其他3', productNameColor: 'lime', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '赵六', submitTime: '2026-08-01 18:30:43', updateTime: '2026-08-01 18:30:43',
    processStatus: '审批中', currentNode: '总经理审批', currentHandler: '孙七'
  },
  {
    key: '10', code: '202607310...', deliveryDate: '2026-07-31 18:21:38', poundNo: 'XS20260731001',
    syncDate: '2026-07-31 17:24:05', carNo: '晋A6TS98', receiver: '冯张', warehouse: '',
    productName: '橡胶', productNameColor: 'gold', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '张三', submitTime: '2026-07-31 18:21:38', updateTime: '2026-07-31 18:21:38',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '11', code: '202607300...', deliveryDate: '2026-07-30 15:18:03', poundNo: 'XS20260730001',
    syncDate: '2026-07-30 15:05:55', carNo: '晋JRL297', receiver: '洪洞', warehouse: '',
    productName: '其他3', productNameColor: 'lime', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '赵六', submitTime: '2026-07-30 15:18:03', updateTime: '2026-07-30 15:18:03',
    processStatus: '已驳回', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '12', code: '202607310...', deliveryDate: '2026-07-30 15:17:53', poundNo: 'XS20260713007',
    syncDate: '2026-07-13 09:10:35', carNo: '晋L3456', receiver: '丰驰', warehouse: '',
    productName: '撕碎料', productNameColor: 'red', model: '',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '王五', submitTime: '2026-07-30 15:17:53', updateTime: '2026-07-30 15:17:53',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
  {
    key: '13', code: '202607300...', deliveryDate: '2026-07-30 11:57:17', poundNo: '',
    syncDate: '2026-07-30', carNo: '晋L11155', receiver: '丰驰', warehouse: '成品库',
    productName: '撕碎料', productNameColor: 'red', model: '破碎',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '王五', submitTime: '2026-07-30 11:57:17', updateTime: '2026-07-30 11:57:17',
    processStatus: '审批中', currentNode: '部门审批', currentHandler: '李四'
  },
  {
    key: '14', code: '202607300...', deliveryDate: '2026-07-14 11:55:09', poundNo: '',
    syncDate: '2026-07-14', carNo: '晋L11155', receiver: '华成', warehouse: '成品库',
    productName: '撕碎料', productNameColor: 'red', model: '车',
    grossWeight: 0, tareWeight: 0, deductWeight: 0, netWeight: 0, unitPrice: 0, totalPrice: 0,
    customer: '', address: '', contact: '', paymentStatus: '', outWeight: 0, timeAmount: 0,
    description: '', image: '', attachment: '',
    submitter: '孙八', submitTime: '2026-07-14 11:55:09', updateTime: '2026-07-14 11:55:09',
    processStatus: '已通过', currentNode: '已完成', currentHandler: '-'
  },
];

const baseColumns: ColumnsType<ApprovalItem> = [
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>编号</span>,
    dataIndex: 'code',
    width: 140,
    fixed: 'left',
    render: (val: string) => <span>{val}</span>,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>出货日期</span>,
    dataIndex: 'deliveryDate',
    width: 160,
    sorter: true,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>磅单号</span>,
    dataIndex: 'poundNo',
    width: 160,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>过磅同步日期</span>,
    dataIndex: 'syncDate',
    width: 160,
    sorter: true,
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
    render: (val: string, record: ApprovalItem) => (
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
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>皮重</span>,
    dataIndex: 'tareWeight',
    width: 90,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>扣重</span>,
    dataIndex: 'deductWeight',
    width: 90,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>净重</span>,
    dataIndex: 'netWeight',
    width: 90,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>合同号</span>,
    dataIndex: 'contractNo',
    width: 120,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>单价(RMB/吨含税)</span>,
    dataIndex: 'unitPrice',
    width: 140,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>总价(含税)</span>,
    dataIndex: 'totalPrice',
    width: 120,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>客户</span>,
    dataIndex: 'customer',
    width: 100,
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>地址</span>,
    dataIndex: 'address',
    width: 120,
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
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>出库吨重</span>,
    dataIndex: 'outWeight',
    width: 100,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>实际到账金额</span>,
    dataIndex: 'timeAmount',
    width: 120,
    align: 'right',
    render: (val: number) => val ? val.toFixed(2) : '-',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>情况说明</span>,
    dataIndex: 'description',
    width: 120,
  },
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
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>流程状态</span>,
    dataIndex: 'processStatus',
    width: 100,
    fixed: 'right',
    render: (val: string) => {
      const colorMap: Record<string, string> = {
        '已通过': 'green',
        '审批中': 'blue',
        '已驳回': 'red',
      };
      return <Tag color={colorMap[val] || 'default'}>{val}</Tag>;
    },
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>当前节点</span>,
    dataIndex: 'currentNode',
    width: 120,
    render: (val: string) => val !== '-' ? val : '',
  },
  {
    title: <span style={{ whiteSpace: 'nowrap' }}>当前负责人</span>,
    dataIndex: 'currentHandler',
    width: 100,
    render: (val: string) => val !== '-' ? val : '',
  },
];

const productOptions = [
  { label: '撕碎料', value: '撕碎料' },
  { label: '废钢', value: '废钢' },
  { label: '底盘料', value: '底盘料' },
  { label: '铜线', value: '铜线' },
  { label: '铝件', value: '铝件' },
  { label: '塑料', value: '塑料' },
  { label: '小件', value: '小件' },
  { label: '橡胶', value: '橡胶' },
  { label: '其他1', value: '其他1' },
  { label: '其他2', value: '其他2' },
  { label: '其他3', value: '其他3' },
  { label: '其他4', value: '其他4' },
  { label: '其他5', value: '其他5' },
  { label: '其他6', value: '其他6' },
];

const beforeUpload = (file: UploadFile) => {
  const isLt5M = (file.size ?? 0) / 1024 / 1024 < 5;
  if (!isLt5M) {
    message.error('文件大小不能超过 5MB!');
    return Upload.LIST_IGNORE;
  }
  // 阻止自动上传，保留 originFileObj，提交时走 /api/files/images
  return false;
};

const FILTER_FIELDS = [
  { key: 'code', label: '编号' },
  { key: 'deliveryDate', label: '出货日期' },
  { key: 'poundNo', label: '磅单号' },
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
  deductWeight: '扣重',
  netWeight: '净重',
  unitPrice: '单价',
  totalPrice: '总价',
  address: '地址',
  contact: '联系方式',
  outWeight: '出库吨重',
  timeAmount: '实际到账金额',
};

function salesRecordKey(
  record: Pick<ApprovalItem, 'key' | 'dataId' | 'id' | 'code'> | null | undefined,
) {
  const k = resolveSalesApprovalRecordKey(record);
  return k || undefined;
}

function toNumericId(r: Record<string, unknown>): number {
  const n = Number(r.id);
  if (Number.isFinite(n) && n > 0) return n;
  const fromKey = Number(String(r.dataId ?? r.key ?? '').replace(/\D/g, '').slice(-12));
  if (Number.isFinite(fromKey) && fromKey > 0) return fromKey;
  return Date.now();
}

function mapSalesRow(r: Record<string, unknown>): ApprovalItem {
  const productName = String(r.productName || '');
  const id = toNumericId(r);
  const code = String(r.code ?? '').trim();
  // 列表 key 必须唯一：优先编号，绝不用可能重复的 dataId
  const key = code || String(r.key ?? '').trim() || `id:${id}`;
  return {
    ...(r as unknown as ApprovalItem),
    key,
    code,
    dataId: r.dataId != null && String(r.dataId).trim() ? String(r.dataId).trim() : undefined,
    id,
    description: String(r.description ?? r.remark ?? ''),
    productName,
    productNameColor: productNameColors[productName] || String(r.productNameColor || 'default'),
    deductWeight: Number(r.deductWeight) || 0,
    image: toUrlList(r.image as string[] | string | null),
    attachment: toUrlList(r.attachment as string[] | string | null),
  };
}

export default function FinishedProductApproval() {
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

  const openDetail = useCallback((record: ApprovalItem) => {
    setDetailRecord(record);
    setDetailOpen(true);
  }, []);

  // 纠正本地：去重同编号 + 销售节点展示纠正为库管
  useEffect(() => {
    const local = getLocalBizRows<ApprovalItem>(BIZ_KEY);
    let changed = false;
    const fixed = dedupeSalesApprovalRows(
      local.map((row) => {
        const status = String(row.processStatus || '');
        if (status !== '审批中') return row;
        const node = String(row.currentNode || '').trim();
        if (node && node !== '-' && node !== '销售' && !node.includes('销售')) return row;
        changed = true;
        return { ...row, currentNode: '库管', currentHandler: '库管员' };
      }),
    );
    if (changed || fixed.length !== local.length) {
      setLocalBizRows(BIZ_KEY, fixed);
      setReloadKey((k) => k + 1);
    }
  }, []);

  // 列表筛选排序由后端全量处理
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await getJdyBusinessData('finished-product-approval', {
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
          message.error('成品销售审批单加载失败，请稍后重试');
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


  /** 服务端分页契约：当前页 dataSource 条数不得超过 pageSize，否则 antd 报警 */

  const handleAdd = async () => {
    setEditing(null);
    form.resetFields();
    setModalOpen(true);
    try {
      const code = await resolveNextSalesCode(
        'finished-product-approval',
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

  const toPickerDate = (value?: string | null) => {
    if (!value) return undefined;
    const d = dayjs(value);
    return d.isValid() ? d : undefined;
  };

  const handleEdit = useCallback((record: ApprovalItem) => {
    setEditing(record);
    setModalOpen(true);
    // destroyOnHidden 下先打开再赋值，避免 Form 未挂载；DatePicker 必须传 dayjs
    queueMicrotask(() => {
      form.setFieldsValue({
        ...record,
        deliveryDate: toPickerDate(record.deliveryDate),
        syncDate: toPickerDate(record.syncDate),
        images: urlsToUploadFileList(toUrlList(record.image), 'fp-img'),
        attachments: urlsToUploadFileList(toUrlList(record.attachment), 'fp-att'),
      });
    });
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
        patch.productNameColor = productNameColors[name] || 'default';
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
              options={productOptions}
              display={<Tag color={record.productNameColor}>{val}</Tag>}
              onSave={(next) => saveInlineField(record, key, next)}
            />
          ),
        };
      }
      if (INLINE_NUMBER_KEYS.has(key)) {
        return {
          ...col,
          render: (val: number, record: ApprovalItem) => (
            <EditableCell
              type="number"
              value={val}
              precision={2}
              display={val ? Number(val).toFixed(2) : '-'}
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
    minScrollX: 3200,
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
      let code = String(values.code || '').trim();
      if (!editing) {
        const usedCodes = collectUsedSalesCodes(
          dataSource,
          getLocalBizRows<ApprovalItem>(BIZ_KEY),
        );
        code = await resolveNextSalesCode(
          'finished-product-approval',
          usedCodes,
          values.deliveryDate || dayjs(),
        );
        // 再挡一层：若仍撞号则本地顺延
        const used = new Set(usedCodes);
        if (used.has(code)) {
          code = nextSalesCodeFromList(
            'finished-product-approval',
            [...usedCodes, code],
            values.deliveryDate || dayjs(),
          );
        }
      }
      const wasRejected =
        !!editing &&
        (String(editing.processStatus || '').includes('驳回') ||
          String(editing.processStatus || '') === 'rejected');
      const processFields = saveDraft
        ? {
            processStatus: editing?.processStatus || '草稿',
            currentNode: editing?.currentNode || '-',
            currentHandler: editing?.currentHandler || '-',
          }
        : wasRejected || !editing
          ? {
              processStatus: '审批中',
              currentNode: '库管',
              currentHandler: '库管员',
            }
          : {
              processStatus: editing?.processStatus || '审批中',
              currentNode: editing?.currentNode || '库管',
              currentHandler: editing?.currentHandler || '库管员',
            };
      const image = await collectUploadImages(
        (Array.isArray(values.images) ? values.images : []) as UploadFile[],
        9,
      );
      const attachment = await collectUploadImages(
        (Array.isArray(values.attachments) ? values.attachments : []) as UploadFile[],
        9,
      );
      const { images: _images, attachments: _attachments, ...restValues } = values as Record<string, unknown> & {
        images?: UploadFile[];
        attachments?: UploadFile[];
      };
      const payload = {
        ...restValues,
        code,
        deductWeight: Number(values.deductWeight) || 0,
        deliveryDate: values.deliveryDate?.format?.('YYYY-MM-DD HH:mm:ss') || values.deliveryDate || '',
        syncDate: values.syncDate?.format?.('YYYY-MM-DD HH:mm:ss') || values.syncDate || '',
        image,
        attachment,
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
        // 草稿/驳回提交都要发起库管待办（含地磅写入的草稿补全后提交）
        if (!saveDraft) {
          const wasDraft =
            String(editing.processStatus || '').includes('草稿') ||
            String(editing.processStatus || '') === 'draft' ||
            !String(editing.processStatus || '').trim();
          if (wasRejected || wasDraft) {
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
        }
      } else {
        const id = Date.now();
        saved = {
          ...payload,
          // 新建单不要沿用表单里可能残留的 dataId，否则会串到旧单日志/流程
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
            summary: `${editing ? '更新' : '创建'}成品销售审批单：${saved.code || ''} ${saved.productName || ''}`.trim(),
            operatorName: operator,
          });
          setMetaTick((t) => t + 1);
        } catch {
          // 日志失败不阻断主流程
        }
      }
      setEditing(null);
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

  
  const handleExport = () => {
    void exportListRows({
      allRows: dataSource,
      selectedRowKeys,
      columns: EXCEL_COLUMNS,
      fileName: '成品销售审批单',
      rowKey: (r) => r.key,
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
            'finished-product-approval',
            codeSeed,
            r.deliveryDate ? dayjs(String(r.deliveryDate)) : dayjs(),
          );
        } catch {
          code = `IMP${dayjs().format('YYYYMMDD')}${String(i + 1).padStart(4, '0')}`;
        }
        codeSeed.push(code);
      }
      normalized.push(
        withImportProcessFields(
          {
            dataId,
            code,
            deliveryDate: String(r.deliveryDate ?? ''),
            poundNo: String(r.poundNo ?? ''),
            syncDate: String(r.syncDate ?? ''),
            carNo: String(r.carNo ?? ''),
            receiver: String(r.receiver ?? ''),
            warehouse: String(r.warehouse ?? ''),
            productName,
            productNameColor: productNameColors[productName] || 'default',
            model: String(r.model ?? ''),
            grossWeight: Number(r.grossWeight) || 0,
            tareWeight: Number(r.tareWeight) || 0,
            deductWeight: Number(r.deductWeight) || 0,
            netWeight: Number(r.netWeight) || 0,
            unitPrice: Number(r.unitPrice) || 0,
            totalPrice: Number(r.totalPrice) || 0,
            contractNo: String(r.contractNo ?? ''),
            customer: String(r.customer ?? ''),
            address: String(r.address ?? ''),
            contact: String(r.contact ?? ''),
            paymentStatus: String(r.paymentStatus ?? ''),
            outWeight: Number(r.outWeight) || 0,
            timeAmount: Number(r.timeAmount) || 0,
            description: String(r.description ?? ''),
            submitter: String(r.submitter ?? '') || operator,
            submitTime: String(r.submitTime ?? '') || now,
            updateTime: now,
            id,
            // 以业务编号作为稳定 key，杜绝多单共用 dataId 串日志/流程
            key: code || dataId || String(id),
          },
          {
            triggerProcess,
            operator,
            currentHandler: '库管员',
            currentNode: '库管',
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
        ['poundNo', 'carNo', 'deliveryDate'],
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
      // 纠正本地流程态：提交后直接到库管
      const keySet = new Set(keys);
      const fixed = getLocalBizRows<ApprovalItem>(BIZ_KEY).map((row) => {
        const rk = salesRecordKey(row);
        if (!rk || !keySet.has(rk)) return row;
        if (String(row.processStatus || '') !== '审批中') return row;
        return { ...row, currentNode: '库管', currentHandler: '库管员' };
      });
      setLocalBizRows(BIZ_KEY, fixed);
      savedRows = fixed;
    }

    // 立即刷新列表（不等待远端 GET），避免导入后必须手动刷新页面才看得见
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
            syncFn={syncJdyFinishedProductApproval}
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

      {/* 添加表单弹窗：不销毁 Form，避免 useForm 未连接告警 */}
      <Modal
        title={null}
        open={modalOpen}
        onCancel={() => { setEditing(null); setModalOpen(false); }}
        footer={null}
        width={isMobile ? '100%' : 1280}
        destroyOnHidden={false}
        forceRender
        styles={{ body: { padding: 0, maxHeight: '85vh', overflowY: 'auto' } }}
      >
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0, padding: '16px 24px' }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 24, color: '#333' }}>{editing ? '编辑成品销售审批单' : '成品销售审批单'}</h2>
          <Form
            form={form}
            layout="vertical"
            className="approval-form"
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
                name="poundNo"
                label="磅单号"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item
                name="syncDate"
                label="过磅同步日期"
                style={{ flex: 1 }}
              >
                <DatePicker style={{ width: '100%' }} placeholder="请选择" />
              </Form.Item>
            </div>

            {/* 第三行 */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
              <Form.Item
                name="carNo"
                label="车号"
                style={{ flex: 1 }}
              >
                <Input placeholder="请输入" />
              </Form.Item>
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
                <Input placeholder="请输入，如成品库" allowClear />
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
                name="deductWeight"
                label="扣重"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" min={0} />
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
                label="单价(RMB/吨含税)"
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
                <Input placeholder="请输入" />
              </Form.Item>
              <Form.Item
                name="outWeight"
                label="出库吨重"
                style={{ flex: 1 }}
              >
                <InputNumber style={{ width: '100%' }} placeholder="请填写数值" />
              </Form.Item>
              <Form.Item
                name="timeAmount"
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
              style={{ marginBottom: 16 }}
            >
              <Input.TextArea rows={4} placeholder="请输入情况说明" />
            </Form.Item>

            {/* 图片和附件 */}
            <div style={{ display: 'flex', gap: 32, marginBottom: 24 }}>
              <Form.Item
                name="images"
                label="图片"
                style={{ flex: 1 }}
                valuePropName="fileList"
                getValueFromEvent={(e: any) => (Array.isArray(e) ? e : e?.fileList)}
              >
                <Upload
                  listType="picture"
                  multiple
                  beforeUpload={beforeUpload}
                  accept="image/*"
                >
                  <div>
                    <UploadOutlined style={{ fontSize: 24, color: '#1890ff' }} />
                    <div style={{ marginTop: 8, color: '#1890ff' }}>选择</div>
                    <div style={{ fontSize: 12, color: '#999' }}>拖拽或单击上传</div>
                  </div>
                </Upload>
              </Form.Item>
              <Form.Item
                name="attachments"
                label="附件"
                style={{ flex: 1 }}
                valuePropName="fileList"
                getValueFromEvent={(e: any) => (Array.isArray(e) ? e : e?.fileList)}
              >
                <Upload
                  multiple
                  beforeUpload={beforeUpload}
                >
                  <div>
                    <UploadOutlined style={{ fontSize: 24, color: '#1890ff' }} />
                    <div style={{ marginTop: 8, color: '#1890ff' }}>选择</div>
                    <div style={{ fontSize: 12, color: '#999' }}>拖拽或单击后上传</div>
                  </div>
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
            <div style={{ display: 'flex', gap: 16, justifyContent: 'flex-start', paddingTop: 8, borderTop: '1px solid #f0f0f0' }}>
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

      <FinishedProductApprovalDetailDrawer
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
            const local = getLocalBizRows<ApprovalItem>(BIZ_KEY);
            const idx = local.findIndex(
              (r) => r.key === next.key || (next.dataId && r.dataId === next.dataId) || r.id === next.id,
            );
            if (idx >= 0) {
              const copy = [...local];
              copy[idx] = { ...copy[idx], ...next };
              setLocalBizRows(BIZ_KEY, copy);
            }
          } catch {
            // ignore
          }
        }}
      />

      <BizExcelImportModal
        open={importModalOpen}
        onCancel={() => setImportModalOpen(false)}
        columns={EXCEL_COLUMNS}
        fileName="成品销售审批单"
        matchKeys={['poundNo', 'carNo', 'deliveryDate']}
        enableTriggerProcess
        defaultTriggerProcess
        onImport={handleImportRows}
      />
    </div>
  );
}
