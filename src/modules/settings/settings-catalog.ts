// Catálogo das categorias de /conta (barra lateral estilo configurações de apps de chat).

export type SettingsSectionId =
  | "profile"
  | "portfolio"
  | "security"
  | "privacy"
  | "notifications"
  | "voice"
  | "appearance"
  | "accessibility"
  | "ai";

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  description: string;
}

export interface SettingsGroup {
  id: string;
  label: string | null;
  sections: ReadonlyArray<SettingsSection>;
}

export const SETTINGS_GROUPS: ReadonlyArray<SettingsGroup> = [
  {
    id: "account",
    label: null,
    sections: [
      {
        id: "profile",
        label: "Meu perfil",
        description: "Identidade, estilo do perfil e habilidades.",
      },
      {
        id: "portfolio",
        label: "Perfil profissional",
        description: "GitHub, repositórios em destaque e redes sociais.",
      },
      {
        id: "security",
        label: "Senha e sessão",
        description: "Altere a senha e encerre a sessão neste aparelho.",
      },
      {
        id: "privacy",
        label: "Dados e privacidade",
        description: "Controles de privacidade, exportação em JSON e exclusão.",
      },
      {
        id: "notifications",
        label: "Notificações",
        description: "Escolha o que avisa você e silencie conversas.",
      },
    ],
  },
  {
    id: "experience",
    label: "Experiência",
    sections: [
      {
        id: "voice",
        label: "Voz e vídeo",
        description: "Microfone, volume das chamadas e processamento de áudio.",
      },
      {
        id: "appearance",
        label: "Aparência e editor",
        description: "Tema, papel de parede, idioma e editor de código.",
      },
      {
        id: "accessibility",
        label: "Acessibilidade e sons",
        description: "Texto, contraste, movimento, sons e vibração.",
      },
      {
        id: "ai",
        label: "Octopy IA",
        description: "Chaves próprias, provedores e uso do assistente.",
      },
    ],
  },
];

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = "profile";

const ALL_SECTIONS: ReadonlyArray<SettingsSection> = SETTINGS_GROUPS.flatMap(
  (group) => group.sections,
);

export function isSettingsSectionId(
  value: unknown,
): value is SettingsSectionId {
  return ALL_SECTIONS.some((section) => section.id === value);
}

export function getSettingsSection(id: SettingsSectionId): SettingsSection {
  const found = ALL_SECTIONS.find((section) => section.id === id);
  if (!found) {
    throw new Error(`Seção de configurações desconhecida: ${id}`);
  }
  return found;
}

/** Lê a seção do hash da URL (`/conta#voice`); retorna o padrão quando inválido. */
export function parseSettingsHash(hash: string): SettingsSectionId {
  const raw = hash.replace(/^#/, "").trim().toLowerCase();
  return isSettingsSectionId(raw) ? raw : DEFAULT_SETTINGS_SECTION;
}
