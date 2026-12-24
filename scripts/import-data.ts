import fs from "fs";
import path from "path";
import { buildDatasetFromRawCsv } from "../src/modules/ingestion/pipeline";

const dataset = buildDatasetFromRawCsv();
const processedDir = path.join(process.cwd(), "data", "processed");
fs.mkdirSync(processedDir, { recursive: true });
const outFile = path.join(processedDir, "dataset.json");
fs.writeFileSync(outFile, JSON.stringify(dataset), "utf8");

// Also generate a lightweight SQL seed header + territory/outlet summary comment
const seedPath = path.join(process.cwd(), "supabase", "seed.sql");
fs.mkdirSync(path.dirname(seedPath), { recursive: true });
const esc = (s: string) => s.replace(/'/g, "''");

const sqlLines: string[] = [
  "-- BeatIQ Idempotent Seed SQL (generated from real uploaded Intersect CSVs)",
  `-- Batch: ${dataset.importBatchId} | Generated: ${dataset.generatedAt}`,
  "-- Safe to re-run (ON CONFLICT DO NOTHING / DO UPDATE).",
  "",
  ...dataset.territories.map(
    (t) =>
      `insert into territories (name, normalized_name) values ('${esc(t.name)}', '${esc(t.normalizedName)}') on conflict (normalized_name) do nothing;`
  ),
  "",
  ...dataset.territories.flatMap((t) =>
    t.aliases.map(
      (a) =>
        `insert into territory_aliases (territory_id, alias) select id, '${esc(a)}' from territories where normalized_name = '${esc(t.normalizedName)}' on conflict (alias) do nothing;`
    )
  ),
  "",
  ...dataset.bdms.map(
    (b) =>
      `insert into bdms (external_bdm_code, name, territory_id, assignment_source) select '${esc(b.externalBdmCode)}', '${esc(b.name)}', id, '${b.assignmentSource}' from territories where normalized_name = '${esc(b.territoryId.replace(/^terr-/, ""))}' on conflict (external_bdm_code) do update set name = excluded.name;`
  ),
  "",
  `-- For full outlet (${dataset.outlets.length}), billing (${dataset.billing.length}), and legacy_visits (${dataset.legacyVisits.length}) import into Supabase,`,
  "-- run `npm run data:import` with SUPABASE_SERVICE_ROLE_KEY or import via batched script.",
  "",
];

fs.writeFileSync(seedPath, sqlLines.join("\n"), "utf8");

console.log(
  JSON.stringify({
    status: "imported",
    batchId: dataset.importBatchId,
    output: outFile,
    seedSql: seedPath,
    counts: {
      territories: dataset.territories.length,
      bdms: dataset.bdms.length,
      outlets: dataset.outlets.length,
      billing: dataset.billing.length,
      legacyVisits: dataset.legacyVisits.length,
    },
  })
);
