import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getMenuAccessPaths } from '@/api/menus';
import { getStoredUser } from '@/config/apps';
import {
  AUTH_CHANGED_EVENT,
  getToken,
  LEGACY_TOKEN_KEY,
  LEGACY_USER_KEY,
  TOKEN_KEY,
  USER_KEY,
} from '@/utils/authStorage';
import { hydrateAllDictsFromServer, resetDictHydrateSession } from '@/utils/dictHydrate';
import { stripH5Prefix } from '@/utils/h5Path';

const AUTH_STORAGE_KEYS = new Set([TOKEN_KEY, USER_KEY, LEGACY_TOKEN_KEY, LEGACY_USER_KEY]);

type MenuAccessContextValue = {
  loading: boolean;
  allowedPaths: string[];
  protectedPaths: string[];
  allowedActions: string[];
  canAccessPath: (pathname: string) => boolean;
  /** 按钮权限，如 action:settlement:delete */
  canAction: (action: string) => boolean;
  /** 各业务环节删除权限 */
  canDeleteBiz: (bizKey: string) => boolean;
  refresh: () => Promise<void>;
};

const MenuAccessContext = createContext<MenuAccessContextValue>({
  loading: false,
  allowedPaths: [],
  protectedPaths: [],
  allowedActions: [],
  canAccessPath: () => true,
  canAction: () => true,
  canDeleteBiz: () => true,
  refresh: async () => undefined,
});

function normalizePath(pathname: string) {
  if (!pathname) return '/';
  const p = pathname.split('?')[0].replace(/\/+$/, '');
  return p || '/';
}

function pathAllowed(pathname: string, allowed: string[], protectedPaths: string[], isSuperAdmin: boolean) {
  if (isSuperAdmin) return true;
  const path = normalizePath(stripH5Prefix(pathname));
  // H5 Tab 根页与系统页：登录即可访问
  if (
    path === '/403' ||
    path === '/login' ||
    path === '/biz' ||
    path === '/prod' ||
    path === '/chat' ||
    path === '/mine' ||
    path === '/mine/salary-payslip' ||
    path === '/home' ||
    path === '/home/receipt' ||
    path.startsWith('/chat/') ||
    // 过磅系统数据管理：登录即可访问，不做菜单权限拦截
    path === '/weighing-system/backyard-scale' ||
    path === '/weighing-system/warehouse-scale' ||
    path.startsWith('/weighing-system/')
  ) {
    return true;
  }
  const isProtected = protectedPaths.some((p) => {
    const base = normalizePath(p);
    return path === base || path.startsWith(`${base}/`);
  });
  if (!isProtected) {
    return true;
  }
  return allowed.some((p) => {
    const base = normalizePath(p);
    return path === base || path.startsWith(`${base}/`);
  });
}

export function MenuAccessProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(!!getToken());
  const [allowedPaths, setAllowedPaths] = useState<string[]>([]);
  const [protectedPaths, setProtectedPaths] = useState<string[]>([]);
  const [allowedActions, setAllowedActions] = useState<string[]>([]);
  const [role, setRole] = useState<string | undefined>(getStoredUser().role);

  const refresh = useCallback(async () => {
    const token = getToken();
    const user = getStoredUser();
    setRole(user.role);
    if (!token) {
      resetDictHydrateSession();
      setAllowedPaths([]);
      setProtectedPaths([]);
      setAllowedActions([]);
      setLoading(false);
      return;
    }
    // 登录后预热简道云字典到本地下拉（同 token 只跑一轮，避免连环请求）
    hydrateAllDictsFromServer().catch(() => {});
    if (user.role === 'SUPER_ADMIN') {
      setAllowedPaths([]);
      setProtectedPaths([]);
      setAllowedActions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getMenuAccessPaths();
      setAllowedPaths(res.data?.allowedPaths || []);
      setProtectedPaths(res.data?.protectedPaths || []);
      setAllowedActions(res.data?.allowedActions || []);
    } catch {
      setAllowedPaths([]);
      setProtectedPaths([]);
      setAllowedActions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const onAuth = () => {
      refresh();
    };
    const onStorage = (e: StorageEvent) => {
      // 仅鉴权相关 key；biz-local-* / biz-local-bargain-* 写入也会触发 storage，不能当成登录态变化
      if (e.key && !AUTH_STORAGE_KEYS.has(e.key)) return;
      refresh();
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuth);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuth);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  const isSuperAdmin = role === 'SUPER_ADMIN';

  const canAccessPath = useCallback(
    (pathname: string) => pathAllowed(pathname, allowedPaths, protectedPaths, !!isSuperAdmin),
    [allowedPaths, protectedPaths, isSuperAdmin],
  );

  const canAction = useCallback(
    (action: string) => {
      if (isSuperAdmin) return true;
      if (!action) return false;
      return allowedActions.includes(action);
    },
    [allowedActions, isSuperAdmin],
  );

  const canDeleteBiz = useCallback(
    (bizKey: string) => canAction(`action:${bizKey}:delete`),
    [canAction],
  );

  const value = useMemo(
    () => ({
      loading,
      allowedPaths,
      protectedPaths,
      allowedActions,
      canAccessPath,
      canAction,
      canDeleteBiz,
      refresh,
    }),
    [loading, allowedPaths, protectedPaths, allowedActions, canAccessPath, canAction, canDeleteBiz, refresh],
  );

  return <MenuAccessContext.Provider value={value}>{children}</MenuAccessContext.Provider>;
}

export function useMenuAccess() {
  return useContext(MenuAccessContext);
}
