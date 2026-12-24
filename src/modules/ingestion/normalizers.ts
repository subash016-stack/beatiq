import { TERRITORY_ALIASES } from "@/config/business-rules";
import type { NormalizedOutletStatus, OutletType } from "@/types/domain";

const MONTH_ABBR: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export function parseCsv(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const parseLine = (line: string): string[] => {
    const out: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i] ?? "";
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    out.push(current);
    return out;
  };

  const firstLine = lines[0] ?? "";
  const headers = parseLine(firstLine).map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const vals = parseLine(line);
    const record: Record<string, string> = {};
    headers.forEach((h, idx) => {
      record[h] = vals[idx] ?? "";
    });
    rows.push(record);
  }
  return { headers, rows };
}

export function cleanWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function normalizeTerritory(rawTown: string): {
  name: string;
  normalizedKey: string;
} {
  const cleaned = cleanWhitespace(rawTown).toLowerCase();
  const canonical = TERRITORY_ALIASES[cleaned] ?? (cleanWhitespace(rawTown) || "Unknown");
  return {
    name: canonical,
    normalizedKey: canonical.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  };
}

export interface ParsedDateResult {
  isoDate: string | null;
  format: "YYYY-MM-DD" | "DD/MM/YYYY" | "DD-Mon-YY" | "EMPTY" | "INVALID";
  ambiguous: boolean;
}

/**
 * Explicit supported date formats from Intersect CSVs:
 * 1. YYYY-MM-DD
 * 2. DD/MM/YYYY (Indian convention; flagged as ambiguous when both day and month <= 12)
 * 3. DD-Mon-YY (e.g. 22-Jul-21 -> 2021-07-22)
 */
export function normalizeDate(raw: string): ParsedDateResult {
  const v = raw.trim();
  if (!v) return { isoDate: null, format: "EMPTY", ambiguous: false };

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && isValidCalendarDate(y, m, d)) {
      return { isoDate: `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`, format: "YYYY-MM-DD", ambiguous: false };
    }
    return { isoDate: null, format: "INVALID", ambiguous: false };
  }

  const dmyMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (p2 >= 1 && p2 <= 12 && p1 >= 1 && p1 <= 31 && isValidCalendarDate(y, p2, p1)) {
      return {
        isoDate: `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`,
        format: "DD/MM/YYYY",
        ambiguous: p1 <= 12 && p2 <= 12 && p1 !== p2,
      };
    }
    return { isoDate: null, format: "INVALID", ambiguous: false };
  }

  const monMatch = /^(\d{2})-([A-Za-z]{3})-(\d{2})$/.exec(v);
  if (monMatch) {
    const d = Number(monMatch[1]);
    const monStr = (monMatch[2] ?? "").toLowerCase();
    const m = MONTH_ABBR[monStr];
    const yy = Number(monMatch[3]);
    const y = yy >= 70 ? 1900 + yy : 2000 + yy;
    if (m && isValidCalendarDate(y, Number(m), d)) {
      return {
        isoDate: `${y}-${m}-${String(d).padStart(2, "0")}`,
        format: "DD-Mon-YY",
        ambiguous: false,
      };
    }
    return { isoDate: null, format: "INVALID", ambiguous: false };
  }

  return { isoDate: null, format: "INVALID", ambiguous: false };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function normalizeOutletStatus(raw: string): NormalizedOutletStatus {
  const s = cleanWhitespace(raw).toLowerCase();
  if (!s) return "unknown";
  if (s === "active") return "active";
  if (s === "dormant") return "dormant";
  if (s === "hold") return "hold";
  if (s === "inactive") return "inactive";
  return "unknown";
}

export function normalizeOutletType(raw: string): OutletType {
  const t = cleanWhitespace(raw).toLowerCase();
  if (t === "premium reseller") return "Premium Reseller";
  if (t === "mobile specialist") return "Mobile Specialist";
  if (t === "multi-yard") return "Multi-Yard";
  return "General Trade";
}

export function normalizeCreditTerms(raw: string): {
  creditDays: number | null;
  creditType: "COD" | "DAYS" | "UNKNOWN";
} {
  const c = cleanWhitespace(raw).toLowerCase();
  if (!c) return { creditDays: null, creditType: "UNKNOWN" };
  if (c === "cod") return { creditDays: 0, creditType: "COD" };
  const match = /^(\d+)(?:\s*days?)?$/.exec(c);
  if (match) {
    const days = Number(match[1]);
    if (Number.isFinite(days) && days >= 0 && days <= 365) {
      return { creditDays: days, creditType: "DAYS" };
    }
  }
  return { creditDays: null, creditType: "UNKNOWN" };
}

export function normalizePhone(raw: string): { phone: string | null; invalid: boolean } {
  const p = raw.trim();
  if (!p) return { phone: null, invalid: false };
  const digits = p.replace(/\D/g, "");
  if (p === "0" || digits.length < 10 || digits.length > 12) {
    return { phone: null, invalid: true };
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return { phone: `+${digits}`, invalid: false };
  }
  if (digits.length === 10) {
    return { phone: `+91${digits}`, invalid: false };
  }
  return { phone: digits, invalid: false };
}

export function parseCoordinates(
  rawLat: string,
  rawLng: string
): { latitude: number | null; longitude: number | null; valid: boolean } {
  const la = rawLat.trim();
  const lo = rawLng.trim();
  if (!la && !lo) return { latitude: null, longitude: null, valid: true };
  if (!la || !lo) return { latitude: null, longitude: null, valid: false };
  const lat = Number(la);
  const lng = Number(lo);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return { latitude: null, longitude: null, valid: false };
  }
  return { latitude: lat, longitude: lng, valid: true };
}

export function normalizeVisitPurpose(raw: string): string | null {
  const p = cleanWhitespace(raw).toLowerCase();
  if (!p) return null;
  if (p === "followup" || p === "follow up") return "Follow up";
  if (p === "routine" || p === "routine visit") return "Routine visit";
  if (p === "collection") return "Collection";
  if (p === "complaint") return "Complaint";
  if (p === "new onboarding") return "New onboarding";
  if (p === "stock check") return "Stock check";
  if (p === "order") return "Order";
  return cleanWhitespace(raw);
}
