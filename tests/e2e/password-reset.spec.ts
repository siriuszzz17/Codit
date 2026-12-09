import { expect, test } from "@playwright/test";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signInViaUi,
  signUpViaUi,
} from "./helpers/supabase-local";

test.describe("Recuperação de senha (UX-02)", () => {
  test("pede o link, abre a rota de nova senha, salva e entra com a senha nova", async ({
    browser,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("reset");
    const newPassword = `NovaSenha${Date.now()}`;
    const createdIds: string[] = [];

    const signupContext = await browser.newContext({ locale: "pt-BR" });
    try {
      await signUpViaUi(await signupContext.newPage(), user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);
      expect(userId).not.toBeNull();
    } finally {
      await signupContext.close();
    }

    const context = await browser.newContext({ locale: "pt-BR" });
    const page = await context.newPage();
    try {
      // 1. Pedir o link a partir da tela de login.
      await page.goto("/auth?mode=login");
      await page.locator("#codit-auth-email").fill(user.email);
      await page.getByRole("link", { name: "Esqueci minha senha" }).click();
      await expect(page).toHaveURL(/\/auth\/recuperar-senha/);
      await expect(page.locator("#codit-reset-email")).toHaveValue(user.email);
      await page.getByRole("button", { name: "Enviar link de recuperação" }).click();
      await expect(page.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();

      // 2. Abrir o link do e-mail (gerado pelo admin, como o template faria).
      const { data, error } = await admin.auth.admin.generateLink({
        type: "recovery",
        email: user.email,
      });
      expect(error).toBeNull();
      const tokenHash = data.properties?.hashed_token;
      expect(tokenHash).toBeTruthy();
      await page.goto(
        `/auth/callback?token_hash=${encodeURIComponent(tokenHash ?? "")}&type=recovery`,
      );
      await expect(page).toHaveURL(/\/auth\/nova-senha/, { timeout: 20_000 });

      // 3. Definir a nova senha.
      await page.locator("#codit-new-password").fill(newPassword);
      await page.locator("#codit-new-password-confirm").fill(newPassword);
      await page.getByRole("button", { name: "Salvar nova senha" }).click();
      await expect(page.getByRole("heading", { name: "Senha alterada" })).toBeVisible();
    } finally {
      await context.close();
    }

    // 4. Entrar com a senha nova em contexto limpo.
    const loginContext = await browser.newContext({ locale: "pt-BR" });
    try {
      await signInViaUi(await loginContext.newPage(), user.email, newPassword);
    } finally {
      await loginContext.close();
      await cleanupUsersByIds(admin, createdIds);
    }
  });

  test("link inválido ou aberto sem sessão oferece pedir um novo", async ({ page }) => {
    await page.goto("/auth/nova-senha");
    await expect(
      page.getByRole("heading", { name: "Este link não vale mais" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir link novo" })).toHaveAttribute(
      "href",
      "/auth/recuperar-senha",
    );
  });
});
