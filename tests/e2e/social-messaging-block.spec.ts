import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./helpers/axe";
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
      await expectNoSeriousA11yViolations(pageA);

      // 4. Usuário B abre /mensagens e confirma recebimento da mensagem
      await pageB.goto("/mensagens");
      await pageB
        .getByRole("button", { name: new RegExp(userA.fullName, "i") })
        .first()
        .click();
      await expect(pageB.getByText(messageText).first()).toBeVisible({
        timeout: 20_000,
      });

      // 4.1. Valida layout de Mensagens (D1, D2, D3) em 360px (mobile) e 1280px (desktop)
      for (const viewport of [
        { width: 360, height: 780, isMobile: true },
        { width: 1280, height: 800, isMobile: false },
      ]) {
        await pageA.setViewportSize({
          width: viewport.width,
          height: viewport.height,
        });

        const plusBtn = pageA.getByRole("button", {
          name: "Abrir menu de anexos",
        });
        await expect(plusBtn).toBeVisible();
        await plusBtn.click();
        const attachMenu = pageA.getByRole("menu", { name: "Opções de anexo" });
        await expect(attachMenu).toBeVisible();
        const menuBox = await attachMenu.boundingBox();
        const composerBox = await composer.boundingBox();
        expect(menuBox).not.toBeNull();
        expect(composerBox).not.toBeNull();
        expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(
          composerBox!.y + 2,
        );
        await pageA.keyboard.press("Escape");
        await expect(attachMenu).toBeHidden();

        const layoutMetrics = await pageA.evaluate((isMobile) => {
          const docOverflow =
            document.documentElement.scrollWidth - window.innerWidth;
          const threadHeader = document.querySelector("section header");
          const composerFooter = document.querySelector("section footer");
          const topBar = document.querySelector("body > div > header");
          const bottomNav = document.querySelector('nav[class~="lg:hidden"]');
          const headerButtons = threadHeader
            ? Array.from(threadHeader.querySelectorAll("button"))
                .filter((el) => el.getBoundingClientRect().width > 0)
                .map((el) => {
                  const r = el.getBoundingClientRect();
                  return {
                    left: r.left,
                    right: r.right,
                    height: r.height,
                  };
                })
            : [];
          const headerRect = threadHeader?.getBoundingClientRect() ?? null;
          const footerRect = composerFooter?.getBoundingClientRect() ?? null;
          const topBarRect =
            isMobile && topBar ? topBar.getBoundingClientRect() : null;
          // Com a conversa aberta no celular a barra inferior fica oculta
          // (display: none) desde a v0.1.55; aí o campo vai até o fim da tela.
          const bottomNavVisible =
            bottomNav !== null &&
            getComputedStyle(bottomNav).display !== "none";
          const bottomNavRect =
            isMobile && bottomNav && bottomNavVisible
              ? bottomNav.getBoundingClientRect()
              : null;

          return {
            docOverflow,
            bottomNavVisible,
            headerButtons,
            headerTop: headerRect?.top ?? 0,
            topBarBottom: topBarRect?.bottom ?? 0,
            footerBottom: footerRect?.bottom ?? 0,
            bottomAnchor: bottomNavRect
              ? bottomNavRect.top
              : window.innerHeight,
          };
        }, viewport.isMobile);

        expect(layoutMetrics.docOverflow).toBeLessThanOrEqual(1);
        if (viewport.isMobile) {
          expect(layoutMetrics.bottomNavVisible).toBe(false);
        }
        expect(layoutMetrics.headerTop).toBeGreaterThanOrEqual(
          layoutMetrics.topBarBottom - 1,
        );
        expect(
          Math.abs(layoutMetrics.bottomAnchor - layoutMetrics.footerBottom),
        ).toBeLessThanOrEqual(3);
        for (let i = 0; i < layoutMetrics.headerButtons.length; i += 1) {
          const cur = layoutMetrics.headerButtons[i]!;
          expect(cur.height).toBeGreaterThanOrEqual(43);
          const next = layoutMetrics.headerButtons[i + 1];
          if (next) {
            expect(cur.right).toBeLessThanOrEqual(next.left + 1);
          }
        }
      }

      // 5. Usuário A bloqueia Usuário B pelo menu de opções da conversa
      await pageA
        .getByRole("button", { name: "Mais opções da conversa" })
        .click();
      await pageA
        .getByRole("menuitem", { name: "Denunciar ou bloquear usuário" })
        .click();

      const reportDialog = pageA.getByRole("dialog");
      await expect(reportDialog).toBeVisible();
      await reportDialog
        .getByRole("button", { name: "Bloquear usuário" })
        .click();

      await expect(reportDialog.getByText(/Usuário bloqueado/i)).toBeVisible({
        timeout: 15_000,
      });

      // 6. Confirma listagem de bloqueio em /conta
      await pageA.goto("/conta#privacy");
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
