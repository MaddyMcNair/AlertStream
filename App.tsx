import React, { useEffect, useState } from "react";
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "./src/components/AppHeader";
import { BottomNav, type TabName } from "./src/components/BottomNav";
import { AuthProvider, useAuth } from "./src/context/AuthContext";
import { LanguageProvider, useAppLanguage } from "./src/context/LanguageContext";
import { SafetyPreferencesProvider } from "./src/context/SafetyPreferencesContext";
import { clientConfigurationErrors } from "./src/config/env";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { RecentAlertsScreen } from "./src/screens/RecentAlertsScreen";
import { ReporterScreen } from "./src/screens/ReporterScreen";
import { ResourcesScreen } from "./src/screens/ResourcesScreen";
import { colors } from "./src/theme";

export default function App() {
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AuthProvider>
          <SafetyPreferencesProvider>
            <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
            <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}><AppRoot /></SafeAreaView>
          </SafetyPreferencesProvider>
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

function AppRoot() {
  const { session, profile, loading } = useAuth();
  const { ready, t } = useAppLanguage();
  const [tab, setTab] = useState<TabName>("request");

  useEffect(() => { setTab("request"); }, [session?.user.id]);

  if (!ready || loading) return <View style={styles.center}><ActivityIndicator size="large" color={colors.primary} /><Text style={styles.loading}>{t("loading")}</Text></View>;
  if (clientConfigurationErrors.length > 0) return <ConfigurationScreen />;
  if (!session) return <View style={styles.center}><Text style={styles.error}>{t("authFailed")}</Text></View>;
  if (!profile) return <View style={styles.center}><Text style={styles.error}>{t("backendFailed")}</Text></View>;
  let screen: React.ReactNode;
  if (tab === "request") screen = <ReporterScreen />;
  else if (tab === "recent") screen = <RecentAlertsScreen />;
  else if (tab === "resources") screen = <ResourcesScreen />;
  else screen = <ProfileScreen />;

  return <View style={styles.app}><View style={styles.content}>{screen}</View><BottomNav tab={tab} onChange={setTab} /></View>;
}

function ConfigurationScreen() {
  const { t } = useAppLanguage();
  return <View style={styles.app}><AppHeader /><View style={styles.configuration}><Text style={styles.blockedTitle}>{t("configurationMissing")}</Text><Text style={styles.configurationHelp}>{t("configurationHelp")}</Text>{clientConfigurationErrors.map(item => <Text key={item} style={styles.configKey}>{item}</Text>)}</View></View>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background }, app: { flex: 1, backgroundColor: colors.background }, content: { flex: 1 }, center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background, gap: 12, padding: 24 }, loading: { color: colors.onVariant, fontWeight: "700" }, error: { color: colors.error, textAlign: "center", fontWeight: "800" }, blocked: { flex: 1, backgroundColor: colors.background, padding: 24, justifyContent: "center", gap: 20 }, blockedTitle: { color: colors.onBackground, fontSize: 26, lineHeight: 34, fontWeight: "900" }, configuration: { flex: 1, justifyContent: "center", padding: 24, gap: 12 }, configurationHelp: { color: colors.onVariant, fontSize: 16, lineHeight: 24, fontWeight: "600" }, configKey: { color: colors.error, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.outline, borderRadius: 8, padding: 12, fontFamily: "monospace", fontWeight: "700" }
});
