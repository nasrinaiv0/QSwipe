/// <reference types="vite/client" />
declare const __APP_VERSION__: string;
/** True when Vercel builds a production deployment (VERCEL_ENV=production at build time). */
declare const __VERCEL_PRODUCTION_BUILD__: boolean;
interface ImportMetaEnv {
  /** "true" shows the entry links to the verified staging workspace (preview builds only). */
  readonly VITE_QSWIPE_STAGING_ENTRY?: string;
}
