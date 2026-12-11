"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LiveQuizHostView } from "@/components/live-quiz/live-quiz-host-view";
import { LiveQuizJoinCard } from "@/components/live-quiz/live-quiz-join-card";
import { LiveQuizPlayerView } from "@/components/live-quiz/live-quiz-player-view";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { isValidJoinCode, normalizeJoinCode } from "@/modules/live-quiz/live-quiz-logic";
import { joinLiveQuiz } from "@/modules/live-quiz/live-quiz-service";
import { uuidSchema } from "@/modules/social/social-schemas";

function JoinByCode({ code, userId }: { code: string; userId: string }) {
  const { t } = useI18n();
  const [quizId, setQuizId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    let cancelled = false;
    joinLiveQuiz(code, client)
      .then((id) => {
        if (!cancelled) setQuizId(id);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : t("liveQuiz.error"));
      });
    return () => {
      cancelled = true;
    };
  }, [code, t]);

  if (quizId) return <LiveQuizPlayerView quizId={quizId} userId={userId} />;
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-10">
      {error ? (
        <>
          <p role="alert" className="text-sm text-[var(--status-error)]">
            {error}
          </p>
          <LiveQuizJoinCard initialCode={code} />
        </>
      ) : (
        <p role="status" className="text-center text-[var(--text-secondary)]">
          {t("liveQuiz.player.joining")}
        </p>
      )}
    </main>
  );
}

export function LiveQuizPage() {
  const { t } = useI18n();
  const { user, isLoading } = useAuth();
  const params = useSearchParams();
  const hostParam = params.get("host");
  const codeParam = params.get("codigo");

  if (isLoading) {
    return (
      <p role="status" className="p-8 text-center text-[var(--text-secondary)]">
        {t("common.loading")}
      </p>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-center">
        <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          {t("liveQuiz.signInTitle")}
        </h1>
        <Link
          href="/auth"
          className="mt-4 inline-flex min-h-11 items-center rounded-md bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-primary-fg)]"
        >
          {t("classroom.signIn")}
        </Link>
      </main>
    );
  }

  if (hostParam && uuidSchema.safeParse(hostParam).success) {
    return <LiveQuizHostView quizId={hostParam} userId={user.id} />;
  }

  const code = codeParam ? normalizeJoinCode(codeParam) : "";
  if (isValidJoinCode(code)) {
    return <JoinByCode code={code} userId={user.id} />;
  }

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-10">
      <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
        {t("liveQuiz.title")}
      </h1>
      <LiveQuizJoinCard initialCode={code} />
      <Link
        href="/turmas"
        className="inline-flex min-h-11 items-center text-sm text-[var(--accent-primary)] hover:underline"
      >
        {t("liveQuiz.toClassrooms")}
      </Link>
    </main>
  );
}
