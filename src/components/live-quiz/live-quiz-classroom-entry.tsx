"use client";

import { useState } from "react";
import { LiveQuizCreatePanel } from "@/components/live-quiz/live-quiz-create-panel";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/modules/i18n/i18n-provider";

/** Atalho do professor na turma: abre o montador do quiz ao vivo. */
export function LiveQuizClassroomEntry({ classroomId }: { classroomId: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-[60ch] text-sm text-[var(--text-secondary)]">
          {t("liveQuiz.classroomEntryHint")}
        </p>
        <Button
          variant={open ? "ghost" : "secondary"}
          size="md"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t("common.close") : t("liveQuiz.title")}
        </Button>
      </div>
      {open ? <LiveQuizCreatePanel classroomId={classroomId} /> : null}
    </div>
  );
}
