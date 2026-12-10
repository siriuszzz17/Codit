"use client";

import { useMemo } from "react";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  changedVariables,
  collectOutput,
  describeExplainerType,
  formatExplainerValue,
  type ExplainerScenario,
  type ExplainerValue,
} from "@/modules/learning/lesson-explainer";
import { parseInlineMarkdown } from "@/modules/learning/lesson-markdown";

/** Texto curto com `código` e **negrito** (as falas do Octopy). */
export function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInlineMarkdown(text).map((token, index) =>
        token.type === "code" ? (
          <code
            key={index}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 py-px font-mono text-[0.86em] text-[var(--text-primary)]"
          >
            {token.value}
          </code>
        ) : token.type === "strong" ? (
          <strong key={index} className="font-semibold text-[var(--text-primary)]">
            {token.value}
          </strong>
        ) : (
          <span key={index}>{token.value}</span>
        ),
      )}
    </>
  );
}

function ValueView({ value, changed }: { value: ExplainerValue; changed: boolean }) {
  if (value.t === "list") {
    return (
      <span className="flex flex-wrap gap-1" data-changed={changed || undefined}>
        {value.v.length === 0 ? (
          <span className="codit-explainer-value font-mono text-xs">[ ]</span>
        ) : (
          value.v.map((item, index) => (
            <span key={index} className="inline-flex flex-col items-center">
              <span className="codit-explainer-value font-mono text-xs">{formatExplainerValue(item)}</span>
              <span className="codit-num mt-0.5 text-[10px] text-[var(--text-muted)]">{index}</span>
            </span>
          ))
        )}
      </span>
    );
  }
  if (value.t === "obj" || value.t === "dict") {
    return (
      <span className="block rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1.5">
        {value.t === "obj" ? (
          <span className="mb-1 block text-[11px] font-semibold text-[var(--accent-primary)]">{value.cls}</span>
        ) : null}
        {value.v.length === 0 ? (
          <span className="text-[11px] text-[var(--text-muted)]">vazio</span>
        ) : (
          <span className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
            {value.v.map(([key, item]) => (
              <span key={key} className="contents">
                <span className="font-mono text-[11px] text-[var(--text-secondary)]">{key}</span>
                <span className="codit-explainer-value justify-self-start font-mono text-[11px]">
                  {formatExplainerValue(item)}
                </span>
              </span>
            ))}
          </span>
        )}
      </span>
    );
  }
  return <span className="codit-explainer-value font-mono text-xs">{formatExplainerValue(value)}</span>;
}

export function ScenarioView({
  scenario,
  index,
}: {
  scenario: ExplainerScenario;
  index: number;
}) {
  const { t } = useI18n();
  const lines = useMemo(() => scenario.code.split("\n"), [scenario.code]);
  const step = index >= 0 ? scenario.steps[index] : undefined;
  const previous = index > 0 ? scenario.steps[index - 1] : undefined;
  const changed = step ? changedVariables(previous, step) : new Set<string>();
  const output = collectOutput(scenario.steps, index);
  const newOutputCount = step?.o ? step.o.replace(/\n$/, "").split("\n").length : 0;
  const visited = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < index; i += 1) {
      const line = scenario.steps[i]?.l;
      if (line) set.add(line);
    }
    return set;
  }, [scenario.steps, index]);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* Código: a linha que acabou de rodar fica destacada */}
      <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)]">
        <p className="border-b border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
          {t("lesson.explainer.code")}
        </p>
        <ol className="overflow-x-auto py-2 font-mono text-[13px] leading-6" aria-label={t("lesson.explainer.code")}>
          {lines.map((line, lineIndex) => {
            const number = lineIndex + 1;
            const active = step?.l === number;
            return (
              <li
                key={lineIndex}
                aria-current={active ? "step" : undefined}
                data-active={active || undefined}
                className={`codit-explainer-line flex min-w-max items-center pr-4 ${
                  active ? "bg-[var(--accent-soft)]" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`codit-num w-10 shrink-0 select-none pr-3 text-right text-xs ${
                    active ? "font-bold text-[var(--accent-primary)]" : visited.has(number) ? "text-[var(--text-secondary)]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {active ? (
                    <svg width="10" height="10" viewBox="0 0 10 10" className="ml-auto inline-block" fill="currentColor">
                      <path d="M2 1.2v7.6a.6.6 0 0 0 .9.5l6-3.8a.6.6 0 0 0 0-1L2.9.7a.6.6 0 0 0-.9.5Z" />
                    </svg>
                  ) : (
                    number
                  )}
                </span>
                <span className={`whitespace-pre ${active ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]"}`}>
                  {line || " "}
                </span>
                {active && step?.k === "call" ? (
                  <span className="ml-3 rounded-full bg-[var(--accent-primary)] px-2 py-px font-sans text-[10px] font-bold text-[var(--accent-primary-fg)]">
                    {t("lesson.explainer.calling")}
                  </span>
                ) : null}
                {active && step?.k === "return" && step.r ? (
                  <span className="ml-3 rounded-full border border-[var(--status-success)] px-2 py-px font-sans text-[10px] font-bold text-[var(--status-success)]">
                    {t("lesson.explainer.returns", { value: formatExplainerValue(step.r) })}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {/* Memória: uma caixa por variável, agrupadas por chamada de função */}
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">{t("lesson.explainer.memory")}</p>
          {!step ? (
            <p className="mt-2 text-xs text-[var(--text-muted)]">{t("lesson.explainer.memoryEmpty")}</p>
          ) : (
            <div className="mt-2 space-y-2">
              {step.f.map((frame, depth) => {
                const isInner = depth === step.f.length - 1 && depth > 0;
                return (
                  <div
                    key={`${depth}-${frame.name}`}
                    className={`codit-explainer-frame rounded-md border p-2 ${
                      isInner
                        ? "border-[var(--accent-primary)] bg-[var(--bg-surface)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <p className="mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      {depth === 0 ? t("lesson.explainer.mainFrame") : t("lesson.explainer.callFrame", { name: frame.name })}
                    </p>
                    {frame.vars.length === 0 ? (
                      <p className="text-[11px] text-[var(--text-muted)]">{t("lesson.explainer.memoryEmpty")}</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {frame.vars.map(([name, value]) => {
                          const isChanged = changed.has(`${depth}:${name}`);
                          return (
                            <li
                              key={name}
                              data-changed={isChanged || undefined}
                              className="codit-explainer-var grid grid-cols-[minmax(4.5rem,auto)_1fr] items-start gap-2 rounded-md px-1.5 py-1"
                            >
                              <span className="truncate pt-0.5 font-mono text-xs font-semibold text-[var(--text-primary)]">{name}</span>
                              <span className="min-w-0">
                                <ValueView key={JSON.stringify(value)} value={value} changed={isChanged} />
                                <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">{describeExplainerType(value)}</span>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Saída: o que o print mostrou até aqui */}
        <div className="rounded-lg border border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)] p-3">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">{t("lesson.explainer.output")}</p>
          {output.length === 0 ? (
            <p className="mt-1.5 font-mono text-xs text-[var(--text-muted)]">{t("lesson.explainer.outputEmpty")}</p>
          ) : (
            <ol className="mt-1.5 space-y-0.5 font-mono text-xs text-[var(--text-primary)]">
              {output.map((line, lineIndex) => (
                <li
                  key={lineIndex}
                  className={lineIndex >= output.length - newOutputCount ? "codit-explainer-out-new" : undefined}
                >
                  {line || " "}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
