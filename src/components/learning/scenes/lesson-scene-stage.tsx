"use client";

import { useEffect, useId, useRef, useState, type ComponentType } from "react";

import {
  type SceneArtProps,
  type SceneStatus,
  type SceneView,
} from "@/components/learning/scenes/scene-base";
import {
  BridgeScene,
  ConveyorScene,
  RegisterScene,
  TrafficScene,
} from "@/components/learning/scenes/scenes-city";
import {
  CakeScene,
  CoffeeScene,
  LampScene,
  RobotScene,
  ThermostatScene,
} from "@/components/learning/scenes/scenes-home";
import {
  AquariumScene,
  HeartScene,
  MusicScene,
  PlantScene,
  RocketScene,
  VaultScene,
  WeatherScene,
} from "@/components/learning/scenes/scenes-world";
import { useI18n } from "@/modules/i18n/i18n-provider";
import {
  buildPlaygroundExpression,
  defaultPlaygroundValues,
  formatProbeText,
  toSceneProbe,
  type LessonInteraction,
  type LessonScene,
  type PlaygroundValue,
  type SceneKind,
  type SceneProbe,
} from "@/modules/learning/lesson-interaction";

export const SCENE_COMPONENTS: Record<SceneKind, ComponentType<SceneArtProps>> = {
  lamp: LampScene,
  plant: PlantScene,
  traffic: TrafficScene,
  rocket: RocketScene,
  vault: VaultScene,
  coffee: CoffeeScene,
  cake: CakeScene,
  robot: RobotScene,
  thermostat: ThermostatScene,
  register: RegisterScene,
  conveyor: ConveyorScene,
  bridge: BridgeScene,
  aquarium: AquariumScene,
  music: MusicScene,
  heart: HeartScene,
  weather: WeatherScene,
};

export interface ProbeResult {
  value: string;
  error: string | null;
}

export function resolveSceneView(
  status: SceneStatus,
  progress: number,
  probe: SceneProbe | null,
): SceneView {
  if (status === "running") {
    return { on: false, win: false, fail: false, busy: true, level: 0.25, text: null, progress };
  }
  if (probe) {
    return { on: probe.on, win: false, fail: false, busy: false, level: probe.level, text: probe.text, progress: probe.on ? 1 : 0 };
  }
  if (status === "success") {
    return { on: true, win: true, fail: false, busy: false, level: 1, text: null, progress: 1 };
  }
  if (status === "fail") {
    return { on: false, win: false, fail: true, busy: false, level: Math.max(0.1, progress * 0.8), text: null, progress };
  }
  return { on: false, win: false, fail: false, busy: false, level: 0.25, text: null, progress: 0 };
}

interface LessonSceneStageProps {
  scene: LessonScene;
  status: SceneStatus;
  /** Fração de testes aprovados (0..1). */
  progress: number;
  passedCount: number;
  totalCount: number;
  /** Muda a cada execução: reinicia as animações e limpa o laboratório. */
  runKey: number;
  language: string;
  playground?: LessonInteraction["playground"];
  /** Motivo para o laboratório ficar desligado (ex.: lacunas vazias). */
  playgroundBlockedReason?: string | null;
  onProbe?: (expression: string) => Promise<ProbeResult>;
}

