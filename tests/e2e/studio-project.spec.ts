import { expect, test } from "@playwright/test";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signUpViaUi,
} from "./helpers/supabase-local";

test.describe("Estúdio de Projetos", () => {
  test("cria e salva projeto no Estúdio e confirma persistência após reload", async ({
    page,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("studio");
    const createdIds: string[] = [];
    const projectTitle = `Projeto E2E ${user.username}`;

    try {
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);

      await page.goto("/projetos");
      await page.getByRole("button", { name: "Novo projeto" }).first().click();

      const titleInput = page.getByPlaceholder(
        "Título do projeto (ex.: Calculadora de IMC)",
      );
      await expect(titleInput).toBeVisible();
      await titleInput.fill(projectTitle);

      await page.getByRole("button", { name: "Salvar projeto" }).click();

      await expect(page.getByText(projectTitle).first()).toBeVisible({
        timeout: 20_000,
      });

      // Recarrega para confirmar persistência no PostgreSQL local
      await page.reload();
      await expect(page.getByText(projectTitle).first()).toBeVisible({
        timeout: 20_000,
      });
    } finally {
      await cleanupUsersByIds(admin, createdIds);
    }
  });
});
