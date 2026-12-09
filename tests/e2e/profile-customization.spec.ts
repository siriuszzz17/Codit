import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/axe";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signUpViaUi,
} from "./helpers/supabase-local";

// 1x1 transparent PNG buffer
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("Personalização completa do perfil (Épico 2)", () => {
  test("envia foto, banner e fundo, ajusta opacidade e fonte, salva e visualiza no perfil próprio e público (desktop e 360px)", async ({
    browser,
  }) => {
    const admin = createServiceRoleClient();
    const user = makeUniqueUser("pcustom");
    const createdIds: string[] = [];

    const context = await browser.newContext({ locale: "pt-BR" });
    const page = await context.newPage();

    try {
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);
      expect(userId).not.toBeNull();

      await page.goto("/conta");
      await page.getByRole("tab", { name: "Estilo do Perfil" }).click();

      // 1. Foto (recorte modal -> aplicar e enviar)
      await page.getByRole("tab", { name: "Foto" }).click();
      await page
        .locator('input[type="file"][aria-label="Enviar foto"]')
        .setInputFiles({
          name: "avatar.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
      await expect(
        page.getByRole("dialog", { name: "Recortar foto de perfil" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Aplicar e enviar" }).click();
      await expect(
        page.getByRole("button", { name: "Remover foto" }),
      ).toBeVisible();

      // 2. Banner 3:1
      await page.getByRole("tab", { name: "Banner" }).click();
      await page
        .locator('input[type="file"][aria-label="Enviar banner (3:1)"]')
        .setInputFiles({
          name: "banner.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
      await expect(
        page.getByRole("dialog", { name: "Recortar banner do perfil (3:1)" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Aplicar e enviar" }).click();
      await expect(page.getByText("Banner personalizado ativo")).toBeVisible();

      // 3. Fundo + Opacidade
      await page.getByRole("tab", { name: "Fundo" }).click();
      await page
        .locator('input[type="file"][aria-label="Enviar imagem de fundo"]')
        .setInputFiles({
          name: "background.png",
          mimeType: "image/png",
          buffer: TINY_PNG,
        });
      await expect(
        page.getByRole("button", { name: "Remover imagem de fundo" }),
      ).toBeVisible();
      await page.locator("#codit-profile-bg-opacity").fill("60");

      // 4. Fonte do perfil
      await page.getByRole("tab", { name: "Fonte" }).click();
      await page.getByRole("button", { name: /Lora/ }).click();

      // 5. Salvar
      await page.getByRole("button", { name: "Salvar alterações" }).click();
      await expect(
        page.getByText("Personalizações salvas com sucesso no seu perfil!"),
      ).toBeVisible();

      // 6. Verificar no perfil público em desktop e 360px
      await page.goto(`/comunidade/perfil?u=${encodeURIComponent(user.username)}`);
      const publicSection = page.locator("section.codit-profile-font-scope");
      await expect(publicSection).toBeVisible();
      await expect(publicSection).toHaveAttribute("style", /Codit Lora/);

      await page.setViewportSize({ width: 360, height: 740 });
      await expect(publicSection).toBeVisible();
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasOverflow).toBe(false);
      await expectNoSeriousA11yViolations(page);
    } finally {
      await context.close();
      await cleanupUsersByIds(admin, createdIds);
    }
  });
});
