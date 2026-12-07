import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const mockSignOut = vi.fn(async () => undefined);
const mockRefreshProfile = vi.fn(async () => null);

vi.mock("@/modules/auth/auth-provider", () => ({
  useAuth: () => ({
    user: {
      id: "user-123",
      email: "aluno@codit.dev",
      user_metadata: { full_name: "Aluno Codit" },
      created_at: "2026-01-01T00:00:00.000Z",
    },
    profile: {
      id: "user-123",
      email: "aluno@codit.dev",
      full_name: "Aluno Codit",
      username: "alunocodit",
      username_changed_at: null,
      avatar_url: null,
      role: "student",
      bio: null,
      github_username: null,
      headline: null,
      location: null,
      website_url: null,
      linkedin_url: null,
      banner_preset: "midnight",
      accent_theme: "violet",
      avatar_frame: "none",
      octopy_companion: "classic",
      skills: [],
      show_email: false,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
    isLoading: false,
    isConfigured: true,
    authError: null,
    refreshProfile: mockRefreshProfile,
    signOut: mockSignOut,
  }),
}));

vi.mock("@/lib/use-is-online", () => ({
  useIsOnline: () => true,
}));

vi.mock("@/components/account/profile-hero-card", () => ({
  ProfileHeroCard: () => React.createElement("div", { "data-testid": "profile-hero" }),
}));

vi.mock("@/components/account/profile-customizer-panel", () => ({
  ProfileCustomizerPanel: () =>
    React.createElement("div", { "data-testid": "profile-customizer" }),
}));

vi.mock("@/components/account/privacy-data-panel", () => ({
  PrivacyDataPanel: () =>
    React.createElement("div", { "data-testid": "privacy-data-panel" }),
}));

vi.mock("@/components/account/security-panel", () => ({
  SecurityPanel: () =>
    React.createElement("div", { "data-testid": "security-panel" }),
}));

// O logout fica na seção "Senha e sessão" das configurações.
vi.mock("@/components/settings/use-settings-section", () => ({
  useSettingsSection: () => ["security", () => undefined],
}));

import {
  AccountSignOutSection,
  AccountWorkspace,
} from "@/components/account/account-workspace";

describe("E1: Logout na seção Senha e sessão", () => {
  it("renderiza o botão 'Sair da conta' no fim da seção Senha e sessão, visível em mobile e desktop", () => {
    const html = renderToStaticMarkup(React.createElement(AccountWorkspace));

    expect(html).toContain("Sair da conta");
    expect(html).toContain("account-sign-out-heading");

    const securityIndex = html.indexOf('data-testid="security-panel"');
    const signOutIndex = html.indexOf('id="account-sign-out-heading"');
    expect(securityIndex).toBeGreaterThan(-1);
    expect(signOutIndex).toBeGreaterThan(securityIndex);

    // Garante que a seção não está escondida no mobile (ex.: sem classes 'hidden')
    const sectionMatch = html.match(
      /<section[^>]*aria-labelledby="account-sign-out-heading"[^>]*>/,
    );
    expect(sectionMatch).not.toBeNull();
    expect(sectionMatch?.[0]).not.toMatch(/\bhidden\b/);
  });

  it("não executa signOut imediatamente na renderização inicial de AccountSignOutSection (exige confirmação)", () => {
    const onSignOut = vi.fn(async () => undefined);
    const html = renderToStaticMarkup(
      React.createElement(AccountSignOutSection, { onSignOut }),
    );

    expect(html).toContain("Sair da conta");
    expect(html).not.toContain("Confirmar saída");
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it("mantém clearNativeAuthSession no fluxo de signOut do AuthProvider", () => {
    const authProviderSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/modules/auth/auth-provider.tsx"),
      "utf8",
    );

    const signOutBlock = authProviderSource.slice(
      authProviderSource.indexOf("const signOut = useCallback"),
      authProviderSource.indexOf("const value = useMemo"),
    );

    expect(signOutBlock).toContain("clearNativeAuthSession()");
    expect(signOutBlock).toContain("signOutUser(client)");
  });
});
