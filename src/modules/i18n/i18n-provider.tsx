"use client";

import { useFeatureFlag } from "@/lib/use-feature-flag";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useIsOnline } from "@/lib/use-is-online";
import { useAuth } from "@/modules/auth/auth-provider";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import {
  applyLocaleToDocument,
  fetchUserLocalePreference,
  normalizeLocalePreference,
  persistUserLocalePreference,
  readLocalLocalePreference,
  translate,
  isDictionaryLoaded,
  loadDictionary,
  writeLocalLocalePreference,
  type TranslationParams,
} from "@/modules/i18n/i18n-service";
import {
  DEFAULT_LOCALE,
  DEFAULT_LOCALE_PREFERENCE,
  detectDeviceLocale,
  resolveEffectiveLocale,
  type AppLocale,
  type AppLocalePreference,
} from "@/modules/i18n/locale-catalog";

export interface I18nContextValue {
  locale: AppLocale;
  preference: AppLocalePreference;
  isSyncing: boolean;
  setLocalePreference: (next: AppLocalePreference) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (
    value: Date | string | number,
    options?: Intl.DateTimeFormatOptions,
  ) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const FALLBACK_CONTEXT: I18nContextValue = {
  locale: DEFAULT_LOCALE,
  preference: DEFAULT_LOCALE_PREFERENCE,
  isSyncing: false,
  setLocalePreference: () => undefined,
  t: (key, params) => translate(DEFAULT_LOCALE, key, params),
  formatNumber: (value, options) =>
    new Intl.NumberFormat(DEFAULT_LOCALE, options).format(value),
  formatDate: (value, options) =>
    new Intl.DateTimeFormat(DEFAULT_LOCALE, options).format(
      value instanceof Date ? value : new Date(value),
    ),
};

function subscribeDeviceLanguage(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener("languagechange", onStoreChange);
  return () => {
    window.removeEventListener("languagechange", onStoreChange);
  };
}

function getDeviceLocaleSnapshot(): AppLocale {
  return detectDeviceLocale();
}

function getServerDeviceLocaleSnapshot(): AppLocale {
  return DEFAULT_LOCALE;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user, isConfigured } = useAuth();
  const isOnline = useIsOnline();
  const userId = user?.id ?? null;

  const [preference, setPreference] = useState<AppLocalePreference>(() => {
    return readLocalLocalePreference(null) ?? DEFAULT_LOCALE_PREFERENCE;
  });
  const deviceLocale = useSyncExternalStore(
    subscribeDeviceLanguage,
    getDeviceLocaleSnapshot,
    getServerDeviceLocaleSnapshot,
  );
  const [isSyncing, setIsSyncing] = useState(false);

  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);

  // Sem a flag, o app fica em português mesmo com o aparelho em inglês: meia
  // tradução confunde mais do que ajuda (I18N-01).
  const englishEnabled = useFeatureFlag("englishLocale");
  const locale = useMemo<AppLocale>(
    () =>
      englishEnabled ? resolveEffectiveLocale(preference, deviceLocale) : DEFAULT_LOCALE,
    [deviceLocale, englishEnabled, preference],
  );

  useEffect(() => {
    applyLocaleToDocument(locale);
  }, [locale]);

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

    void fetchUserLocalePreference(user, client).then((remotePref) => {
      if (!cancelled) {
        setPreference(remotePref);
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
    };
  }, []);

  const setLocalePreference = useCallback(
    (rawNext: AppLocalePreference) => {
      const next = normalizeLocalePreference(rawNext);
      setPreference(next);
      writeLocalLocalePreference(next, userId);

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
        void persistUserLocalePreference(userId, next, client)
          .catch(() => undefined)
          .finally(() => {
            setIsSyncing(false);
          });
      }, 500);
    },
    [isConfigured, isOnline, userId],
  );

  const [dictionaryTick, setDictionaryTick] = useState(0);
  useEffect(() => {
    if (isDictionaryLoaded(locale)) return;
    let cancelled = false;
    void loadDictionary(locale).then(() => {
      if (!cancelled) setDictionaryTick((tick) => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [locale]);

  // Até o dicionário do idioma chegar, os textos ficam em português; o tick
  // força a nova renderização quando ele carrega.
  const textLocale: AppLocale =
    dictionaryTick >= 0 && isDictionaryLoaded(locale) ? locale : DEFAULT_LOCALE;

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(textLocale, key, params),
    [textLocale],
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(locale, options).format(value),
    [locale],
  );

  const formatDate = useCallback(
    (value: Date | string | number, options?: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, options).format(
        value instanceof Date ? value : new Date(value),
      ),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      preference,
      isSyncing,
      setLocalePreference,
      t,
      formatNumber,
      formatDate,
    }),
    [formatDate, formatNumber, isSyncing, locale, preference, setLocalePreference, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  return ctx ?? FALLBACK_CONTEXT;
}
