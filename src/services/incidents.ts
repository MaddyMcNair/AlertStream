import { z } from "zod";
import { requireSupabase } from "../lib/supabase";
import type { Incident, QueuedIncident } from "../types/incidents";
import { AppError } from "../utils/errors";
import { incidentSchema } from "../utils/validation";
import type { AppLanguage, UserProfile } from "../types/auth";
import { hasConfiguredReceiver, sendDirectEmergencySms } from "./directSms";
import { getSmsSettings } from "./smsSettings";
import { recordEmergencyTiming } from "./emergencyTelemetry";

export async function hasEmergencyRecipient(): Promise<boolean> {
  return hasConfiguredReceiver(await getSmsSettings());
}

type DirectSmsContext = { profile: UserProfile; language: AppLanguage };
export type SubmissionResult = { incident: Incident; smsTriggered: boolean; deliveryChannel: "device" };

export async function submitIncident(input: QueuedIncident, _directContext?: DirectSmsContext): Promise<SubmissionResult> {
  const client = requireSupabase();
  recordEmergencyTiming(input.clientRequestId, "incident_insert_started");
  const { data, error } = await client.rpc("submit_incident", {
    p_client_request_id: input.clientRequestId,
    p_request_category: input.category,
    p_request_subtypes: input.subtypes,
    p_latitude: input.latitude,
    p_longitude: input.longitude,
    p_area_name: input.areaName,
    p_location_accuracy_meters: input.locationAccuracyMeters ?? null,
    p_location_captured_at: input.locationCapturedAt
  });
  if (error) throw new AppError("BACKEND_FAILED");
  recordEmergencyTiming(input.clientRequestId, "incident_insert_completed");
  const incident = incidentSchema.parse(data);

  return { incident, smsTriggered: Boolean(input.directSmsSentAt), deliveryChannel: "device" };
}

export async function updateIncidentAreaName(clientRequestId: string, areaName: string): Promise<void> {
  const { error } = await requireSupabase().rpc("update_incident_area_name", {
    p_client_request_id: clientRequestId,
    p_area_name: areaName
  });
  if (error) throw new AppError("BACKEND_FAILED");
}

export async function fetchOwnIncidents(): Promise<Incident[]> {
  const { data, error } = await requireSupabase().rpc("get_my_incidents");
  if (error) throw new AppError("BACKEND_FAILED");
  return z.array(incidentSchema).parse(data);
}

export async function retryEmergencySms(incidentId: string, directContext?: DirectSmsContext): Promise<boolean> {
  if (!directContext) throw new AppError("PROFILE_MISSING");
  const incident = (await fetchOwnIncidents()).find(item => item.id === incidentId);
  if (!incident) throw new AppError("BACKEND_FAILED");
  await sendDirectEmergencySms({
    clientRequestId: incident.client_request_id,
    category: incident.request_category,
    subtypes: incident.request_subtypes,
    latitude: incident.latitude,
    longitude: incident.longitude,
    areaName: incident.area_name,
    locationAccuracyMeters: incident.location_accuracy_meters,
    locationCapturedAt: incident.location_captured_at
  }, directContext.profile, directContext.language);
  return true;
}
