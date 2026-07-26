import AsyncStorage from "@react-native-async-storage/async-storage";

const TELEMETRY_KEY = "@alertstream/emergency-timings/v1";
const MAX_TIMELINES = 30;

export type EmergencyTimingStage =
  | "emergency_button_activated"
  | "gps_capture_started"
  | "gps_capture_completed"
  | "reverse_geocoding_started"
  | "reverse_geocoding_completed"
  | "incident_insert_started"
  | "incident_insert_completed"
  | "edge_function_invocation_started"
  | "edge_function_invocation_completed"
  | "device_sms_dispatch_started"
  | "device_sms_dispatch_accepted";

type TimingEvent = { stage: EmergencyTimingStage; at: string; elapsedMs: number; stageDurationMs: number | null };
type TimingTimeline = { requestId: string; events: TimingEvent[] };

const activeTimelines = new Map<string, TimingEvent[]>();
let storageWrite = Promise.resolve();

function safeRequestId(value: string) {
  return `AS-${value.replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

async function persistTimeline(requestId: string, events: TimingEvent[]) {
  try {
    const raw = await AsyncStorage.getItem(TELEMETRY_KEY);
    const current = raw ? JSON.parse(raw) as TimingTimeline[] : [];
    const next = [{ requestId: safeRequestId(requestId), events }, ...current.filter(item => item.requestId !== safeRequestId(requestId))].slice(0, MAX_TIMELINES);
    await AsyncStorage.setItem(TELEMETRY_KEY, JSON.stringify(next));
  } catch {
    // Diagnostics must never delay or break emergency submission.
  }
}

export function recordEmergencyTiming(requestId: string, stage: EmergencyTimingStage) {
  const atMs = Date.now();
  const previous = activeTimelines.get(requestId) ?? [];
  const firstMs = previous.length > 0 ? Date.parse(previous[0].at) : atMs;
  const previousMs = previous.length > 0 ? Date.parse(previous[previous.length - 1].at) : null;
  const event: TimingEvent = {
    stage,
    at: new Date(atMs).toISOString(),
    elapsedMs: Math.max(0, atMs - firstMs),
    stageDurationMs: previousMs === null ? null : Math.max(0, atMs - previousMs)
  };
  const events = [...previous, event];
  activeTimelines.set(requestId, events);

  console.info(JSON.stringify({
    event: "emergency_pipeline_timing",
    requestId: safeRequestId(requestId),
    stage,
    at: event.at,
    elapsedMs: event.elapsedMs,
    stageDurationMs: event.stageDurationMs
  }));

  storageWrite = storageWrite.then(() => persistTimeline(requestId, events));
}

export function finishEmergencyTiming(requestId: string) {
  activeTimelines.delete(requestId);
}

