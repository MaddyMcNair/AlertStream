import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, NativeEventEmitter, NativeModules, Platform, Pressable, ScrollView, StyleSheet, Text, Vibration, View } from "react-native";
import { v4 as uuidv4 } from "uuid";
import { AppHeader } from "../components/AppHeader";
import { useAuth } from "../context/AuthContext";
import { useAppLanguage } from "../context/LanguageContext";
import { useSafetyPreferences } from "../context/SafetyPreferencesContext";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { useVictimIncidents } from "../hooks/useVictimIncidents";
import { updateAlertHistoryArea, upsertAlertHistory } from "../services/alertHistory";
import { hasConfiguredReceiver, openSmsPermissionSettings, sendDirectEmergencySms } from "../services/directSms";
import { getSmsSettings } from "../services/smsSettings";
import { finishEmergencyTiming, recordEmergencyTiming } from "../services/emergencyTelemetry";
import { hasEmergencyRecipient, submitIncident, updateIncidentAreaName } from "../services/incidents";
import { captureCurrentLocation, reverseGeocodeWithTimeout, speakStatus } from "../services/location";
import { enqueueIncident, syncOfflineQueue } from "../services/offlineQueue";
import { colors } from "../theme";
import type { IncidentCategory, QueuedIncident } from "../types/incidents";
import { DANGER_SUBTYPES, MEDICAL_SUBTYPES, SUPPLIES_SUBTYPES } from "../types/incidents";
import { EmergencyHoldButton } from "../ui/EmergencyHoldButton";
import { PriorityCard } from "../ui/PriorityCard";
import { QuickSosButton } from "../ui/QuickSosButton";
import { StatusBanner } from "../ui/StatusBanner";
import { PrimaryButton } from "../ui/PrimaryButton";
import { AppError } from "../utils/errors";
import { subtypeTranslationKeys } from "../utils/incidentLabels";

type Stage = "idle" | "capturing" | "area" | "saving" | "contacting" | "queued" | "accepted" | "sms_failed";
type NativeSafetyModule = {
  consumeQuickSosLaunch?: () => Promise<boolean>;
  addListener?: (eventName: string) => void;
  removeListeners?: (count: number) => void;
};
type SmsDeliveryEvent = { requestId?: string; status?: "delivery_pending" | "delivered" | "failed" | "radio_unavailable" | "unknown"; errorCode?: string };

const COOLDOWN_KEY = "@alertstream/submission-cooldown-until/v1";
const NORMAL_COOLDOWN_MS = 5_000;
const QUICK_SOS_COOLDOWN_MS = 30_000;
const nativeSafety = NativeModules.AlertStreamNative as NativeSafetyModule;

