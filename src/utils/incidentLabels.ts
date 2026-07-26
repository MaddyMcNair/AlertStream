import type { TranslationKey } from "../i18n";

export const subtypeTranslationKeys: Record<string, TranslationKey> = {
  serious_injury: "seriousInjury",
  breathing_difficulty: "breathingDifficulty",
  unconscious_person: "unconsciousPerson",
  unable_to_move: "unableToMove",
  essential_medical_support: "essentialMedicalSupport",
  other_medical: "otherMedical",
  drinking_water: "drinkingWater",
  cooked_food: "cookedFood",
  packaged_food: "packagedFood",
  temporary_shelter: "temporaryShelter",
  baby_food: "babyFood",
  diapers_baby_supplies: "diapersBabySupplies",
  sanitary_products: "sanitaryProducts",
  essential_medicines: "essentialMedicines",
  blankets: "blankets",
  clothing: "clothing",
  cooking_supplies: "cookingSupplies",
  other_supplies: "otherSupplies",
  active_fire: "activeFire",
  heavy_smoke: "heavySmoke",
  gas_leak: "gasLeak",
  electrical_hazard: "electricalHazard",
  building_damage: "buildingDamage",
  collapse_risk: "collapseRisk",
  trapped_person: "trappedPerson",
  flooding: "flooding",
  rising_flood_water: "risingFloodWater",
  unsafe_area: "unsafeArea",
  other_danger: "otherDanger",
  food: "food",
  baby_supplies: "babySupplies",
  sanitary_supplies: "sanitarySupplies",
  blankets_clothing: "blanketsClothing",
  smoke: "smoke"
};

export const categoryTranslationKeys = {
  medical: "medical",
  supplies: "supplies",
  danger: "danger"
} as const satisfies Record<string, TranslationKey>;
