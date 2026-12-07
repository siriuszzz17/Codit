"use client";

// Catálogo e progresso de títulos. A concessão acontece só no banco.

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { getSupabaseClient } from "@/lib/supabase/client";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import type {
  TitleMetric,
  TitleRarity,
  TitleRow,
} from "@/lib/supabase/database.types";

export const TITLE_RARITY_LABELS: Record<TitleRarity, string> = {
  common: "Comum",
  rare: "Raro",
  epic: "Épico",
  legendary: "Lendário",
};

const progressSchema = z.object({
  metrics: z.record(z.string(), z.number()),
  unlocked: z.array(
    z.object({ title_id: z.string(), unlocked_at: z.string() }),
  ),
  active_title_id: z.string().nullable(),
});

export type TitleProgress = z.infer<typeof progressSchema>;

export function parseTitleProgress(raw: unknown): TitleProgress | null {
  const parsed = progressSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function formatTitleHint(
  title: Pick<TitleRow, "description" | "metric" | "threshold">,
  metrics: Partial<Record<TitleMetric, number>>,
): string {
  const current = Math.min(metrics[title.metric] ?? 0, title.threshold);
  return title.threshold > 1
    ? `${title.description} (${current}/${title.threshold})`
    : title.description;
}

// O catálogo é pequeno e quase imutável: uma consulta por sessão.
let catalogPromise: Promise<TitleRow[]> | null = null;

export function listTitles(): Promise<TitleRow[]> {
  const client = getSupabaseClient();
  if (!client) {
    return Promise.resolve([]);
  }
  catalogPromise ??= Promise.resolve(
    client.from("titles").select("*").order("sort_order"),
  ).then(({ data, error }) => {
    if (error || !data) {
      catalogPromise = null;
      return [];
    }
    return data;
  });
  return catalogPromise;
}

export function useTitle(titleId: string | null | undefined): TitleRow | null {
  const [catalog, setCatalog] = useState<TitleRow[]>([]);

  useEffect(() => {
    if (!titleId) {
      return;
    }
    let active = true;
    void listTitles().then((rows) => {
      if (active) {
        setCatalog(rows);
      }
    });
    return () => {
      active = false;
    };
  }, [titleId]);

  return catalog.find((item) => item.id === titleId) ?? null;
}

interface TitlesState {
  userId: string;
  catalog: TitleRow[];
  progress: TitleProgress | null;
}

export function useMyTitles(userId: string | null) {
  const [state, setState] = useState<TitlesState | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!userId || !client || typeof client.rpc !== "function") {
      return;
    }
    let active = true;
    void Promise.all([
      listTitles(),
      client.rpc("get_my_title_progress"),
    ]).then(([catalog, { data, error }]) => {
      if (active) {
        setState({
          userId,
          catalog,
          progress: error ? null : parseTitleProgress(data),
        });
      }
    });
    return () => {
      active = false;
    };
  }, [userId, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  // Resultado de outra conta nunca é exibido.
  const current = state && state.userId === userId ? state : null;

  return {
    catalog: current?.catalog ?? [],
    progress: current?.progress ?? null,
    isLoading: Boolean(userId) && current === null,
    reload,
  };
}

export async function equipTitle(
  userId: string,
  titleId: string | null,
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error("Supabase não configurado.");
  }
  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) => new Error(message),
  );
  const { error } = await client.rpc("equip_title", { p_title_id: titleId });
  if (error) {
    throw new Error("Não foi possível atualizar seu título. Tente novamente.");
  }
}
