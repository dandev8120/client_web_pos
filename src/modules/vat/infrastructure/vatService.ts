import { cloneJson } from '@/modules/access-control/domain/aclJson';
import seedVatJson from './seed/seedVat.json';
import { VatFormConfigDto, VatInvoiceMapper, VatInvoiceResponseDto, VatInvoiceSubmitRequestDto } from '@/shared/contracts/vatContracts';
import { vatConfigEndpoints } from './api/vatApi';
import { accessControlService } from '@/modules/access-control/infrastructure/accessControlService';
import { SYSTEM_VAT_CONFIG_VIEW, SYSTEM_VAT_CONFIG_SAVE } from '@/shared/authorization/functionCodes';

/**
 * VAT service — gọi BE 100% (dữ liệu thật), không cache local.
 */
export class VatService {
  private static instance: VatService;
  private readonly issuedInvoices: Map<string, any>;

  private constructor() {
    this.issuedInvoices = new Map<string, any>();

    // Seed sample issued invoices cho flow xuất hóa đơn local (BE issuance ráp sau)
    if (Array.isArray(seedVatJson.sampleInvoices)) {
      seedVatJson.sampleInvoices.forEach((inv: any) => {
        const key = `${inv.orderId}_${inv.storeId}_${inv.registerId}`;
        this.issuedInvoices.set(key, {
          formData: inv.formData,
          issuedAt: inv.issuedAt,
          amount: inv.amount
        });
      });
    }
  }

  public static getInstance(): VatService {
    if (!VatService.instance) {
      VatService.instance = new VatService();
    }
    return VatService.instance;
  }

  /**
   * Đọc toàn bộ JSONB cấu hình form VAT từ BE.
   */
  public async getConfig(): Promise<VatFormConfigDto> {
    accessControlService.requireAccess(SYSTEM_VAT_CONFIG_VIEW);
    const result = await vatConfigEndpoints.getConfig();
    const json: any = result.data ?? null;
    if (!result.success || !json || json.success === false) {
      throw new Error(json?.message || result.message || 'Không tải được cấu hình VAT từ máy chủ.');
    }
    const payload = (json.data ?? json);
    return VatInvoiceMapper.toFormConfigDto(payload);
  }

  /**
   * Lưu toàn bộ JSONB cấu hình form VAT (ghi đè) lên BE.
   */
  public async saveConfig(config: VatFormConfigDto): Promise<VatFormConfigDto> {
    accessControlService.requireAccess(SYSTEM_VAT_CONFIG_SAVE);
    const normalized = VatInvoiceMapper.toFormConfigDto(cloneJson(config));
    const result = await vatConfigEndpoints.saveConfig(normalized);
    const json: any = result.data ?? null;
    if (!result.success || !json || json.success === false) {
      throw new Error(json?.message || result.message || 'Không lưu được cấu hình VAT lên máy chủ.');
    }
    const payload = (json.data ?? json);
    return VatInvoiceMapper.toFormConfigDto(payload);
  }

  /**
   * Check if invoice exists and return status or form configuration.
   * Tạm giữ logic local cho flow xuất hóa đơn (BE issuance ráp sau).
   */
  public verifyInvoice(oid: string, sid: string, rid: string, sig: string, a?: string): VatInvoiceResponseDto {
    const key = `${oid}_${sid}_${rid}`;
    const amountStr = a?.length ? a : "0";

    if (this.issuedInvoices.has(key)) {
      const data = this.issuedInvoices.get(key);
      return VatInvoiceMapper.toIssuedResponseDto(oid, sid, rid, sig, amountStr, data);
    }

    return {
      valid: true,
      status: "pending",
      amount: amountStr,
      orderId: oid,
      formConfig: undefined
    };
  }

  /**
   * Submit VAT invoice information.
   * Tạm giữ logic local cho flow xuất hóa đơn (BE issuance ráp sau).
   */
  public submitInvoice(dto: VatInvoiceSubmitRequestDto): VatInvoiceResponseDto {
    const key = `${dto.oid}_${dto.sid}_${dto.rid}`;
    const issuedRecord = {
      formData: dto.formData,
      issuedAt: new Date().toISOString(),
      amount: dto.a || "0",
      ct: dto.ct
    };

    this.issuedInvoices.set(key, issuedRecord);

    return VatInvoiceMapper.toIssuedResponseDto(
      dto.oid,
      dto.sid,
      dto.rid,
      dto.sig,
      dto.a || "0",
      issuedRecord
    );
  }

  /**
   * Get issued invoice data by key.
   * Tạm giữ logic local cho flow xuất hóa đơn (BE issuance ráp sau).
   */
  public getIssuedInvoice(oid: string, sid: string, rid: string): any {
    const key = `${oid}_${sid}_${rid}`;
    return this.issuedInvoices.get(key) || null;
  }
}

export const vatService = VatService.getInstance();
