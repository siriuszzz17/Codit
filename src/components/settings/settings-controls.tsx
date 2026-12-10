"use client";

import { useId, type ReactNode } from "react";

export function SettingsPanel({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="codit-panel space-y-4 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2
            id={headingId}
            className="text-base font-bold text-[var(--text-primary)] sm:text-lg"
          >
            {title}
          </h2>
          {description ? (
            <p className="text-xs text-[var(--text-secondary)] sm:text-sm">{description}</p>
          ) : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function SettingsGroupTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="border-b border-[var(--border-subtle)] pb-1.5 text-xs font-bold text-[var(--text-primary)]">
      {children}
    </h3>
  );
}

export function ToggleRow({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const labelId = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3.5 py-3">
      <div className="min-w-0 space-y-0.5">
        <p id={labelId} className="text-sm font-semibold text-[var(--text-primary)]">
          {label}
        </p>
        {description ? (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{description}</p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]" : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-300 [transition-timing-function:var(--ease-spring)] ${
            checked ? "translate-x-5" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

export function SliderRow({
  label,
  description,
  value,
  min,
  max,
  step = 5,
  unit = "%",
  disabled = false,
  onChange,
}: {
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const inputId = useId();
  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-[var(--text-primary)]"
        >
          {label}
        </label>
        <span className="font-mono text-xs text-[var(--text-secondary)]" aria-hidden="true">
          {value}
          {unit}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={`${value}${unit}`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-2 w-full cursor-pointer accent-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-50"
      />
      {description ? (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{description}</p>
      ) : null}
    </div>
  );
}

export function SelectRow({
  label,
  description,
  value,
  options,
  disabled = false,
  onChange,
}: {
  label: string;
  description?: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const selectId = useId();
  return (
    <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 px-3.5 py-3">
      <label
        htmlFor={selectId}
        className="block text-sm font-semibold text-[var(--text-primary)]"
      >
        {label}
      </label>
      <select
        id={selectId}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {description ? (
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{description}</p>
      ) : null}
    </div>
  );
}

export function SecondaryButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}
