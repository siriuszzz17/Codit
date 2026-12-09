"use client";

import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { tokenizeCodeLine, type CodeToken } from "@/components/learning/interactive/code-tokens";
import styles from "@/components/learning/interactive/interactive.module.css";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  composeBlocksCode,
  listSlotIndexes,
  restoreBlocksPlacement,
  shuffledOrder,
  splitTemplateLines,
} from "@/modules/learning/lesson-interaction";

const TOKEN_CLASS: Record<CodeToken["kind"], string | undefined> = {
  plain: undefined,
  keyword: styles.tkKeyword,
  string: styles.tkString,
  number: styles.tkNumber,
  comment: styles.tkComment,
};

export function CodeTokens({ text, language }: { text: string; language: string }) {
  return (
    <>
      {tokenizeCodeLine(text, language).map((token, index) => (
        <span key={index} className={TOKEN_CLASS[token.kind]}>
          {token.text}
        </span>
      ))}
    </>
  );
}

interface DragState {
  chip: number;
  fromSlot: number | null;
  x: number;
  y: number;
  overSlot: number | null;
}

interface LessonBlocksEditorProps {
  template: string;
  chips: readonly string[];
  language: string;
  /** Semente do embaralhamento dos blocos (slug da lição). */
  seed: string;
  /** Código salvo (best_code) para recuperar as escolhas anteriores. */
  initialCode: string;
  disabled?: boolean;
  onChange: (code: string, missing: number) => void;
}

