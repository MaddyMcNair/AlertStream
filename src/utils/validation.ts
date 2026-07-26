import { z } from "zod";

export const uuidSchema = z.string().uuid();
export const latitudeSchema = z.number().finite().min(-90).max(90);
export const longitudeSchema = z.number().finite().min(-180).max(180);
export const accuracySchema = z.number().finite().nonnegative().optional();
export const e164Schema = z.string().regex(/^\+[1-9]\d{7,14}$/);
const databaseTimestampSchema = z.string().datetime({ offset: true });

export function normalizeCallbackPhone(value: string, defaultCountryCode = "+91"): string {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (!compact) return "";
  if (compact.startsWith("00")) return `+${compact.slice(2).replace(/\D/g, "")}`;
  if (compact.startsWith("+")) return `+${compact.slice(1).replace(/\D/g, "")}`;
  const digits = compact.replace(/\D/g, "");
  if (defaultCountryCode === "+91" && digits.length === 10) return `+91${digits}`;
  if (defaultCountryCode === "+91" && digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return `+${digits}`;
}

export const profileSchema = z.object({
  id: uuidSchema,
  display_name: z.string().nullable(),
  phone_number: z.string().nullable(),
  preferred_language: z.enum(["en", "ml"]),
  voice_assistance_enabled: z.boolean(),
  created_at: databaseTimestampSchema,
  updated_at: databaseTimestampSchema
});

export const incidentSchema = z.object({
  id: uuidSchema,
  client_request_id: uuidSchema,
  reporter_id: uuidSchema,
  victim_name: z.string().nullable().optional(),
  callback_phone: z.string().nullable().optional(),
  request_category: z.enum(["medical", "supplies", "danger"]),
  request_subtypes: z.array(z.string()).min(1),
  priority: z.enum(["high", "medium"]),
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  area_name: z.string().min(1),
  location_accuracy_meters: z.number().nullable(),
  location_captured_at: databaseTimestampSchema,
  created_at: databaseTimestampSchema,
  updated_at: databaseTimestampSchema,
  sms_status: z.enum(["pending", "queued", "sending", "accepted", "delivered", "failed", "undelivered", "cancelled"]).nullable().optional(),
  sms_accepted_at: databaseTimestampSchema.nullable().optional()
});

export const queuedIncidentSchema = z.object({
  clientRequestId: uuidSchema,
  category: z.enum(["medical", "supplies", "danger"]),
  subtypes: z.array(z.string()).min(1),
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  areaName: z.string().min(1),
  locationAccuracyMeters: accuracySchema,
  locationCapturedAt: z.string().datetime(),
  queuedAt: z.string().datetime(),
  attempts: z.number().int().nonnegative(),
  lastAttemptAt: z.string().datetime().optional(),
  lastError: z.string().optional(),
  directSmsSentAt: z.string().datetime().optional()
});

export const queueSchema = z.array(queuedIncidentSchema);
