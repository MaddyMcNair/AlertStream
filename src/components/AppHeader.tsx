import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppLanguage } from "../context/LanguageContext";
import { useNetworkStatus, type NetworkState } from "../hooks/useNetworkStatus";
import { colors } from "../theme";

export function AppHeader({ network }: { network?: NetworkState }) {
  const { t } = useAppLanguage();
  const detectedNetwork = useNetworkStatus();
  const currentNetwork = network ?? detectedNetwork;
  const statusLabel = currentNetwork === "online" ? t("statusOnline") : currentNetwork === "offline" ? t("statusOffline") : t("checkingConnection");
  const statusColor = currentNetwork === "online" ? colors.success : currentNetwork === "offline" ? colors.error : colors.neutral;
  return (
    <View style={styles.header}>
      <View style={styles.brandRow}><Text style={styles.signal}>▌</Text><Text style={styles.brand}>AlertStream</Text></View>
      <View style={styles.statusPill}><View style={[styles.dot, { backgroundColor: statusColor }]} /><Text style={styles.statusText}>{statusLabel}</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 58, paddingHorizontal: 20, paddingVertical: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.outline },
  brandRow: { flexDirection: "row", alignItems: "center" },
  signal: { color: colors.primary, fontSize: 27, fontWeight: "900", marginRight: 7 },
  brand: { color: colors.primary, fontSize: 24, fontWeight: "900" },
  statusPill: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surfaceHigh, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 18, maxWidth: "45%" },
  dot: { width: 9, height: 9, borderRadius: 5, marginRight: 6 },
  statusText: { color: colors.onVariant, fontSize: 11, fontWeight: "700", flexShrink: 1 }
});
