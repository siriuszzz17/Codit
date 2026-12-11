import { CollabServiceError } from "@/modules/sandbox/collab/collab-service";

/** Limite de colaboradores por projeto (pendentes + aceitos), igual ao do banco. */
export const CODE_TOGETHER_MAX_COLLABORATORS = 4;

export type CodeTogetherFailure =
  | "limit"
  | "blocked"
  | "not_friends"
  | "not_owner"
  | "self"
  | "generic";

type MembershipStatus = "pending" | "accepted" | "declined" | "revoked";

interface CollaboratorLike {
  collaborator_id: string;
  status: MembershipStatus | string;
}

export type CodeTogetherDecision =
  | { kind: "invite" }
  | { kind: "already_member"; status: string }
  | { kind: "error"; reason: Extract<CodeTogetherFailure, "limit" | "not_owner" | "self"> };

export function decideCodeTogether(input: {
  hostId: string;
  peerId: string;
  projectOwnerId: string;
  collaborators: readonly CollaboratorLike[];
}): CodeTogetherDecision {
  if (input.peerId === input.hostId) return { kind: "error", reason: "self" };
  if (input.projectOwnerId !== input.hostId) return { kind: "error", reason: "not_owner" };
  const active = input.collaborators.filter(
    (item) => item.status === "pending" || item.status === "accepted",
  );
  const existing = active.find((item) => item.collaborator_id === input.peerId);
  if (existing) return { kind: "already_member", status: existing.status };
  if (active.length >= CODE_TOGETHER_MAX_COLLABORATORS) {
    return { kind: "error", reason: "limit" };
  }
  return { kind: "invite" };
}

export function codeTogetherErrorReason(error: unknown): CodeTogetherFailure {
  if (error instanceof CollabServiceError) {
    if (error.code === "COLLAB_LIMIT_EXCEEDED") return "limit";
    if (error.code === "COLLAB_USER_BLOCKED") return "blocked";
    if (error.code === "COLLAB_NOT_FRIENDS") return "not_friends";
  }
  return "generic";
}

export function decideCollabInviteOpen(input: {
  viewerId: string;
  ownerId: string;
  membershipStatus: string | null;
}): "open" | "accept_then_open" | "unavailable" {
  if (input.viewerId === input.ownerId) return "open";
  if (input.membershipStatus === "accepted") return "open";
  if (input.membershipStatus === "pending") return "accept_then_open";
  return "unavailable";
}

export function buildStudioHref(projectId: string): string {
  return `/projetos?projeto=${projectId}`;
}

export interface CodeTogetherDeps {
  listCollaborators: (projectId: string) => Promise<CollaboratorLike[]>;
  invite: (projectId: string, peerId: string) => Promise<unknown>;
  share: () => Promise<unknown>;
}

export type CodeTogetherResult =
  | { ok: true; invited: boolean; href: string }
  | { ok: false; reason: CodeTogetherFailure };

/** Fluxo do "Programar junto": convida pelas RPCs existentes e compartilha na conversa. */
export async function runCodeTogether(
  input: {
    hostId: string;
    peerId: string;
    project: { id: string; user_id: string; title: string };
  },
  deps: CodeTogetherDeps,
): Promise<CodeTogetherResult> {
  const { hostId, peerId, project } = input;
  try {
    const collaborators = await deps.listCollaborators(project.id);
    const decision = decideCodeTogether({
      hostId,
      peerId,
      projectOwnerId: project.user_id,
      collaborators,
    });
    if (decision.kind === "error") return { ok: false, reason: decision.reason };
    const invited = decision.kind === "invite";
    if (invited) await deps.invite(project.id, peerId);
    await deps.share();
    return { ok: true, invited, href: buildStudioHref(project.id) };
  } catch (error) {
    return { ok: false, reason: codeTogetherErrorReason(error) };
  }
}
