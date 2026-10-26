import request from '@/utils/request';
import type { UserInfo } from './auth';
import type { OrgSyncResult } from './depts';

export interface PermissionSyncResult {
  orgSync?: OrgSyncResult;
  jdyFormsSeen: number;
  menusMatched: number;
  menusSkippedNoLocal: number;
  jdyRolesSeen: number;
  usersAssigned: number;
  usersSkipped: number;
  message?: string;
}

export function listUsers() {
  return request<UserInfo[]>({ url: '/users', method: 'get' });
}

/** 钉钉组织 + 简道云权限 → 本系统用户菜单 */
export function syncUserPermissions(syncUsers = true) {
  return request<PermissionSyncResult>({
    url: '/users/sync-permissions',
    method: 'post',
    params: { syncUsers },
    timeout: 180000,
  });
}

export function createUser(data: {
  username: string;
  password: string;
  nickname?: string;
  phone?: string;
  role?: string;
  department?: string;
  appPermissions?: string[];
}) {
  return request<UserInfo>({ url: '/users', method: 'post', data });
}

export function updateUser(
  id: number,
  data: {
    nickname?: string;
    status?: number;
    role?: string;
    phone?: string;
    department?: string;
    appPermissions?: string[];
    password?: string;
  },
) {
  return request<UserInfo>({ url: `/users/${id}`, method: 'put', data });
}
