-- Trilha "SQL na Prática": consultas validadas no navegador (sql.js). O campo expression de cada caso
-- é o SQL de preparação; expected são as linhas esperadas da última consulta.
INSERT INTO public.tracks (
  slug, title, description, difficulty, language, estimated_minutes, order_index, is_published
) VALUES (
  'sql-na-pratica',
  'SQL na Prática',
  'SELECT, filtros e agregações em 3 desafios com banco SQLite rodando no navegador.',
  'beginner',
  'sql',
  40,
  31,
  TRUE
) ON CONFLICT (slug) DO NOTHING;

WITH sql_track AS (
  SELECT id FROM public.tracks WHERE slug = 'sql-na-pratica'
)
INSERT INTO public.lessons (
  track_id, slug, title, summary, content_md, starter_code, solution_code,
  language, difficulty, order_index, xp_reward, hints, test_cases, is_published
)
SELECT t.id, v.slug, v.title, v.summary, v.content_md, v.starter_code, v.solution_code,
       'sql', 'beginner', v.order_index, v.xp_reward, v.hints::jsonb, v.test_cases::jsonb, TRUE
FROM sql_track t
CROSS JOIN (
  VALUES
    (
      'sql-filtrar-alunos', 'Filtrar com WHERE', 'Liste os nomes dos alunos aprovados.',
      E'### Desafio\nExiste a tabela `alunos_lab (nome, nota)`. Escreva uma consulta que retorne apenas o `nome` dos alunos com `nota >= 7`, em ordem alfabética.',
      E'-- Escreva sua consulta\nSELECT\n',
      E'SELECT nome FROM alunos_lab WHERE nota >= 7 ORDER BY nome;\n',
      1, 40,
      '[{"level":1,"title":"Conceito","content":"WHERE filtra linhas e ORDER BY ordena o resultado."},{"level":2,"title":"Pista prática","content":"SELECT nome FROM alunos_lab WHERE nota >= 7 ..."},{"level":3,"title":"Solução","content":"SELECT nome FROM alunos_lab WHERE nota >= 7 ORDER BY nome;"}]',
      '[{"id":"c1","label":"Aprovados em ordem","expression":"CREATE TABLE alunos_lab (nome TEXT, nota REAL); INSERT INTO alunos_lab VALUES (''Carlos'', 8), (''Ana'', 9.5), (''Bruno'', 6.5);","expected":[["Ana"],["Carlos"]]},{"id":"c2","label":"Nota exatamente 7","expression":"CREATE TABLE alunos_lab (nome TEXT, nota REAL); INSERT INTO alunos_lab VALUES (''Lia'', 7), (''Dan'', 6.9);","expected":[["Lia"]]}]'
    ),
    (
      'sql-contar-por-categoria', 'Agregar com GROUP BY', 'Conte pedidos por cliente.',
      E'### Desafio\nExiste a tabela `pedidos_lab (cliente, valor)`. Retorne `cliente` e a quantidade de pedidos (`COUNT(*)`) de cada cliente, ordenando por cliente.',
      E'-- Escreva sua consulta\nSELECT\n',
      E'SELECT cliente, COUNT(*) FROM pedidos_lab GROUP BY cliente ORDER BY cliente;\n',
      2, 50,
      '[{"level":1,"title":"Conceito","content":"GROUP BY agrupa linhas e COUNT(*) conta cada grupo."},{"level":2,"title":"Pista prática","content":"SELECT cliente, COUNT(*) FROM pedidos_lab GROUP BY cliente"},{"level":3,"title":"Solução","content":"SELECT cliente, COUNT(*) FROM pedidos_lab GROUP BY cliente ORDER BY cliente;"}]',
      '[{"id":"c1","label":"Contagem por cliente","expression":"CREATE TABLE pedidos_lab (cliente TEXT, valor REAL); INSERT INTO pedidos_lab VALUES (''Bia'', 10), (''Ana'', 5), (''Bia'', 7);","expected":[["Ana","1"],["Bia","2"]]}]'
    ),
    (
      'sql-soma-total', 'Somar valores', 'Calcule o total gasto por cliente acima de um limite.',
      E'### Desafio\nCom `pedidos_lab (cliente, valor)`, retorne `cliente` e `SUM(valor)` apenas dos clientes cuja soma seja maior que 10, ordenando por cliente. Dica: use `HAVING`.',
      E'-- Escreva sua consulta\nSELECT\n',
      E'SELECT cliente, SUM(valor) FROM pedidos_lab GROUP BY cliente HAVING SUM(valor) > 10 ORDER BY cliente;\n',
      3, 60,
      '[{"level":1,"title":"Conceito","content":"HAVING filtra grupos depois da agregação."},{"level":2,"title":"Pista prática","content":"GROUP BY cliente HAVING SUM(valor) > 10"},{"level":3,"title":"Solução","content":"SELECT cliente, SUM(valor) FROM pedidos_lab GROUP BY cliente HAVING SUM(valor) > 10 ORDER BY cliente;"}]',
      '[{"id":"c1","label":"Soma acima de 10","expression":"CREATE TABLE pedidos_lab (cliente TEXT, valor REAL); INSERT INTO pedidos_lab VALUES (''Bia'', 10), (''Ana'', 5), (''Bia'', 7);","expected":[["Bia","17"]]}]'
    )
) AS v(slug, title, summary, content_md, starter_code, solution_code, order_index, xp_reward, hints, test_cases)
ON CONFLICT (slug) DO NOTHING;
