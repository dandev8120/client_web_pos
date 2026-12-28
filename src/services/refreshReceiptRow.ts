import type { AdvancedCrossSearchRequest } from '@/types/orderContracts';
import type { OrderSummaryRow } from '@/types/orderModels';
import { cleanSiteCode } from '@/utils/orderMapping';

export interface ReceiptRefreshGateway {
  refreshDetail: (site: string, receipt: string) => Promise<void>;
  search: (payload: AdvancedCrossSearchRequest) => Promise<readonly OrderSummaryRow[]>;
}

export async function refreshReceiptRow(
  record: OrderSummaryRow,
  payload: AdvancedCrossSearchRequest,
  gateway: ReceiptRefreshGateway,
): Promise<OrderSummaryRow | null> {
  const site = cleanSiteCode(record.storeId);
  const receipt = String(record.id ?? '').trim();
  if (site === 'null' || !receipt) throw new Error('Missing receipt identity.');

  await gateway.refreshDetail(site, receipt);
  const rows = await gateway.search({
    ...payload,
    maSites: [site],
    soCTus: [receipt],
    pageIndex: 1,
    pageSize: 1,
    forceRefresh: true,
  });
  if (!rows.length) return null;
  const row = rows.find((item) => cleanSiteCode(String(item.storeId)) === site && String(item.id) === receipt);
  if (!row) throw new Error('The refreshed receipt does not match the requested row.');
  return { ...row, key: record.key };
}
