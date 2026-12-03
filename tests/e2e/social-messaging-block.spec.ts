import { expect, test } from "@playwright/test";
import {
  acceptFriendshipBetween,
  cleanupUsersByIds,
  createServiceRoleClient,
  findUserIdByEmail,
  makeUniqueUser,
  signUpViaUi,
} from "./helpers/supabase-local";

test.describe("Mensagens entre duas contas e bloqueio de usuário", () => {
  test("envia mensagem entre duas contas e bloqueia o outro usuário", async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const admin = createServiceRoleClient();
    const userA = makeUniqueUser("alpha");
    const userB = makeUniqueUser("beta");
    const createdIds: string[] = [];
    const messageText = `Mensagem E2E ${userA.username} -> ${userB.username}`;

    const contextA = await browser.newContext({ locale: "pt-BR" });
    const contextB = await browser.newContext({ locale: "pt-BR" });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      // 1. Cadastra as duas contas em contextos isolados
      await signUpViaUi(pageA, userA);
      await signUpViaUi(pageB, userB);

      const idA = await findUserIdByEmail(admin, userA.email);
      const idB = await findUserIdByEmail(admin, userB.email);
      if (idA) createdIds.push(idA);
      if (idB) createdIds.push(idB);
      expect(idA).not.toBeNull();
      expect(idB).not.toBeNull();

      // 2. Estabelece amizade aceita para habilitar conversa direta (regra de negócio do Codit)
      await acceptFriendshipBetween(admin, idA!, idB!);

      // 3. Usuário A abre /mensagens e envia mensagem para Usuário B
      await pageA.goto("/mensagens");
      await pageA
        .getByRole("button", { name: /Enviar mensagem|Nova mensagem/i })
        .first()
        .click();

      const filterInput = pageA.getByPlaceholder(
        "Filtrar amigos por @usuário ou nome...",
      );
      await expect(filterInput).toBeVisible();
      await filterInput.fill(userB.username);

      await pageA
        .getByRole("button", { name: new RegExp(userB.username, "i") })
        .first()
        .click();

      const composer = pageA.locator("#codit-message-composer");
      await expect(composer).toBeVisible();
      await composer.fill(messageText);
      await pageA.getByRole("button", { name: "Enviar", exact: true }).click();

      await expect(pageA.getByText(messageText).first()).toBeVisible({
        timeout: 15_000,
      });

      // 4. Usuário B abre /mensagens e confirma recebimento da mensagem
      await pageB.goto("/mensagens");
      await pageB
        .getByRole("button", { name: new RegExp(userA.fullName, "i") })
        .first()
        .click();
      await expect(pageB.getByText(messageText).first()).toBeVisible({
        timeout: 20_000,
      });

      // 5. Usuário A bloqueia Usuário B pela barra da conversa
      await pageA
        .getByRole("button", { name: "Denunciar ou bloquear usuário" })
        .click();

      const reportDialog = pageA.getByRole("dialog");
      await expect(reportDialog).toBeVisible();
      await reportDialog
        .getByRole("button", { name: "Bloquear usuário" })
        .click();

      await expect(
        reportDialog.getByText(/Usuário bloqueado/i),
      ).toBeVisible({ timeout: 15_000 });

      // 6. Confirma listagem de bloqueio em /conta
      await pageA.goto("/conta");
      await expect(pageA.getByText(`@${userB.username}`)).toBeVisible({
        timeout: 15_000,
      });
    } finally {
      await contextA.close();
      await contextB.close();
      await cleanupUsersByIds(admin, createdIds);
    }
  });
});
