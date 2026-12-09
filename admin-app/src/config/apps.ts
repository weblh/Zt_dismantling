import { getUserRaw } from '@/utils/authStorage';
import { isDingTalkEnv } from '@/utils/dingtalk';

export type AppCode = 'receipt' | 'pricing';

export interface AppEntry {
  code: AppCode;
  name: string;
  /** 移动端顶栏使用的短名称 */
  shortName: string;
  url: string;
}

function resolveUrl(envValue: string | undefined, fallback: string) {
  const value = (envValue || '').trim();
  if (!value) return fallback.replace(/\/$/, '') || '/';
  if (value === '/') return '/';
  return value.replace(/\/$/, '');
}

export const APP_CODES: AppCode[] = ['receipt', 'pricing'];

/** 当前前端是否为议价独立构建（VITE_APP_MODE=bargain） */
export function isBargainApp(): boolean {
  return (import.meta.env.VITE_APP_MODE || '').trim() === 'bargain';
}

export function currentAppCode(): AppCode {
  return isBargainApp() ? 'pricing' : 'receipt';
}

/** 侧栏 / 登录 / 浏览器标题用的产品名 */
export function currentAppBrandName(): string {
  if (isBargainApp()) {
    return import.meta.env.VITE_APP_TITLE?.trim() || '汽车拆解-议价';
  }
  return '汽车拆解-收车';
}

/** 顶栏应用切换：已移除安环巡检；议价跳转独立议价站 */
export const APP_ENTRIES: AppEntry[] = [
  {
    code: 'receipt',
    name: '汽车拆解-收车',
    shortName: '收车',
    // 跳转收车站登录页
    url: withLoginPath(resolveUrl(import.meta.env.VITE_APP_RECEIPT_URL, 'http://localhost:5173')),
  },
  {
    code: 'pricing',
    name: '汽车拆解-议价',
    shortName: '议价',
    // 跳转议价站登录页（生产 /bargain-web/login）
    url: withLoginPath(resolveUrl(import.meta.env.VITE_APP_PRICING_URL, '/bargain-web')),
  },
];

/** 应用互跳统一落到 /login */
function withLoginPath(base: string): string {
  const trimmed = (base || '/').replace(/\/$/, '') || '';
  if (!trimmed || trimmed === '/') return '/login';
  if (/\/login\/?$/i.test(trimmed)) return trimmed.replace(/\/$/, '');
  return `${trimmed}/login`;
}

/** 议价前端站点根（不含 /login），生产多为 /bargain-web */
export function getPricingAppBaseUrl(): string {
  return resolveUrl(import.meta.env.VITE_APP_PRICING_URL, '/bargain-web').replace(/\/login$/i, '');
}

/**
 * 收车站旧路径 `/pricing/...` → 独立议价站对应业务路径。
 * 不再在收车前端本地挂议价页，避免 API 仍打收车库造成数据串库。
 */
export function buildPricingSiteUrl(logicalPath: string, options?: { h5?: boolean; search?: string; hash?: string }): string {
  const base = getPricingAppBaseUrl();
  let path = (logicalPath || '/home').trim() || '/home';
  if (!path.startsWith('/')) path = `/${path}`;
  // 去掉历史镜像前缀
  if (path === '/pricing' || path.startsWith('/pricing/')) {
    path = path.replace(/^\/pricing/, '') || '/home';
  }
  if (options?.h5) {
    if (path === '/H5' || path.startsWith('/H5/')) {
      // already H5
    } else {
      path = path === '/' ? '/H5/home' : `/H5${path}`;
    }
  } else if (path.startsWith('/H5/')) {
    path = path.slice('/H5'.length) || '/home';
  }
  const search = options?.search || '';
  const hash = options?.hash || '';
  if (!base || base === '/') {
    return `${path}${search}${hash}`;
  }
  return `${base.replace(/\/$/, '')}${path}${search}${hash}`;
}

export function getStoredUser(): {
  id?: number;
  username?: string;
  nickname?: string;
  role?: string;
  appPermissions?: string[];
  avatar?: string;
  dingtalkUserId?: string;
  deptIds?: string;
  department?: string;
} {
  try {
    const raw = getUserRaw();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** 所有登录用户均可切换收车 / 议价（超管与员工一致） */
export function canAccessApp(_code: AppCode, _user = getStoredUser()): boolean {
  return true;
}

export function getVisibleApps(user = getStoredUser()): AppEntry[] {
  return APP_ENTRIES.filter((app) => canAccessApp(app.code, user));
}

/** 解析为绝对地址（顶栏互跳可能是 /bargain-web/login 这类相对路径） */
export function toAbsoluteAppUrl(url: string): string {
  const raw = (url || '').trim();
  if (!raw) return window.location.origin;
  try {
    return new URL(raw, window.location.origin).href;
  } catch {
    return raw;
  }
}

function isSameOriginUrl(absoluteUrl: string): boolean {
  try {
    return new URL(absoluteUrl).origin === window.location.origin;
  } catch {
    return true;
  }
}

/**
 * 打开另一套前端（收车 ↔ 议价）。
 * - 钉钉内 / 同域：当前 WebView 同页跳转，避免 PC 端 window.open 跳出系统浏览器
 * - 目标 /login 会自动走钉钉免登
 * - 仅普通浏览器跨域时才新开标签（本地 5173↔5175）
 */
export function openAppInNewWindow(url: string) {
  const absolute = toAbsoluteAppUrl(url);
  if (isDingTalkEnv() || isSameOriginUrl(absolute)) {
    window.location.assign(absolute);
    return;
  }
  window.open(absolute, '_blank', 'noopener,noreferrer');
}
