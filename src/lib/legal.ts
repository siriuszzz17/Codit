/**
 * Dados do controlador e do encarregado (LGPD art. 41) usados em /privacidade e
 * /termos. Ficam em variáveis de build para não fixar dados pessoais no código.
 */
export interface LegalContact {
  controllerName: string | null;
  contactEmail: string | null;
}

export function readLegalContact(
  env: Record<string, string | undefined> = {
    NEXT_PUBLIC_LEGAL_CONTROLLER_NAME: process.env.NEXT_PUBLIC_LEGAL_CONTROLLER_NAME,
    NEXT_PUBLIC_LEGAL_CONTACT_EMAIL: process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL,
  },
): LegalContact {
  const name = env.NEXT_PUBLIC_LEGAL_CONTROLLER_NAME?.trim() || null;
  const email = env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim() || null;
  return {
    controllerName: name,
    contactEmail: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
  };
}

/**
 * Versão da Política e dos Termos. É a mesma gravada no aceite
 * (CURRENT_PRIVACY_VERSION): mudar o texto de forma relevante pede novo aceite.
 * Fica neste módulo sem imports para as páginas estáticas não puxarem código cliente.
 */
export const LEGAL_DOCS_VERSION = "2026-12";
