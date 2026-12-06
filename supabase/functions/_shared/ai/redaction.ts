// Redução de risco, não garantia: mascara formatos conhecidos de segredo e e-mails.
const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[chave privada removida]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[token removido]"],
  [/\b(?:sk|rk)-[A-Za-z0-9_-]{16,}/g, "[chave removida]"],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, "[chave removida]"],
  [/\b(?:gsk|ghp|gho|github_pat|sbp|sb_secret)_[A-Za-z0-9_]{16,}/g, "[chave removida]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[chave removida]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-mail removido]"],
];

export function redactSensitive(text: string): string {
  return PATTERNS.reduce((out, [pattern, label]) => out.replace(pattern, label), text);
}

export function isSensitivePath(path: string): boolean {
  const name = path.split("/").pop() ?? path;
  return /^\.env(\..*)?$/i.test(name) || /\.(pem|key|p12|keystore|jks)$/i.test(name);
}
