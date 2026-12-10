import type { User } from "@supabase/supabase-js";
import { APPEARANCE_BOOT_STORAGE_KEY } from "@/modules/theme/appearance-boot";
import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  AppColorMode,
  AppThemeId,
  WallpaperIntensity,
  WallpaperPresetId,
} from "@/lib/supabase/database.types";
import { isSchemaMismatchError } from "@/lib/supabase/errors";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import {
  APP_COLOR_MODE_IDS,
  APP_THEME_IDS,
  DEFAULT_APPEARANCE_PREFS,
  DEFAULT_EDITOR_PREFS,
  EDITOR_FONT_SIZES,
  EDITOR_TAB_SIZES,
  WALLPAPER_INTENSITY_IDS,
  WALLPAPER_PRESET_IDS,
  type AppAppearancePrefs,
  type EditorFontSize,
  type EditorPrefs,
  type EditorTabSize,
} from "@/modules/theme/appearance-catalog";
import { deriveAccent, normalizeAccentHex } from "@/modules/theme/accent";

const APPEARANCE_GLOBAL_STORAGE_KEY = "codit:appearance:v1";
const APPEARANCE_USER_STORAGE_PREFIX = "codit:appearance:user:";
const EDITOR_GLOBAL_STORAGE_KEY = "codit:editor-prefs:v1";
const EDITOR_USER_STORAGE_PREFIX = "codit:editor-prefs:user:";

export const appearancePrefsSchema = z.object({
  colorMode: z.enum(APP_COLOR_MODE_IDS),
  appTheme: z.enum(APP_THEME_IDS),
  wallpaperPreset: z.enum(WALLPAPER_PRESET_IDS),
  wallpaperIntensity: z.enum(WALLPAPER_INTENSITY_IDS),
  accentHex: z.string().nullable().optional(),
});

export class AppearanceServiceError extends Error {
  readonly code?: string | undefined;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "AppearanceServiceError";
    this.code = code;
  }
}

function pickEnumValue<T extends string>(
  candidate: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (typeof candidate === "string" && allowed.includes(candidate as T)) {
    return candidate as T;
  }
  return fallback;
}

export function normalizeAppearancePrefs(raw: unknown): AppAppearancePrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_APPEARANCE_PREFS };
  }

  const record = raw as Record<string, unknown>;
  const colorModeCandidate = record.colorMode ?? record.color_mode;
  const appThemeCandidate = record.appTheme ?? record.app_theme;
  const wallpaperCandidate =
    record.wallpaperPreset ?? record.wallpaper_preset;
  const intensityCandidate =
    record.wallpaperIntensity ?? record.wallpaper_intensity;
  const accentHex = normalizeAccentHex(record.accentHex);

  return {
    ...(accentHex ? { accentHex } : {}),
    colorMode: pickEnumValue<AppColorMode>(
      colorModeCandidate,
      APP_COLOR_MODE_IDS,
      DEFAULT_APPEARANCE_PREFS.colorMode,
    ),
    appTheme: pickEnumValue<AppThemeId>(
      appThemeCandidate,
      APP_THEME_IDS,
      DEFAULT_APPEARANCE_PREFS.appTheme,
    ),
    wallpaperPreset: pickEnumValue<WallpaperPresetId>(
      wallpaperCandidate,
      WALLPAPER_PRESET_IDS,
      DEFAULT_APPEARANCE_PREFS.wallpaperPreset,
    ),
    wallpaperIntensity: pickEnumValue<WallpaperIntensity>(
      intensityCandidate,
      WALLPAPER_INTENSITY_IDS,
      DEFAULT_APPEARANCE_PREFS.wallpaperIntensity,
    ),
  };
}

function getStorageKey(userId?: string | null): string {
  return userId
    ? `${APPEARANCE_USER_STORAGE_PREFIX}${userId}`
    : APPEARANCE_GLOBAL_STORAGE_KEY;
}

