import { expect, test } from "@playwright/test";
import {
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signUpViaUi,
} from "./helpers/supabase-local";

// UX-01: no tema claro o código inicial da lição ficava preto sobre fundo escuro.
function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? ["0", "0", "0"]).slice(0, 3).map((value) => {
    const channel = Number(value) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`editor da lição legível no tema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });

    // Desde a v0.1.55 as trilhas pedem conta: visitante vê o convite para entrar.
    const admin = createServiceRoleClient();
    const user = makeUniqueUser(`editor${colorScheme}`);
    const createdIds: string[] = [];

    try {
      await signUpViaUi(page, user);
      const userId = await findUserIdByEmail(admin, user.email);
      if (userId) createdIds.push(userId);

      await page.goto("/trilhas/licao?slug=variaveis-e-saudacao");

      const editor = page.getByLabel("Código da solução em JavaScript");
      await expect(editor).toBeVisible({ timeout: 30_000 });
      await expect(editor).toContainText("function saudar");

      const colors = await editor.evaluate((node) => {
        const surface = node.closest(".codit-code-surface") ?? document.body;
        return {
          text: getComputedStyle(node.querySelector(".cm-line") ?? node).color,
          background: getComputedStyle(surface).backgroundColor,
        };
      });
      expect(contrast(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5);
    } finally {
      await cleanupUsersByIds(admin, createdIds);
    }
  });
}
