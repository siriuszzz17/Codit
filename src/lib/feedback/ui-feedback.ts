// Sons da interface e vibração.
// Os sons são sintetizados com Web Audio (sem arquivos, sem mudança de CSP `media-src`).
// A vibração usa `navigator.vibrate`, disponível no WebView Android (permissão VIBRATE).

import {
  feedbackPrefsStore,
  isSoundCategoryEnabled,
  type FeedbackPrefs,
  type FeedbackSoundCategory,
} from "@/modules/settings/feedback-settings";

export type UiFeedbackEvent =
  | "tap"
  | "toggleOn"
  | "toggleOff"
  | "undo"
  | "warning"
  | "send"
  | "receive"
  | "mention"
  | "success"
  | "complete"
  | "levelUp"
  | "error"
  | "callJoin"
  | "callLeave"
  | "mute"
  | "unmute";

export interface UiTone {
  /** Frequência inicial em Hz. */
  freq: number;
  /** Frequência final, para glissando curto. */
  endFreq?: number;
  /** Início relativo, em segundos. */
  at: number;
  /** Duração total, em segundos. */
  duration: number;
  /** Ganho relativo 0-1, antes do volume do usuário. */
  gain: number;
  type?: OscillatorType;
}

const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;
const E6 = 1318.51;

export const UI_SOUND_RECIPES: Record<UiFeedbackEvent, readonly UiTone[]> = {
  tap: [{ freq: 1400, endFreq: 1100, at: 0, duration: 0.03, gain: 0.22, type: "triangle" }],
  toggleOn: [
    { freq: 740, at: 0, duration: 0.05, gain: 0.35 },
    { freq: 988, at: 0.045, duration: 0.08, gain: 0.35 },
  ],
  toggleOff: [
    { freq: 988, at: 0, duration: 0.05, gain: 0.3 },
    { freq: 740, at: 0.045, duration: 0.08, gain: 0.3 },
  ],
  undo: [{ freq: 660, endFreq: 520, at: 0, duration: 0.08, gain: 0.3 }],
  warning: [
    { freq: 440, at: 0, duration: 0.11, gain: 0.32, type: "triangle" },
    { freq: 440, at: 0.15, duration: 0.11, gain: 0.32, type: "triangle" },
  ],
  send: [{ freq: 420, endFreq: 840, at: 0, duration: 0.09, gain: 0.45 }],
  receive: [
    { freq: G5, at: 0, duration: 0.16, gain: 0.4 },
    { freq: C6, at: 0.09, duration: 0.26, gain: 0.36 },
  ],
  mention: [
    { freq: E5, at: 0, duration: 0.12, gain: 0.4 },
    { freq: 880, at: 0.08, duration: 0.14, gain: 0.4 },
    { freq: 1174.66, at: 0.16, duration: 0.3, gain: 0.38 },
  ],
  success: [
    { freq: C5, at: 0, duration: 0.16, gain: 0.42 },
    { freq: E5, at: 0.075, duration: 0.26, gain: 0.42 },
  ],
  complete: [
    { freq: C5, at: 0, duration: 0.2, gain: 0.4 },
    { freq: E5, at: 0.08, duration: 0.2, gain: 0.4 },
    { freq: G5, at: 0.16, duration: 0.22, gain: 0.4 },
    { freq: C6, at: 0.24, duration: 0.55, gain: 0.42 },
    { freq: 2093, at: 0.3, duration: 0.45, gain: 0.08, type: "triangle" },
  ],
  levelUp: [
    { freq: C5, at: 0, duration: 0.14, gain: 0.38 },
    { freq: G5, at: 0.06, duration: 0.14, gain: 0.38 },
    { freq: C6, at: 0.12, duration: 0.18, gain: 0.4 },
    { freq: E6, at: 0.2, duration: 0.6, gain: 0.36 },
    { freq: 2637, at: 0.26, duration: 0.5, gain: 0.07, type: "triangle" },
  ],
  error: [{ freq: 330, endFreq: 247, at: 0, duration: 0.24, gain: 0.45, type: "triangle" }],
  callJoin: [
    { freq: C5, at: 0, duration: 0.13, gain: 0.4 },
    { freq: G5, at: 0.1, duration: 0.22, gain: 0.4 },
  ],
  callLeave: [
    { freq: G5, at: 0, duration: 0.13, gain: 0.4 },
    { freq: C5, at: 0.1, duration: 0.24, gain: 0.4 },
  ],
  mute: [{ freq: 880, endFreq: 620, at: 0, duration: 0.09, gain: 0.32 }],
  unmute: [{ freq: 620, endFreq: 880, at: 0, duration: 0.09, gain: 0.32 }],
};

