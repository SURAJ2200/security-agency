/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_SITE_URL?: string;
  readonly VITE_GOOGLE_SITE_VERIFICATION?: string;
  readonly VITE_GA_MEASUREMENT_ID?: string;
  readonly VITE_VERCEL_ENV?: string;
  readonly VITE_VERCEL_PROD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
