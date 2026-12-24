import { jsonOk } from "@/lib/api-response";
import { getDataset } from "@/infrastructure/database/local-repository";
import { getEnv, isSupabaseMode } from "@/config/env";

export async function GET() {
  const ds = getDataset();
  return jsonOk({
    status: "healthy",
    service: getEnv().NEXT_PUBLIC_APP_NAME,
    mode: isSupabaseMode() ? "supabase" : "local_dataset_store",
    dataFreshnessMonth:
      ds.availableBillingMonths[ds.availableBillingMonths.length - 1] ?? "2026-07",
    counts: {
      territories: ds.territories.length,
      bdms: ds.bdms.length,
      outlets: ds.outlets.length,
      billingRows: ds.billing.length,
      legacyVisits: ds.legacyVisits.length,
    },
    timestamp: new Date().toISOString(),
  });
}
