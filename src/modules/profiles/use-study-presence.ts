"use client";

import { useEffect } from "react";
import { useAuth } from "@/modules/auth/auth-provider";
import { getLessonLanguageMeta } from "@/modules/learning/lesson-language-meta";
import { PRESENCE_HEARTBEAT_MS } from "@/modules/profiles/presence";
import {
  buildStudyActivityName,
  publishStudyActivity,
  useStudyPresenceEnabled,
} from "@/modules/profiles/study-presence";

/**
 * Com a opção "Mostrar aos amigos o que estou estudando" ligada, publica a
 * lição aberta e a reenvia antes de vencer. Sair da lição ou desligar apaga.
 */
export function useStudyPresence(
  lesson: { language: string; title: string } | null | undefined,
): void {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const enabled = useStudyPresenceEnabled(userId);
  const name =
    enabled && lesson
      ? buildStudyActivityName(getLessonLanguageMeta(lesson.language).label, lesson.title)
      : "";

  useEffect(() => {
    if (!userId || !name) {
      return undefined;
    }
    void publishStudyActivity(userId, name);
    const timer = setInterval(() => void publishStudyActivity(userId, name), PRESENCE_HEARTBEAT_MS);
    return () => {
      clearInterval(timer);
      void publishStudyActivity(userId, null);
    };
  }, [userId, name]);
}
