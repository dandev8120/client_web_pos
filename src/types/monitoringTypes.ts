export interface HealthCheckResult {
  status?: string;
  totalDuration?: string;
  checkedAt?: string;
  entries?: Record<
    string,
    {
      status?: string;
      description?: string;
      duration?: string;
      exception?: string;
      tags?: string[];
      data?: Record<string, unknown>;
    }
  >;
}