export function LessonBlocksEditor({
  template,
  chips,
  language,
  seed,
  initialCode,
  disabled = false,
  onChange,
}: LessonBlocksEditorProps) {
  const { t } = useI18n();
  const slotCount = useMemo(() => listSlotIndexes(template).length, [template]);
  const lines = useMemo(() => splitTemplateLines(template), [template]);
  const trayOrder = useMemo(() => shuffledOrder(chips.length, `${seed}:chips`), [chips.length, seed]);

  const [placement, setPlacement] = useState<(number | null)[]>(
    () => restoreBlocksPlacement(template, chips, initialCode) ?? Array.from({ length: slotCount }, () => null),
  );
  const [targetSlot, setTargetSlot] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const pointerStart = useRef<{ x: number; y: number; chip: number; fromSlot: number | null; id: number } | null>(null);
  const suppressClick = useRef(false);

  const used = new Set(placement.filter((value): value is number => value !== null));
  const missing = placement.filter((value) => value === null).length;

  function commit(next: (number | null)[], message: string) {
    setPlacement(next);
    setAnnouncement(message);
    onChange(composeBlocksCode(template, chips, next), next.filter((value) => value === null).length);
  }

  function place(chip: number, slot: number) {
    const next = placement.map((value) => (value === chip ? null : value));
    next[slot] = chip;
    commit(next, t("lesson.blocks.placed", { chip: chips[chip] ?? "", n: String(slot + 1) }));
    setTargetSlot(null);
  }

  function clearSlot(slot: number) {
    const next = [...placement];
    next[slot] = null;
    commit(next, t("lesson.blocks.removed", { n: String(slot + 1) }));
  }

  function handleChipClick(chip: number) {
    if (disabled || suppressClick.current) return;
    if (used.has(chip)) return;
    const firstEmpty = placement.findIndex((value) => value === null);
    const slot = targetSlot ?? (firstEmpty >= 0 ? firstEmpty : null);
    if (slot === null) {
      setAnnouncement(t("lesson.blocks.full"));
      return;
    }
    place(chip, slot);
  }

  function handleSlotClick(slot: number) {
    if (disabled || suppressClick.current) return;
    if (placement[slot] !== null && placement[slot] !== undefined) {
      clearSlot(slot);
      setTargetSlot(slot);
      return;
    }
    setTargetSlot((current) => (current === slot ? null : slot));
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>, chip: number, fromSlot: number | null) {
    if (disabled || event.button !== 0) return;
    suppressClick.current = false;
    pointerStart.current = { x: event.clientX, y: event.clientY, chip, fromSlot, id: event.pointerId };
  }

  function slotAt(x: number, y: number): number | null {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-codit-slot]");
    if (!element) return null;
    const value = Number(element.dataset.coditSlot);
    return Number.isInteger(value) ? value : null;
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLElement>) {
    const start = pointerStart.current;
    if (!start || start.id !== event.pointerId) return;
    if (!drag) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      suppressClick.current = true;
    }
    setDrag({
      chip: start.chip,
      fromSlot: start.fromSlot,
      x: event.clientX,
      y: event.clientY,
      overSlot: slotAt(event.clientX, event.clientY),
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLElement>) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!drag || !start) {
      return;
    }
    const target = slotAt(event.clientX, event.clientY);
    setDrag(null);
    if (target !== null) {
      place(drag.chip, target);
    } else if (drag.fromSlot !== null) {
      clearSlot(drag.fromSlot);
    }
    // O click que o navegador dispara logo depois do arraste não deve contar.
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
  }

  function handlePointerCancel() {
    pointerStart.current = null;
    setDrag(null);
    suppressClick.current = false;
  }

  const dragHandlers = (chip: number, fromSlot: number | null) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => handlePointerDown(event, chip, fromSlot),
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerCancel,
  });

  return (
    <div className="space-y-3 p-3.5 sm:p-4">
      <div
        className={`overflow-x-auto rounded-lg border border-[var(--border-subtle)] codit-code-surface bg-[var(--bg-code)] py-2 pr-3 ${styles.code}`}
        aria-label={t("lesson.blocks.codeLabel")}
        role="group"
      >
        {lines.map((segments, lineIndex) => (
          <div key={lineIndex} className={styles.line}>
            <span className={styles.lineNumber} aria-hidden="true">
              {lineIndex + 1}
            </span>
            <span className={styles.lineText}>
              {segments.length === 0 ? " " : null}
              {segments.map((segment, segmentIndex) => {
                if (segment.type === "text") {
                  return <CodeTokens key={segmentIndex} text={segment.value} language={language} />;
                }
                const chip = placement[segment.index];
                const filled = chip !== null && chip !== undefined;
                const isTarget = drag ? drag.overSlot === segment.index : targetSlot === segment.index;
                return (
                  <button
                    key={`slot-${segment.index}-${chip ?? "empty"}`}
                    type="button"
                    data-codit-slot={segment.index}
                    disabled={disabled}
                    onClick={() => handleSlotClick(segment.index)}
                    {...(filled ? dragHandlers(chip, segment.index) : {})}
                    aria-label={
                      filled
                        ? t("lesson.blocks.slotFilled", { n: String(segment.index + 1), value: chips[chip] ?? "" })
                        : t("lesson.blocks.slotEmpty", { n: String(segment.index + 1) })
                    }
                    aria-pressed={!filled ? targetSlot === segment.index : undefined}
                    className={[
                      styles.slot,
                      filled && styles.slotFilled,
                      isTarget && styles.slotTarget,
                      !filled && !drag && targetSlot === null && missing > 0 && styles.slotReady,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {filled ? <CodeTokens text={chips[chip] ?? ""} language={language} /> : " "}
                  </button>
                );
              })}
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">{t("lesson.blocks.tray")}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {missing > 0
              ? t("lesson.blocks.missing", { count: String(missing) })
              : t("lesson.blocks.complete")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("lesson.blocks.tray")}>
          {trayOrder.map((chip) => {
            const isUsed = used.has(chip);
            return (
              <button
                key={chip}
                type="button"
                disabled={disabled || isUsed}
                aria-hidden={isUsed || undefined}
                tabIndex={isUsed ? -1 : undefined}
                onClick={() => handleChipClick(chip)}
                {...(isUsed ? {} : dragHandlers(chip, null))}
                className={[
                  styles.chip,
                  isUsed && styles.chipUsed,
                  drag?.chip === chip && styles.chipDragging,
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <CodeTokens text={chips[chip] ?? ""} language={language} />
              </button>
            );
          })}
        </div>
        {announcement ? null : <p className="text-xs text-[var(--text-muted)]">{t("lesson.blocks.hint")}</p>}
      </div>

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {drag ? (
        <span className={`${styles.chip} ${styles.ghost}`} style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          <CodeTokens text={chips[drag.chip] ?? ""} language={language} />
        </span>
      ) : null}
    </div>
  );
}
