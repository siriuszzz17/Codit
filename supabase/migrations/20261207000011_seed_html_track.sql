-- Trilha "HTML e CSS na Prática": o HTML do aluno é renderizado num iframe sandboxed e cada caso
-- avalia uma expressão sobre document (runHtmlLessonAssertions).
INSERT INTO public.tracks (
  slug, title, description, difficulty, language, estimated_minutes, order_index, is_published
) VALUES (
  'html-css-pratica',
  'HTML e CSS na Prática',
  'Estrutura semântica, listas e estilos em 3 desafios verificados no navegador.',
  'beginner',
  'html',
  35,
  32,
  TRUE
) ON CONFLICT (slug) DO NOTHING;

WITH html_track AS (
  SELECT id FROM public.tracks WHERE slug = 'html-css-pratica'
)
INSERT INTO public.lessons (
  track_id, slug, title, summary, content_md, starter_code, solution_code,
  language, difficulty, order_index, xp_reward, hints, test_cases, is_published
)
SELECT t.id, v.slug, v.title, v.summary, v.content_md, v.starter_code, v.solution_code,
       'html', 'beginner', v.order_index, v.xp_reward, v.hints::jsonb, v.test_cases::jsonb, TRUE
FROM html_track t
CROSS JOIN (
  VALUES
    (
      'html-titulo-e-paragrafo', 'Título e parágrafo', 'Monte a estrutura básica de um texto.',
      E'### Desafio\nCrie um título `<h1>` com o texto **Meu primeiro site** e, abaixo dele, um parágrafo `<p>` com qualquer texto.',
      E'<!-- Escreva seu HTML aqui -->\n',
      E'<h1>Meu primeiro site</h1>\n<p>Olá, mundo!</p>\n',
      1, 40,
      '[{"level":1,"title":"Conceito","content":"Tags abrem e fecham: <h1>texto</h1>."},{"level":2,"title":"Pista prática","content":"Use <h1>Meu primeiro site</h1> e depois <p>...</p>."},{"level":3,"title":"Solução","content":"<h1>Meu primeiro site</h1><p>Olá, mundo!</p>"}]',
      '[{"id":"c1","label":"Existe um h1 com o texto pedido","expression":"(document.querySelector(\"h1\") || {}).textContent","expected":"Meu primeiro site"},{"id":"c2","label":"Existe um parágrafo com texto","expression":"Boolean(document.querySelector(\"p\") && document.querySelector(\"p\").textContent.trim())","expected":true}]'
    ),
    (
      'html-lista-de-compras', 'Listas', 'Use uma lista não ordenada.',
      E'### Desafio\nCrie uma lista não ordenada (`<ul>`) com exatamente 3 itens (`<li>`): **Arroz**, **Feijão** e **Café**, nessa ordem.',
      E'<!-- Escreva sua lista aqui -->\n',
      E'<ul>\n  <li>Arroz</li>\n  <li>Feijão</li>\n  <li>Café</li>\n</ul>\n',
      2, 50,
      '[{"level":1,"title":"Conceito","content":"<ul> agrupa itens <li> sem numeração."},{"level":2,"title":"Pista prática","content":"Coloque três <li> dentro de um <ul>."},{"level":3,"title":"Solução","content":"<ul><li>Arroz</li><li>Feijão</li><li>Café</li></ul>"}]',
      '[{"id":"c1","label":"Três itens na lista","expression":"document.querySelectorAll(\"ul > li\").length","expected":3},{"id":"c2","label":"Itens na ordem pedida","expression":"Array.from(document.querySelectorAll(\"ul > li\")).map(function (li) { return li.textContent.trim(); })","expected":["Arroz","Feijão","Café"]}]'
    ),
    (
      'css-cor-do-titulo', 'Estilizando com CSS', 'Aplique cor e alinhamento com uma tag style.',
      E'### Desafio\nO HTML já tem um `<h1>`. Adicione um bloco `<style>` que deixe o `h1` com cor `rgb(37, 99, 235)` e texto centralizado (`text-align: center`).',
      E'<style>\n  /* seu CSS aqui */\n</style>\n<h1>Codit</h1>\n',
      E'<style>\n  h1 { color: rgb(37, 99, 235); text-align: center; }\n</style>\n<h1>Codit</h1>\n',
      3, 60,
      '[{"level":1,"title":"Conceito","content":"Um seletor (h1) recebe declarações propriedade: valor;."},{"level":2,"title":"Pista prática","content":"h1 { color: rgb(37, 99, 235); text-align: center; }"},{"level":3,"title":"Solução","content":"<style>h1 { color: rgb(37, 99, 235); text-align: center; }</style>"}]',
      '[{"id":"c1","label":"Cor do título","expression":"getComputedStyle(document.querySelector(\"h1\")).color","expected":"rgb(37, 99, 235)"},{"id":"c2","label":"Título centralizado","expression":"getComputedStyle(document.querySelector(\"h1\")).textAlign","expected":"center"}]'
    )
) AS v(slug, title, summary, content_md, starter_code, solution_code, order_index, xp_reward, hints, test_cases)
ON CONFLICT (slug) DO NOTHING;
