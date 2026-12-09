import React from 'react';
import ReactDOM from 'react-dom/client';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import App from './App';
import AntdAppBridge from '@/components/AntdAppBridge';
import './index.css';
import './styles/mobile-overlay.css';
import '@app/styles/h5-app.css';

dayjs.locale('zh-cn');

const appTitle = import.meta.env.VITE_APP_TITLE;
if (appTitle) {
  document.title = appTitle;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#13227a',
        },
      }}
    >
      <AntdApp>
        <AntdAppBridge />
        <App />
      </AntdApp>
    </ConfigProvider>
  </React.StrictMode>,
);
