import React, { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "../components/AppHeader";
import { emergencyContacts, resourceLocationLabel, type EmergencyContact } from "../config/emergencyResources";
import { useAppLanguage } from "../context/LanguageContext";
import type { TranslationKey } from "../i18n";
import { colors } from "../theme";

type Guide = { id: string; titleKey: TranslationKey; stepKeys: TranslationKey[]; accent: string };

const guides: Guide[] = [
  { id: "flood", titleKey: "floodSafety", stepKeys: ["floodStep1", "floodStep2", "floodStep3", "floodStep4"], accent: "#0369a1" },
  { id: "fire", titleKey: "fireSafety", stepKeys: ["fireStep1", "fireStep2", "fireStep3", "fireStep4"], accent: colors.medical },
  { id: "building", titleKey: "buildingDamageSafety", stepKeys: ["buildingStep1", "buildingStep2", "buildingStep3", "buildingStep4"], accent: colors.danger },
  { id: "medical", titleKey: "medicalEmergencyGuidance", stepKeys: ["medicalStep1", "medicalStep2", "medicalStep3", "medicalStep4"], accent: "#047857" },
  { id: "evacuation", titleKey: "evacuationChecklist", stepKeys: ["evacuationStep1", "evacuationStep2", "evacuationStep3", "evacuationStep4"], accent: colors.logisticsDark }
];

const contactColors: Record<EmergencyContact["tone"], string> = {
  primary: colors.primary,
  fire: colors.medical,
  medical: "#047857",
  police: "#1d4ed8",
  control: colors.danger,
  coordinator: colors.logisticsDark
};

export function ResourcesScreen() {
  const { t } = useAppLanguage();
  const [openGuide, setOpenGuide] = useState<string>("flood");

  return (
    <View style={styles.root}>
      <AppHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t("emergencyHelpCentre")}</Text><View style={styles.rule} />
        <Text style={styles.offlineLabel}>{t("availableOffline")}</Text>

        <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{t("emergencyContacts")}</Text>{resourceLocationLabel ? <Text style={styles.location}>{resourceLocationLabel}</Text> : null}</View>
        <Text style={styles.sectionIntro}>{t("contactIntro")}</Text>
        {emergencyContacts.length === 0 ? <Text style={styles.configurationWarning}>{t("contactConfigurationMissing")}</Text> : null}
        <View style={styles.contactList}>
          {emergencyContacts.map(contact => <Pressable key={contact.id} accessibilityRole="button" accessibilityLabel={`${t(contact.labelKey)}. ${contact.phoneNumber}`} accessibilityHint={t("callContactHint")} onPress={() => void Linking.openURL(`tel:${contact.phoneNumber}`)} style={({ pressed }) => [styles.contactButton, { backgroundColor: contactColors[contact.tone] }, pressed && styles.pressed]}><View style={styles.phoneIcon}><Text style={styles.phoneIconText}>CALL</Text></View><View style={styles.contactCopy}><Text style={styles.contactLabel}>{t(contact.labelKey)}</Text><Text style={styles.contactNumber}>{contact.phoneNumber}</Text></View></Pressable>)}
        </View>

        <Text style={styles.sectionTitle}>{t("whatShouldIDoNow")}</Text>
        <Text style={styles.sectionIntro}>{t("guidanceIntro")}</Text>
        <View style={styles.guides}>
          {guides.map(guide => {
            const open = openGuide === guide.id;
            return <View key={guide.id} style={[styles.guide, { borderLeftColor: guide.accent }]}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpenGuide(open ? "" : guide.id)} style={styles.guideHeader}><Text style={styles.guideTitle}>{t(guide.titleKey)}</Text><Text style={styles.expand}>{open ? "-" : "+"}</Text></Pressable>{open ? <View style={styles.steps}>{guide.stepKeys.map((key, index) => <View key={key} style={styles.step}><Text style={[styles.stepNumber, { backgroundColor: guide.accent }]}>{index + 1}</Text><Text style={styles.stepText}>{t(key)}</Text></View>)}</View> : null}</View>;
          })}
        </View>

        <View style={styles.quickTips}><Text style={styles.quickTipsTitle}>{t("keepPhoneWorking")}</Text><Text style={styles.tip}>• {t("batteryTip")}</Text><Text style={styles.tip}>• {t("communicationTip")}</Text><Text style={styles.tip}>• {t("locationSharingTip")}</Text></View>
        <View style={styles.systemSos}><Text style={styles.systemSosTitle}>{t("phoneEmergencySosTitle")}</Text><Text style={styles.systemSosText}>{t("phoneEmergencySosNote")}</Text></View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 32 },
  title: { color: colors.onBackground, fontSize: 30, lineHeight: 38, fontWeight: "900" },
  rule: { width: 64, height: 4, backgroundColor: colors.primary, borderRadius: 2, marginTop: 10 },
  offlineLabel: { alignSelf: "flex-start", color: "#065f46", backgroundColor: "#d1fae5", borderRadius: 6, paddingHorizontal: 9, paddingVertical: 5, fontSize: 12, fontWeight: "900", marginTop: 14 },
  sectionHeader: { marginTop: 24, flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  sectionTitle: { color: colors.onBackground, fontSize: 21, lineHeight: 28, fontWeight: "900", marginTop: 24 },
  location: { flexShrink: 1, color: colors.onVariant, fontSize: 13, lineHeight: 18, fontWeight: "700", textAlign: "right" },
  sectionIntro: { color: colors.onVariant, fontSize: 14, lineHeight: 21, fontWeight: "600", marginTop: 6 },
  configurationWarning: { color: colors.error, borderWidth: 2, borderColor: colors.error, borderRadius: 8, padding: 14, marginTop: 12, fontWeight: "800" },
  contactList: { gap: 10, marginTop: 14 },
  contactButton: { minHeight: 76, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, flexDirection: "row", alignItems: "center" },
  pressed: { opacity: 0.84 },
  phoneIcon: { width: 48, height: 48, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", marginRight: 14 },
  phoneIconText: { color: colors.surface, fontSize: 10, fontWeight: "900" },
  contactCopy: { flex: 1 },
  contactLabel: { color: colors.surface, fontSize: 16, lineHeight: 21, fontWeight: "900" },
  contactNumber: { color: colors.surface, fontSize: 19, lineHeight: 24, fontWeight: "800", marginTop: 3 },
  guides: { gap: 10, marginTop: 14 },
  guide: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.outline, borderLeftWidth: 7, borderRadius: 8, overflow: "hidden" },
  guideHeader: { minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12 },
  guideTitle: { flex: 1, color: colors.onBackground, fontSize: 17, lineHeight: 23, fontWeight: "900" },
  expand: { color: colors.primary, fontSize: 24, fontWeight: "900", marginLeft: 12 },
  steps: { borderTopWidth: 1, borderTopColor: colors.outline, padding: 15, gap: 12 },
  step: { flexDirection: "row", alignItems: "flex-start" },
  stepNumber: { width: 28, height: 28, borderRadius: 6, color: colors.surface, textAlign: "center", lineHeight: 28, fontSize: 13, fontWeight: "900", marginRight: 11 },
  stepText: { flex: 1, color: colors.onBackground, fontSize: 15, lineHeight: 22, fontWeight: "600" },
  quickTips: { marginTop: 20, backgroundColor: colors.surfaceHigh, borderRadius: 8, padding: 16 },
  quickTipsTitle: { color: colors.onBackground, fontSize: 17, fontWeight: "900", marginBottom: 8 },
  tip: { color: colors.onVariant, fontSize: 14, lineHeight: 22, fontWeight: "600" },
  systemSos: { marginTop: 14, borderWidth: 2, borderColor: colors.primary, borderRadius: 8, backgroundColor: colors.surface, padding: 16 },
  systemSosTitle: { color: colors.primary, fontSize: 17, lineHeight: 23, fontWeight: "900" },
  systemSosText: { color: colors.onVariant, fontSize: 14, lineHeight: 21, fontWeight: "600", marginTop: 6 }
});
