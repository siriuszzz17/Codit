"use client";

import Link from "next/link";
import {
  HeroChallenge,
  HomeHeroActions,
  HomeLearningProgressSlot,
} from "@/components/home/hero-workbench";
import type { TranslationKey } from "@/modules/i18n/dictionaries/pt-br";
import { useI18n } from "@/modules/i18n/i18n-provider";

const HOW_IT_WORKS: ReadonlyArray<{ title: TranslationKey; description: TranslationKey }> = [
  { title: "home.how.step1.title", description: "home.how.step1.description" },
  { title: "home.how.step2.title", description: "home.how.step2.description" },
  { title: "home.how.step3.title", description: "home.how.step3.description" },
];

const BEYOND_LESSONS: ReadonlyArray<{
  title: TranslationKey;
  description: TranslationKey;
  linkLabel: TranslationKey;
  href: string;
}> = [
  {
    title: "home.beyond.projects.title",
    description: "home.beyond.projects.description",
    linkLabel: "home.beyond.projects.link",
    href: "/projetos",
  },
  {
    title: "home.beyond.community.title",
    description: "home.beyond.community.description",
    linkLabel: "home.beyond.community.link",
    href: "/comunidade",
  },
  {
    title: "home.beyond.certificates.title",
    description: "home.beyond.certificates.description",
    linkLabel: "home.beyond.certificates.link",
    href: "/certificado",
  },
];

export function HomeContent() {
  const { t } = useI18n();

  return (
    <div className="flex w-full flex-col gap-14 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <main className="space-y-16">
        {/* Quem já tem conta vê primeiro onde parou (vazio para visitantes) */}
        <HomeLearningProgressSlot />

        <section
          aria-labelledby="hero-title"
          className="grid items-center gap-8 lg:grid-cols-[1.04fr_0.96fr] lg:gap-12"
        >
          <div className="min-w-0 space-y-5">
            <h1
              id="hero-title"
              className="font-display max-w-[18ch] text-3xl font-semibold leading-[1.1] tracking-[-0.025em] text-[var(--text-primary)] md:text-5xl"
            >
              {t("home.hero.title")}
            </h1>

            <p className="max-w-[52ch] text-base leading-relaxed text-[var(--text-secondary)]">
              {t("home.hero.lead")}
            </p>

            <HomeHeroActions />
          </div>

          <HeroChallenge />
        </section>

        <section aria-labelledby="how-title" className="space-y-6">
          <h2
            id="how-title"
            className="font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-2xl"
          >
            {t("home.how.title")}
          </h2>
          <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
            {HOW_IT_WORKS.map((step, index) => (
              <li key={step.title} className="space-y-2">
                <span
                  aria-hidden="true"
                  className="font-display text-3xl font-semibold text-[var(--accent-primary)]"
                >
                  {index + 1}
                </span>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {t(step.title)}
                </h3>
                <p className="max-w-[40ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                  {t(step.description)}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="teachers-title"
          className="grid gap-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center"
        >
          <div className="space-y-3">
            <h2
              id="teachers-title"
              className="font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-2xl"
            >
              {t("home.teachers.title")}
            </h2>
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              {t("home.teachers.description")}
            </p>
          </div>
          <Link
            href="/turmas"
            className="inline-flex min-h-11 items-center justify-center self-start rounded-md border border-[var(--border-strong)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] lg:self-center"
          >
            {t("home.teachers.cta")}
          </Link>
        </section>

        <section aria-labelledby="beyond-title" className="space-y-6">
          <h2
            id="beyond-title"
            className="font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-2xl"
          >
            {t("home.beyond.title")}
          </h2>
          <ul className="grid gap-6 divide-y divide-[var(--border-subtle)] md:grid-cols-3 md:gap-8 md:divide-y-0">
            {BEYOND_LESSONS.map((item) => (
              <li key={item.title} className="space-y-2 pt-6 first:pt-0 md:pt-0">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {t(item.title)}
                </h3>
                <p className="max-w-[40ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                  {t(item.description)}
                </p>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
                >
                  {t(item.linkLabel)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-5 text-sm text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
        <p>{t("home.footer.tagline")}</p>
        <p>{t("home.footer.platforms")}</p>
      </footer>
    </div>
  );
}
