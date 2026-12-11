import { describe, expect, it } from "vitest";
import {
  buildStudyChannelTopic,
  deriveStudyActivity,
  describeStudyPartner,
  INITIAL_STUDY_PARTNER_STATE,
  parseStudyBuddyPayload,
  STUDY_TYPING_IDLE_MS,
  studyPartnerReducer,
  type StudyBuddyStatePayload,
} from "@/modules/learning/study-buddy";

const PARTNER = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";

function payload(over: Partial<StudyBuddyStatePayload> = {}): StudyBuddyStatePayload {
  return {
    v: 1,
    userId: PARTNER,
    instance: "tab-a",
    seq: 1,
    activity: "typing",
    passed: 0,
    total: 3,
    sentAt: 1_000,
    ...over,
  };
}

describe("buildStudyChannelTopic", () => {
  it("monta o tópico privado com o id da sessão", () => {
    expect(buildStudyChannelTopic(PARTNER)).toBe(`codit:study:${PARTNER}`);
  });

  it("recusa id que não é UUID", () => {
    expect(() => buildStudyChannelTopic("x:y")).toThrow();
  });
});

describe("parseStudyBuddyPayload", () => {
  it("aceita um estado válido", () => {
    expect(parseStudyBuddyPayload(payload())).toEqual(payload());
  });

  it("recusa payload que tenta levar código", () => {
    expect(parseStudyBuddyPayload({ ...payload(), code: "print(1)" })).toBeNull();
  });

  it("recusa placar impossível e atividade desconhecida", () => {
    expect(parseStudyBuddyPayload(payload({ passed: 4, total: 3 }))).toBeNull();
    expect(parseStudyBuddyPayload({ ...payload(), activity: "cheating" })).toBeNull();
    expect(parseStudyBuddyPayload({ ...payload(), passed: -1 })).toBeNull();
    expect(parseStudyBuddyPayload({ ...payload(), total: 10_000 })).toBeNull();
  });

  it("recusa versão, userId e tipos inválidos", () => {
    expect(parseStudyBuddyPayload({ ...payload(), v: 2 })).toBeNull();
    expect(parseStudyBuddyPayload({ ...payload(), userId: "abc" })).toBeNull();
    expect(parseStudyBuddyPayload(null)).toBeNull();
    expect(parseStudyBuddyPayload("oi")).toBeNull();
  });
});

describe("studyPartnerReducer", () => {
  it("aplica o estado do parceiro e marca online", () => {
    const next = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ activity: "running" }),
      partnerId: PARTNER,
      receivedAt: 5_000,
    });
    expect(next).toMatchObject({
      online: true,
      activity: "running",
      passed: 0,
      total: 3,
      lastSeenAt: 5_000,
    });
  });

  it("ignora mensagens de quem não é o parceiro (inclusive eu mesmo)", () => {
    const state = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ userId: ME }),
      partnerId: PARTNER,
      receivedAt: 5_000,
    });
    expect(state).toBe(INITIAL_STUDY_PARTNER_STATE);
  });

  it("ignora payload inválido", () => {
    const state = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: { ...payload(), code: "segredo" },
      partnerId: PARTNER,
      receivedAt: 5_000,
    });
    expect(state).toBe(INITIAL_STUDY_PARTNER_STATE);
  });

  it("descarta estado fora de ordem da mesma aba", () => {
    const first = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ seq: 5, activity: "passed", passed: 3 }),
      partnerId: PARTNER,
      receivedAt: 5_000,
    });
    const stale = studyPartnerReducer(first, {
      type: "remote_state",
      payload: payload({ seq: 4, activity: "typing" }),
      partnerId: PARTNER,
      receivedAt: 6_000,
    });
    expect(stale).toBe(first);
  });

  it("aceita seq menor quando o parceiro recarregou a página (outra instância)", () => {
    const first = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ seq: 9 }),
      partnerId: PARTNER,
      receivedAt: 5_000,
    });
    const reloaded = studyPartnerReducer(first, {
      type: "remote_state",
      payload: payload({ seq: 1, instance: "tab-b", activity: "idle" }),
      partnerId: PARTNER,
      receivedAt: 6_000,
    });
    expect(reloaded.activity).toBe("idle");
    expect(reloaded.seq).toBe(1);
  });

  it("lembra que o parceiro já passou mesmo se ele continuar editando", () => {
    let state = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ seq: 1, activity: "passed", passed: 3 }),
      partnerId: PARTNER,
      receivedAt: 1_000,
    });
    state = studyPartnerReducer(state, {
      type: "remote_state",
      payload: payload({ seq: 2, activity: "typing", passed: 3 }),
      partnerId: PARTNER,
      receivedAt: 2_000,
    });
    expect(state.everPassed).toBe(true);
  });

  it("presença e saída do parceiro", () => {
    const online = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "presence",
      online: true,
      at: 1_000,
    });
    expect(online.online).toBe(true);
    const left = studyPartnerReducer(online, { type: "partner_left" });
    expect(left.online).toBe(false);
    expect(studyPartnerReducer(left, { type: "reset" })).toEqual(
      INITIAL_STUDY_PARTNER_STATE,
    );
  });
});

describe("deriveStudyActivity", () => {
  const base = { running: false, lastRunPassed: null, editedSinceRun: false, hasEdits: false };

  it("parado sem edição, escrevendo com edição", () => {
    expect(deriveStudyActivity(base)).toBe("idle");
    expect(deriveStudyActivity({ ...base, hasEdits: true })).toBe("typing");
  });

  it("rodando tem prioridade", () => {
    expect(deriveStudyActivity({ ...base, running: true, lastRunPassed: true })).toBe("running");
  });

  it("resultado da execução até voltar a editar", () => {
    expect(deriveStudyActivity({ ...base, lastRunPassed: true, hasEdits: true })).toBe("passed");
    expect(deriveStudyActivity({ ...base, lastRunPassed: false, hasEdits: true })).toBe("failing");
    expect(
      deriveStudyActivity({ ...base, lastRunPassed: false, hasEdits: true, editedSinceRun: true }),
    ).toBe("typing");
  });
});

describe("describeStudyPartner", () => {
  it("mostra aguardando antes do parceiro entrar", () => {
    expect(describeStudyPartner(INITIAL_STUDY_PARTNER_STATE, 0).label).toBe("waiting");
  });

  it("mostra offline depois que o parceiro sai", () => {
    const seen = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload(),
      partnerId: PARTNER,
      receivedAt: 1_000,
    });
    const left = studyPartnerReducer(seen, { type: "partner_left" });
    expect(describeStudyPartner(left, 2_000).label).toBe("offline");
  });

  it("'escrevendo' decai para parado depois de um tempo sem sinal", () => {
    const typing = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ activity: "typing" }),
      partnerId: PARTNER,
      receivedAt: 1_000,
    });
    expect(describeStudyPartner(typing, 2_000).label).toBe("typing");
    expect(describeStudyPartner(typing, 1_000 + STUDY_TYPING_IDLE_MS + 1).label).toBe("idle");
  });

  it("'passou' vence e expõe o placar", () => {
    const passed = studyPartnerReducer(INITIAL_STUDY_PARTNER_STATE, {
      type: "remote_state",
      payload: payload({ activity: "passed", passed: 3, total: 3 }),
      partnerId: PARTNER,
      receivedAt: 1_000,
    });
    expect(describeStudyPartner(passed, 99_000)).toEqual({
      label: "passed",
      passed: 3,
      total: 3,
    });
  });
});
