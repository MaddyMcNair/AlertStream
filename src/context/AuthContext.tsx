import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { env } from "../config/env";
import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/auth";
import { profileSchema } from "../utils/validation";
import { AppError } from "../utils/errors";

type SafeProfileUpdates = Pick<UserProfile, "display_name" | "phone_number" | "preferred_language" | "voice_assistance_enabled">;

type AuthValue = {
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  error: AppError | null;
  refreshProfile: () => Promise<void>;
  updateSafeProfile: (updates: SafeProfileUpdates) => Promise<UserProfile>;
};

const AuthContext = createContext<AuthValue | null>(null);
const PROFILE_CACHE_PREFIX = "@alertstream/profile/v1/";
const LOCAL_USER_ID = "00000000-0000-4000-8000-000000000001";

const localSession = { user: { id: LOCAL_USER_ID } } as Session;

function localProfile(): UserProfile {
  const now = new Date().toISOString();
  return {
    id: LOCAL_USER_ID,
    display_name: null,
    phone_number: null,
    preferred_language: "en",
    voice_assistance_enabled: false,
    created_at: now,
    updated_at: now
  };
}

const profileCacheKey = (userId: string) => `${PROFILE_CACHE_PREFIX}${userId}`;

async function readCachedProfile(userId: string): Promise<UserProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(profileCacheKey(userId));
    if (!raw) return null;
    const parsed = profileSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.id !== userId) {
      await AsyncStorage.removeItem(profileCacheKey(userId));
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

async function cacheProfile(profile: UserProfile): Promise<void> {
  await AsyncStorage.setItem(profileCacheKey(profile.id), JSON.stringify(profile));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const activeUserId = useRef<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    if (!supabase) throw new AppError("CONFIGURATION_MISSING");
    const { data, error: profileError } = await supabase.from("profiles").select("*").eq("id", userId).single();
    if (profileError || !data) throw new AppError("PROFILE_MISSING");
    const parsed = profileSchema.safeParse(data);
    if (!parsed.success) throw new AppError("PROFILE_MISSING");
    await cacheProfile(parsed.data);
    if (activeUserId.current === userId) {
      setProfile(parsed.data);
      setError(null);
    }
  }, []);

  const hydrateProfile = useCallback(async (userId: string) => {
    const cached = await readCachedProfile(userId);
    if (cached && activeUserId.current === userId) setProfile(cached);
    try {
      await loadProfile(userId);
    } catch (profileError) {
      if (!cached) throw profileError;
    }
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    if (session?.user.id) await loadProfile(session.user.id);
  }, [loadProfile, session?.user.id]);

  useEffect(() => {
    if (!supabase) {
      activeUserId.current = LOCAL_USER_ID;
      setSession(localSession);
      void readCachedProfile(LOCAL_USER_ID).then(cached => setProfile(cached ?? localProfile())).finally(() => setLoading(false));
      return;
    }

    const client = supabase;
    let mounted = true;
    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      activeUserId.current = nextSession?.user.id ?? null;
      setSession(nextSession);
      if (!nextSession) setProfile(null);
      else void hydrateProfile(nextSession.user.id).catch(() => setError(new AppError("PROFILE_MISSING")));
    });

    void (async () => {
      const { data } = await client.auth.getSession();
      if (!mounted) return;
      let nextSession = data.session;
      const needsDemoVictim = env.presentationMode && nextSession?.user.email?.toLowerCase() !== env.demoVictimEmail.toLowerCase();
      if (needsDemoVictim) {
        const result = await client.auth.signInWithPassword({ email: env.demoVictimEmail, password: env.demoVictimPassword });
        if (result.error) throw new AppError("AUTH_FAILED");
        nextSession = result.data.session;
      } else if (!env.presentationMode && !nextSession) {
        const result = await client.auth.signInAnonymously();
        if (result.error) throw new AppError("AUTH_FAILED");
        nextSession = result.data.session;
      }

      if (!mounted) return;
      activeUserId.current = nextSession?.user.id ?? null;
      setSession(nextSession);
      if (nextSession) await hydrateProfile(nextSession.user.id);
    })().catch(value => {
      if (mounted) setError(value instanceof AppError ? value : new AppError("AUTH_FAILED"));
    }).finally(() => {
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [hydrateProfile]);

  const updateSafeProfile = useCallback(async (updates: SafeProfileUpdates) => {
    if (!session) throw new AppError("AUTH_FAILED");
    if (!supabase) {
      const current = profile ?? localProfile();
      const saved: UserProfile = { ...current, ...updates, updated_at: new Date().toISOString() };
      await cacheProfile(saved);
      setProfile(saved);
      return saved;
    }
    const { data, error: updateError } = await supabase.rpc("update_my_profile", {
      p_display_name: updates.display_name,
      p_phone_number: updates.phone_number,
      p_preferred_language: updates.preferred_language,
      p_voice_assistance_enabled: updates.voice_assistance_enabled
    });
    if (updateError) throw new AppError("BACKEND_FAILED");
    const parsed = profileSchema.safeParse(data);
    if (!parsed.success) throw new AppError("PROFILE_MISSING");
    await cacheProfile(parsed.data);
    setProfile(parsed.data);
    return parsed.data;
  }, [profile, session]);

  const value = useMemo<AuthValue>(() => ({ session, profile, loading, error, refreshProfile, updateSafeProfile }), [session, profile, loading, error, refreshProfile, updateSafeProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider is missing");
  return value;
}
