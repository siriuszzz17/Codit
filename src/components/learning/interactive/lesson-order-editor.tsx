"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { CodeTokens } from "@/components/learning/interactive/lesson-blocks-editor";
import styles from "@/components/learning/interactive/interactive.module.css";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  composeOrderCode,
  restoreOrder,
  shuffledOrder,
} from "@/modules/learning/lesson-interaction";

/** Colunas de recuo da linha (tab = 4). O recuo vira padding para quebrar bem no celular. */
function indentOf(line: string): number {
  const leading = /^[ \t]*/.exec(line)?.[0] ?? "";
  return [...leading].reduce((total, char) => total + (char === "\t" ? 4 : 1), 0);
}

interface LessonOrderEditorProps {
  lines: readonly string[];
  language: string;
  seed: string;
  initialCode: string;
  disabled?: boolean;
  onChange: (code: string) => void;
}

export function LessonOrderEditor({
  lines,
  language,
  seed,
  initialCode,
  disabled = false,
  onChange,
}: LessonOrderEditorProps) {
  const { t } = useI18n();
  const [order, setOrder] = useState<number[]>(
    () => restoreOrder(lines, initialCode) ?? shuffledOrder(lines.length, seed),
  );
  const [dragging, setDragging] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const listRef = useRef<HTMLOListElement | null>(null);
  const rowRefs = useRef(new Map<number, HTMLLIElement>());
  const previousTops = useRef(new Map<number, number>());
  const pointer = useRef<{ id: number; line: number; startY: number; active: boolean } | null>(null);

  function snapshot() {
    previousTops.current = new Map(
      [...rowRefs.current.entries()].map(([line, element]) => [line, element.getBoundingClientRect().top]),
    );
  }

  // FLIP: cada linha desliza da posição antiga para a nova.
  useLayoutEffect(() => {
    const previous = previousTops.current;
    if (previous.size === 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [line, element] of rowRefs.current.entries()) {
      const before = previous.get(line);
      if (before === undefined || reduced) continue;
      const delta = before - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) continue;
      element.style.transition = "none";
      element.style.transform = `translateY(${delta}px)`;
      window.requestAnimationFrame(() => {
        element.style.transition = "transform 180ms var(--ease-out, ease-out)";
        element.style.transform = "";
      });
    }
    previousTops.current = new Map();
  }, [order]);

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= order.length) return;
    snapshot();
    const next = [...order];
    const [line] = next.splice(from, 1);
    next.splice(to, 0, line ?? 0);
    setOrder(next);
    setAnnouncement(t("lesson.order.moved", { n: String(to + 1) }));
    onChange(composeOrderCode(lines, next));
  }

  function targetIndexFor(clientY: number, line: number): number {
    const list = listRef.current;
    if (!list) return order.indexOf(line);
    const top = list.getBoundingClientRect().top;
    let index = 0;
    for (const other of order) {
      if (other === line) continue;
      const element = rowRefs.current.get(other);
      if (!element) continue;
      // offsetTop ignora o transform do FLIP: as posições não tremem durante a animação.
      const middle = top + element.offsetTop + element.offsetHeight / 2;
      if (clientY > middle) index += 1;
    }
    return index;
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLLIElement>, line: number) {
    if (disabled || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    pointer.current = { id: event.pointerId, line, startY: event.clientY, active: false };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLLIElement>) {
    const state = pointer.current;
    if (!state || state.id !== event.pointerId) return;
    if (!state.active) {
      if (Math.abs(event.clientY - state.startY) < 5) return;
      state.active = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(state.line);
    }
    const from = order.indexOf(state.line);
    const to = targetIndexFor(event.clientY, state.line);
    if (to !== from) move(from, to);
  }

  function endDrag() {
    pointer.current = null;
    setDragging(null);
  }

  return (
    <div className="space-y-3 p-3.5 sm:p-4">
      <ol ref={listRef} className={`relative space-y-1.5 ${styles.code}`} aria-label={t("lesson.order.listLabel")}>
        {order.map((line, position) => (
          <li
            key={line}
            ref={(element) => {
              if (element) rowRefs.current.set(line, element);
              else rowRefs.current.delete(line);
            }}
            onPointerDown={(event) => handlePointerDown(event, line)}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className={`${styles.row} ${dragging === line ? styles.rowDragging : ""}`}
          >
            <span className={styles.grip} aria-hidden="true">
              ⋮⋮
            </span>
            <span className={`${styles.lineNumber} hidden sm:block`} aria-hidden="true">
              {position + 1}
            </span>
            <span
              className={`${styles.lineText} ${styles.indented} min-w-0 flex-1`}
              style={{ "--indent": indentOf(lines[line] ?? "") } as CSSProperties}
            >
              {lines[line]?.trim() ? <CodeTokens text={(lines[line] ?? "").trimStart()} language={language} /> : " "}
            </span>
            <span className="flex flex-none gap-1">
              <button
                type="button"
                disabled={disabled || position === 0}
                onClick={() => move(position, position - 1)}
                aria-label={t("lesson.order.up", { n: String(position + 1) })}
                className="inline-flex h-7 w-7 items-center sm:h-8 sm:w-8 justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-30"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                type="button"
                disabled={disabled || position === order.length - 1}
                onClick={() => move(position, position + 1)}
                aria-label={t("lesson.order.down", { n: String(position + 1) })}
                className="inline-flex h-7 w-7 items-center sm:h-8 sm:w-8 justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-30"
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </span>
          </li>
        ))}
      </ol>
      {announcement ? null : <p className="text-xs text-[var(--text-muted)]">{t("lesson.order.hint")}</p>}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
