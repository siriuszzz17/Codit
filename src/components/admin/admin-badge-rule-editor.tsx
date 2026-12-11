"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { emitAppToast } from "@/lib/app-toast";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  BADGE_RULE_KINDS,
  badgeAutoRuleSchema,
  parseBadgeAutoRule,
  type BadgeAutoRule,
  type BadgeRuleKind,
} from "@/modules/gamification/badge-rule";
import {
  applyBadgeRule,
  previewBadgeRule,
  saveBadgeRule,
} from "@/modules/gamification/badge-rule-service";

export interface AdminBadgeRuleEditorProps {
  badgeId: string;
  initialRule: unknown;
  onSaved: (rule: BadgeAutoRule | null) => void;
}

/** Regra automática de um emblema: critério, mínimo, prévia e aplicação. Sem `<form>` (vive dentro do formulário do emblema). */
export function AdminBadgeRuleEditor({ badgeId, initialRule, onSaved }: AdminBadgeRuleEditorProps) {
  const { t } = useI18n();
  const stored = parseBadgeAutoRule(initialRule);
  const [kind, setKind] = useState<BadgeRuleKind | "">(stored?.kind ?? "");
  const [threshold, setThreshold] = useState(stored ? String(stored.threshold) : "");
  const [savedRule, setSavedRule] = useState<BadgeAutoRule | null>(stored);
  const [preview, setPreview] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const draft = kind
    ? badgeAutoRuleSchema.safeParse({ kind, threshold: Number(threshold) })
    : null;
  const valid = draft?.success ? draft.data : null;
  const dirty =
    (valid?.kind ?? null) !== (savedRule?.kind ?? null) ||
    (valid?.threshold ?? null) !== (savedRule?.threshold ?? null);

  async function run(action: () => Promise<void>) {
    if (!getSupabaseClient()) return;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("gamePlus.badgeRule.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="space-y-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
      <legend className="px-1 text-xs font-medium text-[var(--text-secondary)]">
        {t("gamePlus.badgeRule.title")}
      </legend>
      <p className="text-[11px] text-[var(--text-muted)] text-pretty">{t("gamePlus.badgeRule.hint")}</p>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_96px]">
        <div className="space-y-1">
          <label htmlFor={`rule-kind-${badgeId}`} className="block text-xs text-[var(--text-secondary)]">
            {t("gamePlus.badgeRule.kindLabel")}
          </label>
          <select
            id={`rule-kind-${badgeId}`}
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as BadgeRuleKind | "");
              setPreview(null);
            }}
            className="min-h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            <option value="">{t("gamePlus.badgeRule.none")}</option>
            {BADGE_RULE_KINDS.map((item) => (
              <option key={item} value={item}>
                {t(`gamePlus.badgeRule.kind.${item}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={`rule-threshold-${badgeId}`} className="block text-xs text-[var(--text-secondary)]">
            {t("gamePlus.badgeRule.thresholdLabel")}
          </label>
          <input
            id={`rule-threshold-${badgeId}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={100000}
            value={threshold}
            disabled={!kind}
            onChange={(event) => {
              setThreshold(event.target.value);
              setPreview(null);
            }}
            className="min-h-10 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 font-mono text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
          />
        </div>
      </div>

      {kind && !valid ? (
        <p role="alert" className="text-xs text-[var(--status-error)]">
          {t("gamePlus.badgeRule.invalid")}
        </p>
      ) : null}

      {preview !== null ? (
        <p className="text-xs text-[var(--text-secondary)]" aria-live="polite">
          {preview === 1
            ? t("gamePlus.badgeRule.previewOne")
            : t("gamePlus.badgeRule.preview", { count: preview })}
        </p>
      ) : null}
      {message ? (
        <p role="status" className="text-xs text-[var(--text-secondary)]">
          {message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || !valid}
          onClick={() =>
            void run(async () => {
              if (valid) setPreview(await previewBadgeRule(valid));
            })
          }
        >
          {t("gamePlus.badgeRule.previewBtn")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy || !dirty || (Boolean(kind) && !valid)}
          onClick={() =>
            void run(async () => {
              await saveBadgeRule(badgeId, valid);
              setSavedRule(valid);
              onSaved(valid);
              setMessage(t("gamePlus.badgeRule.saved"));
            })
          }
        >
          {t("gamePlus.badgeRule.save")}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy || dirty || !savedRule}
          onClick={() =>
            void run(async () => {
              const count = await applyBadgeRule(badgeId);
              const text =
                count === 0
                  ? t("gamePlus.badgeRule.appliedNone")
                  : count === 1
                    ? t("gamePlus.badgeRule.appliedOne")
                    : t("gamePlus.badgeRule.applied", { count });
              setMessage(text);
              emitAppToast({ tone: "success", title: t("gamePlus.badgeRule.apply"), detail: text });
            })
          }
        >
          {t("gamePlus.badgeRule.apply")}
        </Button>
      </div>
    </fieldset>
  );
}
