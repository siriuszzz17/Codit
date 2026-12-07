import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import type {
  UserCertificateRpcRow,
  VerifiedCertificateRpcRow,
} from "@/lib/supabase/database.types";
import { toLearningRpcError } from "@/modules/learning/rpc-errors";

export const CERTIFICATE_CODE_PATTERN = /^CDT-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

/** Aceita o código com espaços, minúsculas ou sem hífens e devolve o formato canônico. */
export function normalizeCertificateCode(raw: string): string | null {
  const compact = raw.toUpperCase().replace(/[^0-9A-Z]/g, "");
  const body = compact.startsWith("CDT") ? compact.slice(3) : compact;
  if (!/^[0-9A-F]{12}$/.test(body)) return null;
  const code = `CDT-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
  return CERTIFICATE_CODE_PATTERN.test(code) ? code : null;
}

export function buildCertificatePath(code: string): string {
  return `/certificado?codigo=${encodeURIComponent(code)}`;
}

export async function issueTrackCertificate(
  trackId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<string> {
  const { data, error } = await client.rpc("issue_track_certificate", {
    p_track_id: trackId,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível emitir o certificado.");
  return data as string;
}

export async function verifyTrackCertificate(
  code: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<VerifiedCertificateRpcRow | null> {
  const normalized = normalizeCertificateCode(code);
  if (!normalized) return null;
  const { data, error } = await client.rpc("verify_track_certificate", {
    p_code: normalized,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível verificar o certificado.");
  const rows = (data ?? []) as VerifiedCertificateRpcRow[];
  return rows[0] ?? null;
}

export async function listUserCertificates(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<UserCertificateRpcRow[]> {
  const { data, error } = await client.rpc("list_user_certificates", {
    p_user_id: userId,
  });
  if (error) throw toLearningRpcError(error, "Não foi possível carregar os certificados.");
  return (data ?? []) as UserCertificateRpcRow[];
}
