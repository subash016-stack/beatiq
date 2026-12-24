import { CHECKLIST_MAX_ITEMS } from "@/config/business-rules";
import type {
  BillingIntelligence,
  ChecklistDefinition,
  ChecklistItem,
  FollowUpRecord,
  Outlet,
} from "@/types/domain";

export const CHECKLIST_ENGINE_VERSION = "v1.0.0";

function enforceMaxItems(items: ChecklistItem[]): ChecklistItem[] {
  return items.slice(0, CHECKLIST_MAX_ITEMS);
}

/**
 * Deterministic, rule-based conversation checklist engine.
 * Hard-enforces <= 5 items per checklist as required by Intersect business rules.
 */
export function generateChecklist(params: {
  outlet: Outlet;
  billing: BillingIntelligence;
  openFollowUps: FollowUpRecord[];
  referenceDateIso?: string;
}): ChecklistDefinition {
  const { outlet, billing, openFollowUps, referenceDateIso = "2026-07-31" } = params;
  const hasOpenFollowUp = openFollowUps.some(
    (f) => f.status === "OPEN" || f.status === "IN_PROGRESS"
  );

  // Determine onboarding recency (within ~120 days of reference date)
  const isNewOutlet =
    Boolean(outlet.onboardedDate) &&
    !billing.hasBillingHistory &&
    outlet.onboardedDate! >= shiftDays(referenceDateIso, -180);

  let condition: ChecklistDefinition["businessCondition"];
  if (hasOpenFollowUp) {
    condition = "NEEDS_FOLLOW_UP";
  } else if (billing.trend === "NO_RECENT_BILLING" || billing.trend === "NO_HISTORY") {
    condition = isNewOutlet ? "NEW_OUTLET" : "NO_RECENT_BILLING";
  } else if (billing.trend === "DECLINING") {
    condition = "DECLINING";
  } else if (billing.trend === "GROWING") {
    condition = "GROWING";
  } else {
    condition = "STABLE";
  }

  const base = buildItemsForCondition(condition, outlet.outletType);
  const items = enforceMaxItems(base.items);

  return {
    templateId: `${outlet.outletType.toLowerCase().replace(/[^a-z0-9]+/g, "-")}:${condition.toLowerCase()}`,
    version: CHECKLIST_ENGINE_VERSION,
    outletType: outlet.outletType,
    businessCondition: condition,
    title: base.title,
    titleTa: base.titleTa,
    objective: base.objective,
    objectiveTa: base.objectiveTa,
    items,
  };
}

