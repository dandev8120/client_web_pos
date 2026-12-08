import { healthEndpoints } from '@/api/endpoints';

export type MonitoringScope = 'live' | 'ready' | 'all';

export const monitoringService = {
  async read(scope: MonitoringScope) {
    const healthReaders = {
      live: healthEndpoints.getLive,
      ready: healthEndpoints.getReady,
      all: healthEndpoints.getSummary,
    };
    const healthRequest = healthReaders[scope]();
    const [healthResult, metricsResult] = await Promise.all([healthRequest, healthEndpoints.getMetrics()]);
    return { healthResult, metricsResult };
  },
};
