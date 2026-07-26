import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "../theme";

export function PriorityCard({ title, subtitle, symbol, color, edgeColor, selected, selectedLabel, accessibilityHint, onPress }: {
  title: string;
  subtitle: string;
  symbol: string;
  color: string;
  edgeColor: string;
  selected: boolean;
  selectedLabel: string;
  accessibilityHint: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: color, borderColor: selected ? colors.primaryDim : color }, pressed && styles.pressed]}
    >
      <View style={styles.symbolBox}><Text style={styles.symbol}>{symbol}</Text></View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title.toUpperCase()}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        {selected ? <Text style={styles.selected}>✓ {selectedLabel}</Text> : null}
      </View>
      <View style={[styles.edge, { backgroundColor: edgeColor }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 120, borderRadius: 8, borderWidth: 3, padding: 16, flexDirection: "row", alignItems: "center", overflow: "hidden" },
  pressed: { opacity: 0.88 },
  edge: { position: "absolute", left: 0, right: 0, bottom: 0, height: 4 },
  symbolBox: { width: 58, height: 58, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center", marginRight: 18 },
  symbol: { color: colors.surface, fontSize: 38, fontWeight: "900" },
  copy: { flex: 1 },
  title: { color: colors.surface, fontSize: 16, lineHeight: 21, fontWeight: "900" },
  subtitle: { marginTop: 4, color: "rgba(255,255,255,0.9)", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  selected: { marginTop: 6, color: colors.surface, fontSize: 12, fontWeight: "900" }
});
