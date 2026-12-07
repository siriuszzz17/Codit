// Atividade (jogo atual): o app desktop detecta; navegador e Android não expõem
// processos, então nesses ambientes o jogo é informado manualmente.

import { isTauriDesktop } from "@/lib/desktop-updater";
import { getSupabaseClient } from "@/lib/supabase/client";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import { PRESENCE_HEARTBEAT_MS } from "@/modules/profiles/presence";
import {
  createDevicePrefsStore,
  readBoolean,
} from "@/modules/settings/device-prefs-store";

export const ACTIVITY_NAME_MAX = 64;
export const ACTIVITY_POLL_MS = 30_000;

export interface ActivityPrefs {
  /** Conta que escolheu estas opções; outra conta no aparelho não as herda. */
  ownerId: string;
  autoDetect: boolean;
  manualGame: string;
}

export function normalizeActivityName(value: unknown): string {
  return typeof value === "string"
    ? value
        .replace(/\p{Cc}/gu, " ")
        .trim()
        .slice(0, ACTIVITY_NAME_MAX)
        .trim()
    : "";
}

export const activityPrefsStore = createDevicePrefsStore<ActivityPrefs>({
  key: "codit:activity-prefs:v1",
  // Detecção começa desligada: publicar o que a pessoa joga exige escolha dela.
  defaults: { ownerId: "", autoDetect: false, manualGame: "" },
  normalize: (raw) => {
    const value = (raw ?? {}) as Partial<ActivityPrefs>;
    return {
      ownerId: typeof value.ownerId === "string" ? value.ownerId : "",
      autoDetect: readBoolean(value.autoDetect, false),
      manualGame: normalizeActivityName(value.manualGame),
    };
  },
});

export async function detectRunningGame(): Promise<string | null> {
  if (!isTauriDesktop()) {
    return null;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const name = await invoke<string | null>("detect_running_game");
  return normalizeActivityName(name) || null;
}

/**
 * Decide o que enviar a cada ciclo. Só limpa o que este aparelho publicou, para
 * um navegador aberto não apagar o jogo detectado no computador.
 */
export function createActivityTracker(options: {
  detect: () => Promise<string | null>;
  publish: (name: string | null) => Promise<boolean>;
  readPrefs: () => Pick<ActivityPrefs, "autoDetect" | "manualGame">;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  let sent: string | null = null;
  let sentAt = 0;
  let queue: Promise<void> = Promise.resolve();

  async function run() {
    const { autoDetect, manualGame } = options.readPrefs();
    const name = manualGame || (autoDetect ? await options.detect() : null);
    // Reenvia antes de a atividade vencer no servidor.
    const fresh = name === sent && now() - sentAt < PRESENCE_HEARTBEAT_MS;
    if (name === null ? sent === null : fresh) {
      return;
    }
    if (await options.publish(name)) {
      sent = name;
      sentAt = now();
    }
  }

  return {
    tick(): Promise<void> {
      // Falha na detecção ou na rede mantém o estado e tenta no próximo ciclo.
      queue = queue.then(run).catch(() => undefined);
      return queue;
    },
  };
}

export function startActivitySync(
  userId: string,
  onPublished: () => void,
): () => void {
  const client = getSupabaseClient();
  if (!client || typeof client.rpc !== "function") {
    return () => undefined;
  }

  const tracker = createActivityTracker({
    detect: detectRunningGame,
    readPrefs: () => {
      const prefs = activityPrefsStore.read();
      return prefs.ownerId === userId
        ? prefs
        : { autoDetect: false, manualGame: "" };
    },
    publish: async (name) => {
      await assertAuthenticatedUserMatches(
        userId,
        client,
        (message) => new Error(message),
      );
      const { error } = await client.rpc("set_profile_activity", {
        p_name: name,
      });
      if (error) {
        return false;
      }
      onPublished();
      return true;
    },
  });

  // Sem checar visibilidade: durante o jogo o app costuma estar minimizado.
  const tick = () => void tracker.tick();
  tick();
  const timer = setInterval(tick, ACTIVITY_POLL_MS);
  const unsubscribe = activityPrefsStore.subscribe(tick);
  return () => {
    clearInterval(timer);
    unsubscribe();
  };
}
