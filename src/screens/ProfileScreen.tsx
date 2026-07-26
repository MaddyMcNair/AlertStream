import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { AppHeader } from "../components/AppHeader";
import { LanguageSelector } from "../components/LanguageSelector";
import { useAuth } from "../context/AuthContext";
import { useAppLanguage } from "../context/LanguageContext";
import { useSafetyPreferences } from "../context/SafetyPreferencesContext";
import { clearAlertHistory } from "../services/alertHistory";
import { getAvailableSmsSubscriptions, openSmsPermissionSettings, sendTestSms } from "../services/directSms";
import {
  getSmsSettings,
  getTestSmsCooldownRemaining,
  maskPhone,
  saveSmsSettings,
  startTestSmsCooldown,
  type SmsMessageLanguage,
  type SmsSettings
} from "../services/smsSettings";
import { colors } from "../theme";
import type { SmsSubscription } from "../types/sms";
import { AppError } from "../utils/errors";
import { e164Schema, normalizeCallbackPhone } from "../utils/validation";
import { PrimaryButton } from "../ui/PrimaryButton";

export function ProfileScreen() {
  const { profile, updateSafeProfile } = useAuth();
  const { language, t } = useAppLanguage();
  const { countdownAlternativeEnabled, volumeSosEnabled, setCountdownAlternativeEnabled, setVolumeSosEnabled } = useSafetyPreferences();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [phone, setPhone] = useState(profile?.phone_number ?? "");
  const [voice, setVoice] = useState(profile?.voice_assistance_enabled ?? false);
  const [smsSettings, setSmsSettings] = useState<SmsSettings | null>(null);
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [backupPhone, setBackupPhone] = useState("");
  const [smsLanguage, setSmsLanguage] = useState<SmsMessageLanguage>("english");
  const [subscriptionId, setSubscriptionId] = useState<number | null>(null);
  const [subscriptions, setSubscriptions] = useState<SmsSubscription[]>([]);
  const [showSims, setShowSims] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [testCooldownSeconds, setTestCooldownSeconds] = useState(0);

  useEffect(() => {
    void getSmsSettings().then(settings => {
      setSmsSettings(settings);
      setReceiverName(settings.receiverName);
      setReceiverPhone(settings.receiverPhone);
      setBackupPhone(settings.backupReceiverPhone);
      setSmsLanguage(settings.smsLanguage);
      setSubscriptionId(settings.subscriptionId);
    });
    void getTestSmsCooldownRemaining().then(remaining => setTestCooldownSeconds(Math.ceil(remaining / 1000)));
  }, []);

  useEffect(() => {
    if (testCooldownSeconds <= 0) return;
    const timer = setInterval(() => setTestCooldownSeconds(value => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [testCooldownSeconds > 0]);

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name ?? "");
    setPhone(profile.phone_number ?? "");
    setVoice(profile.voice_assistance_enabled);
  }, [profile?.display_name, profile?.phone_number, profile?.voice_assistance_enabled]);

  if (!profile || !smsSettings) return null;

  const pendingSmsSettings = (carrierNoticeSeen = smsSettings.carrierNoticeSeen): SmsSettings => ({
    receiverName: receiverName.trim(),
    receiverPhone: normalizeCallbackPhone(receiverPhone),
    backupReceiverPhone: normalizeCallbackPhone(backupPhone),
    subscriptionId,
    smsLanguage,
    carrierNoticeSeen
  });

  const validateReceiverSettings = (settings: SmsSettings): boolean => {
    if (!e164Schema.safeParse(settings.receiverPhone).success || (settings.backupReceiverPhone && !e164Schema.safeParse(settings.backupReceiverPhone).success)) {
      setMessage(t("invalidReceiver"));
      return false;
    }
    if (settings.backupReceiverPhone && settings.backupReceiverPhone === settings.receiverPhone) {
      setMessage(t("duplicateReceiver"));
      return false;
    }
    return true;
  };

  const persistSmsSettings = async (settings = pendingSmsSettings()) => {
    if (!validateReceiverSettings(settings)) throw new Error("INVALID_RECEIVER");
    const saved = await saveSmsSettings(settings);
    setSmsSettings(saved);
    setReceiverPhone(saved.receiverPhone);
    setBackupPhone(saved.backupReceiverPhone);
    return saved;
  };

  const save = async () => {
    const normalizedPhone = normalizeCallbackPhone(phone);
    if (normalizedPhone && !e164Schema.safeParse(normalizedPhone).success) {
      setMessage(t("phoneFormatHelp"));
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await persistSmsSettings();
      try {
        const saved = await updateSafeProfile({ display_name: name.trim() || null, phone_number: normalizedPhone || null, preferred_language: language, voice_assistance_enabled: voice });
        setName(saved.display_name ?? "");
        setPhone(saved.phone_number ?? "");
      } catch {
        setPhone(normalizedPhone);
      }
      setMessage(t("settingsSaved"));
    } catch {
      if (!message) setMessage(t("invalidReceiver"));
    } finally {
      setSaving(false);
    }
  };

  const chooseSim = async () => {
    setMessage(null);
    const available = await getAvailableSmsSubscriptions();
    setSubscriptions(available);
    setShowSims(true);
    if (available.length === 0) setMessage(t("simPermissionHelp"));
  };

  const testReceiver = async () => {
    if (testCooldownSeconds > 0 || testing) return;
    setTesting(true);
    setMessage(null);
    setPermissionBlocked(false);
    try {
      const settings = await persistSmsSettings();
      const results = await sendTestSms(settings, language);
      const delivered = results.some(result => result.status === "delivered");
      setMessage(delivered ? t("deliveryConfirmed") : t("smsSentNetwork"));
      await startTestSmsCooldown();
      setTestCooldownSeconds(30);
    } catch (error) {
      if (error instanceof AppError && error.code === "SMS_PERMISSION_BLOCKED") {
        setPermissionBlocked(true);
        setMessage(t("smsPermissionNotGranted"));
      } else if (error instanceof AppError && error.code === "SMS_NO_SERVICE") setMessage(t("noMobileServiceSaved"));
      else if (error instanceof AppError && error.code === "SMS_CARRIER_REJECTED") setMessage(t("carrierRejectedSaved"));
      else if (error instanceof AppError && error.code === "SMS_NO_SIM") setMessage(t("noActiveSim"));
      else if (!message) setMessage(t("unableToContactReceiver"));
    } finally {
      setTesting(false);
    }
  };

  const dismissCarrierNotice = async () => {
    const saved = await saveSmsSettings(pendingSmsSettings(true));
    setSmsSettings(saved);
  };

  const clearHistory = async () => {
    await clearAlertHistory();
    setMessage(t("historyCleared"));
  };

  const selectedSubscription = subscriptions.find(item => item.subscriptionId === subscriptionId);

  return (
    <View style={styles.root}><AppHeader /><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{t("settings")}</Text><View style={styles.rule} />
      {!smsSettings.carrierNoticeSeen ? <View style={styles.notice}><Text style={styles.noticeText}>{t("carrierSmsNotice")}</Text><Pressable accessibilityRole="button" onPress={() => void dismissCarrierNotice()} style={styles.noticeButton}><Text style={styles.noticeButtonText}>{t("dismiss")}</Text></Pressable></View> : null}

      <Text style={styles.intro}>{t("settingsIntro")}</Text>
      <Text style={styles.label}>{t("displayName")}</Text>
      <TextInput accessibilityLabel={t("displayName")} value={name} onChangeText={setName} placeholder={t("nameOptional")} placeholderTextColor={colors.onVariant} style={styles.input} />
      <Text style={styles.label}>{t("callbackPhone")}</Text>
      <TextInput accessibilityLabel={t("callbackPhone")} value={phone} onChangeText={setPhone} onBlur={() => setPhone(normalizeCallbackPhone(phone))} placeholder="+91XXXXXXXXXX" placeholderTextColor={colors.onVariant} keyboardType="phone-pad" autoComplete="tel" style={styles.input} />
      <Text style={styles.help}>{t("callbackPhoneHelp")}</Text>

      <View style={styles.sectionRule} />
      <Text style={styles.sectionTitle}>{t("emergencyReceiver")}</Text>
      <Text style={styles.label}>{t("receiverName")}</Text>
      <TextInput accessibilityLabel={t("receiverName")} value={receiverName} onChangeText={setReceiverName} placeholder="AlertStream coordinator" placeholderTextColor={colors.onVariant} style={styles.input} />
      <Text style={styles.label}>{t("receiverPhone")}</Text>
      <TextInput accessibilityLabel={t("receiverPhone")} value={receiverPhone} onChangeText={setReceiverPhone} onBlur={() => setReceiverPhone(normalizeCallbackPhone(receiverPhone))} placeholder="+91XXXXXXXXXX" placeholderTextColor={colors.onVariant} keyboardType="phone-pad" style={styles.input} />
      <Text style={styles.masked}>{maskPhone(receiverPhone)}</Text>
      <Text style={styles.label}>{t("backupReceiver")}</Text>
      <TextInput accessibilityLabel={t("backupReceiver")} value={backupPhone} onChangeText={setBackupPhone} onBlur={() => setBackupPhone(normalizeCallbackPhone(backupPhone))} placeholder={t("optional")} placeholderTextColor={colors.onVariant} keyboardType="phone-pad" style={styles.input} />

      <Text style={styles.label}>{t("emergencySmsSim")}</Text>
      <Pressable accessibilityRole="button" onPress={() => void chooseSim()} style={styles.selectorButton}><Text style={styles.selectorText}>{subscriptionId === null ? t("usePhoneDefault") : selectedSubscription?.displayName ?? `SIM ${subscriptionId}`}</Text><Text style={styles.selectorAction}>{t("change")}</Text></Pressable>
      {showSims ? <View style={styles.options}>
        <Pressable accessibilityRole="radio" accessibilityState={{ checked: subscriptionId === null }} onPress={() => { setSubscriptionId(null); setShowSims(false); }} style={[styles.option, subscriptionId === null && styles.optionSelected]}><Text style={styles.optionText}>{t("usePhoneDefault")}</Text></Pressable>
        {subscriptions.map(item => <Pressable key={item.subscriptionId} accessibilityRole="radio" accessibilityState={{ checked: subscriptionId === item.subscriptionId }} onPress={() => { setSubscriptionId(item.subscriptionId); setShowSims(false); }} style={[styles.option, subscriptionId === item.subscriptionId && styles.optionSelected]}><Text style={styles.optionText}>{item.displayName}{item.carrierName ? ` - ${item.carrierName}` : ""}{item.isDefault ? ` (${t("phoneDefault")})` : ""}</Text></Pressable>)}
      </View> : null}

      <Text style={styles.label}>{t("smsMessageLanguage")}</Text>
      <View style={styles.options}>{(["english", "malayalam", "app"] as SmsMessageLanguage[]).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: smsLanguage === value }} onPress={() => setSmsLanguage(value)} style={[styles.option, smsLanguage === value && styles.optionSelected]}><Text style={styles.optionText}>{value === "english" ? t("englishCompact") : value === "malayalam" ? t("malayalam") : t("followAppLanguage")}</Text></Pressable>)}</View>

      <PrimaryButton compact label={testCooldownSeconds > 0 ? t("testSmsCooldown").replace("{seconds}", String(testCooldownSeconds)) : t("sendTestSms")} onPress={() => void testReceiver()} disabled={testing || testCooldownSeconds > 0} loading={testing} />
      {permissionBlocked ? <PrimaryButton compact label={t("openSettings")} onPress={() => void openSmsPermissionSettings()} /> : null}

      <View style={styles.sectionRule} />
      <Text style={styles.label}>{t("language")}</Text><LanguageSelector />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: voice }} onPress={() => setVoice(value => !value)} style={styles.toggle}><Text style={styles.toggleLabel}>{t("voiceAssistance")}</Text><Text style={styles.toggleValue}>{voice ? t("on") : t("off")}</Text></Pressable>
      <Text style={styles.label}>{t("safetyControls")}</Text>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: countdownAlternativeEnabled }} onPress={() => void setCountdownAlternativeEnabled(!countdownAlternativeEnabled)} style={styles.toggle}><View style={styles.toggleCopy}><Text style={styles.toggleLabel}>{t("countdownAlternativeSetting")}</Text><Text style={styles.toggleDescription}>{t("countdownAlternativeDescription")}</Text></View><Text style={styles.toggleValue}>{countdownAlternativeEnabled ? t("on") : t("off")}</Text></Pressable>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: volumeSosEnabled }} onPress={() => void setVolumeSosEnabled(!volumeSosEnabled)} style={styles.toggle}><View style={styles.toggleCopy}><Text style={styles.toggleLabel}>{t("volumeSosSetting")}</Text><Text style={styles.toggleDescription}>{t("volumeSosDescription")}</Text></View><Text style={styles.toggleValue}>{volumeSosEnabled ? t("on") : t("off")}</Text></Pressable>
      <PrimaryButton compact label={t("saveSettings")} onPress={() => void save()} disabled={saving} loading={saving} />
      {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => void clearHistory()} style={styles.clearButton}><Text style={styles.clearText}>{t("clearLocalHistory")}</Text></Pressable>
    </ScrollView></View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12, paddingBottom: 32 },
  title: { color: colors.onBackground, fontSize: 30, lineHeight: 38, fontWeight: "900" },
  rule: { width: 64, height: 4, backgroundColor: colors.primary, borderRadius: 2, marginBottom: 4 },
  sectionRule: { height: 1, backgroundColor: colors.outline, marginVertical: 8 },
  sectionTitle: { color: colors.onBackground, fontSize: 21, lineHeight: 28, fontWeight: "900" },
  intro: { color: colors.onVariant, fontSize: 14, lineHeight: 21, fontWeight: "600", marginBottom: 4 },
  label: { color: colors.onBackground, fontSize: 15, lineHeight: 21, fontWeight: "900", marginTop: 5 },
  input: { minHeight: 54, color: colors.onBackground, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.outline, borderRadius: 8, paddingHorizontal: 14, fontSize: 16, fontWeight: "600" },
  help: { color: colors.onVariant, fontSize: 12, lineHeight: 18, marginTop: -5 },
  masked: { color: colors.onVariant, fontSize: 12, fontWeight: "800", marginTop: -7 },
  notice: { backgroundColor: "#fff7ed", borderWidth: 1, borderColor: colors.logistics, borderRadius: 8, padding: 14, gap: 10 },
  noticeText: { color: colors.onBackground, fontSize: 14, lineHeight: 21, fontWeight: "700" },
  noticeButton: { alignSelf: "flex-end", minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  noticeButtonText: { color: colors.primary, fontWeight: "900" },
  selectorButton: { minHeight: 54, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.outline, borderRadius: 8, paddingHorizontal: 14 },
  selectorText: { flex: 1, color: colors.onBackground, fontSize: 15, fontWeight: "800" },
  selectorAction: { color: colors.primary, fontWeight: "900" },
  options: { gap: 8 },
  option: { minHeight: 48, justifyContent: "center", backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.outline, borderRadius: 8, paddingHorizontal: 14 },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.surfaceHigh },
  optionText: { color: colors.onBackground, fontSize: 14, lineHeight: 20, fontWeight: "800" },
  toggle: { minHeight: 58, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.outline, borderRadius: 8, paddingHorizontal: 16, marginTop: 4 },
  toggleLabel: { color: colors.onBackground, fontSize: 16, fontWeight: "800" },
  toggleCopy: { flex: 1, paddingRight: 12 },
  toggleDescription: { color: colors.onVariant, fontSize: 12, lineHeight: 17, fontWeight: "600", marginTop: 3 },
  toggleValue: { color: colors.primary, fontWeight: "900" },
  message: { color: colors.primary, fontSize: 14, lineHeight: 20, fontWeight: "800" },
  clearButton: { minHeight: 52, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.error, borderRadius: 8, marginTop: 6 },
  clearText: { color: colors.error, fontWeight: "900" }
});
