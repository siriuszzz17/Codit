"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  LIVE_QUIZ_CODE_LENGTH,
  isValidJoinCode,
  normalizeJoinCode,
} from "@/modules/live-quiz/live-quiz-logic";

/**
 * Campo "Entrar com código" do quiz ao vivo. Sem `<form>` (pode ficar dentro de
 * outras telas): Enter ou o botão levam para `/quiz?codigo=`, que faz a entrada.
 */
export function LiveQuizJoinCard({
  initialCode = "",
  onJoin,
  busy = false,
  compact = false,
}: {
  initialCode?: string;
  onJoin?: (code: string) => void;
  busy?: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const inputId = useId();
  const [code, setCode] = useState(initialCode);
  const normalized = normalizeJoinCode(code);
  const valid = isValidJoinCode(normalized);

  function submit() {
    if (!valid || busy) return;
    if (onJoin) onJoin(normalized);
    else router.push(`/quiz?codigo=${normalized}`);
  }

  return (
    <div
      className={`space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${
        compact ? "p-4" : "p-4 sm:p-5"
      }`}
    >
      <label htmlFor={inputId} className="block text-xs font-medium text-[var(--text-secondary)]">
        {t("liveQuiz.join.label")}
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          value={code}
          maxLength={LIVE_QUIZ_CODE_LENGTH + 2}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          placeholder="HJK2M9"
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          className="min-h-11 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-base uppercase tracking-[0.2em] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
        <Button size="lg" disabled={!valid || busy} onClick={submit}>
          {t("liveQuiz.join.submit")}
        </Button>
      </div>
      {compact ? null : (
        <p className="text-xs text-[var(--text-muted)]">{t("liveQuiz.join.hint")}</p>
      )}
    </div>
  );
}
