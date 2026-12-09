import { message } from 'antd';

/** H5 表单提交失败提示：避免空 catch 导致「点提交无反应」 */
export function notifyH5SubmitError(err: unknown) {
  const errorFields = (err as { errorFields?: unknown[] })?.errorFields;
  if (Array.isArray(errorFields) && errorFields.length) {
    message.warning('请完善必填项');
    return;
  }
  const msg = err instanceof Error ? err.message.trim() : '';
  message.error(msg || '提交失败，请稍后重试');
}
