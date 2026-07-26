import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { NativeModules, Platform } from "react-native";
import { env } from "../config/env";

const STORAGE_KEY = "@alertstream/safety-preferences/v1";

type NativeSafetyModule = {
  setVolumeSosEnabled?: (enabled: boolean) => Promise<void>;
};

type SafetyPreferences = {
  countdownAlternativeEnabled: boolean;
  volumeSosEnabled: boolean;
};

type SafetyPreferencesValue = SafetyPreferences & {
  ready: boolean;
  setCountdownAlternativeEnabled: (enabled: boolean) => Promise<void>;
  setVolumeSosEnabled: (enabled: boolean) => Promise<void>;
};

const defaults: SafetyPreferences = {
  countdownAlternativeEnabled: false,
  volumeSosEnabled: env.volumeSosDefaultEnabled
};

const SafetyPreferencesContext = createContext<SafetyPreferencesValue | null>(null);
const native = NativeModules.AlertStreamNative as NativeSafetyModule;

export function SafetyPreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState(defaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (!raw) return;
        const stored = JSON.parse(raw) as Partial<SafetyPreferences>;
        setPreferences({
          countdownAlternativeEnabled: stored.countdownAlternativeEnabled === true,
          volumeSosEnabled: stored.volumeSosEnabled === true
        });
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready || Platform.OS !== "android" || !native.setVolumeSosEnabled) return;
    void native.setVolumeSosEnabled(preferences.volumeSosEnabled).catch(() => undefined);
  }, [preferences.volumeSosEnabled, ready]);

  const update = useCallback(async (next: SafetyPreferences) => {
    setPreferences(next);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const setCountdownAlternativeEnabled = useCallback(
    (enabled: boolean) => update({ ...preferences, countdownAlternativeEnabled: enabled }),
    [preferences, update]
  );

  const setVolumeSosEnabled = useCallback(
    (enabled: boolean) => update({ ...preferences, volumeSosEnabled: enabled }),
    [preferences, update]
  );

  const value = useMemo<SafetyPreferencesValue>(() => ({
    ...preferences,
    ready,
    setCountdownAlternativeEnabled,
    setVolumeSosEnabled
  }), [preferences, ready, setCountdownAlternativeEnabled, setVolumeSosEnabled]);

  return <SafetyPreferencesContext.Provider value={value}>{children}</SafetyPreferencesContext.Provider>;
}

export function useSafetyPreferences() {
  const value = useContext(SafetyPreferencesContext);
  if (!value) throw new Error("SafetyPreferencesProvider is missing");
  return value;
}
