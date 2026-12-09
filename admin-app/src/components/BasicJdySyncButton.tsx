import { useState } from 'react';
import { Button, message } from 'antd';
import { CloudSyncOutlined } from '@ant-design/icons';
import { syncDictsFromJdy } from '@/api/dicts';
import { BIZ_KEY_TO_DICT_TYPE, hydrateBizFromDictServer } from '@/utils/dictHydrate';

/** 基础资料页：从简道云拉取主数据并刷新本地缓存 */
export default function BasicJdySyncButton({ onSynced }: { onSynced?: () => void | Promise<void> }) {
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await syncDictsFromJdy();
      const keys = Object.keys(BIZ_KEY_TO_DICT_TYPE);
      const hydrated = await Promise.all(
        keys.map((key) => hydrateBizFromDictServer(key, { conflict: 'preferDict' })),
      );
      const okCount = hydrated.filter(Boolean).length;
      const byType = res.data?.byType || {};
      const salesmanCount = Number(byType.salesman ?? 0);
      const tip =
        res.data?.message ||
        `已从简道云同步基础资料${salesmanCount ? `（业务员 ${salesmanCount} 条）` : ''}`;
      if (okCount === 0) {
        message.warning(`${tip}；本地缓存未刷新到字典数据，请稍后重试刷新`);
      } else {
        message.success(tip);
      }
      await onSynced?.();
    } catch {
      // interceptor
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Button icon={<CloudSyncOutlined />} loading={syncing} onClick={() => void handleSync()}>
      同步简道云
    </Button>
  );
}
