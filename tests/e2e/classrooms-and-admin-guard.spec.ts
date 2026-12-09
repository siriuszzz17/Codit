import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/axe";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signUpViaUi,
} from "./helpers/supabase-local";

test.describe("Turmas e proteção da área administrativa", () => {
  test("visitante vê convite de login em /turmas", async ({ page }) => {
    await page.goto("/turmas");
    await expect(
      page.getByRole("heading", { name: "Entre para ver suas turmas" }),
    ).toBeVisible();
  });

  test("aluno comum cria uma turma e recebe código de convite, mas não acessa abas de admin", async ({
    browser,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("turma");
    const createdIds: string[] = [];
    const context = await browser.newContext({ locale: "pt-BR" });
    const page = await context.newPage();

    try {
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);

      await page.goto("/turmas");
      await page.getByLabel("Nova turma").fill("Turma E2E");
      await page.getByRole("button", { name: "Criar" }).click();
      await expect(page.getByText(/Código: [A-Z0-9]{8}/)).toBeVisible();
      await expectNoSeriousA11yViolations(page);

      await page.goto("/admin");
      await expect(page.getByText("Denúncias", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Lições", { exact: true })).toHaveCount(0);
    } finally {
      await cleanupUsersByIds(admin, createdIds);
      await context.close();
    }
  });
});
