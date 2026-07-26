import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AppHeader } from "../components/AppHeader";
import { useAppLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { useVictimIncidents } from "../hooks/useVictimIncidents";
import { readAlertHistory, upsertAlertHistory, type LocalAlert } from "../services/alertHistory";
import { sendDirectEmergencySms } from "../services/directSms";
import { submitIncident } from "../services/incidents";
import { markQueuedIncidentSmsSent, readQueue, syncOfflineQueue } from "../services/offlineQueue";
import { colors } from "../theme";
import type { Incident } from "../types/incidents";
import { formatTime, humanRequestId } from "../utils/formatters";
import { categoryTranslationKeys, subtypeTranslationKeys } from "../utils/incidentLabels";
import { PrimaryButton } from "../ui/PrimaryButton";
import { MiniLocationMap, MiniLocationMapPlaceholder } from "../ui/MiniLocationMap";
import { captureCurrentLocation, reverseGeocode } from "../services/location";

type AlertRow = {
  id: string;
  clientRequestId: string;
  category: Incident["request_category"];
  subtypes: string[];
  area: string;
  latitude: number;
  longitude: number;
  createdAt: string;
  status: "preparing" | "saved_locally" | "sending" | "accepted" | "delayed" | "delivered" | "failed" | "undelivered" | "expired";
};

function fromRemote(incident: Incident, now: number): AlertRow {
  const smsStatus = incident.sms_status;
  const acceptedAt = Date.parse(incident.sms_accepted_at ?? incident.created_at);
  const acceptedIsDelayed = smsStatus === "accepted" && Number.isFinite(acceptedAt) && now - acceptedAt >= 30_000;
  const status = smsStatus === "delivered" ? "delivered" : smsStatus === "undelivered" ? "undelivered" : acceptedIsDelayed ? "delayed" : smsStatus === "accepted" ? "accepted" : smsStatus === "failed" ? "failed" : smsStatus === "sending" ? "sending" : "preparing";
  return { id: incident.id, clientRequestId: incident.client_request_id, category: incident.request_category, subtypes: incident.request_subtypes, area: incident.area_name, latitude: incident.latitude, longitude: incident.longitude, createdAt: incident.created_at, status };
}

function fromLocal(alert: LocalAlert): AlertRow {
  return { id: alert.incidentId ?? alert.clientRequestId, clientRequestId: alert.clientRequestId, category: alert.category, subtypes: alert.subtypes, area: alert.areaName, latitude: alert.latitude, longitude: alert.longitude, createdAt: alert.queuedAt, status: alert.status };
}

export function RecentAlertsScreen() {
  const { profile } = useAuth();
  const { language, t } = useAppLanguage();
  const network = useNetworkStatus();
  const { incidents, loading, refresh } = useVictimIncidents();
  const [history, setHistory] = useState<LocalAlert[]>([]);
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [previewLocation, setPreviewLocation] = useState<{ latitude: number; longitude: number; area: string } | null>(null);
  const [previewAttempted, setPreviewAttempted] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  const refreshLocal = useCallback(async () => {
    const [saved, queued] = await Promise.all([readAlertHistory(), readQueue()]);
    setHistory(saved);
    setQueuedCount(queued.filter(item => !item.directSmsSentAt).length);
  }, []);

  useEffect(() => { void refreshLocal(); }, [refreshLocal]);

  const rows = useMemo(() => {
    const merged = new Map<string, AlertRow>();
    history.forEach(item => merged.set(item.clientRequestId, fromLocal(item)));
    incidents.forEach(item => {
      const remote = fromRemote(item, now);
      const local = merged.get(item.client_request_id);
      if (remote.status === "preparing" && local && ["accepted", "delivered"].includes(local.status)) remote.status = local.status;
      merged.set(item.client_request_id, remote);
    });
    return [...merged.values()].sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
  }, [history, incidents, now]);

  useEffect(() => {
    if (rows.length > 0 || previewLocation || previewAttempted) return;
    setPreviewAttempted(true);
    void captureCurrentLocation().then(async location => {
      const area = await reverseGeocode(location.latitude, location.longitude, t("currentPhoneLocation"));
      setPreviewLocation({ latitude: location.latitude, longitude: location.longitude, area });
    }).catch(() => undefined);
  }, [previewAttempted, previewLocation, rows.length, t]);

  const retryQueued = async () => {
    if (syncing || !profile) return;
    setSyncing(true);
    try {
      const queued = await readQueue();
      for (const item of queued.filter(entry => !entry.directSmsSentAt)) {
        try {
          await upsertAlertHistory({ ...item, status: "sending" });
          await sendDirectEmergencySms(item, profile, language);
          const sentAt = new Date().toISOString();
          const sentItem = await markQueuedIncidentSmsSent(item.clientRequestId, sentAt);
          await upsertAlertHistory({ ...(sentItem ?? { ...item, directSmsSentAt: sentAt }), status: "accepted" });
        } catch {
          await upsertAlertHistory({ ...item, status: "saved_locally" });
        }
      }
      if (network !== "online") {
        await refreshLocal();
        return;
      }
      await syncOfflineQueue(async item => {
        if (!item.directSmsSentAt) throw new Error("SMS_NOT_SENT");
        await upsertAlertHistory({ ...item, status: "sending" });
        const result = await submitIncident(item, { profile, language });
        await upsertAlertHistory({ ...item, incidentId: result.incident.id, status: "accepted" });
      });
      await Promise.all([refresh(), refreshLocal()]);
    } finally {
      setSyncing(false);
    }
  };

  const statusLabel = (status: AlertRow["status"]) => status === "saved_locally" ? t("savedLocally") : status === "accepted" ? t("smsAccepted") : status === "delayed" ? t("smsDelayed") : status === "delivered" ? t("smsDelivered") : status === "undelivered" ? t("smsUndelivered") : status === "failed" ? t("smsFailed") : status === "sending" ? t("sending") : status === "expired" ? t("expired") : t("preparing");

  return (
    <View style={styles.root}>
      <AppHeader network={network} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>{t("recentAlerts")}</Text><View style={styles.rule} />
        <View style={styles.latestMap}><View style={styles.latestMapHeader}><Text style={styles.latestMapTitle}>{rows[0] ? t("latestAlertLocation") : t("currentLocationMap")}</Text>{rows[0] ? <Text style={styles.latestMapId}>{humanRequestId(rows[0].clientRequestId)}</Text> : null}</View>{rows[0] ? <MiniLocationMap latitude={rows[0].latitude} longitude={rows[0].longitude} area={rows[0].area} openLabel={t("openLocation")} /> : previewLocation ? <MiniLocationMap latitude={previewLocation.latitude} longitude={previewLocation.longitude} area={previewLocation.area} openLabel={t("openLocation")} /> : <MiniLocationMapPlaceholder label={t("mapWaitingForLocation")} />}</View>
        {queuedCount > 0 ? <View style={styles.offlinePanel}><Text style={styles.offlineTitle}>{t("savedLocallyCount").replace("{count}", String(queuedCount))}</Text><Text style={styles.offlineBody}>{t("offlineNotContacted")}</Text><PrimaryButton compact label={t("retryAlert")} onPress={() => void retryQueued()} disabled={syncing} loading={syncing} /></View> : null}
        {loading && rows.length === 0 ? <Text style={styles.empty}>{t("loading")}</Text> : null}
        {!loading && rows.length === 0 ? <Text style={styles.empty}>{t("noRecentAlerts")}</Text> : null}
        {rows.map(row => {
          const needs = row.subtypes.map(value => subtypeTranslationKeys[value] ? t(subtypeTranslationKeys[value]) : value).join(", ");
          const mapUrl = `https://maps.google.com/?q=${row.latitude.toFixed(6)},${row.longitude.toFixed(6)}`;
          return <View key={row.id} style={styles.card}>
            <View style={styles.cardHeader}><View style={styles.cardCopy}><Text style={styles.requestId}>{humanRequestId(row.clientRequestId)}</Text><Text style={styles.category}>{t(categoryTranslationKeys[row.category])}</Text></View><Text style={[styles.badge, ["failed", "undelivered"].includes(row.status) && styles.failedBadge, row.status === "delayed" && styles.delayedBadge, row.status === "delivered" && styles.deliveredBadge]}>{statusLabel(row.status)}</Text></View>
            <Text style={styles.needs}>{needs}</Text>
            <Text style={styles.meta}>{row.area}</Text>
            <Text selectable style={styles.coordinates}>{row.latitude.toFixed(6)}, {row.longitude.toFixed(6)}</Text>
            <Text style={styles.meta}>{formatTime(row.createdAt, language)}</Text>
            <Pressable accessibilityRole="link" accessibilityLabel={t("openLocation")} onPress={() => void Linking.openURL(mapUrl)} style={styles.mapButton}><Text style={styles.mapButtonText}>{t("openLocation")}</Text></Pressable>
          </View>;
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14, paddingBottom: 28 },
  title: { color: colors.onBackground, fontSize: 30, lineHeight: 38, fontWeight: "900" },
  rule: { width: 64, height: 4, backgroundColor: colors.primary, borderRadius: 2, marginBottom: 4 },
  empty: { color: colors.onVariant, fontSize: 16, lineHeight: 24, textAlign: "center", paddingVertical: 40 },
  latestMap: { gap: 9, marginBottom: 2 },
  latestMapHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  latestMapTitle: { color: colors.onBackground, fontSize: 18, lineHeight: 24, fontWeight: "900" },
  latestMapId: { color: colors.primary, fontSize: 12, lineHeight: 18, fontWeight: "900" },
  offlinePanel: { borderWidth: 2, borderColor: colors.logistics, backgroundColor: "#fff7ed", borderRadius: 8, padding: 16, gap: 10 },
  offlineTitle: { color: colors.onBackground, fontSize: 18, fontWeight: "900" },
  offlineBody: { color: colors.onVariant, fontSize: 14, lineHeight: 21, fontWeight: "600" },
  card: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.outline, borderRadius: 8, padding: 16, gap: 8 },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  cardCopy: { flex: 1 },
  requestId: { color: colors.onBackground, fontSize: 20, fontWeight: "900" },
  category: { color: colors.primary, fontSize: 13, lineHeight: 18, fontWeight: "900", marginTop: 3 },
  badge: { maxWidth: 130, color: colors.primary, backgroundColor: colors.surfaceHigh, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, fontSize: 11, lineHeight: 15, fontWeight: "900", textAlign: "center" },
  failedBadge: { color: colors.error, backgroundColor: "#fee2e2" },
  delayedBadge: { color: colors.logisticsDark, backgroundColor: "#ffedd5" },
  deliveredBadge: { color: "#065f46", backgroundColor: "#d1fae5" },
  needs: { color: colors.onBackground, fontSize: 15, lineHeight: 22, fontWeight: "700" },
  meta: { color: colors.onVariant, fontSize: 14, lineHeight: 20 },
  coordinates: { color: colors.onBackground, fontSize: 13, fontFamily: "monospace", fontWeight: "700" },
  mapButton: { minHeight: 48, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.primary, borderRadius: 8, marginTop: 4 },
  mapButtonText: { color: colors.primary, fontSize: 15, fontWeight: "900" }
});
