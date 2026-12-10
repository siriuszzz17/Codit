"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useIsOnline } from "@/lib/use-is-online";
import { useAuth } from "@/modules/auth/auth-provider";
import {
  DEFAULT_APPEARANCE_PREFS,
  DEFAULT_EDITOR_PREFS,
  type AppAppearancePrefs,
  type EditorPrefs,
} from "@/modules/theme/appearance-catalog";
import {
  applyAppearanceToDocument,
  fetchUserAppearance,
  normalizeAppearancePrefs,
  normalizeEditorPrefs,
  persistUserAccent,
  persistUserAppearance,
  persistUserEditorPrefs,
  readLocalAppearance,
  readLocalEditorPrefs,
  resolveUserEditorPrefs,
  setAppearancePendingSync,
  writeLocalAppearance,
  writeLocalEditorPrefs,
} from "@/modules/theme/appearance-service";

export interface AppearanceContextValue {
  prefs: AppAppearancePrefs;
  editorPrefs: EditorPrefs;
  isSyncing: boolean;
  updateAppearance: (patch: Partial<AppAppearancePrefs>) => void;
  resetAppearance: () => void;
  updateEditorPrefs: (patch: Partial<EditorPrefs>) => void;
  resetEditorPrefs: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { user, isConfigured } = useAuth();
  const isOnline = useIsOnline();
  const userId = user?.id ?? null;

  const [prefs, setPrefs] = useState<AppAppearancePrefs>(() => {
    return readLocalAppearance(null) ?? { ...DEFAULT_APPEARANCE_PREFS };
  });
  const [editorPrefs, setEditorPrefs] = useState<EditorPrefs>(() => {
    return readLocalEditorPrefs(null) ?? { ...DEFAULT_EDITOR_PREFS };
  });
  const [isSyncing, setIsSyncing] = useState(false);

  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const accentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    applyAppearanceToDocument(prefs);
  }, [prefs]);

  useEffect(() => {
    if (!userId || !isConfigured) {
      loadedUserIdRef.current = null;
      return;
    }

    if (loadedUserIdRef.current === userId) {
      return;
    }

    const client = getSupabaseClient();
    if (!client || !user) {
      return;
    }

    let cancelled = false;
    loadedUserIdRef.current = userId;

    void fetchUserAppearance(user, client).then((remotePrefs) => {
      if (!cancelled) {
        setPrefs(remotePrefs);
        setEditorPrefs(resolveUserEditorPrefs(user));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isConfigured, user, userId]);

  useEffect(() => {
    return () => {
      if (persistTimerRef.current !== null) {
        clearTimeout(persistTimerRef.current);
      }
      if (editorPersistTimerRef.current !== null) {
        clearTimeout(editorPersistTimerRef.current);
      }
    };
  }, []);

  const schedulePersistence = useCallback(
    (nextPrefs: AppAppearancePrefs) => {
      writeLocalAppearance(nextPrefs, userId);
      if (userId) setAppearancePendingSync(userId, true);

      if (!userId || !isConfigured || !isOnline) {
        return;
      }

      const client = getSupabaseClient();
      if (!client) {
        return;
      }

      if (persistTimerRef.current !== null) {
        clearTimeout(persistTimerRef.current);
      }

      persistTimerRef.current = setTimeout(() => {
        setIsSyncing(true);
        void persistUserAppearance(userId, nextPrefs, client)
          .then(() => setAppearancePendingSync(userId, false))
          .catch(() => undefined)
          .finally(() => {
            setIsSyncing(false);
          });
      }, 500);
    },
    [isConfigured, isOnline, userId],
  );

  const scheduleEditorPersistence = useCallback(
    (nextEditorPrefs: EditorPrefs) => {
      writeLocalEditorPrefs(nextEditorPrefs, userId);

      if (!userId || !isConfigured || !isOnline) {
        return;
      }

      const client = getSupabaseClient();
      if (!client) {
        return;
      }

      if (editorPersistTimerRef.current !== null) {
        clearTimeout(editorPersistTimerRef.current);
      }

      editorPersistTimerRef.current = setTimeout(() => {
        setIsSyncing(true);
        void persistUserEditorPrefs(userId, nextEditorPrefs, client)
          .catch(() => undefined)
          .finally(() => {
            setIsSyncing(false);
          });
      }, 500);
    },
    [isConfigured, isOnline, userId],
  );

  const scheduleAccentPersistence = useCallback(
    (hex: string | null) => {
      const client = getSupabaseClient();
      if (!userId || !isConfigured || !isOnline || !client) return;
      if (accentTimerRef.current !== null) clearTimeout(accentTimerRef.current);
      // O seletor nativo dispara a cada arrasto.
      accentTimerRef.current = setTimeout(() => {
        void persistUserAccent(hex, client).catch(() => undefined);
      }, 800);
    },
    [isConfigured, isOnline, userId],
  );

  const updateAppearance = useCallback(
    (patch: Partial<AppAppearancePrefs>) => {
      setPrefs((current) => {
        const next = normalizeAppearancePrefs({ ...current, ...patch });
        schedulePersistence(next);
        if ("accentHex" in patch) scheduleAccentPersistence(next.accentHex ?? null);
        return next;
      });
    },
    [scheduleAccentPersistence, schedulePersistence],
  );

  const resetAppearance = useCallback(() => {
    const next = { ...DEFAULT_APPEARANCE_PREFS };
    setPrefs(next);
    schedulePersistence(next);
    scheduleAccentPersistence(null);
  }, [scheduleAccentPersistence, schedulePersistence]);

  const updateEditorPrefs = useCallback(
    (patch: Partial<EditorPrefs>) => {
      setEditorPrefs((current) => {
        const next = normalizeEditorPrefs({ ...current, ...patch });
        scheduleEditorPersistence(next);
        return next;
      });
    },
    [scheduleEditorPersistence],
  );

  const resetEditorPrefs = useCallback(() => {
    const next = { ...DEFAULT_EDITOR_PREFS };
    setEditorPrefs(next);
    scheduleEditorPersistence(next);
  }, [scheduleEditorPersistence]);

  const value = useMemo<AppearanceContextValue>(
    () => ({
      prefs,
      editorPrefs,
      isSyncing,
      updateAppearance,
      resetAppearance,
      updateEditorPrefs,
      resetEditorPrefs,
    }),
    [
      editorPrefs,
      isSyncing,
      prefs,
      resetAppearance,
      resetEditorPrefs,
      updateAppearance,
      updateEditorPrefs,
    ],
  );

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearanceOptional(): AppearanceContextValue | null {
  return useContext(AppearanceContext);
}

export function useAppearance(): AppearanceContextValue {
  const context = useContext(AppearanceContext);
  if (!context) {
    throw new Error(
      "useAppearance deve ser utilizado dentro de <AppearanceProvider>.",
    );
  }
  return context;
}
