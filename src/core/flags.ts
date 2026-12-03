/**
 * Build-time switches.
 *
 * The verified staging workspace (public/staging, api/staging) only works in a Vercel preview with its own server
 * flags; production answers STAGING_DISABLED by design. Its entry links in the app are therefore shown only when the
 * build sets VITE_QSWIPE_STAGING_ENTRY=true (set it for preview builds only), so production users never meet a dead end.
 * A Vercel production build ignores the variable, in case it is ever set for every environment by mistake.
 */
export const STAGING_ENTRY = import.meta.env.VITE_QSWIPE_STAGING_ENTRY === 'true' && !__VERCEL_PRODUCTION_BUILD__;
