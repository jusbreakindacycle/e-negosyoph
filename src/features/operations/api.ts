/**
 * Stock item data access.
 *
 * Same discipline as src/features/bmbe/api.ts: thin typed wrapper, timeout
 * policy applied, failures converted to DomainError. The attention rule
 * (never invent a reorder quantity) lives in src/domain/operations; this
 * layer only moves rows.
 */

import { supabase } from "@/lib/supabase/client";
import { toDomainError } from "@/lib/errors";
import { TIMEOUTS, withRetry, withTimeout } from "@/lib/net";
import type { StockItemRecord } from "@/domain/operations/types";
import type { BusinessStockItemRow } from "@/types/database";

function toRecord(row: BusinessStockItemRow): StockItemRecord {
  return {
    businessId: row.business_id,
    itemName: row.item_name,
    currentQuantity: row.current_quantity === null ? null : Number(row.current_quantity),
    minimumQuantity: row.minimum_quantity === null ? null : Number(row.minimum_quantity),
    supplierName: row.supplier_name,
    supplierLeadTimeDays: row.supplier_lead_time_days,
    version: row.version,
  };
}

export async function listStockItems(businessId: string): Promise<StockItemRecord[]> {
  return withRetry(
    () =>
      withTimeout(async () => {
        const { data, error } = await supabase
          .from("business_stock_items")
          .select(
            "business_id, item_name, current_quantity, minimum_quantity, supplier_name, supplier_lead_time_days, version",
          )
          .eq("business_id", businessId)
          .order("item_name", { ascending: true });

        if (error) throw toDomainError(error);
        return (data ?? []).map((row) => toRecord(row as BusinessStockItemRow));
      }, TIMEOUTS.read),
    { idempotent: true },
  );
}

export interface SaveStockItemInput {
  businessId: string;
  itemName: string;
  expectedVersion: number;
  currentQuantity: number | null;
  minimumQuantity: number | null;
  supplierName: string | null;
  supplierLeadTimeDays: number | null;
}

/**
 * Not wrapped in withRetry: same reasoning as saveBmbeFacts -- the
 * expected-version check means a retry after a lost response fails with
 * stale_state correctly, rather than silently double-applying.
 */
export async function saveStockItem(input: SaveStockItemInput): Promise<StockItemRecord> {
  return withTimeout(async () => {
    const { data, error } = await supabase.rpc("save_stock_item", {
      p_business_id: input.businessId,
      p_item_name: input.itemName,
      p_expected_version: input.expectedVersion,
      p_current_quantity: input.currentQuantity,
      p_minimum_quantity: input.minimumQuantity,
      p_supplier_name: input.supplierName,
      p_supplier_lead_time_days: input.supplierLeadTimeDays,
    });

    if (error) throw toDomainError(error);
    return toRecord(data as BusinessStockItemRow);
  }, TIMEOUTS.write);
}
