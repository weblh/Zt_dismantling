import { batchStartBizProcess } from '@/api/bizRecordMeta';
import { appMessage as message } from '@/components/AntdAppBridge';

/** 导入触发流程时写入行上的流程字段（本地态） */
export function withImportProcessFields<T extends Record<string, unknown>>(
  row: T,
  options: {
    triggerProcess: boolean;
    operator: string;
    /** 默认「库管」：销售上传/提交后直接进入库管审批 */
    currentNode?: string;
    /**
     * 当前负责人展示名。默认「库管员」。
     * 不要写导入操作人，否则流程中心「我的待办」按负责人过滤会漏单。
     */
    currentHandler?: string;
    /** 默认「审批中」；付款申请等可用 processing */
    processStatus?: string;
    draftStatus?: string;
  },
): T {
  if (!options.triggerProcess) {
    return {
      ...row,
      processStatus: String(row.processStatus ?? '') || options.draftStatus || '草稿',
      currentNode: String(row.currentNode ?? '') || '-',
      currentHandler: String(row.currentHandler ?? '') || '-',
    };
  }
  return {
    ...row,
    processStatus: options.processStatus || '审批中',
    currentNode: options.currentNode || '库管',
    currentHandler: options.currentHandler || '库管员',
  };
}

/**
 * 批量发起审批流程（写流程时间线）。
 * 可在任意业务导入成功后调用；失败不阻断导入结果提示。
 */
export async function batchStartImportProcesses(options: {
  bizKey: string;
  recordKeys: string[];
  operatorName: string;
  currentNode?: string;
  /** 是否在成功后弹出 message（默认 true） */
  notify?: boolean;
}): Promise<{ started: number; failed: number }> {
  const keys = options.recordKeys.map((k) => String(k || '').trim()).filter(Boolean);
  if (!keys.length) {
    return { started: 0, failed: 0 };
  }
  try {
    const res = await batchStartBizProcess(options.bizKey, {
      recordKeys: keys,
      operatorName: options.operatorName,
      currentNode: options.currentNode || '库管',
      processStatus: '审批中',
      // 新建/导入覆盖同编号残留流程，避免新单详情里出现旧审批动态
      forceRestart: true,
    });
    const started = Number(res.data?.started ?? keys.length);
    const failed = Number(res.data?.failed ?? 0);
    if (options.notify !== false) {
      if (failed > 0) {
        message.warning(`已导入并尝试发起流程：成功 ${started}，失败 ${failed}`);
      } else {
        message.success(`已为 ${started} 条数据发起审批流程`);
      }
    }
    return { started, failed };
  } catch (e: unknown) {
    if (options.notify !== false) {
      message.warning(
        e instanceof Error
          ? `数据已导入，但发起流程失败：${e.message}`
          : '数据已导入，但发起流程失败',
      );
    }
    return { started: 0, failed: keys.length };
  }
}

/**
 * 从导入结果行解析 recordKey。
 * 销售审批优先业务编号；其它业务仍优先 dataId。
 */
export function resolveImportRecordKey(
  row: Record<string, unknown>,
  options?: { preferCode?: boolean },
): string {
  const preferCode = options?.preferCode !== false;
  if (preferCode) {
    const code = String(row.code ?? '').trim();
    if (code) return code;
  }
  if (row.dataId != null && String(row.dataId).trim()) return String(row.dataId).trim();
  if (row.id != null && String(row.id).trim()) return String(row.id).trim();
  if (row.key != null && String(row.key).trim()) return String(row.key).trim();
  return '';
}
