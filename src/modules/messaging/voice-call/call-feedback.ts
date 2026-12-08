// Sons da chamada (entrar, sair, alguém entrou/saiu, mutar), derivados da
// diferença entre dois snapshots. Função pura para ser testável.

import type { UiFeedbackEvent } from "@/lib/feedback/ui-feedback";
import type { VoiceCallSnapshot } from "@/modules/messaging/voice-call/voice-call-types";

type CallFeedbackSnapshot = Pick<
  VoiceCallSnapshot,
  "callId" | "status" | "isMuted" | "participants"
>;

function participantIds(snapshot: CallFeedbackSnapshot): Set<string> {
  return new Set(snapshot.participants.map((participant) => participant.userId));
}

export function diffCallFeedback(
  previous: CallFeedbackSnapshot | null,
  next: CallFeedbackSnapshot | null,
): UiFeedbackEvent | null {
  if (!previous && !next) {
    return null;
  }
  if (previous && !next) {
    return "callLeave";
  }
  if (!next) {
    return null;
  }
  if (!previous || previous.callId !== next.callId) {
    return next.status === "connected" ? "callJoin" : null;
  }
  if (previous.status !== "connected" && next.status === "connected") {
    return "callJoin";
  }
  if (previous.isMuted !== next.isMuted) {
    return next.isMuted ? "mute" : "unmute";
  }
  const before = participantIds(previous);
  const after = participantIds(next);
  for (const id of after) {
    if (!before.has(id)) {
      return "callJoin";
    }
  }
  for (const id of before) {
    if (!after.has(id)) {
      return "callLeave";
    }
  }
  return null;
}
