import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabase";
import { fetchOwnIncidents } from "../services/incidents";
import type { Incident } from "../types/incidents";

export function useVictimIncidents() {
  const { session } = useAuth();
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!session || !supabase) return;
    setLoading(true);
    try { setIncidents(await fetchOwnIncidents()); } finally { setLoading(false); }
  }, [session]);

  useEffect(() => {
    if (!session || !supabase) return;
    const client = supabase;
    void refresh();
    const channel = client
      .channel(`victim-incidents-${session.user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "incidents", filter: `reporter_id=eq.${session.user.id}` }, () => void refresh())
      .subscribe();
    return () => { void client.removeChannel(channel); };
  }, [refresh, session]);

  return { incidents, current: incidents[0] ?? null, loading, refresh };
}
