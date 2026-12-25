/**
 * BeatIQ Demo Account Provisioner & Reference Script.
 * - Default (no flags): prints the safe evaluator accounts.
 * - With `--provision`: provisions users in hosted Supabase Auth and maps them into `public.profiles`
 *   using NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (never run from browser!).
 */
import { createClient } from "@supabase/supabase-js";

const DEMO_ACCOUNTS = [
  {
    role: "MANAGER" as const,
    code: null,
    name: "Anitha Krishnan (Regional Manager)",
    email: "manager@beatiq.demo",
    scope: "All 12 Tamil Nadu territories",
  },
  {
    role: "BDM" as const,
    code: "BDM002",
    name: "Prakash M",
    email: "prakash.mdu@beatiq.demo",
    scope: "Madurai",
  },
  {
    role: "BDM" as const,
    code: "BDM010",
    name: "Praveen K",
    email: "praveen.nellai@beatiq.demo",
    scope: "Tirunelveli",
  },
  {
    role: "BDM" as const,
    code: "BDM005",
    name: "Dhanush P",
    email: "dhanush.vellore@beatiq.demo",
    scope: "Vellore",
  },
  {
    role: "BDM" as const,
    code: "BDM001",
    name: "Sundar R",
    email: "sundar.chennai@beatiq.demo",
    scope: "Chennai",
  },
  {
    role: "BDM" as const,
    code: "BDM008",
    name: "Sathya N",
    email: "sathya.cbe@beatiq.demo",
    scope: "Coimbatore",
  },
];

async function provision() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const password = process.env.DEMO_PASSWORD || "BeatIQ@2026";
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Set env vars before running --provision."
    );
  }
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: territories, error: tErr } = await admin.from("territories").select("id");
  if (tErr) throw tErr;
  const allTerritoryIds = (territories ?? []).map((t) => t.id as string);

  const { data: bdms, error: bErr } = await admin
    .from("bdms")
    .select("id, external_bdm_code, territory_id");
  if (bErr) throw bErr;
  const bdmByCode = new Map((bdms ?? []).map((b) => [b.external_bdm_code as string, b]));

  const { data: existingList } = await admin.auth.admin.listUsers();
  const userByEmail = new Map(
    (existingList?.users ?? []).map((u) => [(u.email ?? "").toLowerCase(), u])
  );

  for (const acct of DEMO_ACCOUNTS) {
    let authUser = userByEmail.get(acct.email.toLowerCase());
    if (!authUser) {
      const { data, error } = await admin.auth.admin.createUser({
        email: acct.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: acct.name },
      });
      if (error) throw error;
      authUser = data.user;
      console.log(`Created Auth user: ${acct.email}`);
    } else {
      console.log(`Auth user exists: ${acct.email}`);
    }

    const bdm = acct.code ? bdmByCode.get(acct.code) : null;
    const { error: pErr } = await admin.from("profiles").upsert({
      auth_user_id: authUser.id,
      bdm_id: bdm?.id ?? null,
      role: acct.role,
      full_name: acct.name,
      permitted_territory_ids:
        acct.role === "MANAGER"
          ? allTerritoryIds
          : bdm?.territory_id
            ? [bdm.territory_id]
            : [],
    });
    if (pErr) throw pErr;
    console.log(`Synced profile: ${acct.email} (${acct.role})`);
  }
}

if (process.argv.includes("--provision")) {
  provision().catch((err) => {
    console.error("Provisioning failed:", err);
    process.exit(1);
  });
} else {
  console.log("BeatIQ Demo Accounts (run with --provision to create in hosted Supabase):");
  console.table(DEMO_ACCOUNTS.map(({ role, code, email, scope }) => ({ role, code, email, scope })));
}