export function readLocalAppearance(
  userId?: string | null,
): AppAppearancePrefs | null {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }

  try {
    const raw =
      (userId ? window.localStorage.getItem(getStorageKey(userId)) : null) ??
      window.localStorage.getItem(APPEARANCE_GLOBAL_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return normalizeAppearancePrefs(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeLocalAppearance(
  prefs: AppAppearancePrefs,
  userId?: string | null,
): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }

  const normalized = normalizeAppearancePrefs(prefs);
  const serialized = JSON.stringify(normalized);

  try {
    window.localStorage.setItem(APPEARANCE_GLOBAL_STORAGE_KEY, serialized);
    if (userId) {
      window.localStorage.setItem(getStorageKey(userId), serialized);
    }
  } catch {
    // Ignora falha de cota ou modo privado.
  }
}

const ACCENT_VARS = ["primary", "hover", "foreground", "soft"] as const;

function applyAccent(root: HTMLElement, hex: string | null): void {
  if (!root.style) return;
  if (hex) root.setAttribute("data-accent", "custom");
  else root.removeAttribute?.("data-accent");
  const derived = hex ? deriveAccent(hex) : null;
  for (const mode of ["dark", "light"] as const) {
    for (const key of ACCENT_VARS) {
      const name = `--user-accent-${mode}${key === "primary" ? "" : `-${key}`}`;
      if (derived) root.style.setProperty(name, derived[mode][key]);
      else root.style.removeProperty(name);
    }
  }
}

/** A cor própria vive nos metadados da conta: não tem coluna no perfil. */
export async function persistUserAccent(
  hex: string | null,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<void> {
  await client.auth.updateUser({ data: { codit_accent: normalizeAccentHex(hex) ?? "" } });
}

function resolveAccent(
  user: Pick<User, "user_metadata">,
  local: AppAppearancePrefs | null,
): { accentHex?: string } {
  const stored: unknown = user.user_metadata?.codit_accent;
  const hex = normalizeAccentHex(typeof stored === "string" ? stored : local?.accentHex);
  return hex ? { accentHex: hex } : {};
}

export function applyAppearanceToDocument(
  prefs: AppAppearancePrefs,
  targetDoc: Document | undefined = typeof document !== "undefined"
    ? document
    : undefined,
): void {
  if (!targetDoc?.documentElement) {
    return;
  }

  const normalized = normalizeAppearancePrefs(prefs);
  const root = targetDoc.documentElement;
  const attrs: Record<string, string> = {
    "data-color-mode": normalized.colorMode,
    "data-ui-theme": normalized.appTheme,
    "data-wallpaper": normalized.wallpaperPreset,
    "data-wallpaper-intensity": normalized.wallpaperIntensity,
  };
  for (const [name, value] of Object.entries(attrs)) root.setAttribute(name, value);
  applyAccent(root, normalized.accentHex ?? null);
  writeAppearanceBootSnapshot(attrs, normalized.accentHex ?? null);
}

/** Snapshot lido pelo `APPEARANCE_BOOT_SCRIPT` (`appearance-boot.ts`). */
function writeAppearanceBootSnapshot(
  attrs: Record<string, string>,
  accentHex: string | null,
): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const derived = accentHex ? deriveAccent(accentHex) : null;
  const vars: Record<string, string> = {};
  if (derived) {
    attrs = { ...attrs, "data-accent": "custom" };
    for (const mode of ["dark", "light"] as const) {
      for (const key of ACCENT_VARS) {
        vars[`--user-accent-${mode}${key === "primary" ? "" : `-${key}`}`] = derived[mode][key];
      }
    }
  }
  try {
    window.localStorage.setItem(APPEARANCE_BOOT_STORAGE_KEY, JSON.stringify({ a: attrs, v: vars }));
  } catch {
    // Ignora falha de cota ou modo privado.
  }
}

function readMetadataAppearance(
  user: Pick<User, "user_metadata">,
): AppAppearancePrefs | null {
  const metadata = user.user_metadata;
  if (!metadata || typeof metadata !== "object") {
    return null;
  }
  const candidate = (metadata as Record<string, unknown>).codit_appearance;
  if (!candidate || typeof candidate !== "object") {
    return null;
  }
  return normalizeAppearancePrefs(candidate);
}

const APPEARANCE_PENDING_PREFIX = "codit:appearance:pending:";

/** Marca que a última mudança local ainda não chegou ao banco. */
export function setAppearancePendingSync(userId: string, pending: boolean): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    if (pending) window.localStorage.setItem(`${APPEARANCE_PENDING_PREFIX}${userId}`, "1");
    else window.localStorage.removeItem(`${APPEARANCE_PENDING_PREFIX}${userId}`);
  } catch {
    // Ignora falha de cota ou modo privado.
  }
}

