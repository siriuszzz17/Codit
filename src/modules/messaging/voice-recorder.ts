// ==============================================================================
// Gravação de mensagens de voz (MediaRecorder + Web Audio API AnalyserNode)
// Compatível com Chrome, Firefox, Safari, Tauri WebView2 e Android WebView.
// ==============================================================================

import {
  MAX_AUDIO_WAVEFORM_BARS,
  MAX_CHAT_AUDIO_DURATION_MS,
  normalizeChatAudioMimeType,
  sanitizeAudioWaveform,
} from "@/modules/messaging/messaging-schemas";
import {
  acquireVoiceMicrophoneStream,
  stopMediaStream,
} from "@/modules/messaging/webrtc-media";

export const VOICE_RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

export const VOICE_RECORDER_AUDIO_BITRATE = 64_000;

export interface VoiceRecordingResult {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  waveform: number[];
}

export interface ActiveVoiceRecording {
  stop: () => Promise<VoiceRecordingResult>;
  cancel: () => void;
  mimeType: string;
}

export function canRecordVoiceMessage(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}

export function selectSupportedAudioMimeType(
  isTypeSupported?: (mimeType: string) => boolean,
): string | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== "undefined" &&
    typeof MediaRecorder.isTypeSupported === "function"
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) {
    return null;
  }

  for (const candidate of VOICE_RECORDER_MIME_CANDIDATES) {
    try {
      if (checker(candidate)) {
        return candidate;
      }
    } catch {
      // Alguns WebViews antigos podem lançar erro em tipos desconhecidos.
    }
  }

  return null;
}

export function compactAudioWaveform(
  samples: ReadonlyArray<number>,
  targetBars: number = MAX_AUDIO_WAVEFORM_BARS,
): number[] {
  const count = Math.max(8, Math.min(Math.floor(targetBars), MAX_AUDIO_WAVEFORM_BARS));
  const clean = samples
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.max(0, Math.min(100, value)));

  if (clean.length === 0) {
    return Array.from({ length: count }, () => 18);
  }

  if (clean.length <= count) {
    return sanitizeAudioWaveform(clean);
  }

  const result: number[] = [];
  const bucketSize = clean.length / count;
  for (let i = 0; i < count; i += 1) {
    const start = Math.floor(i * bucketSize);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucketSize));
    let peak = 0;
    for (let j = start; j < end && j < clean.length; j += 1) {
      if (clean[j]! > peak) {
        peak = clean[j]!;
      }
    }
    result.push(Math.round(Math.max(8, Math.min(100, peak))));
  }

  return result;
}

export interface StartVoiceRecordingOptions {
  maxDurationMs?: number;
  onTick?: (elapsedMs: number, level: number) => void;
  onAutoStop?: (result: VoiceRecordingResult) => void;
  onError?: (error: Error) => void;
}

