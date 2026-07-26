export type IncidentCategory = "medical" | "supplies" | "danger";
export type IncidentPriority = "high" | "medium";
export type SmsDeliveryStatus =
  | "pending"
  | "sending"
  | "accepted"
  | "delivered"
  | "failed"
  | "undelivered"
  | "queued"
  | "cancelled";

export type Incident = {
  id: string;
  client_request_id: string;
  reporter_id: string;
  victim_name?: string | null;
  callback_phone?: string | null;
  request_category: IncidentCategory;
  request_subtypes: string[];
  priority: IncidentPriority;
  latitude: number;
  longitude: number;
  area_name: string;
  location_accuracy_meters: number | null;
  location_captured_at: string;
  created_at: string;
  updated_at: string;
  sms_status?: SmsDeliveryStatus | null;
  sms_accepted_at?: string | null;
};

export type QueuedIncident = {
  clientRequestId: string;
  category: IncidentCategory;
  subtypes: string[];
  latitude: number;
  longitude: number;
  areaName: string;
  locationAccuracyMeters?: number;
  locationCapturedAt: string;
  queuedAt: string;
  attempts: number;
  lastAttemptAt?: string;
  lastError?: string;
  directSmsSentAt?: string;
};

export const MEDICAL_SUBTYPES = [
  "serious_injury",
  "breathing_difficulty",
  "unconscious_person",
  "unable_to_move",
  "essential_medical_support",
  "other_medical"
] as const;

export const SUPPLIES_SUBTYPES = [
  "drinking_water",
  "cooked_food",
  "packaged_food",
  "temporary_shelter",
  "baby_food",
  "diapers_baby_supplies",
  "sanitary_products",
  "essential_medicines",
  "blankets",
  "clothing",
  "cooking_supplies",
  "other_supplies"
] as const;

export const DANGER_SUBTYPES = [
  "active_fire",
  "heavy_smoke",
  "gas_leak",
  "electrical_hazard",
  "building_damage",
  "collapse_risk",
  "trapped_person",
  "flooding",
  "rising_flood_water",
  "unsafe_area",
  "other_danger"
] as const;