function hasAppearancePendingSync(userId: string): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      window.localStorage?.getItem(`${APPEARANCE_PENDING_PREFIX}${userId}`) === "1"
    );
  } catch {
    return false;
  }
}

export async function fetchUserAppearance(
  user: Pick<User, "id" | "user_metadata">,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<AppAppearancePrefs> {
  const localPrefs = readLocalAppearance(user.id);
  const metadataPrefs = readMetadataAppearance(user);

  // Salvamento anterior falhou: o banco está velho. Vale o local e tenta de novo,
  // em vez de trocar o tema do aluno pelo que ficou no banco.
  if (localPrefs && hasAppearancePendingSync(user.id)) {
    void persistUserAppearance(user.id, localPrefs, client)
      .then(() => setAppearancePendingSync(user.id, false))
      .catch(() => undefined);
    return localPrefs;
  }

  const { data, error } = await client
    .from("profiles")
    .select("color_mode, app_theme, wallpaper_preset, wallpaper_intensity")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    if (isSchemaMismatchError(error)) {
      return localPrefs ?? metadataPrefs ?? { ...DEFAULT_APPEARANCE_PREFS };
    }
    return localPrefs ?? metadataPrefs ?? { ...DEFAULT_APPEARANCE_PREFS };
  }

  if (!data) {
    return localPrefs ?? metadataPrefs ?? { ...DEFAULT_APPEARANCE_PREFS };
  }

  const normalized = {
    ...normalizeAppearancePrefs(data),
    ...resolveAccent(user, localPrefs),
  };
  writeLocalAppearance(normalized, user.id);
  return normalized;
}

export async function persistUserAppearance(
  userId: string,
  prefs: AppAppearancePrefs,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<{ prefs: AppAppearancePrefs; syncedToDb: boolean }> {
  const normalized = normalizeAppearancePrefs(prefs);
  writeLocalAppearance(normalized, userId);

  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) => new AppearanceServiceError(message, "AUTH_USER_MISMATCH"),
  );

  const payload = {
    color_mode: normalized.colorMode,
    app_theme: normalized.appTheme,
    wallpaper_preset: normalized.wallpaperPreset,
    wallpaper_intensity: normalized.wallpaperIntensity,
  };

  const { error } = await client
    .from("profiles")
    .update(payload)
    .eq("id", userId);

  if (!error) {
    return { prefs: normalized, syncedToDb: true };
  }

  if (isSchemaMismatchError(error)) {
    try {
      if (typeof client.auth?.updateUser === "function") {
        await client.auth.updateUser({
          data: {
            codit_appearance: normalized,
          },
        });
      }
    } catch {
      // Fallback silencioso: já persistido localmente em localStorage.
    }
    return { prefs: normalized, syncedToDb: false };
  }

  throw new AppearanceServiceError(
    "Não foi possível salvar suas preferências de aparência na nuvem.",
    typeof (error as { code?: unknown }).code === "string"
      ? ((error as { code?: string }).code ?? undefined)
      : undefined,
  );
}

export const editorPrefsSchema = z.object({
  fontSize: z.union([
    z.literal(12),
    z.literal(13),
    z.literal(14),
    z.literal(16),
  ]),
  tabSize: z.union([z.literal(2), z.literal(4)]),
  lineWrapping: z.boolean(),
  lineNumbers: z.boolean(),
});

