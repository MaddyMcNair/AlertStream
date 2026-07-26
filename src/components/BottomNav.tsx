import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppLanguage } from "../context/LanguageContext";
import { colors } from "../theme";

export type TabName = "request" | "recent" | "resources" | "settings";

export function BottomNav({ tab, onChange }: { tab: TabName; onChange: (tab: TabName) => void }) {
  const { t } = useAppLanguage();
  const items: Array<{ key: TabName; label: string; icon: string }> = [
    { key: "request", label: t("requestHelp"), icon: "SOS" },
    { key: "recent", label: t("recentAlerts"), icon: "H" },
    { key: "resources", label: t("resources"), icon: "+" },
    { key: "settings", label: t("settings"), icon: "S" }
  ];
  return (
    <View style={styles.nav}>
      {items.map(item => {
        const active = tab === item.key;
        return (
          <Pressable key={item.key} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(item.key)} style={[styles.item, active && styles.active]}>
            <Text style={[styles.icon, active && styles.activeText]}>{item.icon}</Text>
            <Text numberOfLines={2} style={[styles.label, active && styles.activeText]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.outline },
  item: { flex: 1, minHeight: 66, paddingHorizontal: 3, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  active: { backgroundColor: colors.primaryContainer },
  icon: { color: colors.onBackground, fontSize: 14, fontWeight: "900" },
  label: { color: colors.onBackground, fontSize: 11, lineHeight: 14, fontWeight: "800", textAlign: "center" },
  activeText: { color: colors.surface }
});
