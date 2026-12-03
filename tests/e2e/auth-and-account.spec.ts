import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signInViaUi,
  signUpViaUi,
} from "./helpers/supabase-local";

test.describe("Autenticação, exportação LGPD e exclusão de conta", () => {
  test("cadastra, faz login, exporta JSON de dados e exclui a conta definitivamente", async ({
    browser,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("conta");
    const createdIds: string[] = [];

    const context = await browser.newContext({
      acceptDownloads: true,
      locale: "pt-BR",
    });
    const page = await context.newPage();

    try {
      // 1. Cadastro via UI
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);
      expect(userId).not.toBeNull();

      // 2. Login em contexto limpo para validar persistência de credenciais
      const loginContext = await browser.newContext({
        acceptDownloads: true,
        locale: "pt-BR",
      });
      const loginPage = await loginContext.newPage();
      try {
        await signInViaUi(loginPage, user.email, user.password);

        // 3. Exportação LGPD JSON em /conta
        await loginPage.goto("/conta");
        await expect(
          loginPage.getByRole("heading", {
            name: "Privacidade, Moderação e Dados (LGPD)",
          }),
        ).toBeVisible();

        const [download] = await Promise.all([
          loginPage.waitForEvent("download"),
          loginPage
            .getByRole("button", { name: "Exportar meus dados (JSON)" })
            .click(),
        ]);

        expect(download.suggestedFilename()).toContain(user.username);
        const downloadedPath = await download.path();
        expect(downloadedPath).toBeTruthy();
        if (downloadedPath) {
          const rawJson = await readFile(downloadedPath, "utf8");
          const parsed = JSON.parse(rawJson) as Record<string, unknown>;
          expect(parsed).toBeTruthy();
          expect(rawJson).toContain(user.username);
        }

        await expect(
          loginPage.getByText("Exportação JSON baixada com sucesso."),
        ).toBeVisible();

        // 4. Exclusão definitiva da conta confirmada por @username
        await loginPage
          .getByRole("button", { name: "Excluir minha conta definitivamente" })
          .click();

        const dialog = loginPage.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await dialog
          .locator("#codit-confirm-delete-username")
          .fill(`@${user.username}`);
        await dialog
          .getByRole("button", { name: "Confirmar exclusão" })
          .click();

        await expect(loginPage).toHaveURL(/\/$/, { timeout: 20_000 });

        // 5. Confirma que o perfil foi removido do banco
        const remainingId = await findUserIdByEmail(admin, user.email);
        expect(remainingId).toBeNull();
      } finally {
        await loginContext.close();
      }
    } finally {
      await context.close();
      await cleanupUsersByIds(admin, createdIds);
    }
  });
});
