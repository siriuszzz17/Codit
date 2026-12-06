-- Trilha "TypeScript Essencial": lições em TypeScript, transpiladas no cliente e validadas como JavaScript.
INSERT INTO public.tracks (
  slug, title, description, difficulty, language, estimated_minutes, order_index, is_published
) VALUES (
  'typescript-essencial',
  'TypeScript Essencial',
  'Tipos, interfaces e funções tipadas em 3 desafios práticos com correção automática.',
  'beginner',
  'typescript',
  40,
  30,
  TRUE
) ON CONFLICT (slug) DO NOTHING;

WITH ts_track AS (
  SELECT id FROM public.tracks WHERE slug = 'typescript-essencial'
)
INSERT INTO public.lessons (
  track_id, slug, title, summary, content_md, starter_code, solution_code,
  language, difficulty, order_index, xp_reward, hints, test_cases, is_published
)
SELECT t.id, v.slug, v.title, v.summary, v.content_md, v.starter_code, v.solution_code,
       'typescript', 'beginner', v.order_index, v.xp_reward, v.hints::jsonb, v.test_cases::jsonb, TRUE
FROM ts_track t
CROSS JOIN (
  VALUES
    (
      'ts-soma-tipada', 'Função tipada', 'Declare tipos nos parâmetros e no retorno.',
      E'### Desafio\nImplemente `somar(a: number, b: number): number` que retorna a soma dos dois números.\n\n### Dica\nTipos aparecem depois de `:` nos parâmetros e no retorno.',
      E'function somar(a: number, b: number): number {\n  // retorne a soma\n}\n',
      E'function somar(a: number, b: number): number {\n  return a + b;\n}\n',
      1, 40,
      '[{"level":1,"title":"Conceito","content":"Anotações de tipo ficam após dois pontos, como em a: number."},{"level":2,"title":"Pista prática","content":"Use return a + b;"},{"level":3,"title":"Solução","content":"function somar(a: number, b: number): number { return a + b; }"}]',
      '[{"id":"c1","label":"Soma inteiros","expression":"somar(2, 3)","expected":5},{"id":"c2","label":"Soma negativos","expression":"somar(-4, 1)","expected":-3}]'
    ),
    (
      'ts-interface-usuario', 'Interfaces', 'Descreva a forma de um objeto com uma interface.',
      E'### Desafio\nDefina a interface `Usuario` com `nome: string` e `idade: number` e implemente `apresentar(u: Usuario): string` que retorna `"Nome (idade anos)"`.\n\nExemplo: `apresentar({ nome: "Ana", idade: 30 })` retorna `"Ana (30 anos)"`.',
      E'interface Usuario {\n  // defina os campos\n}\n\nfunction apresentar(u: Usuario): string {\n  // retorne o texto formatado\n}\n',
      E'interface Usuario {\n  nome: string;\n  idade: number;\n}\n\nfunction apresentar(u: Usuario): string {\n  return `${u.nome} (${u.idade} anos)`;\n}\n',
      2, 50,
      '[{"level":1,"title":"Conceito","content":"Interfaces descrevem a forma de objetos e somem na compilação."},{"level":2,"title":"Pista prática","content":"Use um template string com ${u.nome} e ${u.idade}."},{"level":3,"title":"Solução","content":"return `${u.nome} (${u.idade} anos)`;"}]',
      '[{"id":"c1","label":"Formata usuário","expression":"apresentar({ nome: \"Ana\", idade: 30 })","expected":"Ana (30 anos)"},{"id":"c2","label":"Outro usuário","expression":"apresentar({ nome: \"Rui\", idade: 18 })","expected":"Rui (18 anos)"}]'
    ),
    (
      'ts-generico-primeiro', 'Genéricos', 'Use um parâmetro de tipo para funcionar com qualquer lista.',
      E'### Desafio\nImplemente `primeiro<T>(itens: T[]): T | undefined` que retorna o primeiro item da lista ou `undefined` se ela estiver vazia.',
      E'function primeiro<T>(itens: T[]): T | undefined {\n  // retorne o primeiro item\n}\n',
      E'function primeiro<T>(itens: T[]): T | undefined {\n  return itens[0];\n}\n',
      3, 60,
      '[{"level":1,"title":"Conceito","content":"<T> declara um tipo que o chamador define; ele mantém o tipo do item no retorno."},{"level":2,"title":"Pista prática","content":"Acesse itens[0]."},{"level":3,"title":"Solução","content":"return itens[0];"}]',
      '[{"id":"c1","label":"Primeiro número","expression":"primeiro([7, 8, 9])","expected":7},{"id":"c2","label":"Primeira string","expression":"primeiro([\"a\", \"b\"])","expected":"a"},{"id":"c3","label":"Lista vazia","expression":"primeiro([]) === undefined","expected":true}]'
    )
) AS v(slug, title, summary, content_md, starter_code, solution_code, order_index, xp_reward, hints, test_cases)
ON CONFLICT (slug) DO NOTHING;
