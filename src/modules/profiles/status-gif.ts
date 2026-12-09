/**
 * Hosts aceitos para o GIF do status. A lista é a mesma do `img-src` nos 5
 * pontos de CSP e do CHECK `chk_profiles_octopy_status_gif` no banco: um host
 * fora dela seria bloqueado pelo CSP e veria o IP de quem abre o perfil.
 */
const STATUS_GIF_URL_PATTERN =
  /^https:\/\/(([a-z0-9-]+\.)*giphy\.com|media\.tenor\.com|c\.tenor\.com)\/\S+\.gif([?#].*)?$/i;

export const STATUS_GIF_HOSTS_LABEL = "Giphy ou Tenor";

export function isAllowedStatusGifUrl(url: string | null | undefined): url is string {
  return typeof url === "string" && STATUS_GIF_URL_PATTERN.test(url.trim());
}
