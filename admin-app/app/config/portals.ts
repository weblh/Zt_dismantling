import type { ReactNode } from 'react';

export type PortalEntry = {
  path: string;
  title: string;
  desc?: string;
  /** antd icon name key — resolved in UI */
  icon: string;
  color: string;
};

/** 业务 Tab 入口（仅保留结账 / 付款申请 / 成品配件审批台账） */
export const BIZ_PORTAL_ENTRIES: PortalEntry[] = [
  { path: '/business/flatbed-settlement', title: '大板结账', desc: '大板车结账', icon: 'CarOutlined', color: '#08979c' },
  { path: '/business/settlement', title: '散户结账', desc: '散户业务结账', icon: 'AccountBookOutlined', color: '#13c2c2' },
  { path: '/business/vehicle-receipt-summary', title: '收车汇总', desc: '按日台数吨位总价', icon: 'BarChartOutlined', color: '#08979c' },
  { path: '/business/flatbed-payment-application', title: '大板付款', desc: '大板付款申请', icon: 'PayCircleOutlined', color: '#531dab' },
  { path: '/business/payment-application', title: '散户付款', desc: '散户结账付款', icon: 'PayCircleOutlined', color: '#722ed1' },
  { path: '/basic/payee-info', title: '收款人', desc: '添加收款人信息', icon: 'BankOutlined', color: '#389e0d' },
  { path: '/sales/finished-product-approval', title: '成品审批', desc: '成品销售', icon: 'AuditOutlined', color: '#fa8c16' },
  { path: '/sales/finished-product-ledger', title: '成品台账', desc: '成品台账', icon: 'ProfileOutlined', color: '#faad14' },
  { path: '/sales/part-approval', title: '配件审批', desc: '配件销售', icon: 'FileDoneOutlined', color: '#2f54eb' },
  { path: '/sales/part-ledger', title: '配件台账', desc: '配件台账', icon: 'UnorderedListOutlined', color: '#597ef7' },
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

export type H5TabKey = 'home' | 'biz' | 'prod' | 'chat' | 'mine';

export const H5_TAB_PATHS: Record<H5TabKey, string> = {
  home: '/home',
  biz: '/biz',
  prod: '/prod',
  chat: '/chat',
  mine: '/mine',
};

/** 是否为底部 Tab 根页面（显示 TabBar） */
export function isH5TabRoot(logicalPath: string): boolean {
  return (
    logicalPath === '/home' ||
    logicalPath === '/biz' ||
    logicalPath === '/prod' ||
    logicalPath === '/chat' ||
    logicalPath === '/mine'
  );
}

/** 去掉历史 `/pricing` 镜像前缀后再判定 Tab（与独立议价站路径对齐） */
function stripPricingPrefix(logicalPath: string): string {
  if (logicalPath === '/pricing') return '/home';
  if (logicalPath.startsWith('/pricing/')) {
    return logicalPath.slice('/pricing'.length) || '/home';
  }
  return logicalPath;
}

export function resolveActiveTab(logicalPath: string): H5TabKey | null {
  const path = stripPricingPrefix(logicalPath);
  if (path === '/home' || path === '/workbench') return 'home';
  if (path === '/biz') return 'biz';
  if (path === '/prod') return 'prod';
  if (path === '/chat') return 'chat';
  if (path === '/mine') return 'mine';
  if (path.startsWith('/business') || path.startsWith('/sales') || path.startsWith('/basic')) {
    return 'biz';
  }
  if (path.startsWith('/chat') || path.startsWith('/customer-service')) return 'chat';
  if (path.startsWith('/mine')) return 'mine';
  if (path.startsWith('/production')) return 'prod';
  return null;
}

export type PortalIconMap = Record<string, ReactNode>;
