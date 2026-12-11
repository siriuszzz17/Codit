import { describe, expect, it } from "vitest";

import {
  LIVE_QUIZ_STATE_EVENT,
  buildLiveQuizStateEvent,
  liveQuizChannelEventSchema,
  liveQuizCreateInputSchema,
  liveQuizJoinCodeSchema,
  liveQuizStateSchema,
  liveQuizTopic,
} from "@/modules/live-quiz/live-quiz-schemas";

const QUIZ_ID = "6f1b9a52-3c1e-4a57-9f3e-0c4b1d2e3f40";

describe("canal do quiz", () => {
  it("monta o tópico privado", () => {
    expect(liveQuizTopic(QUIZ_ID)).toBe(`codit:quiz:${QUIZ_ID}`);
    expect(LIVE_QUIZ_STATE_EVENT).toBe("quiz:state");
  });

  it("aceita o evento de estado do apresentador", () => {
    const event = buildLiveQuizStateEvent("question", 2, 1_700_000_000_000);
    expect(liveQuizChannelEventSchema.parse(event)).toEqual({
      v: 1,
      status: "question",
      current_index: 2,
      sent_at: 1_700_000_000_000,
    });
  });

  it("recusa payloads forjados ou com gabarito", () => {
    expect(liveQuizChannelEventSchema.safeParse({ v: 1, status: "hack", current_index: 0, sent_at: 1 }).success).toBe(false);
    expect(liveQuizChannelEventSchema.safeParse({ v: 1, status: "reveal", current_index: 99, sent_at: 1 }).success).toBe(false);
    expect(
      liveQuizChannelEventSchema.safeParse({
        v: 1,
        status: "reveal",
        current_index: 0,
        sent_at: 1,
        correct_index: 2,
      }).success,
    ).toBe(false);
  });
});

describe("entrada e criação", () => {
  it("normaliza o código", () => {
    expect(liveQuizJoinCodeSchema.parse(" hjk2m9 ")).toBe("HJK2M9");
    expect(liveQuizJoinCodeSchema.safeParse("HJK2M0").success).toBe(false);
  });

  it("valida os dados do quiz novo", () => {
    expect(
      liveQuizCreateInputSchema.parse({ title: "  Revisão  ", languages: ["python"], questionCount: 10 }),
    ).toEqual({ title: "Revisão", languages: ["python"], questionCount: 10, classroomId: null });
    expect(liveQuizCreateInputSchema.safeParse({ title: "R", languages: ["python"], questionCount: 10 }).success).toBe(false);
    expect(liveQuizCreateInputSchema.safeParse({ title: "Revisão", languages: [], questionCount: 10 }).success).toBe(false);
    expect(liveQuizCreateInputSchema.safeParse({ title: "Revisão", languages: ["cobol"], questionCount: 10 }).success).toBe(false);
    expect(liveQuizCreateInputSchema.safeParse({ title: "Revisão", languages: ["python"], questionCount: 21 }).success).toBe(false);
  });
});

describe("estado devolvido pela RPC", () => {
  const base = {
    id: QUIZ_ID,
    title: "Revisão",
    status: "question",
    is_host: false,
    join_code: "HJK2M9",
    classroom_id: null,
    current_index: 0,
    question_count: 5,
    question_started_at: "2026-12-10T12:00:00Z",
    server_now: "2026-12-10T12:00:03Z",
    time_limit_seconds: 20,
    player_count: 3,
    answered_count: 1,
    question: { prompt: "Quanto é 2 + 2?", code: null, code_language: null, options: ["3", "4"] },
    reveal: null,
    my_answer: null,
    my_score: 0,
    my_rank: 1,
    players: null,
  };

  it("aceita o estado de pergunta", () => {
    expect(liveQuizStateSchema.parse(base).question?.options).toEqual(["3", "4"]);
  });

  it("aceita o estado revelado com distribuição", () => {
    const parsed = liveQuizStateSchema.parse({
      ...base,
      status: "reveal",
      reveal: { correct_index: 1, explanation: "", distribution: [1, 2] },
      my_answer: { choice: 1, correct: true, points: 940 },
    });
    expect(parsed.reveal?.correct_index).toBe(1);
  });

  it("recusa status desconhecido", () => {
    expect(liveQuizStateSchema.safeParse({ ...base, status: "paused" }).success).toBe(false);
  });
});
