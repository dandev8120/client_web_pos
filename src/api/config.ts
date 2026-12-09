/**
 * POS Portal - Biti's Retail Platform Multi-Service API Configuration
 * Auto-detects Vite mode and environment files under /.env.
 */

export interface AppEnvConfig {
  env: string;
  isDev: boolean;
  isProd: boolean;
  services: {
    posPortal: {
      baseUrl: string;
      timeout: number;
    };
    authService?: {
      baseUrl: string;
      timeout: number;
    };
    catalogService?: {
      baseUrl: string;
      timeout: number;
    };
    sapGateway?: {
      baseUrl: string;
      timeout: number;
    };
    sfService?: {
      baseUrl: string;
      timeout: number;
    };
  };
}

const getEnvVar = (key: string, fallback: string = ''): string => {
  return (import.meta.env[key] as string) || fallback;
};

export const envConfig: AppEnvConfig = {
  env: (import.meta.env.MODE as string) || 'development',
  isDev: import.meta.env.DEV ?? import.meta.env.MODE === 'development',
  isProd: import.meta.env.PROD ?? import.meta.env.MODE === 'production',
  services: {
    posPortal: {
      baseUrl:
        getEnvVar('VITE_POS_PORTAL_API_URL') || '',
      timeout: Number(getEnvVar('VITE_POS_PORTAL_TIMEOUT', '30000')),
    },
    authService: {
      baseUrl: getEnvVar('VITE_AUTH_SERVICE_API_URL', ''),
      timeout: 10000,
    },
    catalogService: {
      baseUrl: getEnvVar('VITE_CATALOG_SERVICE_API_URL', ''),
      timeout: 10000,
    },
    sapGateway: {
      baseUrl: getEnvVar('VITE_SAP_GATEWAY_API_URL', ''),
      timeout: 20000,
    },
    sfService: {
      baseUrl: getEnvVar('VITE_SF_API_URL', ''),
      timeout: 30000,
    },
  },
};

export const API_CONFIG = {
  posPortalHost: envConfig.services.posPortal.baseUrl,
  timeout: envConfig.services.posPortal.timeout,
  sfHost: envConfig.services.sfService?.baseUrl ?? '',
  sfTimeout: envConfig.services.sfService?.timeout ?? 30000,
};

export default envConfig;