export function ReporterScreen() {
  const { profile } = useAuth();
  const { language, t } = useAppLanguage();
  const { countdownAlternativeEnabled } = useSafetyPreferences();
  const network = useNetworkStatus();
  const { refresh } = useVictimIncidents();
  const [category, setCategory] = useState<IncidentCategory | null>(null);
  const [subtypes, setSubtypes] = useState<string[]>([]);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [accuracyWarning, setAccuracyWarning] = useState(false);
  const [deliveryChannel, setDeliveryChannel] = useState<"device" | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const [widgetEntry, setWidgetEntry] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [deliveryConfirmed, setDeliveryConfirmed] = useState(false);
  const activeRequestId = useRef<string | null>(null);
  const preparedItem = useRef<QueuedIncident | null>(null);
  const submissionLock = useRef(false);
  const mounted = useRef(true);
  const quickSubmitRef = useRef<() => void>(() => undefined);
  const widgetPromptRef = useRef("");
  const lateAreaNames = useRef(new Map<string, string>());
  const directDispatches = useRef(new Map<string, QueuedIncident>());
  const latestDirectRequestId = useRef<string | null>(null);

  const submitting = ["capturing", "area", "saving", "contacting"].includes(stage);
  const cooldownSeconds = Math.max(0, Math.ceil((cooldownUntil - clock) / 1000));
  const options = useMemo(() => category === "medical" ? MEDICAL_SUBTYPES : category === "supplies" ? SUPPLIES_SUBTYPES : category === "danger" ? DANGER_SUBTYPES : [], [category]);
  const validSelection = category !== null && subtypes.length > 0;
  const acceptedLabel = deliveryConfirmed ? t("deliveryConfirmed") : t("deliveryPending");
  const stageLabel = stage === "capturing" ? t("capturingLocation") : stage === "area" ? t("findingArea") : stage === "saving" ? t("savingAlert") : stage === "contacting" ? t("contactingCoordinator") : stage === "sms_failed" ? t("retryAlert") : t("holdToSend");

  useEffect(() => () => { mounted.current = false; }, []);

  useEffect(() => {
    void AsyncStorage.getItem(COOLDOWN_KEY).then(raw => {
      const stored = Number(raw ?? 0);
      if (Number.isFinite(stored) && stored > Date.now()) setCooldownUntil(stored);
    });
    const timer = setInterval(() => setClock(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (cooldownUntil === 0 || cooldownSeconds > 0) return;
    setCooldownUntil(0);
    void AsyncStorage.removeItem(COOLDOWN_KEY);
    if (stage === "accepted" || stage === "queued") {
      setStage("idle");
      setDeliveryChannel(null);
    }
  }, [cooldownSeconds, cooldownUntil, stage]);

  useEffect(() => {
    if (network !== "online" || !profile) return;
    void syncOfflineQueue(async item => {
      if (!item.directSmsSentAt) throw new AppError("SMS_NO_SERVICE");
      await upsertAlertHistory({ ...item, status: "sending" });
      const result = await submitIncident(item, { profile, language });
      await upsertAlertHistory({ ...item, incidentId: result.incident.id, status: "accepted" });
    }).then(count => { if (count > 0) void refresh(); });
  }, [language, network, profile, refresh]);

  const startCooldown = async (durationMs: number) => {
    const until = Date.now() + durationMs;
    setCooldownUntil(until);
    setClock(Date.now());
    await AsyncStorage.setItem(COOLDOWN_KEY, String(until));
  };

  const completeRequest = async (nextStage: "accepted" | "queued", channel: "device" | null, cooldownMs: number) => {
    preparedItem.current = null;
    activeRequestId.current = null;
    setDeliveryChannel(channel);
    setStage(nextStage);
    await startCooldown(cooldownMs);
  };

  const submitEmergencyRequest = async (requestedCategory: IncidentCategory, requestedSubtypes: string[], cooldownMs = NORMAL_COOLDOWN_MS) => {
    if (submissionLock.current || cooldownSeconds > 0) {
      AccessibilityInfo.announceForAccessibility(t("submissionCooldown").replace("{seconds}", String(cooldownSeconds)));
      return;
    }
    submissionLock.current = true;
    let operation: "receiver" | "location" | "backend" | "sms" = "receiver";
    let item = preparedItem.current;
    const isSamePreparedRequest = item?.category === requestedCategory
      && item.subtypes.length === requestedSubtypes.length
      && item.subtypes.every((value, index) => value === requestedSubtypes[index]);
    if (item && !isSamePreparedRequest) {
      preparedItem.current = null;
      activeRequestId.current = null;
      item = null;
    }
    setError(null);
    setPermissionBlocked(false);
    setDeliveryConfirmed(false);
    setAccuracyWarning(false);

    try {
      if (!item) {
        const clientRequestId = activeRequestId.current ?? uuidv4();
        activeRequestId.current = clientRequestId;
        recordEmergencyTiming(clientRequestId, "emergency_button_activated");
        if (!(await hasEmergencyRecipient())) throw new AppError("RECIPIENT_MISSING");
        operation = "location";
        setStage("capturing");
        recordEmergencyTiming(clientRequestId, "gps_capture_started");
        Vibration.vibrate(40);
        if (profile?.voice_assistance_enabled) void speakStatus(t("findingYourLocationSpeech"), language);
        const location = await captureCurrentLocation();
        recordEmergencyTiming(clientRequestId, "gps_capture_completed");
        setAccuracyWarning((location.accuracy ?? 0) > 100);
        setStage("area");
        const areaFallback = t("areaUnavailable");
        recordEmergencyTiming(clientRequestId, "reverse_geocoding_started");
        const { areaName, lateAreaName } = await reverseGeocodeWithTimeout(location.latitude, location.longitude, areaFallback);
        recordEmergencyTiming(clientRequestId, "reverse_geocoding_completed");
        item = {
          clientRequestId,
          category: requestedCategory,
          subtypes: requestedSubtypes,
          latitude: location.latitude,
          longitude: location.longitude,
          areaName,
          locationAccuracyMeters: location.accuracy,
          locationCapturedAt: location.capturedAt,
          queuedAt: new Date().toISOString(),
          attempts: 0
        };
        preparedItem.current = item;
        void lateAreaName.then(async resolvedArea => {
          if (!resolvedArea) return;
          lateAreaNames.current.set(clientRequestId, resolvedArea);
          if (preparedItem.current?.clientRequestId === clientRequestId) preparedItem.current = { ...preparedItem.current, areaName: resolvedArea };
          await updateAlertHistoryArea(clientRequestId, resolvedArea).catch(() => undefined);
          if (network === "online") await updateIncidentAreaName(clientRequestId, resolvedArea).catch(() => undefined);
        });
      }

      operation = "backend";
      setStage("saving");
      const initialHistoryWrite = upsertAlertHistory({ ...item, status: "preparing" });
      const settings = await getSmsSettings();
      if (!hasConfiguredReceiver(settings)) throw new AppError("RECIPIENT_MISSING");
      if (!profile) throw new AppError("PROFILE_MISSING");
      operation = "sms";
      setStage("contacting");
      await initialHistoryWrite;
      await upsertAlertHistory({ ...item, status: "sending" });
      if (profile?.voice_assistance_enabled) void speakStatus(t("sendingSpeech"), language);
      latestDirectRequestId.current = item.clientRequestId;
      directDispatches.current.set(item.clientRequestId, { ...item });
      recordEmergencyTiming(item.clientRequestId, "device_sms_dispatch_started");
      const results = item.directSmsSentAt ? [] : await sendDirectEmergencySms(item, profile, language, settings);
      recordEmergencyTiming(item.clientRequestId, "device_sms_dispatch_accepted");
      const delivered = results.some(result => result.status === "delivered");
      setDeliveryConfirmed(delivered);
      item = { ...item, directSmsSentAt: item.directSmsSentAt ?? new Date().toISOString() };
      preparedItem.current = item;
      directDispatches.current.set(item.clientRequestId, item);
      await upsertAlertHistory({ ...item, status: delivered ? "delivered" : "accepted" });
      setDeliveryChannel("device");
      setStage("accepted");
      Vibration.vibrate([0, 50, 80, 50]);
      AccessibilityInfo.announceForAccessibility(delivered ? t("deliveryConfirmed") : t("deliveryPending"));
      if (profile.voice_assistance_enabled) void speakStatus(t("sentSpeech"), language);
      const dispatchedItem = item;
      void (async () => {
        if (network !== "online") {
          await enqueueIncident(dispatchedItem);
          return;
        }
        try {
          const result = await submitIncident(dispatchedItem, { profile, language });
          const lateAreaName = lateAreaNames.current.get(dispatchedItem.clientRequestId);
          if (lateAreaName) await updateIncidentAreaName(dispatchedItem.clientRequestId, lateAreaName);
          await upsertAlertHistory({ ...dispatchedItem, incidentId: result.incident.id, status: delivered ? "delivered" : "accepted" });
          await refresh();
        } catch {
          await enqueueIncident(dispatchedItem);
        }
      })().catch(() => undefined).finally(() => finishEmergencyTiming(dispatchedItem.clientRequestId));
      await completeRequest("accepted", "device", cooldownMs);
    } catch (sendError) {
      const noService = sendError instanceof AppError && ["SMS_NO_SERVICE", "SMS_NO_SIM", "SMS_CARRIER_REJECTED"].includes(sendError.code);
      if (item && noService) {
        await enqueueIncident(item);
        await upsertAlertHistory({ ...item, status: "saved_locally" });
        await startCooldown(cooldownMs);
      } else if (item) await upsertAlertHistory({ ...item, status: "failed" });
      if (sendError instanceof AppError && sendError.code === "LOCATION_PERMISSION_DENIED") setError(t("locationPermissionDenied"));
      else if (sendError instanceof AppError && sendError.code === "SMS_PERMISSION_BLOCKED") { setPermissionBlocked(true); setError(t("smsPermissionNotGranted")); }
      else if (sendError instanceof AppError && sendError.code === "SMS_PERMISSION_DENIED") setError(t("smsPermissionNotGranted"));
      else if (sendError instanceof AppError && sendError.code === "SMS_NO_SERVICE") setError(t("noMobileServiceSaved"));
      else if (sendError instanceof AppError && sendError.code === "SMS_CARRIER_REJECTED") setError(t("carrierRejectedSaved"));
      else if (sendError instanceof AppError && sendError.code === "SMS_NO_SIM") setError(t("noActiveSim"));
      else if (sendError instanceof AppError && sendError.code === "SMS_RESULT_UNKNOWN") setError(t("deliveryPending"));
      else if (operation === "sms") setError(t("unableToContactReceiver"));
      else if (operation === "location") setError(t("locationUnavailable"));
      else if (operation === "receiver") setError(t("recipientMissing"));
      else setError(t("backendFailed"));
      setStage(item ? "sms_failed" : "idle");
    } finally {
      submissionLock.current = false;
    }
  };

  const submitQuickSos = () => submitEmergencyRequest("danger", ["other_danger"], QUICK_SOS_COOLDOWN_MS);
  quickSubmitRef.current = () => { void submitQuickSos(); };
  widgetPromptRef.current = t("widgetQuickSosPrompt");

  useEffect(() => {
    if (Platform.OS !== "android" || !NativeModules.AlertStreamNative) return;
    const emitter = new NativeEventEmitter(NativeModules.AlertStreamNative);
    const volumeSubscription = emitter.addListener("volumeSosTriggered", () => quickSubmitRef.current());
    const widgetSubscription = emitter.addListener("quickSosWidgetOpened", () => {
      setWidgetEntry(true);
      AccessibilityInfo.announceForAccessibility(widgetPromptRef.current);
    });
    const smsSubscription = emitter.addListener("smsDeliveryStatus", (event: SmsDeliveryEvent) => {
      if (!event.requestId || !event.status) return;
      const dispatch = directDispatches.current.get(event.requestId);
      if (!dispatch) return;
      if (event.status !== "delivered") return;
      void upsertAlertHistory({ ...dispatch, directSmsSentAt: dispatch.directSmsSentAt ?? new Date().toISOString(), status: "delivered" });
      directDispatches.current.delete(event.requestId);
      if (latestDirectRequestId.current === event.requestId) {
        setDeliveryConfirmed(true);
        AccessibilityInfo.announceForAccessibility(t("deliveryConfirmed"));
      }
    });
    return () => {
      volumeSubscription.remove();
      widgetSubscription.remove();
      smsSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!nativeSafety.consumeQuickSosLaunch) return;
    void nativeSafety.consumeQuickSosLaunch().then(opened => {
      if (!opened || !mounted.current) return;
      setWidgetEntry(true);
      AccessibilityInfo.announceForAccessibility(widgetPromptRef.current);
    }).catch(() => undefined);
  }, []);

  const selectCategory = (next: IncidentCategory) => {
    if (submissionLock.current || cooldownSeconds > 0) return;
    Vibration.vibrate(25);
    setCategory(next);
    setSubtypes([]);
    setStage("idle");
    setDeliveryChannel(null);
    setError(null);
  };

  const toggleSubtype = (value: string) => {
    if (submissionLock.current || cooldownSeconds > 0) return;
    Vibration.vibrate(15);
    if (category === "supplies") setSubtypes(previous => previous.includes(value) ? previous.filter(item => item !== value) : [...previous, value]);
    else setSubtypes([value]);
    setStage("idle");
    setError(null);
  };

  const actionDisabled = !validSelection || submitting || cooldownSeconds > 0 || stage === "accepted" || stage === "queued";
  const quickDisabled = submitting || cooldownSeconds > 0 || stage === "accepted" || stage === "queued";
  const holdLabel = cooldownSeconds > 0 ? t("submissionCooldown").replace("{seconds}", String(cooldownSeconds)) : t("holdToSend");

  return (
    <View style={styles.screen}>
      <AppHeader network={network} />
      <StatusBanner network={network} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t("assistanceQuestion")}</Text>
        <View style={styles.rule} />
        <View style={styles.cards}>
          <PriorityCard title={t("medical")} subtitle={t("medicalDescription")} symbol="+" color={colors.medical} edgeColor={colors.medicalDark} selected={category === "medical"} selectedLabel={t("selected")} accessibilityHint={t("categorySelectionHint")} onPress={() => selectCategory("medical")} />
          <PriorityCard title={t("supplies")} subtitle={t("suppliesDescription")} symbol="[]" color={colors.logistics} edgeColor={colors.logisticsDark} selected={category === "supplies"} selectedLabel={t("selected")} accessibilityHint={t("categorySelectionHint")} onPress={() => selectCategory("supplies")} />
          <PriorityCard title={t("danger")} subtitle={t("dangerDescription")} symbol="!" color={colors.danger} edgeColor="#334155" selected={category === "danger"} selectedLabel={t("selected")} accessibilityHint={t("categorySelectionHint")} onPress={() => selectCategory("danger")} />
        </View>
        {category ? <View style={styles.subtypes}><Text style={styles.sectionTitle}>{t("selectRequirement")}</Text><View style={styles.chips}>{options.map(value => {
          const selected = subtypes.includes(value);
          const key = subtypeTranslationKeys[value];
          return <Pressable key={value} accessibilityRole={category === "supplies" ? "checkbox" : "radio"} accessibilityLabel={key ? t(key) : value} accessibilityHint={t("requirementSelectionHint")} accessibilityState={{ checked: selected }} onPress={() => toggleSubtype(value)} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{selected ? "[x] " : ""}{key ? t(key) : value}</Text></Pressable>;
        })}</View></View> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {permissionBlocked ? <PrimaryButton compact label={t("openSettings")} onPress={() => void openSmsPermissionSettings()} /> : null}
        {accuracyWarning ? <Text accessibilityRole="alert" style={styles.warning}>{t("poorAccuracy")}</Text> : null}
        {stage === "queued" ? <Text style={styles.queueMessage}>{t("offlineSaved")}</Text> : null}
        {stage === "accepted" ? <Text accessibilityRole="alert" style={styles.success}>{acceptedLabel}</Text> : null}
      </ScrollView>
      <View style={styles.action}>
        {widgetEntry ? <Text accessibilityRole="alert" style={styles.widgetPrompt}>{t("widgetQuickSosPrompt")}</Text> : null}
        <QuickSosButton disabled={quickDisabled} idleLabel={t("quickSosIdle")} firstTapLabel={t("tapTwoMore")} secondTapLabel={t("tapOnceMore")} sendingLabel={t("sendingSos")} onActivate={submitQuickSos} />
        <EmergencyHoldButton
          mode={countdownAlternativeEnabled ? "countdown" : "hold"}
          disabled={actionDisabled}
          busy={submitting}
          idleLabel={holdLabel}
          busyLabel={stageLabel}
          keepHoldingLabel={t("keepHolding")}
          releaseToCancelLabel={t("releaseToCancel")}
          cancelledLabel={t("alertCancelled")}
          countdownLabel={seconds => t("sendingInCountdown").replace("{seconds}", String(seconds))}
          cancelLabel={t("cancel")}
          onComplete={() => { if (category) void submitEmergencyRequest(category, subtypes); }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24 },
  title: { color: colors.onBackground, fontSize: 32, lineHeight: 39, fontWeight: "900", maxWidth: 360 },
  rule: { width: 64, height: 4, borderRadius: 4, backgroundColor: colors.primary, marginTop: 12 },
  cards: { marginTop: 18, gap: 14 },
  subtypes: { marginTop: 20 },
  sectionTitle: { color: colors.onBackground, fontSize: 16, lineHeight: 22, fontWeight: "900", marginBottom: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 48, maxWidth: "100%", justifyContent: "center", borderWidth: 2, borderColor: colors.outline, borderRadius: 8, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8 },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceHigh },
  chipText: { color: colors.onBackground, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  chipTextSelected: { color: colors.primary, fontWeight: "900" },
  error: { color: colors.error, fontSize: 14, lineHeight: 20, fontWeight: "800", marginTop: 14 },
  warning: { color: colors.logisticsDark, backgroundColor: "#fff7ed", borderWidth: 1, borderColor: colors.logistics, borderRadius: 8, padding: 12, fontWeight: "700", marginTop: 14 },
  success: { color: "#065f46", backgroundColor: "#d1fae5", borderWidth: 1, borderColor: colors.success, borderRadius: 8, padding: 14, fontSize: 15, lineHeight: 22, fontWeight: "800", marginTop: 14 },
  queueMessage: { color: colors.onBackground, backgroundColor: colors.surfaceHigh, borderRadius: 8, padding: 14, fontSize: 14, lineHeight: 21, fontWeight: "700", marginTop: 14 },
  action: { gap: 10, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.outline },
  widgetPrompt: { color: colors.error, fontSize: 13, lineHeight: 18, fontWeight: "800", textAlign: "center" }
});