export function LessonSceneStage({
  scene,
  status,
  progress,
  passedCount,
  totalCount,
  runKey,
  language,
  playground,
  playgroundBlockedReason = null,
  onProbe,
}: LessonSceneStageProps) {
  const { t } = useI18n();
  const [values, setValues] = useState<Record<string, PlaygroundValue>>(() =>
    playground ? defaultPlaygroundValues(playground.controls) : {},
  );
  const [probeState, setProbeState] = useState<{
    runKey: number;
    probe: SceneProbe;
    expression: string;
    seq: number;
  } | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [autoProbe, setAutoProbe] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const labId = useId();
  const probeSeq = useRef(0);

  const activeProbe = probeState && probeState.runKey === runKey && status !== "running" ? probeState : null;
  const view = resolveSceneView(status, progress, activeProbe?.probe ?? null);
  const Art = SCENE_COMPONENTS[scene.kind];

  const canProbe = Boolean(playground && onProbe && !playgroundBlockedReason);

  async function runProbe(nextValues: Record<string, PlaygroundValue>) {
    if (!playground || !onProbe || playgroundBlockedReason) return;
    const expression = buildPlaygroundExpression(playground.expression, nextValues, language);
    const seq = ++probeSeq.current;
    setProbing(true);
    try {
      const result = await onProbe(expression);
      if (seq !== probeSeq.current) return;
      if (result.error) {
        setProbeError(result.error);
        setProbeState(null);
      } else {
        setProbeError(null);
        setProbeState({
          runKey,
          probe: toSceneProbe(result.value, playground.output, playground.max, playground.onValues),
          expression,
          seq,
        });
      }
    } finally {
      if (seq === probeSeq.current) setProbing(false);
    }
  }

  // Depois do primeiro teste manual, cada mudança de valor roda de novo (minigame).
  const runProbeRef = useRef(runProbe);
  useEffect(() => {
    runProbeRef.current = runProbe;
  });
  useEffect(() => {
    if (!autoProbe) return;
    const timer = window.setTimeout(() => void runProbeRef.current(values), 320);
    return () => window.clearTimeout(timer);
  }, [values, autoProbe]);

  function updateValue(id: string, value: PlaygroundValue) {
    setValues((current) => ({ ...current, [id]: value }));
  }

  let message: string;
  if (status === "running") {
    message = t("lesson.scene.running");
  } else if (activeProbe) {
    message = t("lesson.lab.result", { value: formatProbeText(activeProbe.probe.text, language) });
  } else if (status === "success") {
    message = scene.success ?? t("lesson.scene.success");
  } else if (status === "fail") {
    message = `${scene.fail ?? t("lesson.scene.fail")} ${t("lesson.scene.score", {
      passed: String(passedCount),
      total: String(totalCount),
    })}`;
  } else {
    message = scene.caption ?? t("lesson.scene.idle");
  }

  const tone =
    status === "success" || activeProbe?.probe.on
      ? "text-[var(--status-success)]"
      : status === "fail"
        ? "text-[var(--status-error)]"
        : "text-[var(--text-secondary)]";

  return (
    <section
      aria-label={t("lesson.scene.label")}
      className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
    >
      <div className="codit-code-surface bg-[var(--bg-code)] px-3 pt-3 pb-1 sm:px-5">
        <div
          key={`${runKey}-${activeProbe?.seq ?? 0}`}
          className="mx-auto max-w-[460px]"
        >
          <Art view={view} />
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] px-4 py-2">
        <p role="status" aria-live="polite" className={`min-w-0 flex-1 py-0.5 text-sm font-medium ${tone}`}>
          {message}
        </p>
        {playground ? (
          <button
            type="button"
            aria-expanded={labOpen}
            aria-controls={labId}
            onClick={() => setLabOpen((open) => !open)}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
              labOpen
                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 2v7.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V2" />
              <path d="M8.5 2h7M7 15h10" />
            </svg>
            {t("lesson.lab.title")}
          </button>
        ) : null}
      </div>

      {playground && labOpen ? (
        <div id={labId} className="space-y-3 border-t border-[var(--border-subtle)] px-4 py-3.5">
          <p className="text-xs text-[var(--text-muted)]">{playground.prompt ?? t("lesson.lab.hint")}</p>

          <div className="flex flex-wrap items-end gap-3">
            {playground.controls.map((control) => {
              const value = values[control.id];
              if (control.type === "toggle") {
                const on = value === true;
                return (
                  <button
                    key={control.id}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    onClick={() => updateValue(control.id, !on)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
                  >
                    <span
                      aria-hidden="true"
                      className={`relative inline-block h-5 w-9 flex-none rounded-full transition-colors ${
                        on ? "bg-[var(--accent-primary)]" : "bg-[var(--border-strong)]"
                      }`}
                    >
                      <span
                        className={`absolute top-0.5 left-0 h-4 w-4 rounded-full bg-[var(--bg-surface)] transition-transform ${
                          on ? "translate-x-4" : "translate-x-0.5"
                        }`}
                      />
                    </span>
                    {control.label}
                  </button>
                );
              }
              if (control.type === "number") {
                const numeric = typeof value === "number" ? value : control.default;
                return (
                  <label key={control.id} className="flex min-w-[9rem] flex-1 flex-col gap-1 text-xs text-[var(--text-secondary)]">
                    <span className="flex justify-between gap-2">
                      {control.label}
                      <span className="codit-num font-mono text-[var(--text-primary)]">{numeric}</span>
                    </span>
                    <input
                      type="range"
                      min={control.min}
                      max={control.max}
                      step={control.step}
                      value={numeric}
                      onChange={(event) => updateValue(control.id, Number(event.target.value))}
                      className="min-h-8 accent-[var(--accent-primary)]"
                    />
                  </label>
                );
              }
              if (control.type === "select") {
                return (
                  <div key={control.id} role="group" aria-label={control.label} className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
                    <span>{control.label}</span>
                    <div className="flex flex-wrap gap-1">
                      {control.options.map((option) => {
                        const selected = option.value === value;
                        return (
                          <button
                            key={option.label}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => updateValue(control.id, option.value)}
                            className={`min-h-9 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                              selected
                                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }
              return (
                <label key={control.id} className="flex min-w-[9rem] flex-1 flex-col gap-1 text-xs text-[var(--text-secondary)]">
                  {control.label}
                  <input
                    type="text"
                    maxLength={60}
                    value={typeof value === "string" ? value : ""}
                    onChange={(event) => updateValue(control.id, event.target.value)}
                    className="min-h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </label>
              );
            })}

            <button
              type="button"
              disabled={!canProbe || probing || status === "running"}
              onClick={() => {
                setAutoProbe(true);
                void runProbe(values);
              }}
              className="inline-flex min-h-10 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] disabled:opacity-50"
            >
              {probing ? t("lesson.lab.running") : t("lesson.lab.run")}
            </button>
          </div>

          {playgroundBlockedReason ? (
            <p className="text-xs text-[var(--text-muted)]">{playgroundBlockedReason}</p>
          ) : probeError ? (
            <p className="overflow-x-auto font-mono text-xs text-[var(--status-error)]">
              {t("lesson.lab.error", { message: probeError })}
            </p>
          ) : activeProbe ? (
            <p className="overflow-x-auto font-mono text-xs text-[var(--text-secondary)]">
              <span className="text-[var(--text-primary)]">{activeProbe.expression}</span>
              {" = "}
              <span className="text-[var(--accent-primary)]">
                {formatProbeText(activeProbe.probe.text, language)}
              </span>
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
