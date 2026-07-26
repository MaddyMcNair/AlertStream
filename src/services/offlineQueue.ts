import AsyncStorage from "@react-native-async-storage/async-storage";
import type { QueuedIncident } from "../types/incidents";
import { queueSchema } from "../utils/validation";

const QUEUE_KEY = "@alertstream/emergency-queue/v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
let syncing = false;

export async function readQueue(): Promise<QueuedIncident[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = queueSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      await AsyncStorage.removeItem(QUEUE_KEY);
      return [];
    }
    return parsed.data;
  } catch {
    await AsyncStorage.removeItem(QUEUE_KEY);
    return [];
  }
}

async function writeQueue(items: QueuedIncident[]): Promise<void> {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

export async function markQueuedIncidentSmsSent(clientRequestId: string, sentAt: string): Promise<QueuedIncident | null> {
  const queue = await readQueue();
  const index = queue.findIndex(item => item.clientRequestId === clientRequestId);
  if (index < 0) return null;
  queue[index] = { ...queue[index], directSmsSentAt: sentAt, lastError: undefined };
  await writeQueue(queue);
  return queue[index];
}

export async function enqueueIncident(item: QueuedIncident): Promise<void> {
  const queue = await readQueue();
  const existing = queue.findIndex(entry => entry.clientRequestId === item.clientRequestId);
  if (existing >= 0) queue[existing] = item;
  else queue.push(item);
  await writeQueue(queue);
}

export async function syncOfflineQueue(upload: (item: QueuedIncident) => Promise<void>): Promise<number> {
  if (syncing) return 0;
  syncing = true;
  let successCount = 0;
  try {
    const queue = await readQueue();
    const now = Date.now();
    const remaining: QueuedIncident[] = [];
    for (const item of queue) {
      if (now - new Date(item.queuedAt).getTime() >= MAX_AGE_MS) {
        remaining.push({ ...item, lastError: "EXPIRED" });
        continue;
      }
      const backoff = Math.min(30 * 60 * 1000, 2000 * 2 ** Math.min(item.attempts, 10));
      if (item.lastAttemptAt && now - new Date(item.lastAttemptAt).getTime() < backoff) {
        remaining.push(item);
        continue;
      }
      try {
        await upload(item);
        successCount += 1;
      } catch {
        remaining.push({ ...item, attempts: item.attempts + 1, lastAttemptAt: new Date().toISOString(), lastError: "SYNC_FAILED" });
      }
    }
    await writeQueue(remaining);
    return successCount;
  } finally {
    syncing = false;
  }
}
