import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/axe";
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

        // 3. Exportação LGPD JSON em /conta + histórico de consentimentos (sem banner antigo)
        await loginPage.goto("/conta#privacy");
        await expect(
          loginPage.getByRole("heading", {
            name: "Privacidade, Moderação e Dados (LGPD)",
          }),
        ).toBeVisible();
        await expect(
          loginPage.getByTestId("privacy-consent-dialog"),
        ).toHaveCount(0);
        await expect(
          loginPage.getByText("Confirme o aceite da Política de Privacidade"),
        ).toHaveCount(0);
        await expect(
          loginPage.getByTestId("privacy-consent-history"),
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
          expect(Array.isArray(parsed.privacy_consents)).toBe(true);
          expect((parsed.privacy_consents as unknown[]).length).toBe(1);
        }

        await expect(
          loginPage.getByText("Exportação JSON salva com sucesso."),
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

  test("exige aceite único em diálogo para conta sem consentimento e em atualização de versão sem bloquear /privacidade", async ({
    browser,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("consent");
    const createdIds: string[] = [];

    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: user.email,
        password: user.password,
        email_confirm: true,
        user_metadata: {
          full_name: user.fullName,
          username: user.username,
        },
      });
    expect(createErr).toBeNull();
    expect(created.user?.id).toBeTruthy();
    const userId = created.user!.id;
    createdIds.push(userId);

    const context = await browser.newContext({ locale: "pt-BR" });
    const page = await context.newPage();

    try {
      await signInViaUi(page, user.email, user.password);

      // 1. Diálogo obrigatório aparece para usuário sem aceite prévio
      const dialog = page.getByTestId("privacy-consent-dialog");
      await expect(dialog).toBeVisible();

      // 2. /privacidade não é bloqueada
      await dialog
        .getByRole("link", { name: "Ler Política de Privacidade" })
        .click();
      await expect(page).toHaveURL(/\/privacidade/);
      await expect(page.getByTestId("privacy-consent-dialog")).toHaveCount(0);

      // 3. Ao voltar para /conta, diálogo aparece; ao aceitar, grava 1 registro e não volta no reload
      await page.goto("/conta#privacy");
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("button", { name: "Aceitar e continuar" })
        .click();
      await expect(dialog).toHaveCount(0);

      await page.reload();
      await expect(page.getByTestId("privacy-consent-dialog")).toHaveCount(0);
      await expect(page.getByTestId("privacy-consent-history")).toBeVisible();
      await expectNoSeriousA11yViolations(page);

      const { data: rowsAfterFirst } = await admin
        .from("privacy_consents")
        .select("id, document_version")
        .eq("user_id", userId);
      expect(rowsAfterFirst?.length).toBe(1);

      // 4. Simula versão anterior no perfil para validar reaceite único
      await admin
        .from("profiles")
        .update({ privacy_version: "2025-01" })
        .eq("id", userId);

      await page.reload();
      await expect(page.getByTestId("privacy-consent-dialog")).toBeVisible();
      await page
        .getByTestId("privacy-consent-dialog")
        .getByRole("button", { name: "Aceitar e continuar" })
        .click();
      await expect(page.getByTestId("privacy-consent-dialog")).toHaveCount(0);
    } finally {
      await context.close();
      await cleanupUsersByIds(admin, createdIds);
    }
  });
});