function buildItemsForCondition(
  condition: ChecklistDefinition["businessCondition"],
  outletType: Outlet["outletType"]
): {
  title: string;
  titleTa: string;
  objective: string;
  objectiveTa: string;
  items: ChecklistItem[];
} {
  const typeFocus =
    outletType === "Premium Reseller"
      ? "demo unit & Apple display standards"
      : outletType === "Mobile Specialist"
        ? "variant mix & launch stock"
        : outletType === "Multi-Yard"
          ? "multi-branch replenishment plan"
          : "fast-moving SKU availability";

  const typeFocusTa =
    outletType === "Premium Reseller"
      ? "டெமோ சாதனம் மற்றும் ஆப்பிள் காட்சி தரம்"
      : outletType === "Mobile Specialist"
        ? "மாடல் கலவை மற்றும் புதிய கையிருப்பு"
        : outletType === "Multi-Yard"
          ? "பல்வேறு கிளை சரக்கு திட்டம்"
          : "வேகமாக விற்பனையாகும் மாடல் இருப்பு";

  switch (condition) {
    case "DECLINING":
      return {
        title: "Decline Recovery Conversation",
        titleTa: "விற்பனை குறைவு மீட்பு உரையாடல்",
        objective: "Diagnose the billing drop and agree on a recovery order and support step.",
        objectiveTa: "விற்பனை குறைவுக்கான காரணத்தைக் கண்டறிந்து மீட்பு நடவடிக்கையை முடிவு செய்க.",
        items: [
          {
            id: "decl-1",
            prompt: "Reviewed recent billing trend with the owner",
            promptTa: "சமீபத்திய விற்பனை நிலையை உரிமையாளருடன் ஆய்வு செய்தீர்களா?",
            category: "BILLING",
            allowsNote: true,
          },
          {
            id: "decl-2",
            prompt: "Identified primary reason for billing decline",
            promptTa: "விற்பனை குறைவதற்கான முக்கிய காரணம் கண்டறியப்பட்டதா?",
            category: "DIAGNOSIS",
            allowsReasonCategory: true,
            allowsNote: true,
          },
          {
            id: "decl-3",
            prompt: `Checked ${typeFocus} & required support`,
            promptTa: `${typeFocusTa} மற்றும் தேவையான ஆதரவு சரிபார்க்கப்பட்டதா?`,
            category: "SUPPORT",
            allowsNote: true,
          },
          {
            id: "decl-4",
            prompt: "Discussed recovery order quantity for next cycle",
            promptTa: "அடுத்த கட்ட ஆர்டர் அளவு குறித்து பேசப்பட்டதா?",
            category: "ORDER",
            allowsNote: true,
          },
          {
            id: "decl-5",
            prompt: "Agreed on a dated follow-up action",
            promptTa: "தேதியிட்ட பின்தொடர்தல் நடவடிக்கை ஒப்புக்கொள்ளப்பட்டதா?",
            category: "FOLLOW_UP",
            allowsNote: true,
          },
        ],
      };

    case "NO_RECENT_BILLING":
      return {
        title: "Reactivation Check-in",
        titleTa: "மீண்டும் செயல்படுத்தும் சந்திப்பு",
        objective: "Confirm the shop is operating, learn why purchasing paused, and plan reactivation.",
        objectiveTa: "கடை இயங்குகிறதா என உறுதிப்படுத்தி மீண்டும் ஆர்டர் தொடங்கத் திட்டமிடுக.",
        items: [
          {
            id: "inact-1",
            prompt: "Confirmed current business activity / shop open",
            promptTa: "கடை தற்போது இயங்குகிறதா என்பதை உறுதி செய்தீர்களா?",
            category: "VERIFY",
            allowsNote: true,
          },
          {
            id: "inact-2",
            prompt: "Understood why purchasing paused",
            promptTa: "கொள்முதல் நிறுத்தப்பட்ட காரணம் கண்டறியப்பட்டதா?",
            category: "DIAGNOSIS",
            allowsReasonCategory: true,
            allowsNote: true,
          },
          {
            id: "inact-3",
            prompt: "Checked unresolved payment or service issues",
            promptTa: "நிலுவை பணம் அல்லது சேவை சிக்கல்கள் சரிபார்க்கப்பட்டதா?",
            category: "PAYMENT",
            allowsNote: true,
          },
          {
            id: "inact-4",
            prompt: "Discussed reactivation offer or trial order",
            promptTa: "மீண்டும் தொடங்க சலுகை அல்லது சோதனை ஆர்டர் பேசப்பட்டதா?",
            category: "ORDER",
            allowsNote: true,
          },
          {
            id: "inact-5",
            prompt: "Set clear next follow-up date",
            promptTa: "அடுத்த பின்தொடர்தல் தேதி நிர்ணயிக்கப்பட்டதா?",
            category: "FOLLOW_UP",
            allowsNote: true,
          },
        ],
      };

    case "NEEDS_FOLLOW_UP":
      return {
        title: "Commitment Follow-up Review",
        titleTa: "உறுதிமொழி பின்தொடர்தல் ஆய்வு",
        objective: "Close pending commitments and confirm the next business step.",
        objectiveTa: "நிலுவையில் உள்ள உறுதிமொழிகளை முடித்து அடுத்த நடவடிக்கையை உறுதிப்படுத்துக.",
        items: [
          {
            id: "fup-1",
            prompt: "Reviewed open commitment from previous visit",
            promptTa: "முந்தைய சந்திப்பின் உறுதிமொழியை ஆய்வு செய்தீர்களா?",
            category: "FOLLOW_UP",
            allowsNote: true,
          },
          {
            id: "fup-2",
            prompt: "Resolved or escalated any blocking issue",
            promptTa: "தடை செய்யும் சிக்கல் தீர்க்கப்பட்டதா அல்லது தெரிவிக்கப்பட்டதா?",
            category: "SUPPORT",
            allowsReasonCategory: true,
            allowsNote: true,
          },
          {
            id: "fup-3",
            prompt: "Confirmed payment / credit terms status",
            promptTa: "பணம் செலுத்தும் நிலை / கடன் விதிமுறைகள் உறுதி செய்யப்பட்டதா?",
            category: "PAYMENT",
            allowsNote: true,
          },
          {
            id: "fup-4",
            prompt: "Confirmed next order or commitment",
            promptTa: "அடுத்த ஆர்டர் அல்லது உறுதிமொழி பெறப்பட்டதா?",
            category: "ORDER",
            allowsNote: true,
          },
        ],
      };

    case "NEW_OUTLET":
      return {
        title: "New Outlet Onboarding",
        titleTa: "புதிய கடை அறிமுக சந்திப்பு",
        objective: "Verify store profile and secure the first structured order.",
        objectiveTa: "கடை விவரங்களை உறுதிப்படுத்தி முதல் ஆர்டரைப் பெறுக.",
        items: [
          {
            id: "new-1",
            prompt: "Verified store location & owner contact details",
            promptTa: "கடை இடம் மற்றும் உரிமையாளர் தொடர்பு எண் சரிபார்க்கப்பட்டதா?",
            category: "VERIFY",
            allowsNote: true,
          },
          {
            id: "new-2",
            prompt: `Assessed ${typeFocus}`,
            promptTa: `${typeFocusTa} மதிப்பிடப்பட்டதா?`,
            category: "SUPPORT",
            allowsNote: true,
          },
          {
            id: "new-3",
            prompt: "Explained margin, scheme & credit terms",
            promptTa: "லாபம், திட்டம் மற்றும் கடன் விதிமுறைகள் விளக்கப்பட்டதா?",
            category: "PAYMENT",
            allowsNote: true,
          },
          {
            id: "new-4",
            prompt: "Discussed opening assortment order",
            promptTa: "தொடக்க ஆர்டர் குறித்து பேசப்பட்டதா?",
            category: "ORDER",
            allowsNote: true,
          },
          {
            id: "new-5",
            prompt: "Scheduled onboarding follow-up",
            promptTa: "அறிமுக பின்தொடர்தல் தேதி நிர்ணயிக்கப்பட்டதா?",
            category: "FOLLOW_UP",
            allowsNote: true,
          },
        ],
      };

    case "GROWING":
      return {
        title: "Growth & Expansion Check-in",
        titleTa: "வளர்ச்சி மற்றும் விரிவாக்க சந்திப்பு",
        objective: "Protect momentum, expand SKU depth, and maintain display quality.",
        objectiveTa: "வளர்ச்சியைத் தக்க வைத்து மாடல் எண்ணிக்கையை உயர்த்துக.",
        items: [
          {
            id: "grow-1",
            prompt: "Acknowledged strong billing momentum",
            promptTa: "சிறப்பான விற்பனை வளர்ச்சியைப் பாராட்டினீர்களா?",
            category: "BILLING",
            allowsNote: true,
          },
          {
            id: "grow-2",
            prompt: `Reviewed ${typeFocus}`,
            promptTa: `${typeFocusTa} ஆய்வு செய்யப்பட்டதா?`,
            category: "SUPPORT",
            allowsNote: true,
          },
          {
            id: "grow-3",
            prompt: "Proposed higher-tier or accessory attach mix",
            promptTa: "உயர் ரக மாடல்கள் அல்லது துணைப் பொருட்கள் பரிந்துரைக்கப்பட்டதா?",
            category: "ORDER",
            allowsNote: true,
          },
          {
            id: "grow-4",
            prompt: "Confirmed credit comfort & replenishment cycle",
            promptTa: "கடன் வரம்பு மற்றும் மறுசரக்கு சுழற்சி உறுதி செய்யப்பட்டதா?",
            category: "PAYMENT",
            allowsNote: true,
          },
        ],
      };

    case "STABLE":
    default:
      return {
        title: "Routine Business Review",
        titleTa: "வழக்கமான வணிக ஆய்வு",
        objective: "Verify display norms, protect steady billing, and capture the next order.",
        objectiveTa: "காட்சி தரத்தை உறுதி செய்து அடுத்த ஆர்டரைத் திட்டமிடுக.",
        items: [
          {
            id: "stb-1",
            prompt: "Reviewed monthly billing vs target pace",
            promptTa: "மாதாந்திர விற்பனை வேகத்தை ஆய்வு செய்தீர்களா?",
            category: "BILLING",
            allowsNote: true,
          },
          {
            id: "stb-2",
            prompt: `Checked ${typeFocus}`,
            promptTa: `${typeFocusTa} சரிபார்க்கப்பட்டதா?`,
            category: "SUPPORT",
            allowsNote: true,
          },
          {
            id: "stb-3",
            prompt: "Captured any pricing or stock complaints",
            promptTa: "விலை அல்லது கையிருப்பு புகார்கள் உள்ளதா எனக் கேட்டீர்களா?",
            category: "DIAGNOSIS",
            allowsReasonCategory: true,
            allowsNote: true,
          },
          {
            id: "stb-4",
            prompt: "Discussed next replenishment order",
            promptTa: "அடுத்த மறுசரக்கு ஆர்டர் குறித்து பேசப்பட்டதா?",
            category: "ORDER",
            allowsNote: true,
          },
          {
            id: "stb-5",
            prompt: "Confirmed follow-up action if needed",
            promptTa: "தேவையானால் பின்தொடர்தல் நடவடிக்கை உறுதி செய்யப்பட்டதா?",
            category: "FOLLOW_UP",
            allowsNote: true,
          },
        ],
      };
  }
}

export function validateChecklistLimit(items: unknown[]): { valid: boolean; error?: string } {
  if (items.length > CHECKLIST_MAX_ITEMS) {
    return {
      valid: false,
      error: `Checklist cannot contain more than ${CHECKLIST_MAX_ITEMS} items (received ${items.length}).`,
    };
  }
  return { valid: true };
}

function shiftDays(isoDate: string, delta: number): string {
  const dt = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}
