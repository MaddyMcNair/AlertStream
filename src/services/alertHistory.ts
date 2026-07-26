import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import type { QueuedIncident } from "../types/incidents";
import { queuedIncidentSchema, uuidSchema } from "../utils/validation";

const HISTORY_KEY = "@alertstream/alert-history/v1";
const MAX_HISTORY = 50;

const localAlertSchema = queuedIncidentSchema.extend({
  status: z.enum(["preparing", "saved_locally", "sending", "accepted", "delivered", "failed"]),
  incidentId: uuidSchema.optional()
});
const historySchema = z.array(localAlertSchema);

export type LocalAlert = QueuedIncident & {
  status: "preparing" | "saved_locally" | "sending" | "accepted" | "delivered" | "failed";
  incidentId?: string;
};

export async function readAlertHistory(): Promise<LocalAlert[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = historySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export async function upsertAlertHistory(alert: LocalAlert): Promise<void> {
  const current = await readAlertHistory();
  const next = [alert, ...current.filter(item => item.clientRequestId !== alert.clientRequestId)]
    .sort((left, right) => new Date(right.queuedAt).getTime() - new Date(left.queuedAt).getTime())
    .slice(0, MAX_HISTORY);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

export async function updateAlertHistoryArea(clientRequestId: string, areaName: string): Promise<void> {
  const current = await readAlertHistory();
  const next = current.map(item => item.clientRequestId === clientRequestId ? { ...item, areaName } : item);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
}

export async function clearAlertHistory(): Promise<void> {
  await AsyncStorage.removeItem(HISTORY_KEY);
}