export const UI_EVENT_CATEGORY: Record<UiFeedbackEvent, FeedbackSoundCategory> = {
  tap: "interface",
  toggleOn: "interface",
  toggleOff: "interface",
  undo: "interface",
  warning: "interface",
  send: "messages",
  receive: "messages",
  mention: "messages",
  success: "learning",
  complete: "learning",
  levelUp: "learning",
  error: "learning",
  callJoin: "calls",
  callLeave: "calls",
  mute: "calls",
  unmute: "calls",
};

/** Padrões de vibração (ms). `null` = sem vibração para o evento. */
export const UI_HAPTIC_PATTERNS: Record<UiFeedbackEvent, number | number[] | null> = {
  tap: 6,
  toggleOn: 10,
  toggleOff: 8,
  undo: 10,
  warning: 24,
  send: 8,
  receive: null,
  mention: null,
  success: [14, 70, 22],
  complete: [20, 60, 20, 60, 42],
  levelUp: [18, 50, 18, 50, 18, 50, 60],
  error: [34, 50, 34],
  callJoin: 18,
  callLeave: 18,
  mute: 10,
  unmute: 10,
};

/** Curva perceptual: volume 40 soa como "baixo-médio", 100 nunca estoura. */
export function volumeToGain(volume: number): number {
  const normalized = Math.min(100, Math.max(0, volume)) / 100;
  return Math.pow(normalized, 1.6) * 0.5;
}

let sharedContext: AudioContext | null = null;
let sharedOutput: AudioNode | null = null;

function getAudioContext(): { context: AudioContext; output: AudioNode } | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (sharedContext && sharedOutput && sharedContext.state !== "closed") {
    if (sharedContext.state === "suspended") {
      void sharedContext.resume().catch(() => undefined);
    }
    return { context: sharedContext, output: sharedOutput };
  }
  const AudioCtx =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  try {
    const context = new AudioCtx();
    // Passa-baixa suave: tira o "chiado" digital dos osciladores.
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 5200;
    filter.Q.value = 0.4;
    filter.connect(context.destination);
    sharedContext = context;
    sharedOutput = filter;
    return { context, output: filter };
  } catch {
    return null;
  }
}

export function playUiSound(event: UiFeedbackEvent, volume: number): void {
  const master = volumeToGain(volume);
  if (master <= 0) {
    return;
  }
  const audio = getAudioContext();
  if (!audio) {
    return;
  }
  const { context, output } = audio;
  try {
    const start = context.currentTime + 0.005;
    for (const tone of UI_SOUND_RECIPES[event]) {
      const oscillator = context.createOscillator();
      const gainNode = context.createGain();
      const toneStart = start + tone.at;
      const toneEnd = toneStart + tone.duration;
      const peak = Math.max(0.0002, tone.gain * master);

      oscillator.type = tone.type ?? "sine";
      oscillator.frequency.setValueAtTime(tone.freq, toneStart);
      if (tone.endFreq) {
        oscillator.frequency.exponentialRampToValueAtTime(
          tone.endFreq,
          toneStart + tone.duration * 0.8,
        );
      }
      gainNode.gain.setValueAtTime(0.0001, toneStart);
      gainNode.gain.exponentialRampToValueAtTime(peak, toneStart + 0.008);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, toneEnd);

      oscillator.connect(gainNode);
      gainNode.connect(output);
      oscillator.start(toneStart);
      oscillator.stop(toneEnd + 0.02);
      oscillator.onended = () => {
        oscillator.disconnect();
        gainNode.disconnect();
      };
    }
  } catch {
    // Web Audio bloqueado sem gesto prévio: o som é opcional.
  }
}

function canVibrate(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return false;
  }
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  // Só em telas de toque: no desktop a API existe mas não faz sentido.
  return window.matchMedia("(pointer: coarse)").matches;
}

export function vibrate(event: UiFeedbackEvent): void {
  const pattern = UI_HAPTIC_PATTERNS[event];
  if (pattern === null || !canVibrate()) {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // Alguns WebViews lançam se não houver gesto do usuário.
  }
}

export interface UiFeedbackOptions {
  /** Pula o som (ex.: o evento já tocou outro alerta). */
  silent?: boolean;
  /** Pula a vibração. */
  noHaptic?: boolean;
  prefs?: FeedbackPrefs;
}

/** Ponto único: toca o som da categoria e vibra, respeitando as preferências. */
export function uiFeedback(
  event: UiFeedbackEvent,
  options: UiFeedbackOptions = {},
): void {
  if (typeof window === "undefined") {
    return;
  }
  const prefs = options.prefs ?? feedbackPrefsStore.read();
  if (!options.silent && isSoundCategoryEnabled(prefs, UI_EVENT_CATEGORY[event])) {
    playUiSound(event, prefs.volume);
  }
  if (!options.noHaptic && prefs.haptics) {
    vibrate(event);
  }
}
