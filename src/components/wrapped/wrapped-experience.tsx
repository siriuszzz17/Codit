"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { ShareCardButton } from "@/components/share/share-card-button";
import { SignInGate } from "@/components/ui/sign-in-gate";
import type { YearInReviewRpcResult } from "@/lib/supabase/database.types";
import { useAuth } from "@/modules/auth/auth-provider";
import { useI18n } from "@/modules/i18n/i18n-provider";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { getMyYearInReview } from "@/modules/sharing/sharing-service";
import { buildWrappedShareModel } from "@/modules/sharing/share-models";
import {
  buildWrappedSlides,
  isWrappedSeason,
  wrappedYear,
  type WrappedSlide,
} from "@/modules/sharing/year-slides";

const SLIDE_MS = 6000;
const TICK_MS = 100;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

export function WrappedExperience() {
  const { t } = useI18n();
  const { user, profile, isLoading } = useAuth();
  const now = useMemo(() => new Date(), []);
  const year = wrappedYear(now);
  const season = isWrappedSeason(now);

  if (isLoading) {
    return (
      <main className="mx-auto flex min-h-[60dvh] w-full max-w-md items-center justify-center px-4">
        <p role="status" className="text-sm text-[var(--text-secondary)]">{t("common.loading")}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <SignInGate title={t("wrapped.gate.title")} description={t("wrapped.gate.body")} headingLevel="h1" />
      </main>
    );
  }

  if (!season) {
    return (
      <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <OctopyBadge size={64} variant="default" />
        <h1 className="font-display text-xl font-semibold text-[var(--text-primary)]">{t("wrapped.offseason.title")}</h1>
        <p className="text-sm text-[var(--text-secondary)]">{t("wrapped.offseason.body")}</p>
        <Link href="/conta" className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)]">
          {t("wrapped.back")}
        </Link>
      </main>
    );
  }

  return <WrappedStories year={year} username={profile?.username ?? ""} />;
}

function WrappedStories({ year, username }: { year: number; username: string }) {
  const { t, formatNumber } = useI18n();
  const reducedMotion = usePrefersReducedMotion();
  const [review, setReview] = useState<YearInReviewRpcResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMyYearInReview(year)
      .then((data) => {
        if (!cancelled) setReview(data);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [year]);

  const slides = useMemo(() => (review ? buildWrappedSlides(review, formatNumber) : []), [review, formatNumber]);
  const last = slides.length - 1;
  const autoplay = !reducedMotion && !holding && review !== null && index < last;

  const goTo = useCallback(
    (next: number) => {
      setIndex(Math.min(Math.max(next, 0), Math.max(last, 0)));
      setElapsed(0);
    },
    [last],
  );

  useEffect(() => {
    if (!autoplay) return;
    const timer = setInterval(() => {
      setElapsed((value) => {
        const next = value + TICK_MS;
        if (next >= SLIDE_MS) {
          setIndex((current) => Math.min(current + 1, last));
          return 0;
        }
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [autoplay, last]);

  useEffect(() => {
    rootRef.current?.focus();
  }, [review]);

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowRight" || event.key === " " || event.key === "Enter") {
      if (event.target !== event.currentTarget && event.key !== "ArrowRight") return;
      event.preventDefault();
      goTo(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(index - 1);
    }
  }

  function startHold() {
    holdTimer.current = setTimeout(() => setHolding(true), 180);
  }

  function endHold() {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHolding(false);
  }

  useEffect(() => () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
  }, []);

  if (failed) {
    return (
      <main className="mx-auto flex min-h-[60dvh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert" className="text-sm text-[var(--text-secondary)]">{t("wrapped.error")}</p>
        <Link href="/conta" className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)]">
          {t("wrapped.back")}
        </Link>
      </main>
    );
  }

  if (!review) {
    return (
      <main className="mx-auto flex min-h-[60dvh] w-full max-w-md items-center justify-center px-4">
        <p role="status" className="text-sm text-[var(--text-secondary)]">{t("wrapped.loading")}</p>
      </main>
    );
  }

  const slide = slides[index];
  const isLast = index === last;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col px-3 py-4 sm:py-8">
      <div
        ref={rootRef}
        tabIndex={0}
        role="region"
        aria-roledescription="carousel"
        aria-label={t("wrapped.region", { year })}
        onKeyDown={handleKeyDown}
        className="relative flex min-h-[78dvh] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
      >
        <div className="flex gap-1 px-3 pt-3" aria-hidden="true">
          {slides.map((entry, position) => (
            <span key={entry.id} className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <span
                className="block h-full bg-[var(--accent-primary)]"
                style={{
                  width: position < index ? "100%" : position === index ? `${reducedMotion ? 100 : Math.min(100, (elapsed / SLIDE_MS) * 100)}%` : "0%",
                }}
              />
            </span>
          ))}
        </div>

        <div className="flex items-center justify-between px-3 pt-2">
          <p className="font-mono text-xs text-[var(--text-muted)]" aria-live="polite">
            {t("wrapped.counter", { current: index + 1, total: slides.length })}
          </p>
          <Link
            href="/conta"
            aria-label={t("wrapped.close")}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </Link>
        </div>

        <div
          className="relative flex flex-1 flex-col items-center justify-center gap-5 px-6 pb-6 text-center"
          onPointerDown={startHold}
          onPointerUp={endHold}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
        >
          {slide ? <SlideBody slide={slide} /> : null}
          {isLast ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <ShareCardButton
                variant="primary"
                label={t("wrapped.share.button")}
                title={t("wrapped.share.dialog")}
                fileBase={`codit-retrospectiva-${year}`}
                text={t("wrapped.share.text", { year })}
                buildModel={() => buildWrappedShareModel(review, username, t, formatNumber)}
              />
              <Link
                href="/conta"
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] sm:min-h-9"
              >
                {t("wrapped.back")}
              </Link>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-2 py-1">
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            aria-label={t("wrapped.prev")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            {t("wrapped.prev")}
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            disabled={isLast}
            aria-label={t("wrapped.next")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
          >
            {t("wrapped.next")}
          </button>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-[var(--text-muted)]">
        {reducedMotion ? t("wrapped.hint.manual") : t("wrapped.hint.hold")}
      </p>
    </main>
  );
}

function SlideBody({ slide }: { slide: WrappedSlide }) {
  const { t } = useI18n();
  const params: Record<string, string | number> = { ...slide.params };
  if (typeof params.weekdayKey === "string" && params.weekdayKey) {
    params.weekday = t(params.weekdayKey as TranslationKey);
  }
  const showOctopy = slide.kind === "intro" || slide.kind === "outro";

  return (
    <>
      {showOctopy ? <OctopyBadge size={72} variant={slide.kind === "intro" ? "default" : "happy"} /> : null}
      <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
        {t(slide.titleKey, params)}
      </h1>
      {slide.value ? (
        <p className="break-words font-mono text-5xl font-semibold text-[var(--accent-primary)] sm:text-6xl">
          {slide.value}
        </p>
      ) : null}
      {slide.valueLabelKey ? (
        <p className="text-sm text-[var(--text-secondary)]">{t(slide.valueLabelKey, params)}</p>
      ) : null}
      {slide.bodyKey ? (
        <p className="max-w-[34ch] text-base leading-relaxed text-[var(--text-secondary)]">{t(slide.bodyKey, params)}</p>
      ) : null}
    </>
  );
}
