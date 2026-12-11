import { describe, expect, it, vi } from "vitest";
import { CollabServiceError } from "@/modules/sandbox/collab/collab-service";
import {
  buildStudioHref,
  codeTogetherErrorReason,
  decideCodeTogether,
  decideCollabInviteOpen,
  runCodeTogether,
} from "@/modules/sandbox/collab/code-together";

const HOST = "11111111-1111-4111-8111-111111111111";
const PEER = "22222222-2222-4222-8222-222222222222";
const PROJECT = "33333333-3333-4333-8333-333333333333";

function member(id: string, status: "pending" | "accepted" | "declined" | "revoked" = "accepted") {
  return { collaborator_id: id, status };
}

describe("decideCodeTogether", () => {
  it("convida quando a pessoa ainda não colabora", () => {
    expect(
      decideCodeTogether({ hostId: HOST, peerId: PEER, projectOwnerId: HOST, collaborators: [] }),
    ).toEqual({ kind: "invite" });
  });

  it("não convida de novo quem já é colaborador ou já foi convidado", () => {
    expect(
      decideCodeTogether({
        hostId: HOST,
        peerId: PEER,
        projectOwnerId: HOST,
        collaborators: [member(PEER, "pending")],
      }),
    ).toEqual({ kind: "already_member", status: "pending" });
  });

  it("respeita o limite de 4 colaboradores (recusados não contam)", () => {
    const four = ["a", "b", "c", "d"].map((id) => member(id));
    expect(
      decideCodeTogether({ hostId: HOST, peerId: PEER, projectOwnerId: HOST, collaborators: four }),
    ).toEqual({ kind: "error", reason: "limit" });
    expect(
      decideCodeTogether({
        hostId: HOST,
        peerId: PEER,
        projectOwnerId: HOST,
        collaborators: [...four.slice(0, 3), member("e", "declined")],
      }),
    ).toEqual({ kind: "invite" });
  });

  it("só o dono convida e ninguém convida a si mesmo", () => {
    expect(
      decideCodeTogether({ hostId: HOST, peerId: PEER, projectOwnerId: PEER, collaborators: [] }),
    ).toEqual({ kind: "error", reason: "not_owner" });
    expect(
      decideCodeTogether({ hostId: HOST, peerId: HOST, projectOwnerId: HOST, collaborators: [] }),
    ).toEqual({ kind: "error", reason: "self" });
  });
});

describe("codeTogetherErrorReason", () => {
  it("traduz os códigos das RPCs de colaboração", () => {
    expect(codeTogetherErrorReason(new CollabServiceError("x", { code: "COLLAB_LIMIT_EXCEEDED" }))).toBe("limit");
    expect(codeTogetherErrorReason(new CollabServiceError("x", { code: "COLLAB_USER_BLOCKED" }))).toBe("blocked");
    expect(codeTogetherErrorReason(new CollabServiceError("x", { code: "COLLAB_NOT_FRIENDS" }))).toBe("not_friends");
    expect(codeTogetherErrorReason(new Error("rede"))).toBe("generic");
  });
});

describe("decideCollabInviteOpen", () => {
  it("dono abre direto; aceito abre; pendente aceita e abre; resto indisponível", () => {
    expect(decideCollabInviteOpen({ viewerId: HOST, ownerId: HOST, membershipStatus: null })).toBe("open");
    expect(decideCollabInviteOpen({ viewerId: PEER, ownerId: HOST, membershipStatus: "accepted" })).toBe("open");
    expect(decideCollabInviteOpen({ viewerId: PEER, ownerId: HOST, membershipStatus: "pending" })).toBe(
      "accept_then_open",
    );
    expect(decideCollabInviteOpen({ viewerId: PEER, ownerId: HOST, membershipStatus: "revoked" })).toBe(
      "unavailable",
    );
    expect(decideCollabInviteOpen({ viewerId: PEER, ownerId: HOST, membershipStatus: null })).toBe("unavailable");
  });

  it("link do Estúdio", () => {
    expect(buildStudioHref(PROJECT)).toBe(`/projetos?projeto=${PROJECT}`);
  });
});

describe("runCodeTogether", () => {
  const project = { id: PROJECT, user_id: HOST, title: "Jogo da velha" };

  function deps(over: Partial<Parameters<typeof runCodeTogether>[1]> = {}) {
    return {
      listCollaborators: vi.fn(async () => []),
      invite: vi.fn(async () => undefined),
      share: vi.fn(async () => undefined),
      ...over,
    };
  }

  it("convida, compartilha na conversa e devolve o link", async () => {
    const d = deps();
    await expect(runCodeTogether({ hostId: HOST, peerId: PEER, project }, d)).resolves.toEqual({
      ok: true,
      invited: true,
      href: `/projetos?projeto=${PROJECT}`,
    });
    expect(d.invite).toHaveBeenCalledWith(PROJECT, PEER);
    expect(d.share).toHaveBeenCalledTimes(1);
  });

  it("já colaborador: só compartilha de novo", async () => {
    const d = deps({ listCollaborators: vi.fn(async () => [member(PEER)]) });
    const result = await runCodeTogether({ hostId: HOST, peerId: PEER, project }, d);
    expect(result).toMatchObject({ ok: true, invited: false });
    expect(d.invite).not.toHaveBeenCalled();
    expect(d.share).toHaveBeenCalledTimes(1);
  });

  it("limite atingido: não convida nem compartilha", async () => {
    const d = deps({
      listCollaborators: vi.fn(async () => ["a", "b", "c", "d"].map((id) => member(id))),
    });
    await expect(runCodeTogether({ hostId: HOST, peerId: PEER, project }, d)).resolves.toEqual({
      ok: false,
      reason: "limit",
    });
    expect(d.share).not.toHaveBeenCalled();
  });

  it("erro do servidor (bloqueio) vira motivo legível e não compartilha", async () => {
    const d = deps({
      invite: vi.fn(async () => {
        throw new CollabServiceError("x", { code: "COLLAB_USER_BLOCKED" });
      }),
    });
    await expect(runCodeTogether({ hostId: HOST, peerId: PEER, project }, d)).resolves.toEqual({
      ok: false,
      reason: "blocked",
    });
    expect(d.share).not.toHaveBeenCalled();
  });

  it("falha ao compartilhar depois de convidar é erro genérico", async () => {
    const d = deps({
      share: vi.fn(async () => {
        throw new Error("rede");
      }),
    });
    await expect(runCodeTogether({ hostId: HOST, peerId: PEER, project }, d)).resolves.toEqual({
      ok: false,
      reason: "generic",
    });
  });
});
