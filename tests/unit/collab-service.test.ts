import { describe, expect, it, vi } from "vitest";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  buildCollabChannelTopic,
  pickCollabUserColor,
} from "@/modules/sandbox/collab/collab-schemas";
import {
  buildCollabProblemDetails,
  CollabServiceError,
  CollabValidationError,
  inviteProjectCollaborator,
  removeProjectCollaborator,
  respondProjectCollaboratorInvite,
} from "@/modules/sandbox/collab/collab-service";

function createRpcClientMock(
  userId: string,
  rpcImpl: (fn: string, args?: Record<string, unknown>) => Promise<unknown>,
): CoditSupabaseClient {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: userId } },
        error: null,
      }),
    },
    rpc: vi.fn(rpcImpl),
  } as unknown as CoditSupabaseClient;
}

describe("collab-service", () => {
  const ownerId = "11111111-1111-4111-8111-111111111111";
  const friendId = "22222222-2222-4222-8222-222222222222";
  const projectId = "33333333-3333-4333-8333-333333333333";

  it("gera tópico privado e cor determinística por userId", () => {
    expect(buildCollabChannelTopic(projectId)).toBe(
      `codit:collab:${projectId}`,
    );
    expect(pickCollabUserColor(ownerId)).toBe(pickCollabUserColor(ownerId));
  });

  it("valida UUIDs antes de chamar RPC", async () => {
    const client = createRpcClientMock(ownerId, async () => ({
      data: null,
      error: null,
    }));

    await expect(
      inviteProjectCollaborator(ownerId, "invalido", friendId, client),
    ).rejects.toBeInstanceOf(CollabValidationError);
  });

  it("mapeia erros de domínio COLLAB_NOT_FRIENDS e COLLAB_LIMIT_EXCEEDED", async () => {
    const notFriendsClient = createRpcClientMock(ownerId, async () => ({
      data: null,
      error: { message: "COLLAB_NOT_FRIENDS" },
      status: 400,
    }));

    await expect(
      inviteProjectCollaborator(ownerId, projectId, friendId, notFriendsClient),
    ).rejects.toMatchObject({
      name: "CollabServiceError",
      code: "COLLAB_NOT_FRIENDS",
      status: 403,
    });

    const limitClient = createRpcClientMock(ownerId, async () => ({
      data: null,
      error: { message: "COLLAB_LIMIT_EXCEEDED" },
      status: 400,
    }));

    await expect(
      inviteProjectCollaborator(ownerId, projectId, friendId, limitClient),
    ).rejects.toMatchObject({
      name: "CollabServiceError",
      code: "COLLAB_LIMIT_EXCEEDED",
      status: 409,
    });
  });

  it("aceita convite e remove colaborador via RPC", async () => {
    const client = createRpcClientMock(friendId, async (fn) => {
      if (fn === "respond_project_collaborator_invite") {
        return {
          data: {
            id: "44444444-4444-4444-8444-444444444444",
            project_id: projectId,
            owner_id: ownerId,
            collaborator_id: friendId,
            status: "accepted",
            role: "editor",
          },
          error: null,
          status: 200,
        };
      }
      return { data: true, error: null, status: 200 };
    });

    const accepted = await respondProjectCollaboratorInvite(
      friendId,
      projectId,
      true,
      client,
    );
    expect(accepted.status).toBe("accepted");

    const removed = await removeProjectCollaborator(
      friendId,
      projectId,
      friendId,
      client,
    );
    expect(removed).toBe(true);
  });

  it("converte erros de serviço para ProblemDetails RFC 9457", () => {
    const err = new CollabServiceError("Bloqueado", {
      code: "COLLAB_USER_BLOCKED",
      status: 403,
    });
    const problem = buildCollabProblemDetails(err);
    expect(problem.status).toBe(403);
    expect(problem.type).toBe("https://codit.app/problems/collab-user-blocked");
    expect(problem.detail).toBe("Bloqueado");
  });
});