export function normalizeEditorPrefs(raw: unknown): EditorPrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_EDITOR_PREFS };
  }

  const record = raw as Record<string, unknown>;
  const fontRaw = Number(record.fontSize ?? record.font_size);
  const tabRaw = Number(record.tabSize ?? record.tab_size);
  const wrapRaw = record.lineWrapping ?? record.line_wrapping;
  const numbersRaw = record.lineNumbers ?? record.line_numbers;

  const fontSize: EditorFontSize = EDITOR_FONT_SIZES.includes(
    fontRaw as EditorFontSize,
  )
    ? (fontRaw as EditorFontSize)
    : DEFAULT_EDITOR_PREFS.fontSize;

  const tabSize: EditorTabSize = EDITOR_TAB_SIZES.includes(
    tabRaw as EditorTabSize,
  )
    ? (tabRaw as EditorTabSize)
    : DEFAULT_EDITOR_PREFS.tabSize;

  return {
    fontSize,
    tabSize,
    lineWrapping:
      typeof wrapRaw === "boolean"
        ? wrapRaw
        : DEFAULT_EDITOR_PREFS.lineWrapping,
    lineNumbers:
      typeof numbersRaw === "boolean"
        ? numbersRaw
        : DEFAULT_EDITOR_PREFS.lineNumbers,
  };
}

function getEditorStorageKey(userId?: string | null): string {
  return userId
    ? `${EDITOR_USER_STORAGE_PREFIX}${userId}`
    : EDITOR_GLOBAL_STORAGE_KEY;
}

export function readLocalEditorPrefs(
  userId?: string | null,
): EditorPrefs | null {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }

  try {
    const raw =
      (userId
        ? window.localStorage.getItem(getEditorStorageKey(userId))
        : null) ?? window.localStorage.getItem(EDITOR_GLOBAL_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return normalizeEditorPrefs(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeLocalEditorPrefs(
  prefs: EditorPrefs,
  userId?: string | null,
): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }

  const normalized = normalizeEditorPrefs(prefs);
  const serialized = JSON.stringify(normalized);

  try {
    window.localStorage.setItem(EDITOR_GLOBAL_STORAGE_KEY, serialized);
    if (userId) {
      window.localStorage.setItem(getEditorStorageKey(userId), serialized);
    }
  } catch {
    // Ignora falha de cota ou modo privado.
  }
}

export function readMetadataEditorPrefs(
  user: Pick<User, "user_metadata">,
): EditorPrefs | null {
  const metadata = user.user_metadata;
  if (!metadata || typeof metadata !== "object") {
    return null;
  }
  const candidate = (metadata as Record<string, unknown>).codit_editor_prefs;
  if (!candidate || typeof candidate !== "object") {
    return null;
  }
  return normalizeEditorPrefs(candidate);
}

function readUserScopedLocalEditorPrefs(userId: string): EditorPrefs | null {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(getEditorStorageKey(userId));
    if (!raw) {
      return null;
    }
    return normalizeEditorPrefs(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function resolveUserEditorPrefs(
  user: Pick<User, "id" | "user_metadata">,
): EditorPrefs {
  const userLocalPrefs = readUserScopedLocalEditorPrefs(user.id);
  const metadataPrefs = readMetadataEditorPrefs(user);
  const fallbackLocalPrefs = readLocalEditorPrefs(null);
  const resolved =
    userLocalPrefs ??
    metadataPrefs ??
    fallbackLocalPrefs ?? { ...DEFAULT_EDITOR_PREFS };
  writeLocalEditorPrefs(resolved, user.id);
  return resolved;
}

export async function persistUserEditorPrefs(
  userId: string,
  prefs: EditorPrefs,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<{ prefs: EditorPrefs; syncedToCloud: boolean }> {
  const normalized = normalizeEditorPrefs(prefs);
  writeLocalEditorPrefs(normalized, userId);

  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) => new AppearanceServiceError(message, "AUTH_USER_MISMATCH"),
  );

  try {
    if (typeof client.auth?.updateUser === "function") {
      const { error } = await client.auth.updateUser({
        data: {
          codit_editor_prefs: normalized,
        },
      });
      if (!error) {
        return { prefs: normalized, syncedToCloud: true };
      }
    }
  } catch {
    // Mantém persistência local por userId em caso de indisponibilidade.
  }

  return { prefs: normalized, syncedToCloud: false };
}
