import crypto from "crypto";
import { cookies } from "next/headers";
import { assertStrongSessionSecret, getEnv } from "@/config/env";
import type { AuthSession, UserRole } from "@/types/domain";

export const SESSION_COOKIE_NAME = "beatiq_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

interface DemoAccountConfig {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  bdmId: string | null;
  bdmCode: string | null;
  territoryId: string | null;
  territoryName: string | null;
  /** Password hash derived at runtime via scrypt for demo evaluation accounts */
  passwordPlainEnvKey: string;
  defaultDemoPass: string;
}

export const DEMO_ACCOUNTS: DemoAccountConfig[] = [
  {
    userId: "usr-mgr-001",
    email: "manager@beatiq.demo",
    name: "Anitha Krishnan (Regional Manager)",
    role: "MANAGER",
    bdmId: null,
    bdmCode: null,
    territoryId: null,
    territoryName: "All Tamil Nadu Territories",
    passwordPlainEnvKey: "DEMO_MANAGER_PASSWORD",
    defaultDemoPass: "BeatIQ@2026",
  },
  {
    userId: "usr-bdm-002",
    email: "prakash.mdu@beatiq.demo",
    name: "Prakash M",
    role: "BDM",
    bdmId: "bdm-bdm002",
    bdmCode: "BDM002",
    territoryId: "terr-madurai",
    territoryName: "Madurai",
    passwordPlainEnvKey: "DEMO_BDM_PASSWORD",
    defaultDemoPass: "BeatIQ@2026",
  },
  {
    userId: "usr-bdm-010",
    email: "praveen.nellai@beatiq.demo",
    name: "Praveen K",
    role: "BDM",
    bdmId: "bdm-bdm010",
    bdmCode: "BDM010",
    territoryId: "terr-tirunelveli",
    territoryName: "Tirunelveli",
    passwordPlainEnvKey: "DEMO_BDM_PASSWORD",
    defaultDemoPass: "BeatIQ@2026",
  },
  {
    userId: "usr-bdm-005",
    email: "dhanush.vellore@beatiq.demo",
    name: "Dhanush P",
    role: "BDM",
    bdmId: "bdm-bdm005",
    bdmCode: "BDM005",
    territoryId: "terr-vellore",
    territoryName: "Vellore",
    passwordPlainEnvKey: "DEMO_BDM_PASSWORD",
    defaultDemoPass: "BeatIQ@2026",
  },
  {
    userId: "usr-bdm-001",
    email: "sundar.chennai@beatiq.demo",
    name: "Sundar R",
    role: "BDM",
    bdmId: "bdm-bdm001",
    bdmCode: "BDM001",
    territoryId: "terr-chennai",
    territoryName: "Chennai",
    passwordPlainEnvKey: "DEMO_BDM_PASSWORD",
    defaultDemoPass: "BeatIQ@2026",
  },
  {
    userId: "usr-bdm-008",
    email: "sathya.cbe@beatiq.demo",
    name: "Sathya N",
    role: "BDM",
    bdmId: "bdm-bdm008",
    bdmCode: "BDM008",
    territoryId: "terr-coimbatore",
    territoryName: "Coimbatore",
    passwordPlainEnvKey: "DEMO_BDM_PASSWORD",
    defaultDemoPass: "BeatIQ@2026",
  },
];

function getSecret(): string {
  const secret = getEnv().BEATIQ_SESSION_SECRET;
  assertStrongSessionSecret(secret);
  return secret;
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac("sha256", getSecret()).update(payloadB64).digest("base64url");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyDemoCredentials(
  email: string,
  password: string,
  allTerritoryIds: string[]
): AuthSession | null {
  const normEmail = email.trim().toLowerCase();
  const account = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === normEmail);
  if (!account) return null;
  const expected = process.env[account.passwordPlainEnvKey] || account.defaultDemoPass;
  // Constant-time comparison
  const salt = "beatiq-static-salt-v1";
  const providedHash = crypto.scryptSync(password, salt, 32).toString("hex");
  const expectedHash = crypto.scryptSync(expected, salt, 32).toString("hex");
  if (!timingSafeEqualStr(providedHash, expectedHash)) return null;

  return {
    userId: account.userId,
    email: account.email,
    name: account.name,
    role: account.role,
    bdmId: account.bdmId,
    bdmCode: account.bdmCode,
    territoryId: account.territoryId,
    territoryName: account.territoryName,
    permittedTerritoryIds:
      account.role === "MANAGER"
        ? allTerritoryIds
        : account.territoryId
          ? [account.territoryId]
          : [],
  };
}

export function encodeSessionToken(session: AuthSession): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = JSON.stringify({ ...session, exp });
  const b64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(b64);
  return `${b64}.${sig}`;
}

export function decodeSessionToken(token: string | undefined): AuthSession | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const b64 = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = signPayload(b64);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as AuthSession & {
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!parsed.userId || !parsed.role) return null;
    return {
      userId: parsed.userId,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
      bdmId: parsed.bdmId ?? null,
      bdmCode: parsed.bdmCode ?? null,
      territoryId: parsed.territoryId ?? null,
      territoryName: parsed.territoryName ?? null,
      permittedTerritoryIds: Array.isArray(parsed.permittedTerritoryIds)
        ? parsed.permittedTerritoryIds
        : [],
    };
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<AuthSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return decodeSessionToken(token);
}

export function canAccessOutlet(
  session: AuthSession,
  outlet: { territoryId: string; assignedBdmId: string | null }
): boolean {
  if (session.role === "MANAGER") {
    return session.permittedTerritoryIds.includes(outlet.territoryId);
  }
  return (
    session.territoryId === outlet.territoryId ||
    (session.bdmId !== null && outlet.assignedBdmId === session.bdmId)
  );
}
