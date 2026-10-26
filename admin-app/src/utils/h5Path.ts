/** `/H5` 前缀与后台业务路径归一化 */

export const H5_PREFIX = '/H5';

const WEBSITE_EXACT = new Set([
  '/',
  '/process',
  '/products',
  '/compliance',
  '/about',
  '/inquiry',
  '/contact',
]);

/** 不参与 PC ↔ H5 自动切换的路径 */
export function isH5SyncExcluded(pathname: string): boolean {
  const path = normalizePathname(pathname);
  if (path === '/login') return true;
  if (path.startsWith('/mobile')) return true;
  if (WEBSITE_EXACT.has(path)) return true;
  return false;
}

/** 是否为已登录后台业务路径（可加 /H5） */
export function isAdminAppPath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  if (isH5SyncExcluded(path)) return false;
  if (isH5Path(path)) {
    const logical = stripH5Prefix(path);
    return logical !== '/' && !isH5SyncExcluded(logical);
  }
  // 常见后台前缀
  const adminRoots = [
    '/home',
    '/workbench',
    '/biz',
    '/prod',
    '/mine',
    '/403',
    '/dingtalk',
    '/kingdee',
    '/finance',
    '/business',
    '/production',
    '/sales',
    '/agriculture',
    '/basic',
    '/system',
    '/pricing',
    '/my-apps',
  ];
  return adminRoots.some((root) => path === root || path.startsWith(`${root}/`));
}

export function normalizePathname(pathname: string): string {
  if (!pathname) return '/';
  const p = pathname.split('?')[0].replace(/\/+$/, '');
  return p || '/';
}

export function isH5Path(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return path === H5_PREFIX || path.startsWith(`${H5_PREFIX}/`);
}

/** 去掉 `/H5` 前缀，得到菜单/权限用的逻辑路径 */
export function stripH5Prefix(pathname: string): string {
  const path = normalizePathname(pathname);
  if (path === H5_PREFIX) return '/home';
  if (path.startsWith(`${H5_PREFIX}/`)) {
    const rest = path.slice(H5_PREFIX.length);
    return rest || '/home';
  }
  return path;
}

/** 为逻辑路径加上 `/H5` 前缀 */
export function withH5Prefix(pathname: string): string {
  const path = normalizePathname(pathname);
  if (isH5Path(path)) return path;
  if (path === '/') return `${H5_PREFIX}/home`;
  return `${H5_PREFIX}${path}`;
}
