import { describe, expect, it } from "vitest";
import {
  normalizeCreditTerms,
  normalizeDate,
  normalizeOutletStatus,
  normalizeOutletType,
  normalizePhone,
  normalizeTerritory,
  parseCoordinates,
  parseCsv,
} from "@/modules/ingestion/normalizers";

describe("ingestion normalizers", () => {
  it("normalizes verified Tamil Nadu territory aliases", () => {
    expect(normalizeTerritory("Mdu").name).toBe("Madurai");
    expect(normalizeTerritory("cbe").name).toBe("Coimbatore");
    expect(normalizeTerritory("TRICHY ").name).toBe("Tiruchirappalli");
    expect(normalizeTerritory("tanjore").name).toBe("Thanjavur");
    expect(normalizeTerritory("Nellai").name).toBe("Tirunelveli");
    expect(normalizeTerritory("madras").name).toBe("Chennai");
    expect(normalizeTerritory("Tirupur").name).toBe("Tiruppur");
  });

  it("parses supported date formats and flags ambiguous DD/MM vs MM/DD dates", () => {
    const iso = normalizeDate("2026-07-15");
    expect(iso.isoDate).toBe("2026-07-15");
    expect(iso.ambiguous).toBe(false);
    expect(iso.format).toBe("YYYY-MM-DD");

    const dmy = normalizeDate("24/07/2026");
    expect(dmy.isoDate).toBe("2026-07-24");
    expect(dmy.ambiguous).toBe(false);

    const amb = normalizeDate("05/07/2026");
    expect(amb.isoDate).toBe("2026-07-05");
    expect(amb.ambiguous).toBe(true);

    const mon = normalizeDate("09-Mar-24");
    expect(mon.isoDate).toBe("2024-03-09");
  });

  it("normalizes outlet status, type, phone, credit terms, and coordinates safely", () => {
    expect(normalizeOutletStatus("ACTIVE")).toBe("active");
    expect(normalizeOutletStatus("  ")).toBe("unknown");
    expect(normalizeOutletStatus("Dormant")).toBe("dormant");

    expect(normalizeOutletType("Mobile Specialist")).toBe("Mobile Specialist");

    expect(normalizePhone("0").invalid).toBe(true);
    expect(normalizePhone("0").phone).toBeNull();
    expect(normalizePhone("9876543210").phone).toBe("+919876543210");

    expect(normalizeCreditTerms("COD").creditType).toBe("COD");
    expect(normalizeCreditTerms("30").creditDays).toBe(30);
    expect(normalizeCreditTerms("").creditType).toBe("UNKNOWN");

    expect(parseCoordinates("", "")).toEqual({ latitude: null, longitude: null, valid: true });
    expect(parseCoordinates("11.0168", "76.9558")).toEqual({
      latitude: 11.0168,
      longitude: 76.9558,
      valid: true,
    });
    expect(parseCoordinates("99.0", "76.9558").valid).toBe(false);
  });

  it("parses quoted CSV fields correctly", () => {
    const parsed = parseCsv('a,b,c\n"hello, world",2,"quoted ""text"""\n');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.a).toBe("hello, world");
    expect(parsed.rows[0]?.c).toBe('quoted "text"');
  });
});
