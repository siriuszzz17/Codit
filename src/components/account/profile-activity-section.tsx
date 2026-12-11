"use client";

import Link from "next/link";
import { StudyHeatmap } from "@/components/social/study-heatmap";
import { useI18n } from "@/modules/i18n/i18n-provider";
import { isWrappedSeason, wrappedYear } from "@/modules/sharing/year-slides";

/** Mapa de calor próprio e, de 1/dez a 31/jan, o convite para a retrospectiva. */
export function ProfileActivitySection({ userId }: { userId: string }) {
  const { t } = useI18n();
  const now = new Date();
  const season = isWrappedSeason(now);

  return (
    <div className="space-y-4">
      <StudyHeatmap userId={userId} isOwnProfile />
      {season ? (
        <div className="codit-panel flex flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-5">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
              {t("wrapped.entry.title", { year: wrappedYear(now) })}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">{t("wrapped.entry.body")}</p>
          </div>
          <Link
            href="/retrospectiva"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-accent-soft px-4 py-2 text-xs font-semibold text-[var(--accent-primary-hover)] transition-colors hover:border-[var(--accent-primary)] sm:min-h-10"
          >
            {t("wrapped.entry.cta")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
