import { useState } from 'react';
import { Button, Modal, message } from 'antd';
import { CloudSyncOutlined, ReloadOutlined } from '@ant-design/icons';
import type { JdyBusinessSyncMode, JdySyncResult } from '@/api/jdy';
import { clearLocalJdyOverlays } from '@/utils/localBizStore';
import { canSyncJdyData } from '@/utils/jdySyncPermission';

type SyncResponse = { data?: JdySyncResult };

type Props = {
  /** 调用对应业务的同步 API：auto=有本地数据则增量、无数据则全量；full=强制全量（仅当前菜单表单） */
  syncFn: (mode?: JdyBusinessSyncMode) => Promise<SyncResponse>;
  onSynced?: () => void;
  /** 全量同步成功后的提示文案后缀 */
  successExtra?: string;
  /**
   * 传入业务键时：同步成功后清除本端对简道云行的编辑覆盖（有 dataId 的 biz_local），
   * 强制以刚拉取的简道云数据为准；本端新建（无 dataId）保留。
   */
  overwriteLocalBizKey?: string;
};

/** 业务列表：同步（增量/空库全量）+ 重新同步所有（强制全量，仅本菜单） */
export default function BusinessJdySyncButtons({
  syncFn,
  onSynced,
  successExtra,
  overwriteLocalBizKey,
}: Props) {
  const [syncing, setSyncing] = useState(false);
  const [fullSyncing, setFullSyncing] = useState(false);

  if (!canSyncJdyData()) {
    return null;
  }

  const run = async (mode: JdyBusinessSyncMode) => {
    if (!canSyncJdyData()) {
      message.warning('无同步权限');
      return;
    }
    const loading = mode === 'full' ? setFullSyncing : setSyncing;
    loading(true);
    try {
      const res = await syncFn(mode);
      let cleared = 0;
      if (overwriteLocalBizKey) {
        try {
          cleared = await clearLocalJdyOverlays(overwriteLocalBizKey);
        } catch {
          message.warning('简道云已同步，但清除本端覆盖失败，列表仍可能显示旧本地编辑');
        }
      }
      const base = res.data?.message || `${mode === 'full' ? '全量同步成功' : '同步成功'}${successExtra || ''}`;
      message.success(
        cleared > 0 ? `${base}（已用简道云覆盖 ${cleared} 条本端编辑）` : base,
      );
      onSynced?.();
    } catch {
      // interceptor
    } finally {
      loading(false);
    }
  };

  const handleFullSync = () => {
    Modal.confirm({
      title: '重新同步本菜单全部数据？',
      content: overwriteLocalBizKey
        ? '将从简道云重新拉取本菜单全部数据，并用简道云覆盖本端对已同步行的编辑；本端新建单据会保留。'
        : '仅从简道云重新拉取当前菜单对应表单的全部数据，与本地无数据时点「同步」效果相同。日常有数据时请用「同步」做增量更新。',
      okText: '开始同步',
      cancelText: '取消',
      onOk: () => run('full'),
    });
  };

  return (
    <>
      <Button
        icon={<CloudSyncOutlined />}
        loading={syncing}
        disabled={fullSyncing}
        onClick={() => run('auto')}
      >
        同步
      </Button>
      <Button
        icon={<ReloadOutlined />}
        loading={fullSyncing}
        disabled={syncing}
        onClick={handleFullSync}
      >
        重新同步所有
      </Button>
    </>
  );
}
