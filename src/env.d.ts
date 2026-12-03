/// <reference types="vite/client" />
declare const __APP_VERSION__: string;
interface ImportMetaEnv {
  /** "true" shows the entry links to the verified staging workspace (preview builds only). */
  readonly VITE_QSWIPE_STAGING_ENTRY?: string;
}
