/**
 * Perfil profissional: redes extras, "aberto a oportunidades" e repositórios
 * em destaque (`public.profile_portfolios`). Os repositórios em destaque são
 * gravados só pela Edge Function `github-bridge`.
 */
import { z } from "zod";
import {
  requireSupabaseClient,
  type CoditSupabaseClient,
} from "@/lib/supabase/client";
import { assertAuthenticatedUserMatches } from "@/lib/supabase/session-guard";
import { featuredRepoSchema, type FeaturedRepo } from "@/modules/github/github-service";

export const PORTFOLIO_SOCIAL_NETWORKS = [
  { id: "x", label: "X", hosts: ["x.com", "twitter.com"], placeholder: "https://x.com/seu-usuario" },
  { id: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"], placeholder: "https://youtube.com/@seu-canal" },
  { id: "instagram", label: "Instagram", hosts: ["instagram.com"], placeholder: "https://instagram.com/seu-usuario" },
  { id: "devto", label: "DEV", hosts: ["dev.to"], placeholder: "https://dev.to/seu-usuario" },
  { id: "medium", label: "Medium", hosts: ["medium.com"], placeholder: "https://medium.com/@seu-usuario" },
  { id: "behance", label: "Behance", hosts: ["behance.net"], placeholder: "https://behance.net/seu-usuario" },
] as const;

export type PortfolioSocialNetworkId = (typeof PORTFOLIO_SOCIAL_NETWORKS)[number]["id"];
export type PortfolioSocialLinks = Partial<Record<PortfolioSocialNetworkId, string>>;

export interface ProfilePortfolio {
  openToWork: boolean;
  socialLinks: PortfolioSocialLinks;
  featuredRepos: FeaturedRepo[];
  featuredReposSyncedAt: string | null;
}

export const EMPTY_PORTFOLIO: ProfilePortfolio = {
  openToWork: false,
  socialLinks: {},
  featuredRepos: [],
  featuredReposSyncedAt: null,
};

export class PortfolioServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PortfolioServiceError";
  }
}

function hostMatches(hostname: string, allowed: readonly string[]): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  return allowed.some((item) => host === item || host.endsWith(`.${item}`));
}

/**
 * Valida e normaliza um link de rede social. Vazio vira `null`; URL fora do
 * domínio da rede gera mensagem de erro para o formulário.
 */
export function normalizeSocialLink(
  network: PortfolioSocialNetworkId,
  raw: string,
): { value: string | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: null };
  const meta = PORTFOLIO_SOCIAL_NETWORKS.find((item) => item.id === network)!;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return { value: null, error: `Link do ${meta.label} inválido.` };
  }
  if (url.username || url.password || !hostMatches(url.hostname, meta.hosts)) {
    return { value: null, error: `Use um link de ${meta.hosts[0]}.` };
  }
  url.protocol = "https:";
  const value = url.toString();
  if (value.length > 200) {
    return { value: null, error: "O link pode ter no máximo 200 caracteres." };
  }
  return { value, error: null };
}

const portfolioRowSchema = z.object({
  open_to_work: z.boolean().catch(false),
  social_links: z.record(z.string(), z.unknown()).catch({}),
  featured_repos: z.array(z.unknown()).catch([]),
  featured_repos_synced_at: z.string().nullable().catch(null),
});

function toPortfolio(raw: unknown): ProfilePortfolio {
  const parsed = portfolioRowSchema.safeParse(raw);
  if (!parsed.success) return EMPTY_PORTFOLIO;
  const socialLinks: PortfolioSocialLinks = {};
  for (const network of PORTFOLIO_SOCIAL_NETWORKS) {
    const value = parsed.data.social_links[network.id];
    if (typeof value === "string") {
      const normalized = normalizeSocialLink(network.id, value);
      if (normalized.value) socialLinks[network.id] = normalized.value;
    }
  }
  const featuredRepos = parsed.data.featured_repos.flatMap((item) => {
    const repo = featuredRepoSchema.safeParse(item);
    return repo.success && repo.data.html_url.startsWith("https://github.com/")
      ? [repo.data]
      : [];
  });
  return {
    openToWork: parsed.data.open_to_work,
    socialLinks,
    featuredRepos,
    featuredReposSyncedAt: parsed.data.featured_repos_synced_at,
  };
}

export async function getProfilePortfolio(
  userId: string,
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ProfilePortfolio> {
  const { data, error } = await client
    .from("profile_portfolios")
    .select("open_to_work, social_links, featured_repos, featured_repos_synced_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return EMPTY_PORTFOLIO;
  return toPortfolio(data);
}

export async function saveProfilePortfolio(
  userId: string,
  input: { openToWork: boolean; socialLinks: PortfolioSocialLinks },
  client: CoditSupabaseClient = requireSupabaseClient(),
): Promise<ProfilePortfolio> {
  await assertAuthenticatedUserMatches(
    userId,
    client,
    (message) => new PortfolioServiceError(message),
  );
  const socialLinks: Record<string, string> = {};
  for (const network of PORTFOLIO_SOCIAL_NETWORKS) {
    const raw = input.socialLinks[network.id];
    if (!raw) continue;
    const normalized = normalizeSocialLink(network.id, raw);
    if (normalized.error) throw new PortfolioServiceError(normalized.error);
    if (normalized.value) socialLinks[network.id] = normalized.value;
  }
  const { data, error } = await client
    .from("profile_portfolios")
    .upsert(
      { user_id: userId, open_to_work: input.openToWork, social_links: socialLinks },
      { onConflict: "user_id" },
    )
    .select("open_to_work, social_links, featured_repos, featured_repos_synced_at")
    .single();
  if (error || !data) {
    throw new PortfolioServiceError(
      "Não foi possível salvar o perfil profissional. Tente de novo.",
    );
  }
  return toPortfolio(data);
}
