import seedDashboard from '../seed/seedDashboard.json';

export interface DashboardQuery {
  maSites: string[];
  fromDate?: string;
  toDate?: string;
}

export type DashboardScenario = 'today' | 'week' | 'month' | 'quarter' | 'year';

export interface DashboardData {
  revenue: number;
  revenueVsLast: number;
  orders: number;
  ordersVsLast: number;
  customers: number;
  customersVsLast: number;
  activeProducts: number;
  productsVsLast: number;
  chartCategories: string[];
  chartRevenueData: number[];
  chartOrderData: number[];
  pieData: { name: string; y: number; color: string }[];
  topStores: { name: string; id: string; revenue: number; percentage: number }[];
  topEmployees: { name: string; role: string; revenue: number; orders: number; avatar: string; rating: number }[];
  bestSellers: { name: string; category: string; sales: number; revenue: number; stockPercent: number; trend: 'up' | 'down' }[];
  newCustomers: { name: string; email: string; spent: number; orders: number; avatar: string; isPotential: boolean }[];
  ratingMetrics: { average: number; totalBills: number; ratedBillsPercent: number; distribution: { rate: number; count: number; percent: number }[] };
}

// Ráp BE sau: đổi USE_SEED = false + trỏ endpoint thật. Payload đã chuẩn sẵn.
const USE_SEED = true;
const DASHBOARD_API_PATH = '/api/dashboard/summary';

const STORE_MULT: Record<string, number> = {
  'ST-HN-01': 0.35,
  'ST-HN-02': 0.2,
  'ST-HCM-01': 0.45,
  'ST-HCM-02': 0.28,
  'ST-HCM-03': 0.25,
  'ST-DN-02': 0.15,
};

const SEED_FALLBACK_ORDERS = 12;
const SEED_FALLBACK_CUSTOMERS = 8;

export function buildDashboardPayload(query: DashboardQuery) {
  return {
    maSites: query.maSites,
    fromDate: query.fromDate,
    toDate: query.toDate,
  };
}

type SeedScenario = {
  revenue: number;
  revenueVsLast: number;
  orders: number;
  ordersVsLast: number;
  customers: number;
  customersVsLast: number;
  activeProducts: number;
  productsVsLast: number;
  chartCategories: string[];
  chartRevenueData: number[];
  chartOrderData: number[];
  pie: { name: string; y: number }[];
  topStores: { name: string; id: string; revenue: number; percentage: number }[];
  topEmployees: { name: string; role: string; revenue: number; orders: number; avatar: string; rating: number }[];
  bestSellers: { name: string; category: string; sales: number; revenue: number; stockPercent: number; trend: 'up' | 'down' }[];
  newCustomers: { name: string; email: string; spent: number; orders: number; avatar: string; isPotential: boolean }[];
  rating: { average: number; totalBills: number; ratedBillsPercent: number; distribution: { rate: number; count: number; percent: number }[] };
};

function applyStoreMultiplier(base: SeedScenario, storeMult: number, primaryColor: string): DashboardData {
  const r = (v: number) => Math.round(v * storeMult);
  const ro = (v: number) => Math.max(1, Math.round(v * storeMult));
  return {
    revenue: r(base.revenue),
    revenueVsLast: base.revenueVsLast,
    orders: r(base.orders) || SEED_FALLBACK_ORDERS,
    ordersVsLast: base.ordersVsLast,
    customers: r(base.customers) || SEED_FALLBACK_CUSTOMERS,
    customersVsLast: base.customersVsLast,
    activeProducts: base.activeProducts,
    productsVsLast: base.productsVsLast,
    chartCategories: base.chartCategories,
    chartRevenueData: base.chartRevenueData.map(r),
    chartOrderData: base.chartOrderData.map(ro),
    pieData: base.pie.map((slice, i) => ({
      ...slice,
      color: [primaryColor, '#faad14', '#52c41a'][i % 3],
    })),
    topStores: base.topStores.map(s => ({ ...s, revenue: r(s.revenue) })),
    topEmployees: base.topEmployees.map(e => ({ ...e, revenue: r(e.revenue), orders: r(e.orders) })),
    bestSellers: base.bestSellers.map(p => ({ ...p, sales: r(p.sales), revenue: r(p.revenue) })),
    newCustomers: base.newCustomers,
    ratingMetrics: {
      average: base.rating.average,
      totalBills: r(base.rating.totalBills),
      ratedBillsPercent: base.rating.ratedBillsPercent,
      distribution: base.rating.distribution.map(d => ({ ...d, count: r(d.count) })),
    },
  };
}

export async function fetchDashboardData(
  query: DashboardQuery,
  options?: { scenario?: DashboardScenario; primaryColor?: string },
): Promise<DashboardData> {
  const scenario = options?.scenario || 'month';
  const primaryColor = options?.primaryColor || '#1677ff';

  if (!USE_SEED) {
    // TODO ráp BE: POST DASHBOARD_API_PATH với buildDashboardPayload(query).
    void DASHBOARD_API_PATH;
  }

  // Giả lập latency API với seed cứng.
  await new Promise(resolve => setTimeout(resolve, 350));
  const storeMult = query.maSites.length === 1 ? (STORE_MULT[query.maSites[0]] ?? 1.0) : 1.0;
  const base = (seedDashboard as Record<string, SeedScenario>)[scenario] as SeedScenario;
  return applyStoreMultiplier(base, storeMult, primaryColor);
}
