import { getStoredUser } from '@/config/apps';

/** 简道云「同步 / 重新同步所有」：仅超管与钉钉账号「刘欢」 */
export const JDY_SYNC_ALLOWED_NICKNAME = '刘欢';

export function canSyncJdyData(
  user: { role?: string; nickname?: string; username?: string } = getStoredUser(),
): boolean {
  if (user.role === 'SUPER_ADMIN') return true;
  const nickname = (user.nickname || '').trim();
  const username = (user.username || '').trim();
  return nickname === JDY_SYNC_ALLOWED_NICKNAME || username === JDY_SYNC_ALLOWED_NICKNAME;
}
