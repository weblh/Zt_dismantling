/// <reference types="vite/client" />

declare module '*.css';

interface ImportMetaEnv {
  readonly VITE_APP_MODE?: string;
  readonly VITE_APP_TITLE?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_WS_URL?: string;
  readonly VITE_COS_BASE_URL?: string;
  readonly VITE_BASE?: string;
  readonly VITE_PUBLIC_HOST?: string;
  readonly VITE_APP_RECEIPT_URL?: string;
  readonly VITE_APP_PRICING_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
