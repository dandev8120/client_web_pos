/// <reference types="vite/client" />

/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_DEVTOOLS_BLOCK_ENABLED?: 'true' | 'false';
  readonly VITE_POS_PORTAL_API_URL?: string;
  readonly VITE_POS_PORTAL_TIMEOUT?: string;
}

declare namespace NodeJS {
  interface ProcessEnv {
    POS_PORTAL_API_URL?: string;
    POS_PORTAL_API_ALLOW_SELF_SIGNED?: 'true' | 'false';
  }
}
