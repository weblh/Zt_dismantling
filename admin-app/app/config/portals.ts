import type { ReactNode } from 'react';

export type PortalEntry = {
  path: string;
  title: string;
  desc?: string;
  /** antd icon name key — resolved in UI */
  icon: string;
  color: string;
};

/** 业务 Tab 入口（收车 / 销售 / 金蝶 / 农业等） */
export const BIZ_PORTAL_ENTRIES: PortalEntry[] = [
  { path: '/business/receipt', title: '收车单', desc: '收车业务', icon: 'CarOutlined', color: '#1677ff' },
  { path: '/business/flatbed-settlement', title: '大板结账', desc: '大板车结账', icon: 'CarOutlined', color: '#08979c' },
  { path: '/business/settlement', title: '散户结账', desc: '散户业务结账', icon: 'AccountBookOutlined', color: '#13c2c2' },
  { path: '/business/flatbed-payment-application', title: '大板付款', desc: '大板付款申请', icon: 'PayCircleOutlined', color: '#531dab' },
  { path: '/business/payment-application', title: '散户付款', desc: '散户结账付款', icon: 'PayCircleOutlined', color: '#722ed1' },
  { path: '/business/vehicle-photo', title: '车辆照片', desc: '收车照片', icon: 'CameraOutlined', color: '#eb2f96' },
  { path: '/sales/finished-product-approval', title: '成品审批', desc: '成品销售', icon: 'AuditOutlined', color: '#fa8c16' },
  { path: '/sales/finished-product-ledger', title: '成品台账', desc: '成品台账', icon: 'ProfileOutlined', color: '#faad14' },
  { path: '/sales/part-approval', title: '配件审批', desc: '配件销售', icon: 'FileDoneOutlined', color: '#2f54eb' },
  { path: '/sales/part-ledger', title: '配件台账', desc: '配件台账', icon: 'UnorderedListOutlined', color: '#597ef7' },
  { path: '/sales/finished-product-statistics', title: '成品统计', desc: '销售统计', icon: 'BarChartOutlined', color: '#fa541c' },
  { path: '/sales/part-statistics', title: '配件统计', desc: '销售统计', icon: 'PieChartOutlined', color: '#eb2f96' },
  { path: '/agriculture/recycle-certificate-ledger', title: '回收证明台账', desc: '回收凭证', icon: 'FileProtectOutlined', color: '#52c41a' },
  { path: '/agriculture/recycle-certificate-daily', title: '回收证明日报', desc: '日报统计', icon: 'CalendarOutlined', color: '#73d13d' },
  { path: '/kingdee/voucher', title: '金蝶凭证', desc: '凭证管理', icon: 'BookOutlined', color: '#08979c' },
  { path: '/kingdee/bank-statement', title: '银行流水', desc: '流水对账', icon: 'BankOutlined', color: '#006d75' },
  { path: '/kingdee/supplier', title: '金蝶供应商', desc: '供应商', icon: 'TeamOutlined', color: '#5b8c00' },
  { path: '/kingdee/account', title: '金蝶账套', desc: '账套配置', icon: 'BookOutlined', color: '#006d75' },
  { path: '/kingdee/retail-transfer', title: '散户调拨', desc: '散户流水', icon: 'PayCircleOutlined', color: '#531dab' },
  { path: '/finance/salary-details', title: '工资明细', desc: '工资条', icon: 'PayCircleOutlined', color: '#cf1322' },
  { path: '/basic/supplier', title: '供应商', desc: '基础资料', icon: 'ShopOutlined', color: '#d48806' },
  { path: '/basic/salesman', title: '业务员', desc: '基础资料', icon: 'UserOutlined', color: '#1d39c4' },
  { path: '/basic/vehicle-model', title: '车辆型号', desc: '基础资料', icon: 'CarOutlined', color: '#0958d9' },
  { path: '/basic/product-name', title: '产品名称', desc: '基础资料', icon: 'ProfileOutlined', color: '#d46b08' },
  { path: '/basic/payee-info', title: '收款信息', desc: '基础资料', icon: 'AccountBookOutlined', color: '#08979c' },
  { path: '/basic/staff', title: '生产人员', desc: '基础资料', icon: 'TeamOutlined', color: '#389e0d' },
  { path: '/inquiry/list', title: '网站询价', desc: '官网咨询', icon: 'FileDoneOutlined', color: '#cf1322' },
];

/** 生产 Tab 入口 */
export const PROD_PORTAL_ENTRIES: PortalEntry[] = [
  { path: '/production/weighing-inspection', title: '过磅查验', desc: '过磅查验', icon: 'DashboardOutlined', color: '#1677ff' },
  { path: '/production/inspection-photo', title: '查验照片', desc: '查验拍照', icon: 'CameraOutlined', color: '#13c2c2' },
  { path: '/production/scrapped-vehicle', title: '报废车辆', desc: '报废车管理', icon: 'CarOutlined', color: '#fa541c' },
  { path: '/production/pick-top-photo', title: '挑顶照片', desc: '挑顶拍照', icon: 'PictureOutlined', color: '#eb2f96' },
  { path: '/production/disassembly', title: '拆解', desc: '拆解作业', icon: 'ToolOutlined', color: '#722ed1' },
  { path: '/production/comprehensive-disassembly', title: '综合拆解', desc: '综合拆解', icon: 'ClusterOutlined', color: '#2f54eb' },
];

export type H5TabKey = 'home' | 'biz' | 'prod' | 'mine';

export const H5_TAB_PATHS: Record<H5TabKey, string> = {
  home: '/home',
  biz: '/biz',
  prod: '/prod',
  mine: '/mine',
};

/** 是否为底部 Tab 根页面（显示 TabBar） */
export function isH5TabRoot(logicalPath: string): boolean {
  return (
    logicalPath === '/home' ||
    logicalPath === '/biz' ||
    logicalPath === '/prod' ||
    logicalPath === '/mine'
  );
}

export function resolveActiveTab(logicalPath: string): H5TabKey | null {
  if (logicalPath === '/home' || logicalPath === '/workbench') return 'home';
  if (logicalPath === '/biz') return 'biz';
  if (logicalPath === '/prod') return 'prod';
  if (logicalPath === '/mine') return 'mine';
  if (
    logicalPath.startsWith('/business') ||
    logicalPath.startsWith('/sales') ||
    logicalPath.startsWith('/agriculture') ||
    logicalPath.startsWith('/kingdee') ||
    logicalPath.startsWith('/finance') ||
    logicalPath.startsWith('/basic') ||
    logicalPath.startsWith('/inquiry')
  ) {
    return 'biz';
  }
  if (logicalPath.startsWith('/mine')) return 'mine';
  if (logicalPath.startsWith('/production')) return 'prod';
  return null;
}

export type PortalIconMap = Record<string, ReactNode>;
