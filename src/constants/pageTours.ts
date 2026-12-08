import type { PageTourStep } from '@/types/pageTour';

export const PAGE_TOUR_HASH = '#tour';
export const PAGE_TOUR_ROUTES: Readonly<Record<string, string>> = {
  orders: `/sales/orders${PAGE_TOUR_HASH}`,
  products: `/sales/products${PAGE_TOUR_HASH}`,
};

export const PAGE_TOUR_TARGETS = {
  statistics: 'statistics',
  search: 'search',
  site: 'filter-site',
  warehouse: 'filter-warehouse',
  receipt: 'filter-receipt',
  date: 'filter-date',
  product: 'filter-product',
  barcode: 'filter-barcode',
  advanced: 'filter-advanced',
  submit: 'filter-submit',
  tools: 'table-tools',
  list: 'table-list',
  columns: 'table-columns',
  detail: 'row-detail',
  invoice: 'invoice',
  actions: 'row-actions',
} as const;

function step(target: string, titleKey: string, descriptionKey: string): PageTourStep {
  return { selector: `[data-tour="${target}"]`, titleKey, descriptionKey };
}

const commonSteps = {
  search: step(PAGE_TOUR_TARGETS.search, 'tour_search_title', 'tour_search_description'),
  site: step(PAGE_TOUR_TARGETS.site, 'tour_site_title', 'tour_site_description'),
  advanced: step(PAGE_TOUR_TARGETS.advanced, 'tour_advanced_title', 'tour_advanced_description'),
  submit: step(PAGE_TOUR_TARGETS.submit, 'tour_submit_title', 'tour_submit_description'),
  tools: step(PAGE_TOUR_TARGETS.tools, 'tour_tools_title', 'tour_tools_description'),
  columns: step(PAGE_TOUR_TARGETS.columns, 'tour_columns_title', 'tour_columns_description'),
  pagination: {
    selector: '.ant-pagination',
    titleKey: 'tour_pagination_title',
    descriptionKey: 'tour_pagination_description',
  },
};

export const ORDER_TOUR_STEPS: readonly PageTourStep[] = [
  step(PAGE_TOUR_TARGETS.statistics, 'tour_stats_title', 'tour_order_stats_description'),
  commonSteps.search,
  commonSteps.site,
  step(PAGE_TOUR_TARGETS.receipt, 'tour_receipt_title', 'tour_receipt_description'),
  step(PAGE_TOUR_TARGETS.date, 'tour_date_title', 'tour_date_description'),
  commonSteps.advanced,
  commonSteps.submit,
  step(PAGE_TOUR_TARGETS.list, 'tour_order_list_title', 'tour_order_list_description'),
  commonSteps.tools,
  commonSteps.columns,
  step(PAGE_TOUR_TARGETS.detail, 'tour_order_detail_title', 'tour_order_detail_description'),
  step(PAGE_TOUR_TARGETS.invoice, 'tour_invoice_title', 'tour_invoice_description'),
  step(PAGE_TOUR_TARGETS.actions, 'tour_actions_title', 'tour_order_actions_description'),
  commonSteps.pagination,
];

export const PRODUCT_TOUR_STEPS: readonly PageTourStep[] = [
  step(PAGE_TOUR_TARGETS.statistics, 'tour_stats_title', 'tour_product_stats_description'),
  commonSteps.search,
  step(PAGE_TOUR_TARGETS.warehouse, 'tour_warehouse_title', 'tour_warehouse_description'),
  commonSteps.site,
  step(PAGE_TOUR_TARGETS.product, 'tour_product_title', 'tour_product_description'),
  step(PAGE_TOUR_TARGETS.barcode, 'tour_barcode_title', 'tour_barcode_description'),
  commonSteps.advanced,
  commonSteps.submit,
  step(PAGE_TOUR_TARGETS.list, 'tour_product_list_title', 'tour_product_list_description'),
  commonSteps.tools,
  commonSteps.columns,
  step(PAGE_TOUR_TARGETS.detail, 'tour_product_detail_title', 'tour_product_detail_description'),
  step(PAGE_TOUR_TARGETS.actions, 'tour_actions_title', 'tour_product_actions_description'),
  commonSteps.pagination,
];
