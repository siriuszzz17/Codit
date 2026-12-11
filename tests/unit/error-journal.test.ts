import { describe, expect, it } from "vitest";
import {
  buildErrorJournal,
  type ErrorJournalLesson,
  type ErrorJournalSubmission,
} from "@/modules/roadmap/practice";

const lessons: ErrorJournalLesson[] = [
  {
    id: "l1",
    slug: "soma",
    title: "Soma",
    language: "javascript",
    trackTitle: "JS",
    testCases: [
      { id: "t1", label: "Soma positiva" },
      { id: "t2", label: "Lista vazia devolve 0" },
      { id: "t3", label: "Negativos" },
    ],
  },
  {
    id: "l2",
    slug: "media",
    title: "Média",
    language: "python",
    trackTitle: "PY",
    testCases: [{ id: "t1", label: "Média simples" }],
  },
  {
    id: "l3",
    slug: "maior",
    title: "Maior",
    language: "python",
    trackTitle: "PY",
    testCases: [{ id: "t1", label: "Maior valor" }],
  },
];

function sub(
  lesson_id: string,
  created_at: string,
  passed: boolean,
  failed_case_ids: string[] = [],
): ErrorJournalSubmission {
  return { lesson_id, created_at, passed, failed_case_ids };
}

describe("buildErrorJournal", () => {
  it("agrupa por lição e conta os casos que mais falharam", () => {
    const journal = buildErrorJournal(
      [
        sub("l1", "2026-12-01T10:00:00Z", false, ["t2", "t3"]),
        sub("l1", "2026-12-01T10:05:00Z", false, ["t2"]),
        sub("l1", "2026-12-01T10:07:00Z", false, ["t2"]),
      ],
      lessons,
    );
    expect(journal).toHaveLength(1);
    const entry = journal[0]!;
    expect(entry.slug).toBe("soma");
    expect(entry.failedRuns).toBe(3);
    expect(entry.cases).toEqual([
      { id: "t2", label: "Lista vazia devolve 0", count: 3 },
      { id: "t3", label: "Negativos", count: 1 },
    ]);
    expect(entry.lastFailedAt).toBe("2026-12-01T10:07:00Z");
    expect(entry.resolved).toBe(false);
  });

  it("marca como resolvida quando a lição passou depois da última falha", () => {
    const journal = buildErrorJournal(
      [
        sub("l2", "2026-12-01T10:00:00Z", false, ["t1"]),
        sub("l2", "2026-12-02T10:00:00Z", true),
      ],
      lessons,
    );
    expect(journal[0]?.resolved).toBe(true);
  });

  it("aprovação antiga não resolve uma falha mais nova", () => {
    const journal = buildErrorJournal(
      [
        sub("l2", "2026-12-01T10:00:00Z", true),
        sub("l2", "2026-12-02T10:00:00Z", false, ["t1"]),
      ],
      lessons,
    );
    expect(journal[0]?.resolved).toBe(false);
  });

  it("pendentes vêm antes das resolvidas, depois por quantidade de falhas", () => {
    const journal = buildErrorJournal(
      [
        sub("l1", "2026-12-01T10:00:00Z", false, ["t1"]),
        sub("l1", "2026-12-01T11:00:00Z", true),
        sub("l2", "2026-12-01T10:00:00Z", false, ["t1"]),
        sub("l3", "2026-12-01T10:00:00Z", false, ["t1"]),
        sub("l3", "2026-12-01T10:01:00Z", false, ["t1"]),
      ],
      lessons,
    );
    expect(journal.map((entry) => entry.lessonId)).toEqual(["l3", "l2", "l1"]);
  });

  it("ignora lições desconhecidas, aprovadas sem falha e aplica o limite", () => {
    const journal = buildErrorJournal(
      [
        sub("x", "2026-12-01T10:00:00Z", false, ["t1"]),
        sub("l1", "2026-12-01T10:00:00Z", true),
        sub("l2", "2026-12-01T10:00:00Z", false, ["t1"]),
        sub("l3", "2026-12-01T10:00:00Z", false, ["t1"]),
      ],
      lessons,
      { limit: 1 },
    );
    expect(journal).toHaveLength(1);
  });

  it("caso sem rótulo conhecido usa o id e falha sem casos conta só a execução", () => {
    const journal = buildErrorJournal(
      [
        sub("l2", "2026-12-01T10:00:00Z", false, ["t9"]),
        sub("l2", "2026-12-01T10:01:00Z", false, []),
      ],
      lessons,
      { casesPerLesson: 5 },
    );
    expect(journal[0]?.failedRuns).toBe(2);
    expect(journal[0]?.cases).toEqual([{ id: "t9", label: "t9", count: 1 }]);
  });

  it("limita os casos por lição", () => {
    const journal = buildErrorJournal(
      [sub("l1", "2026-12-01T10:00:00Z", false, ["t1", "t2", "t3"])],
      lessons,
      { casesPerLesson: 2 },
    );
    expect(journal[0]?.cases).toHaveLength(2);
  });
});
