/**
 * Configuration-driven business rules for BeatIQ.
 * All weights and thresholds are explicit business heuristics — NOT statistically trained parameters.
 */

export const PRIORITY_SCORING_VERSION = "v1.0.0-heuristic";

export const PRIORITY_WEIGHTS = {
  billingDecline: 0.3,
  billingInactivity: 0.25,
  visitOverdue: 0.2,
  historicalBusinessValue: 0.15,
  followUpUrgency: 0.1,
} as const;

export const PRIORITY_THRESHOLDS = {
  high: 65,
  medium: 40,
  /** Months of no billing records considered strong inactivity signal */
  inactiveMonthsThreshold: 3,
  /** Days since last visit that yields full overdue score (100) */
  visitOverdueMaxDays: 60,
  /** Historical 6-month total billing value (INR) capped for 100 score */
  highValueCapInr: 15_000_000,
  /** Minimum prior-month value (INR) to avoid tiny-base percentage inflation */
  minDeclineBaseInr: 50_000,
} as const;

export const EVIDENCE_CONFIG = {
  proximityRadiusMeters: 100,
  poorAccuracyThresholdMeters: 75,
  timestampDriftToleranceMinutes: 120,
  maxUploadBytes: 5 * 1024 * 1024,
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] as const,
} as const;

export const CHECKLIST_MAX_ITEMS = 5;

export const REASON_CATEGORIES = [
  "LOW_CUSTOMER_DEMAND",
  "PRICING_CONCERN",
  "COMPETITOR_ACTIVITY",
  "STOCK_AVAILABILITY",
  "PAYMENT_ISSUE",
  "PROMOTIONAL_SUPPORT",
  "OWNER_UNAVAILABLE",
  "OUTLET_CLOSED",
  "OTHER",
] as const;

export type ReasonCategory = (typeof REASON_CATEGORIES)[number];

export const REASON_LABELS: Record<ReasonCategory, { en: string; ta: string }> = {
  LOW_CUSTOMER_DEMAND: { en: "Low customer demand", ta: "வாடிக்கையாளர் தேவை குறைவு" },
  PRICING_CONCERN: { en: "Pricing / margin concern", ta: "விலை / லாப விகிதக் கவலை" },
  COMPETITOR_ACTIVITY: { en: "Competitor activity", ta: "போட்டியாளர் செயல்பாடு" },
  STOCK_AVAILABILITY: { en: "Stock availability", ta: "கையிருப்பு கிடைக்கும் நிலை" },
  PAYMENT_ISSUE: { en: "Payment / credit issue", ta: "பணம் செலுத்தல் / கடன் சிக்கல்" },
  PROMOTIONAL_SUPPORT: { en: "Promotional / display support", ta: "விளம்பர / காட்சி ஆதரவு" },
  OWNER_UNAVAILABLE: { en: "Owner unavailable", ta: "உரிமையாளர் இல்லை" },
  OUTLET_CLOSED: { en: "Outlet closed", ta: "கடை மூடியிருந்தது" },
  OTHER: { en: "Other", ta: "மற்றவை" },
};

export const TERRITORY_ALIASES: Record<string, string> = {
  cbe: "Coimbatore",
  coimbatore: "Coimbatore",
  madras: "Chennai",
  chennai: "Chennai",
  mdu: "Madurai",
  madurai: "Madurai",
  trichy: "Tiruchirappalli",
  tiruchirappalli: "Tiruchirappalli",
  tanjore: "Thanjavur",
  thanjavur: "Thanjavur",
  nellai: "Tirunelveli",
  tirunelveli: "Tirunelveli",
  tirupur: "Tiruppur",
  tiruppur: "Tiruppur",
  salem: "Salem",
  erode: "Erode",
  karur: "Karur",
  dindigul: "Dindigul",
  vellore: "Vellore",
};
