import { useEffect } from 'react';
import { App, message as staticMessage } from 'antd';
import type { MessageInstance } from 'antd/es/message/interface';

let messageApi: MessageInstance | null = null;

function api(): MessageInstance {
  return messageApi ?? staticMessage;
}

/**
 * 兼容旧代码的 message.xxx 调用；在 AntdApp 内挂载 Bridge 后走上下文，消除静态 API 告警。
 */
export const appMessage = {
  success: (...args: Parameters<MessageInstance['success']>) => api().success(...args),
  error: (...args: Parameters<MessageInstance['error']>) => api().error(...args),
  warning: (...args: Parameters<MessageInstance['warning']>) => api().warning(...args),
  info: (...args: Parameters<MessageInstance['info']>) => api().info(...args),
  loading: (...args: Parameters<MessageInstance['loading']>) => api().loading(...args),
  open: (...args: Parameters<MessageInstance['open']>) => api().open(...args),
  destroy: (...args: Parameters<MessageInstance['destroy']>) => api().destroy(...args),
};

/** 挂在 AntdApp 内，注入上下文 message */
export default function AntdAppBridge() {
  const { message } = App.useApp();
  useEffect(() => {
    messageApi = message;
    return () => {
      messageApi = null;
    };
  }, [message]);
  return null;
}
