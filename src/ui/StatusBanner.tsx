import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppLanguage } from "../context/LanguageContext";
import type { NetworkState } from "../hooks/useNetworkStatus";
import { colors } from "../theme";

export function StatusBanner({ network }: { network: NetworkState }) {
  const { t } = useAppLanguage();
  if (network !== "offline") return null;
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Text style={styles.icon}>!</Text>
      <Text style={styles.text}>{t("offlineMessage")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", backgroundColor: colors.onVariant, paddingHorizontal: 20, paddingVertical: 12 },
  icon: { color: colors.surface, fontSize: 18, fontWeight: "900", marginRight: 12 },
  text: { color: colors.surface, fontSize: 13, lineHeight: 18, fontWeight: "800", flex: 1 }
});

