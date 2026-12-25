/**
 * Idempotent Batched Supabase Seeder for BeatIQ.
 * Reads `data/processed/dataset.json` (generated from the 4 real Intersect CSVs)
 * and upserts all master, billing, and legacy visit records into hosted Supabase Postgres.
 *
 * Usage:
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run data:seed:supabase
 */
import fs from "fs";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import type { ProcessedDataset } from "../src/modules/ingestion/pipeline";

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function seed() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Set env vars before running data:seed:supabase."
    );
  }

  const datasetPath = path.join(process.cwd(), "data", "processed", "dataset.json");
  if (!fs.existsSync(datasetPath)) {
    throw new Error("Missing data/processed/dataset.json. Run `npm run data:import` first.");
  }
  const ds = JSON.parse(fs.readFileSync(datasetPath, "utf8")) as ProcessedDataset;

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Territories
  const { error: tUpErr } = await admin.from("territories").upsert(
    ds.territories.map((t) => ({ name: t.name, normalized_name: t.normalizedName })),
    { onConflict: "normalized_name" }
  );
  if (tUpErr) throw new Error(`territories upsert failed: ${tUpErr.message}`);

  const { data: terrRows, error: tSelErr } = await admin
    .from("territories")
    .select("id, normalized_name");
  if (tSelErr) throw tSelErr;
  const terrIdByNorm = new Map((terrRows ?? []).map((r) => [r.normalized_name as string, r.id as string]));

  // 2. Territory Aliases
  const aliasRows = ds.territories.flatMap((t) => {
    const tid = terrIdByNorm.get(t.normalizedName);
    return tid ? t.aliases.map((alias) => ({ territory_id: tid, alias })) : [];
  });
  const { error: aErr } = await admin
    .from("territory_aliases")
    .upsert(aliasRows, { onConflict: "alias" });
  if (aErr) throw new Error(`territory_aliases upsert failed: ${aErr.message}`);

  // 3. Authoritative BDMs (from bdms.csv)
  const bdmPayload = ds.bdms.map((b) => {
    const normTerr = b.territoryId.replace(/^terr-/, "");
    const tid = terrIdByNorm.get(normTerr);
    if (!tid) throw new Error(`Missing territory_id for BDM ${b.externalBdmCode} (${normTerr})`);
    return {
      external_bdm_code: b.externalBdmCode,
      name: b.name,
      territory_id: tid,
      raw_territory: b.rawTerritory ?? b.territoryName,
      phone: b.phone ?? null,
      raw_phone: b.rawPhone ?? null,
      joined_date: b.joinedDate ?? null,
      assignment_source: b.assignmentSource,
    };
  });
  const { error: bUpErr } = await admin
    .from("bdms")
    .upsert(bdmPayload, { onConflict: "external_bdm_code" });
  if (bUpErr) throw new Error(`bdms upsert failed: ${bUpErr.message}`);

  const { data: bdmRows, error: bSelErr } = await admin
    .from("bdms")
    .select("id, external_bdm_code");
  if (bSelErr) throw bSelErr;
  const bdmIdByCode = new Map((bdmRows ?? []).map((r) => [r.external_bdm_code as string, r.id as string]));

  // 4. Import batch lineage record
  const { data: batchRow, error: batchErr } = await admin
    .from("import_batches")
    .insert({
      source_filename: "all-four-intersect-csvs",
      source_checksum: ds.importBatchId,
      imported_count: ds.bdms.length + ds.outlets.length + ds.billing.length + ds.legacyVisits.length,
      rejected_count: 0,
      status: "COMPLETED",
    })
    .select("id")
    .single();
  if (batchErr) throw new Error(`import_batches insert failed: ${batchErr.message}`);
  const batchId = batchRow.id as string;

  // 5. Outlets (batched)
  const outletPayload = ds.outlets.map((o) => {
    const normTerr = o.territoryId.replace(/^terr-/, "");
    const tid = terrIdByNorm.get(normTerr);
    if (!tid) throw new Error(`Missing territory_id for outlet ${o.externalOutletCode} (${normTerr})`);
    return {
      external_outlet_code: o.externalOutletCode,
      name: o.name,
      raw_name: o.rawName,
      outlet_type: o.outletType,
      territory_id: tid,
      raw_town: o.rawTown,
      owner_name: o.ownerName,
      phone: o.phone,
      raw_phone: o.rawPhone,
      onboarded_date: o.onboardedDate,
      raw_onboarded: o.rawOnboarded,
      credit_days: o.creditDays,
      credit_type: o.creditType,
      raw_credit_terms: o.rawCreditDays,
      latitude: o.latitude,
      longitude: o.longitude,
      normalized_status: o.normalizedStatus,
      raw_status: o.rawStatus,
    };
  });
  for (const part of chunk(outletPayload, 200)) {
    const { error } = await admin
      .from("outlets")
      .upsert(part, { onConflict: "external_outlet_code" });
    if (error) throw new Error(`outlets upsert failed: ${error.message}`);
  }

  const { data: outletRows, error: oSelErr } = await admin
    .from("outlets")
    .select("id, external_outlet_code");
  if (oSelErr) throw oSelErr;
  const outletIdByCode = new Map(
    (outletRows ?? []).map((r) => [r.external_outlet_code as string, r.id as string])
  );

  // 6. Outlet Assignments
  const assignPayload = ds.outlets
    .filter((o) => o.assignedBdmCode && outletIdByCode.has(o.externalOutletCode) && bdmIdByCode.has(o.assignedBdmCode))
    .map((o) => ({
      outlet_id: outletIdByCode.get(o.externalOutletCode)!,
      bdm_id: bdmIdByCode.get(o.assignedBdmCode!)!,
      assignment_source: o.assignmentSource,
      assignment_status: "ACTIVE",
    }));
  for (const part of chunk(assignPayload, 300)) {
    const { error } = await admin
      .from("outlet_assignments")
      .upsert(part, { onConflict: "outlet_id,bdm_id" });
    if (error) throw new Error(`outlet_assignments upsert failed: ${error.message}`);
  }

  // 7. Monthly Billing
  const billingPayload = ds.billing
    .filter((b) => outletIdByCode.has(b.outletCode))
    .map((b) => ({
      outlet_id: outletIdByCode.get(b.outletCode)!,
      billing_month: b.month,
      billing_amount: b.value,
      units: b.units,
      import_batch_id: batchId,
    }));
  for (const part of chunk(billingPayload, 500)) {
    const { error } = await admin
      .from("monthly_billing")
      .upsert(part, { onConflict: "outlet_id,billing_month" });
    if (error) throw new Error(`monthly_billing upsert failed: ${error.message}`);
  }

  // 8. Legacy Visits (strictly tagged legacy_unverified)
  const visitPayload = ds.legacyVisits
    .filter((lv) => outletIdByCode.has(lv.outletCode) && bdmIdByCode.has(lv.bdmCode))
    .map((lv) => ({
      external_visit_id: lv.externalVisitId,
      outlet_id: outletIdByCode.get(lv.outletCode)!,
      bdm_id: bdmIdByCode.get(lv.bdmCode)!,
      recorded_visit_date: lv.visitDate,
      raw_visit_date: lv.rawVisitDate,
      date_ambiguous: lv.dateAmbiguous,
      check_in_time: lv.checkIn,
      duration_mins: lv.durationMins,
      purpose: lv.purpose,
      remarks: lv.remarks,
      verification_label: "legacy_unverified",
      anomalies: lv.anomalies ?? [],
      cross_territory_visit: Boolean(lv.crossTerritoryVisit),
      import_batch_id: batchId,
    }));
  for (const part of chunk(visitPayload, 500)) {
    const { error } = await admin
      .from("legacy_visits")
      .upsert(part, { onConflict: "external_visit_id" });
    if (error) throw new Error(`legacy_visits upsert failed: ${error.message}`);
  }

  console.log(
    JSON.stringify({
      status: "seeded",
      batchId: ds.importBatchId,
      counts: {
        territories: ds.territories.length,
        aliases: aliasRows.length,
        bdms: bdmPayload.length,
        outlets: outletPayload.length,
        assignments: assignPayload.length,
        monthlyBilling: billingPayload.length,
        legacyVisits: visitPayload.length,
      },
    })
  );
}

seed().catch((err) => {
  console.error("Supabase seeding failed:", err);
  process.exit(1);
});
