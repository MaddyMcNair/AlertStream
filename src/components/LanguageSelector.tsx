import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppLanguage } from "../context/LanguageContext";
import { colors } from "../theme";

export function LanguageSelector() {
  const { language, setLanguage, t } = useAppLanguage();
  return (
    <View style={styles.container} accessibilityRole="radiogroup">
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: language === "en" }}
        onPress={() => void setLanguage("en")}
        style={[styles.option, language === "en" && styles.active]}
      >
        <Text style={[styles.text, language === "en" && styles.activeText]}>{t("english")}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ checked: language === "ml" }}
        onPress={() => void setLanguage("ml")}
        style={[styles.option, language === "ml" && styles.active]}
      >
        <Text style={[styles.text, language === "ml" && styles.activeText]}>{t("malayalam")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: "row", backgroundColor: colors.surfaceHigh, padding: 4, borderRadius: 8 },
  option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 6, paddingHorizontal: 8 },
  active: { backgroundColor: colors.primaryContainer },
  text: { color: colors.onVariant, fontSize: 14, fontWeight: "800" },
  activeText: { color: colors.surface }
});

