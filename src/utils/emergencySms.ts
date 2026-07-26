import type { AppLanguage, UserProfile } from "../types/auth";
import type { IncidentCategory } from "../types/incidents";

export type SmsIncident = {
  clientRequestId: string;
  category: IncidentCategory;
  subtypes: string[];
  latitude: number;
  longitude: number;
  areaName: string;
  locationAccuracyMeters?: number | null;
  locationCapturedAt: string;
};

const categoryLabels: Record<AppLanguage, Record<IncidentCategory, string>> = {
  en: { medical: "Medical", supplies: "Supplies", danger: "Danger" },
  ml: { medical: "മെഡിക്കൽ", supplies: "ആവശ്യസാധനങ്ങൾ", danger: "അപകടം" }
};

const subtypeLabels: Record<string, string> = {
  serious_injury: "Serious Injury", breathing_difficulty: "Breathing Difficulty", unconscious_person: "Unconscious Person", unable_to_move: "Unable to Move", essential_medical_support: "Medical Support", other_medical: "Other Medical",
  drinking_water: "Water", cooked_food: "Cooked Food", packaged_food: "Packaged Food", temporary_shelter: "Shelter", baby_food: "Baby Food", diapers_baby_supplies: "Baby Supplies", sanitary_products: "Sanitary Products", essential_medicines: "Medicines", blankets: "Blankets", clothing: "Clothing", cooking_supplies: "Cooking Supplies", other_supplies: "Other Supplies",
  active_fire: "Active Fire", heavy_smoke: "Heavy Smoke", gas_leak: "Gas Leak", electrical_hazard: "Electrical Hazard", building_damage: "Building Damage", collapse_risk: "Collapse Risk", trapped_person: "Trapped Person", flooding: "Flooding", rising_flood_water: "Rising Flood Water", unsafe_area: "Unsafe Area", other_danger: "Other"
};

const malayalamSubtypeLabels: Record<string, string> = {
  serious_injury: "ഗുരുതര പരിക്ക്", breathing_difficulty: "ശ്വാസതടസ്സം", unconscious_person: "ബോധരഹിതൻ", unable_to_move: "നീങ്ങാനാകുന്നില്ല", essential_medical_support: "അത്യാവശ്യ ചികിത്സ", other_medical: "മറ്റ് മെഡിക്കൽ അടിയന്തരാവസ്ഥ",
  drinking_water: "കുടിവെള്ളം", cooked_food: "പാകം ചെയ്ത ഭക്ഷണം", packaged_food: "പാക്കറ്റ് ഭക്ഷണം", temporary_shelter: "താൽക്കാലിക താമസം", baby_food: "ശിശു ഭക്ഷണം", diapers_baby_supplies: "ശിശു സാധനങ്ങൾ", sanitary_products: "ശുചിത്വ ഉൽപ്പന്നങ്ങൾ", essential_medicines: "അത്യാവശ്യ മരുന്നുകൾ", blankets: "പുതപ്പുകൾ", clothing: "വസ്ത്രങ്ങൾ", cooking_supplies: "പാചക സാധനങ്ങൾ", other_supplies: "മറ്റ് ആവശ്യസാധനങ്ങൾ",
  active_fire: "തീപിടിത്തം", heavy_smoke: "കനത്ത പുക", gas_leak: "വാതക ചോർച്ച", electrical_hazard: "വൈദ്യുതി അപകടം", building_damage: "കെട്ടിട നാശം", collapse_risk: "തകർച്ചാ സാധ്യത", trapped_person: "കുടുങ്ങിയ വ്യക്തി", flooding: "വെള്ളപ്പൊക്കം", rising_flood_water: "ഉയരുന്ന വെള്ളം", unsafe_area: "സുരക്ഷിതമല്ലാത്ത സ്ഥലം", other_danger: "മറ്റ് അപകടം"
};

const GSM_BASIC = new Set("@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà".split(""));
const GSM_EXTENDED = new Set("^{}\\[~]|€".split(""));

export type SmsSegmentEstimate = { encoding: "GSM-7" | "Unicode"; units: number; segmentCount: number };

export function estimateSmsSegments(message: string): SmsSegmentEstimate {
  let gsmUnits = 0;
  let isGsm = true;
  for (const character of message) {
    if (GSM_BASIC.has(character)) gsmUnits += 1;
    else if (GSM_EXTENDED.has(character)) gsmUnits += 2;
    else { isGsm = false; break; }
  }
  if (isGsm) return { encoding: "GSM-7", units: gsmUnits, segmentCount: gsmUnits <= 160 ? 1 : Math.ceil(gsmUnits / 153) };
  const units = [...message].reduce((total, character) => total + (character.codePointAt(0)! > 0xffff ? 2 : 1), 0);
  return { encoding: "Unicode", units, segmentCount: units <= 70 ? 1 : Math.ceil(units / 67) };
}

function compact(value: string, limit: number, fallback: string, preserveUnicode = false) {
  const clean = value
    .normalize(preserveUnicode ? "NFC" : "NFKD")
    .replaceAll("_", " ")
    .replace(preserveUnicode ? /[^\p{L}\p{M}\p{N} .,+()\/-]/gu : /[^A-Za-z0-9 .,+()\/-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return fallback;
  return clean.length <= limit ? clean : `${clean.slice(0, limit - 3)}...`;
}

function requestId(value: string) {
  return `AS-${value.replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

export function buildDirectEmergencyMessage(incident: SmsIncident, profile: UserProfile, language: AppLanguage = "en") {
  const coordinates = `${incident.latitude.toFixed(4)},${incident.longitude.toFixed(4)}`;
  const labels = language === "ml" ? malayalamSubtypeLabels : subtypeLabels;
  const needs = incident.subtypes.map(value => labels[value] ?? value).join(", ");
  const area = compact(incident.areaName, language === "ml" ? 28 : 18, language === "ml" ? "ലഭ്യമല്ല" : "unavailable", language === "ml");
  const callback = compact(profile.phone_number || "Unavailable", 16, "Unavailable");
  const category = categoryLabels[language][incident.category];
  if (language === "ml") {
    return [
      "ALERTSTREAM SOS",
      `സഹായം: ${category} - ${compact(needs, 30, "അടിയന്തര സഹായം", true)}`,
      `സ്ഥലം: ${area}`,
      `Map: https://maps.google.com/?q=${coordinates}`,
      `Call: ${callback}`,
      `ID: ${requestId(incident.clientRequestId)}`
    ].join("\n");
  }
  return [
    "ALERTSTREAM SOS",
    `${category.toUpperCase()}: ${compact(needs, 20, "Emergency")}`,
    `AT: ${area}`,
    `MAP: https://maps.google.com/?q=${coordinates}`,
    `CALL: ${callback}`,
    `ID: ${requestId(incident.clientRequestId)}`
  ].join("\n");
}
