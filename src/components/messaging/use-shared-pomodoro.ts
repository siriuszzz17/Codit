"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { uiFeedback } from "@/lib/feedback/ui-feedback";
import {
  onPomodoroMessage,
  sendPomodoroMessage,
} from "@/modules/messaging/voice-call/pomodoro-bridge";
import {
  computePomodoroView,
  createPomodoroState,
  isNewerPomodoro,
  normalizeRemotePomodoro,
  parsePomodoroEnvelope,
  type PomodoroEnvelope,
  type PomodoroPreset,
  type PomodoroState,
  type PomodoroView,
} from "@/modules/messaging/voice-call/shared-pomodoro";

export interface SharedPomodoroController {
  state: PomodoroState | null;
  view: PomodoroView | null;
  start: (preset: PomodoroPreset) => void;
  stop: () => void;
}

/** Pomodoro da chamada: o estado vai pelo canal e o contador deriva do relógio local. */
export function useSharedPomodoro(
  conversationId: string,
  userId: string,
  participantIds: readonly string[],
): SharedPomodoroController {
  const [state, setState] = useState<PomodoroState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const lastRef = useRef<{ issuedAt: number; by: string } | null>(null);
  const envelopeRef = useRef<PomodoroEnvelope | null>(null);
  const participantsRef = useRef(participantIds);
  const lastIndexRef = useRef<number | null>(null);

  useEffect(() => {
    participantsRef.current = participantIds;
  }, [participantIds]);

  const apply = useCallback((next: PomodoroState | null) => {
    lastIndexRef.current = null;
    setState(next);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    return onPomodoroMessage(conversationId, (payload) => {
      const envelope = parsePomodoroEnvelope(payload);
      if (!envelope || envelope.by === userId) return;
      if (!participantsRef.current.includes(envelope.by)) return;
      if (!isNewerPomodoro(envelope, lastRef.current)) return;
      lastRef.current = { issuedAt: envelope.issuedAt, by: envelope.by };
      envelopeRef.current = envelope;
      apply(
        envelope.state
          ? normalizeRemotePomodoro(envelope.state, envelope.sentAt, Date.now())
          : null,
      );
    });
  }, [conversationId, userId, apply]);

  const issue = useCallback(
    (next: PomodoroState | null) => {
      const at = Date.now();
      const envelope: PomodoroEnvelope = { v: 1, by: userId, issuedAt: at, sentAt: at, state: next };
      lastRef.current = { issuedAt: at, by: userId };
      envelopeRef.current = envelope;
      apply(next);
      void sendPomodoroMessage(conversationId, envelope);
    },
    [conversationId, userId, apply],
  );

  // Quem entra depois na chamada recebe o estado de novo (mesmo issuedAt).
  const participantCount = participantIds.length;
  useEffect(() => {
    const envelope = envelopeRef.current;
    if (envelope?.state && envelope.by === userId) {
      void sendPomodoroMessage(conversationId, { ...envelope, sentAt: Date.now() });
    }
  }, [participantCount, conversationId, userId]);

  useEffect(() => {
    if (!state) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [state]);

  const view = state ? computePomodoroView(state, now) : null;
  const phaseIndex = view?.phaseIndex ?? null;
  const phase = view?.phase ?? null;

  useEffect(() => {
    if (phaseIndex === null || phase === null) return;
    const previous = lastIndexRef.current;
    lastIndexRef.current = phaseIndex;
    if (previous !== null && previous !== phaseIndex) {
      uiFeedback(phase === "break" ? "complete" : "mention");
    }
  }, [phaseIndex, phase]);

  const start = useCallback(
    (preset: PomodoroPreset) => issue(createPomodoroState(preset, userId, Date.now())),
    [issue, userId],
  );
  const stop = useCallback(() => issue(null), [issue]);

  return { state, view, start, stop };
}
