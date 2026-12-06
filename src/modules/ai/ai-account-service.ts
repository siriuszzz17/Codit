import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { assertHasAuthenticatedSession } from "@/lib/supabase/session-guard";
import type { AiTier, ProviderId } from "@/modules/ai/ai-schemas";

export interface AiCredential {
  provider: ProviderId;
  last4: string;
}

export interface AiCatalogEntry {
  provider: ProviderId;
  modelId: string;
  displayName: string;
  tier: Exclude<AiTier, "byok">;
}

export interface AiAssessment {
  id: string;
  provider: string;
  plan: string;
  trainingUse: string;
  retention: string;
  regions: string;
  intlTransfer: string;
  saasTerms: string;
  sources: string[];
  status: "draft" | "approved" | "rejected";
}

async function session(client?: CoditSupabaseClient) {
  const supabase = client ?? requireSupabaseClient();
  await assertHasAuthenticatedSession(
    supabase,
    (message) => new Error(message),
  );
  return supabase;
}

function check<T>(
  result: { data: T; error: unknown },
  message: string,
): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) {
    throw new Error(message);
  }
  return result.data;
}

export async function listAiCredentials(
  client?: CoditSupabaseClient,
): Promise<AiCredential[]> {
  const supabase = await session(client);
  const rows = check(
    await supabase.from("ai_provider_credentials").select("provider,last4"),
    "Não foi possível carregar suas chaves.",
  );
  return rows.map((row) => ({
    provider: row.provider as ProviderId,
    last4: row.last4,
  }));
}

export async function saveAiCredential(
  provider: ProviderId,
  secret: string,
  client?: CoditSupabaseClient,
): Promise<void> {
  const supabase = await session(client);
  const { error } = await supabase.rpc("upsert_ai_credential", {
    p_provider: provider,
    p_secret: secret.trim(),
  });
  // A mensagem do banco não é repassada para nunca ecoar a chave.
  if (error)
    throw new Error("Chave recusada. Confira o valor e tente novamente.");
}

export async function revokeAiCredential(
  provider: ProviderId,
  client?: CoditSupabaseClient,
): Promise<void> {
  const supabase = await session(client);
  const { error } = await supabase.rpc("revoke_ai_credential", {
    p_provider: provider,
  });
  if (error) throw new Error("Não foi possível revogar a chave.");
}

export async function listAiCatalog(
  client?: CoditSupabaseClient,
): Promise<AiCatalogEntry[]> {
  const supabase = await session(client);
  const rows = check(
    await supabase
      .from("ai_model_catalog")
      .select("provider,model_id,display_name,tier")
      .eq("enabled", true),
    "Não foi possível carregar o catálogo de modelos.",
  );
  return rows.map((row) => ({
    provider: row.provider as ProviderId,
    modelId: row.model_id,
    displayName: row.display_name,
    tier: row.tier as AiCatalogEntry["tier"],
  }));
}

export async function listAiAssessments(
  client?: CoditSupabaseClient,
): Promise<AiAssessment[]> {
  const supabase = await session(client);
  const rows = check(
    await supabase
      .from("ai_provider_assessments")
      .select("*")
      .order("provider"),
    "Não foi possível carregar as avaliações.",
  );
  return rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    plan: row.plan,
    trainingUse: row.training_use,
    retention: row.retention,
    regions: row.regions,
    intlTransfer: row.intl_transfer,
    saasTerms: row.saas_terms,
    sources: Array.isArray(row.sources)
      ? row.sources.filter((s) => typeof s === "string")
      : [],
    status: row.status as AiAssessment["status"],
  }));
}

export async function reviewAiAssessment(
  id: string,
  status: AiAssessment["status"],
  client?: CoditSupabaseClient,
): Promise<void> {
  const supabase = await session(client);
  const { error } = await supabase.rpc("review_ai_provider_assessment", {
    p_id: id,
    p_status: status,
  });
  if (error) throw new Error("Somente o founder pode avaliar provedores.");
}

export async function countMyAiUsage(client?: CoditSupabaseClient) {
  const supabase = await session(client);
  const since = new Date();
  since.setUTCDate(1);
  since.setUTCHours(0, 0, 0, 0);
  const rows = check(
    await supabase
      .from("ai_usage_events")
      .select(
        "billing_source,input_tokens,output_tokens,estimated_cost_usd,created_at",
      )
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: false })
      .limit(1000),
    "Não foi possível carregar seu consumo.",
  );
  const today = new Date().toISOString().slice(0, 10);
  const platform = rows.filter((row) => row.billing_source !== "byok");
  return {
    platformToday: platform.filter((row) => row.created_at.startsWith(today))
      .length,
    platformMonth: platform.length,
    ownKeyMonth: rows.length - platform.length,
    inputTokens: rows.reduce((sum, row) => sum + row.input_tokens, 0),
    outputTokens: rows.reduce((sum, row) => sum + row.output_tokens, 0),
  };
}

export async function getAiUsageSummary(
  days = 30,
  client?: CoditSupabaseClient,
) {
  const supabase = await session(client);
  return check(
    await supabase.rpc("admin_ai_usage_summary", { p_days: days }),
    "Não foi possível carregar o consumo da plataforma.",
  );
}

export async function recordAiPatchDecision(
  projectId: string,
  target: string,
  applied: boolean,
  client?: CoditSupabaseClient,
): Promise<void> {
  const supabase = await session(client);
  await supabase.rpc("record_ai_patch_decision", {
    p_project_id: projectId,
    p_target: target,
    p_applied: applied,
  });
}
