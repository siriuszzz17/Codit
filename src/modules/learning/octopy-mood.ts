// Humor do Octopy na lição: só as 4 variantes PNG existentes, com sobreposição leve na falha.
import type { OctopyVariant } from "@/components/brand/octopy-badge";

export type OctopyMood = "idle" | "running" | "passed" | "failed";

export interface OctopyMoodState {
  mood: OctopyMood;
  variant: OctopyVariant;
  overlay: "none" | "question";
  tilt: boolean;
}

/** `passed`: resultado da última execução (null antes da primeira). */
export function resolveOctopyMood(runState: {
  running: boolean;
  passed: boolean | null;
}): OctopyMoodState {
  if (runState.running) {
    return { mood: "running", variant: "coding", overlay: "none", tilt: false };
  }
  if (runState.passed === true) {
    return { mood: "passed", variant: "happy", overlay: "none", tilt: false };
  }
  if (runState.passed === false) {
    return { mood: "failed", variant: "default", overlay: "question", tilt: true };
  }
  return { mood: "idle", variant: "default", overlay: "none", tilt: false };
}
