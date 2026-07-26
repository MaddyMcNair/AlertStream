import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { colors } from "../theme";

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  compact = false
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, compact && styles.compact, (disabled || loading) && styles.disabled, pressed && styles.pressed]}
    >
      {loading ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.text}>{label.toUpperCase()}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 62, borderRadius: 8, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 12 },
  compact: { minHeight: 48 },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.86 },
  text: { color: colors.surface, fontSize: 15, lineHeight: 20, fontWeight: "900", textAlign: "center" }
});