export async function startVoiceRecording(
  options: StartVoiceRecordingOptions = {},
): Promise<ActiveVoiceRecording> {
  if (!canRecordVoiceMessage()) {
    throw new Error(
      "Seu navegador ou dispositivo não oferece suporte para gravação de áudio.",
    );
  }

  const maxDurationMs = Math.min(
    Math.max(options.maxDurationMs ?? MAX_CHAT_AUDIO_DURATION_MS, 1000),
    MAX_CHAT_AUDIO_DURATION_MS,
  );

  const stream = await acquireVoiceMicrophoneStream();
  const preferredMime = selectSupportedAudioMimeType();

  let recorder: MediaRecorder;
  try {
    const recorderOptions: MediaRecorderOptions = {
      audioBitsPerSecond: VOICE_RECORDER_AUDIO_BITRATE,
      ...(preferredMime ? { mimeType: preferredMime } : {}),
    };
    recorder = new MediaRecorder(stream, recorderOptions);
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch (error) {
      stopMediaStream(stream);
      throw error instanceof Error
        ? error
        : new Error("Não foi possível iniciar o gravador de áudio.");
    }
  }

  const chunks: Blob[] = [];
  const rawSamples: number[] = [];
  const startedAt = Date.now();
  let stopped = false;
  let cancelled = false;

  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let frequencyData: Uint8Array<ArrayBuffer> | null = null;

  try {
    const AudioCtx =
      typeof window !== "undefined"
        ? (window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext)
        : undefined;
    if (AudioCtx) {
      audioContext = new AudioCtx();
      const source = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      frequencyData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
  } catch {
    audioContext = null;
    analyser = null;
    frequencyData = null;
  }

  const cleanupResources = () => {
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    if (maxTimer !== null) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
    stopMediaStream(stream);
    if (audioContext) {
      void audioContext.close().catch(() => {});
      audioContext = null;
    }
  };

  let resolveStop: ((result: VoiceRecordingResult) => void) | null = null;
  let rejectStop: ((error: Error) => void) | null = null;

  const stopPromise = new Promise<VoiceRecordingResult>((resolve, reject) => {
    resolveStop = resolve;
    rejectStop = reject;
  });

  recorder.ondataavailable = (event: BlobEvent) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onerror = () => {
    const err = new Error("Ocorreu um erro durante a gravação do áudio.");
    cleanupResources();
    if (!cancelled) {
      rejectStop?.(err);
      options.onError?.(err);
    }
  };

  recorder.onstop = () => {
    const elapsedMs = Math.min(
      Math.max(Date.now() - startedAt, 100),
      maxDurationMs,
    );
    cleanupResources();

    if (cancelled) {
      return;
    }

    const rawMime =
      recorder.mimeType || preferredMime || chunks[0]?.type || "audio/webm";
    const normalizedMime = normalizeChatAudioMimeType(rawMime) ?? "audio/webm";
    const blob = new Blob(chunks, { type: normalizedMime });
    const result: VoiceRecordingResult = {
      blob,
      mimeType: normalizedMime,
      durationMs: elapsedMs,
      waveform: compactAudioWaveform(rawSamples),
    };

    resolveStop?.(result);
    if (autoStopped) {
      options.onAutoStop?.(result);
    }
  };

  const sampleLevel = (): number => {
    if (!analyser || !frequencyData) {
      return 28;
    }
    analyser.getByteTimeDomainData(frequencyData);
    let sumSquares = 0;
    for (let i = 0; i < frequencyData.length; i += 1) {
      const normalized = (frequencyData[i]! - 128) / 128;
      sumSquares += normalized * normalized;
    }
    const rms = Math.sqrt(sumSquares / frequencyData.length);
    return Math.round(Math.max(8, Math.min(100, rms * 280)));
  };

  let autoStopped = false;
  let tickTimer: ReturnType<typeof setInterval> | null = setInterval(() => {
    if (stopped || cancelled) {
      return;
    }
    const level = sampleLevel();
    rawSamples.push(level);
    const elapsed = Math.min(Date.now() - startedAt, maxDurationMs);
    options.onTick?.(elapsed, level);
  }, 120);

  let maxTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    if (stopped || cancelled) {
      return;
    }
    autoStopped = true;
    stopped = true;
    if (recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        cleanupResources();
      }
    }
  }, maxDurationMs);

  recorder.start(250);

  const stop = (): Promise<VoiceRecordingResult> => {
    if (cancelled) {
      return Promise.reject(new Error("Gravação cancelada."));
    }
    if (!stopped) {
      stopped = true;
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
    }
    return stopPromise;
  };

  const cancel = () => {
    if (cancelled) {
      return;
    }
    cancelled = true;
    stopped = true;
    if (recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignorar erro se o gravador já estiver inativo.
      }
    }
    cleanupResources();
  };

  return {
    stop,
    cancel,
    mimeType:
      normalizeChatAudioMimeType(recorder.mimeType || preferredMime || "") ??
      "audio/webm",
  };
}
