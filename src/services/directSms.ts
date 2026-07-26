import AsyncStorage from "@react-native-async-storage/async-storage";
import { Alert, Linking, NativeModules, PermissionsAndroid, Platform } from "react-native";
import type { AppLanguage, UserProfile } from "../types/auth";
import type { SmsSendResult, SmsSubscription } from "../types/sms";
import type { SmsIncident } from "../utils/emergencySms";
import { buildDirectEmergencyMessage, estimateSmsSegments } from "../utils/emergencySms";
import { AppError } from "../utils/errors";
import { configuredReceiverPhones, getSmsSettings, type SmsSettings } from "./smsSettings";

type SendEmergencySmsOptions = {
  requestId: string;
  phoneNumber: string;
  message: string;
  subscriptionId?: number;
};

type AlertStreamNative = {
  isSmsSupported: () => Promise<boolean>;
  getAvailableSubscriptions: () => Promise<SmsSubscription[]>;
  sendEmergencySms: (options: SendEmergencySmsOptions) => Promise<SmsSendResult>;
};

const native = NativeModules.AlertStreamNative as AlertStreamNative;
const PERMISSION_BLOCKED_KEY = "@alertstream/sms-permission-blocked/v1";

function explainPermission(language: AppLanguage): Promise<boolean> {
  const malayalam = language === "ml";
  return new Promise(resolve => Alert.alert(
    malayalam ? "SMS അനുമതി" : "SMS permission",
    malayalam
      ? "നിങ്ങളുടെ അടിയന്തര സ്ഥലവിവരം സിം വഴി നേരിട്ട് അയയ്ക്കാൻ AlertStream-ന് SMS അനുമതി ആവശ്യമാണ്."
      : "AlertStream needs SMS permission to send your emergency location directly through your SIM.",
    [
      { text: malayalam ? "റദ്ദാക്കുക" : "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: malayalam ? "തുടരുക" : "Continue", onPress: () => resolve(true) }
    ],
    { cancelable: false }
  ));
}

export async function requestSmsPermission(language: AppLanguage): Promise<void> {
  if (Platform.OS !== "android" || !native?.sendEmergencySms) throw new AppError("SMS_UNAVAILABLE");
  if (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.SEND_SMS)) return;
  if (await AsyncStorage.getItem(PERMISSION_BLOCKED_KEY) === "true") throw new AppError("SMS_PERMISSION_BLOCKED");
  if (!(await explainPermission(language))) throw new AppError("SMS_PERMISSION_DENIED");
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.SEND_SMS);
  if (result === PermissionsAndroid.RESULTS.GRANTED) {
    await AsyncStorage.removeItem(PERMISSION_BLOCKED_KEY);
    return;
  }
  if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
    await AsyncStorage.setItem(PERMISSION_BLOCKED_KEY, "true");
    throw new AppError("SMS_PERMISSION_BLOCKED");
  }
  throw new AppError("SMS_PERMISSION_DENIED");
}

export async function openSmsPermissionSettings(): Promise<void> {
  await Linking.openSettings();
}

export async function requestSimSelectionPermission(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  const permission = PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE;
  if (await PermissionsAndroid.check(permission)) return true;
  const result = await PermissionsAndroid.request(permission, {
    title: "Choose emergency SMS SIM",
    message: "Phone permission is used only to list active SIM cards. AlertStream does not read calls or messages.",
    buttonPositive: "Show SIM cards",
    buttonNegative: "Cancel"
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function getAvailableSmsSubscriptions(): Promise<SmsSubscription[]> {
  if (!native?.getAvailableSubscriptions || !(await requestSimSelectionPermission())) return [];
  return native.getAvailableSubscriptions();
}

export async function isSmsSupported(): Promise<boolean> {
  return Platform.OS === "android" && Boolean(native?.isSmsSupported) && native.isSmsSupported();
}

export function hasConfiguredReceiver(settings: SmsSettings): boolean {
  return configuredReceiverPhones(settings).length > 0;
}

function selectedMessageLanguage(settings: SmsSettings, appLanguage: AppLanguage): AppLanguage {
  if (settings.smsLanguage === "malayalam") return "ml";
  if (settings.smsLanguage === "app") return appLanguage;
  return "en";
}

function throwForResult(result: SmsSendResult): never {
  if (result.status === "permission_denied") throw new AppError("SMS_PERMISSION_DENIED");
  if (result.status === "no_sim") throw new AppError("SMS_NO_SIM");
  if (result.status === "radio_unavailable") throw new AppError("SMS_NO_SERVICE");
  if (result.errorCode?.startsWith("carrier_rejected")) throw new AppError("SMS_CARRIER_REJECTED");
  if (result.status === "unknown") throw new AppError("SMS_RESULT_UNKNOWN");
  throw new AppError("SMS_FAILED");
}

async function sendToReceivers(requestId: string, message: string, settings: SmsSettings): Promise<SmsSendResult[]> {
  const receivers = configuredReceiverPhones(settings);
  if (receivers.length === 0) throw new AppError("RECIPIENT_MISSING");
  const optionsFor = (phoneNumber: string): SendEmergencySmsOptions => ({
    requestId,
    phoneNumber,
    message,
    ...(settings.subscriptionId === null ? {} : { subscriptionId: settings.subscriptionId })
  });
  const results = await Promise.all(receivers.map(receiver => native.sendEmergencySms(optionsFor(receiver))));
  const accepted = results.filter(result => ["sent", "delivery_pending", "delivered"].includes(result.status));
  if (accepted.length > 0) return results;
  throwForResult(results[0] ?? { requestId, status: "failed", partsCount: 0 });
}

export async function sendDirectEmergencySms(
  incident: SmsIncident,
  profile: UserProfile,
  appLanguage: AppLanguage,
  providedSettings?: SmsSettings
): Promise<SmsSendResult[]> {
  const settings = providedSettings ?? await getSmsSettings();
  const language = selectedMessageLanguage(settings, appLanguage);
  await requestSmsPermission(appLanguage);
  if (!(await isSmsSupported())) throw new AppError("SMS_UNAVAILABLE");
  const message = buildDirectEmergencyMessage(incident, profile, language);
  const estimate = estimateSmsSegments(message);
  console.info(JSON.stringify({
    event: "emergency_sms_segments",
    requestId: `AS-${incident.clientRequestId.replaceAll("-", "").slice(0, 6).toUpperCase()}`,
    encoding: estimate.encoding,
    segmentCount: estimate.segmentCount
  }));
  return sendToReceivers(incident.clientRequestId, message, settings);
}

export async function sendTestSms(settings: SmsSettings, appLanguage: AppLanguage): Promise<SmsSendResult[]> {
  await requestSmsPermission(appLanguage);
  if (!(await isSmsSupported())) throw new AppError("SMS_UNAVAILABLE");
  const useMalayalam = settings.smsLanguage === "malayalam" || (settings.smsLanguage === "app" && appLanguage === "ml");
  const message = useMalayalam
    ? "ALERTSTREAM പരിശോധന\nഅടിയന്തര SMS ക്രമീകരണം പ്രവർത്തിക്കുന്നു."
    : "ALERTSTREAM TEST\nEmergency SMS setup is working.";
  return sendToReceivers(`TEST-${Date.now()}`, message, settings);
}
