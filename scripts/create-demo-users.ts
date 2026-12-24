/**
 * Prints the safe evaluation demo accounts for BeatIQ.
 * In Supabase mode, create these users via Supabase Auth Admin API using SUPABASE_SERVICE_ROLE_KEY.
 * In local mode, these accounts are verified with scrypt password hashing + HMAC HttpOnly cookies.
 */
const DEMO_ACCOUNTS = [
  { role: "MANAGER", email: "manager@beatiq.demo", scope: "All 12 Tamil Nadu territories" },
  { role: "BDM", code: "BDM002", email: "prakash.mdu@beatiq.demo", territory: "Madurai" },
  { role: "BDM", code: "BDM010", email: "praveen.nellai@beatiq.demo", territory: "Tirunelveli" },
  { role: "BDM", code: "BDM005", email: "dhanush.vellore@beatiq.demo", territory: "Vellore" },
  { role: "BDM", code: "BDM001", email: "sundar.chennai@beatiq.demo", territory: "Chennai" },
];

console.log("BeatIQ Demo Accounts (password set via DEMO_PASSWORD or documented local default 'BeatIQ@2026'):");
console.table(DEMO_ACCOUNTS);
