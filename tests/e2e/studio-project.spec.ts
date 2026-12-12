import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/axe";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signUpViaUi,
} from "./helpers/supabase-local";

// Desde a v0.1.58, "Novo projeto" pergunta a linguagem antes de abrir o IDE.
// Os testes usam HTML / CSS / JS, que era a linguagem padrão antes do seletor.
async function openNewProject(page: Page) {
  await page.getByRole("button", { name: "Novo projeto" }).first().click();
  const picker = page.getByRole("dialog", {
    name: "Em qual linguagem você quer programar?",
  });
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "HTML / CSS / JS" }).click();
  await expect(picker).toBeHidden();
}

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
      await openNewProject(page);

      const titleInput = page.getByPlaceholder(
        "Título do projeto (ex.: Calculadora de IMC)",
      );
      await expect(titleInput).toBeVisible();
      await titleInput.fill(projectTitle);

      await page.getByRole("button", { name: "Salvar projeto" }).click();

      await expect(page.getByText(projectTitle).first()).toBeVisible({
        timeout: 20_000,
      });
      await expectNoSeriousA11yViolations(page);

      // Recarrega para confirmar persistência no PostgreSQL local
      await page.reload();
      await expect(page.getByText(projectTitle).first()).toBeVisible({
        timeout: 20_000,
      });
    } finally {
      await cleanupUsersByIds(admin, createdIds);
    }
  });

  test("executa JavaScript, SQL e Python no Estúdio sob a CSP de produção", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("sandbox");
    const createdIds: string[] = [];
    const cspErrors: string[] = [];

    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        /Content Security Policy|Refused to execute|Refused to load/i.test(
          msg.text(),
        )
      ) {
        cspErrors.push(msg.text());
      }
    });

    async function replaceStudioEditorCode(code: string) {
      const editor = page.locator(".cm-content:visible").first();
      await expect(editor).toBeVisible({ timeout: 10_000 });
      await editor.click();
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Backspace");
      await page.keyboard.insertText(code);
      await expect(editor).toHaveText(code);
    }

    async function restoreLanguageTemplate() {
      await page.getByRole("button", { name: /Restaurar modelo/ }).click();
      const confirmTemplate = page.getByRole("button", {
        name: "Sim",
        exact: true,
      });
      if (await confirmTemplate.isVisible()) {
        await confirmTemplate.click();
      }
    }

    try {
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);

      const response = await page.goto("/projetos");
      expect(response?.headers()["content-security-policy"]).toContain(
        "script-src",
      );

      await openNewProject(page);

      const langSelect = page.locator("#codit-studio-language");
      await expect(langSelect).toBeVisible();
      await page.getByRole("button", { name: "Detalhes", exact: true }).click();

      // 1. JavaScript (iframe isolado)
      await langSelect.selectOption("javascript");
      await restoreLanguageTemplate();
      // O nome acessível do arquivo inclui marcadores ("★", "Alterações não salvas").
      await page
        .getByRole("dialog", { name: "Novo mini-projeto" })
        .getByRole("button", { name: /^script\.js(\s|$)/ })
        .first()
        .click();
      await replaceStudioEditorCode('console.log("oi");');
      await page
        .getByRole("button", { name: "Executar", exact: true })
        .first()
        .click();
      await expect(page.getByText("oi", { exact: true }).first()).toBeVisible({
        timeout: 10_000,
      });
      await expect(
        page.getByText(/Execução encerrada pelo watchdog de segurança/),
      ).toHaveCount(0);

      // 2. SQL (SQLite WASM em Worker + iframe isolado)
      await langSelect.selectOption("sql");
      await restoreLanguageTemplate();
      await replaceStudioEditorCode("SELECT 1 AS ok;");
      await page.getByRole("button", { name: "Executar SQL" }).click();
      await expect(page.getByRole("columnheader", { name: "ok" })).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.getByRole("cell", { name: "1", exact: true }),
      ).toBeVisible({ timeout: 10_000 });

      // 3. Python (Pyodide WASM em Worker + iframe isolado)
      await langSelect.selectOption("python");
      await restoreLanguageTemplate();
      await replaceStudioEditorCode('print("oi")');
      await page.getByRole("button", { name: "Executar Python" }).click();
      await expect(
        page.locator("pre").filter({ hasText: /^oi\s*$/ }),
      ).toBeVisible({
        timeout: 45_000,
      });

      expect(cspErrors).toEqual([]);
    } finally {
      await cleanupUsersByIds(admin, createdIds);
    }
  });

  test("mantém consoles independentes em tela cheia e restaura o layout", async ({
    page,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("windows");
    const createdIds: string[] = [];

    try {
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);

      await page.goto("/projetos");
      await openNewProject(page);
      await page
        .getByRole("button", { name: "Abrir IDE em tela cheia" })
        .click();
      await page
        .getByRole("button", { name: "Abrir menu de ferramentas" })
        .click();
      await page.getByRole("menuitem", { name: /Novo console/ }).click();
      await page
        .getByRole("button", { name: "Abrir menu de ferramentas" })
        .click();
      await page.getByRole("menuitem", { name: /Novo console/ }).click();

      const consoles = page.locator("section[aria-label^='Console']");
      await expect(consoles).toHaveCount(2);

      const editor = page.locator(".cm-content:visible").first();
      await editor.click({ position: { x: 5, y: 5 } });
      await page.keyboard.press("Control+A");
      await page.keyboard.insertText(
        '<script>console.log("sinal-vivo")</script>',
      );
      await expect(consoles.nth(1).getByText("sinal-vivo").first()).toBeVisible(
        { timeout: 10_000 },
      );

      await page
        .getByRole("button", { name: "Minimizar Console · principal" })
        .first()
        .click();
      await page
        .getByRole("group", { name: "Janelas minimizadas" })
        .getByRole("button")
        .click();
      await expect(consoles.first()).toBeVisible();

      await page.reload();
      await openNewProject(page);
      await expect(consoles).toHaveCount(2);
    } finally {
      await cleanupUsersByIds(admin, createdIds);
    }
  });
});
