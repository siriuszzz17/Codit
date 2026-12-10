"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { TrackRow } from "@/lib/supabase/database.types";
import {
  buildGuestUnlockMap,
  fetchTrackUnlockMap,
  type TrackUnlockMap,
} from "@/modules/learning/track-unlock";

export type TrackUnlockMeta = Pick<
  TrackRow,
  "id" | "slug" | "title" | "category" | "difficulty" | "language" | "order_index"
> & { classroom_id?: string | null };

interface TrackUnlockState {
  key: string;
  map: TrackUnlockMap | null;
  tracks: TrackUnlockMeta[];
}

/**
 * Trilhas publicadas + estado de desbloqueio do usuário (ou de um visitante).
 * `loaded` fica falso até a primeira resposta; `map` null = sem travas (migração ausente).
 */
export function useTrackUnlock(userId: string | null, enabled: boolean, refreshKey = 0) {
  const key = `${userId ?? "guest"}:${refreshKey}`;
  const [state, setState] = useState<TrackUnlockState | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    async function load() {
      const supabase = getSupabaseClient();
      if (!supabase) return;
      const { data } = await supabase
        .from("tracks")
        .select("id, slug, title, category, difficulty, language, order_index, classroom_id")
        .eq("is_published", true)
        .order("order_index", { ascending: true });
      const tracks = (data ?? []) as TrackUnlockMeta[];
      const map = userId ? await fetchTrackUnlockMap(supabase) : buildGuestUnlockMap(tracks);
      if (!cancelled) setState({ key, map, tracks });
    }
    void load().catch(() => {
      if (!cancelled) setState({ key, map: null, tracks: [] });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, key, userId]);

  const current = state?.key === key ? state : null;
  const hasClient = getSupabaseClient() !== null;
  return {
    loaded: current !== null || !hasClient,
    map: current?.map ?? null,
    tracks: current?.tracks ?? [],
  };
}
