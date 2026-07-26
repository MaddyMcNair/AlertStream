import AsyncStorage from "@react-native-async-storage/async-storage";
import { env } from "../config/env";
import { e164Schema, normalizeCallbackPhone } from "../utils/validation";

const STORAGE_KEY = "@alertstream/sms-settings/v1";
const TEST_COOLDOWN_KEY = "@alertstream/test-sms-cooldown/v1";
export const TEST_SMS_COOLDOWN_MS = 30_000;

export type SmsMessageLanguage = "english" | "malayalam" | "app";

export type SmsSettings = {
  receiverName: string;
  receiverPhone: string;
  backupReceiverPhone: string;
  subscriptionId: number | null;
  smsLanguage: SmsMessageLanguage;
  carrierNoticeSeen: boolean;
};

const defaultSettings: SmsSettings = {
  receiverName: "AlertStream coordinator",
  receiverPhone: env.directSmsReceiverPhones[0] ?? "",
  backupReceiverPhone: env.directSmsReceiverPhones[1] ?? "",
  subscriptionId: null,
  smsLanguage: "english",
  carrierNoticeSeen: false
};

function normalizeSettings(value: Partial<SmsSettings>): SmsSettings {
  return {
    receiverName: typeof value.receiverName === "string" ? value.receiverName.trim().slice(0, 60) : defaultSettings.receiverName,
    receiverPhone: normalizeCallbackPhone(value.receiverPhone ?? defaultSettings.receiverPhone),
    backupReceiverPhone: normalizeCallbackPhone(value.backupReceiverPhone ?? defaultSettings.backupReceiverPhone),
    subscriptionId: typeof value.subscriptionId === "number" && Number.isInteger(value.subscriptionId) ? value.subscriptionId : null,
    smsLanguage: ["english", "malayalam", "app"].includes(value.smsLanguage ?? "") ? value.smsLanguage! : "english",
    carrierNoticeSeen: value.carrierNoticeSeen === true
  };
}

export async function getSmsSettings(): Promise<SmsSettings> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw) as Partial<SmsSettings>) : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

export async function saveSmsSettings(input: SmsSettings): Promise<SmsSettings> {
  const settings = normalizeSettings(input);
  if (!e164Schema.safeParse(settings.receiverPhone).success) throw new Error("INVALID_RECEIVER");
  if (settings.backupReceiverPhone && !e164Schema.safeParse(settings.backupReceiverPhone).success) throw new Error("INVALID_BACKUP_RECEIVER");
  if (settings.backupReceiverPhone && settings.backupReceiverPhone === settings.receiverPhone) throw new Error("DUPLICATE_RECEIVER");
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  return settings;
}

export function configuredReceiverPhones(settings: SmsSettings): string[] {
  return [settings.receiverPhone, settings.backupReceiverPhone].filter((value, index, values) =>
    e164Schema.safeParse(value).success && values.indexOf(value) === index
  );
}

export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 ? `${"*".repeat(Math.max(6, digits.length - 4))}${digits.slice(-4)}` : "Not configured";
}

export async function getTestSmsCooldownRemaining(): Promise<number> {
  const until = Number(await AsyncStorage.getItem(TEST_COOLDOWN_KEY) ?? 0);
  return Number.isFinite(until) ? Math.max(0, until - Date.now()) : 0;
}

export async function startTestSmsCooldown(): Promise<void> {
  await AsyncStorage.setItem(TEST_COOLDOWN_KEY, String(Date.now() + TEST_SMS_COOLDOWN_MS));
}
