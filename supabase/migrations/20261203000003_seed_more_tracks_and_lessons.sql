-- ==============================================================================
-- Codit (TCC-Codit) — C5: Ampliação do Catálogo de Lições (JS + Python) & Níveis
-- ==============================================================================
-- 1. Adiciona coluna difficulty ('beginner' | 'intermediate' | 'advanced') em public.lessons.
-- 2. Reaplica GRANT SELECT por coluna em public.lessons mantendo solution_code/hints ocultos.
-- 3. Amplia "Fundamentos de JavaScript" (+3 lições intermediárias -> 8 lições no total).
-- 4. Amplia "Python na Prática com Pyodide" (+2 iniciantes e +3 intermediárias -> 8 lições no total).
-- ==============================================================================

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS difficulty VARCHAR(24) NOT NULL DEFAULT 'beginner';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_lessons_difficulty'
      AND conrelid = 'public.lessons'::regclass
  ) THEN
    ALTER TABLE public.lessons
      ADD CONSTRAINT chk_lessons_difficulty
      CHECK (difficulty IN ('beginner', 'intermediate', 'advanced'));
  END IF;
END
$$;

-- Garante que a nova coluna difficulty seja legível via SELECT mantendo solution_code/hints protegidos
DO $$
DECLARE
  v_public_cols TEXT;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
  INTO v_public_cols
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'lessons'
    AND column_name NOT IN ('solution_code', 'hints', 'static_hints');

  IF v_public_cols IS NOT NULL THEN
    REVOKE SELECT ON TABLE public.lessons FROM anon, authenticated;
    EXECUTE format('GRANT SELECT (%s) ON TABLE public.lessons TO anon, authenticated', v_public_cols);
  END IF;
END
$$;

-- Atualiza metadados das trilhas existentes
UPDATE public.tracks
SET
  description = 'Domine variáveis, condicionais, funções, arrays, objetos e transformações de dados em 8 desafios práticos (iniciante e intermediário).',
  estimated_minutes = 85,
  updated_at = NOW()
WHERE slug = 'fundamentos-javascript';

UPDATE public.tracks
SET
  description = 'Execute código Python diretamente no navegador via WebAssembly (Pyodide) em 8 desafios práticos do nível iniciante ao intermediário.',
  estimated_minutes = 85,
  updated_at = NOW()
WHERE slug = 'python-fundamentos';

-- Garante nível iniciante nas lições base existentes
UPDATE public.lessons
SET difficulty = 'beginner'
WHERE slug IN (
  'variaveis-e-saudacao',
  'condicionais-e-logica',
  'funcoes-e-calculos',
  'arrays-e-lacos',
  'objetos-e-transformacao',
  'python-variaveis-e-print',
  'python-listas-e-medias',
  'python-funcoes-e-condicionais'
);

-- ==============================================================================
-- Seed idempotente: +3 lições intermediárias de JavaScript (ordem 6, 7, 8)
-- ==============================================================================
WITH js_track AS (
  SELECT id FROM public.tracks WHERE slug = 'fundamentos-javascript' LIMIT 1
)
INSERT INTO public.lessons (
  track_id,
  slug,
  title,
  summary,
  content_md,
  starter_code,
  solution_code,
  language,
  difficulty,
  order_index,
  xp_reward,
  hints,
  test_cases,
  is_published
)
SELECT
  t.id,
  v.slug,
  v.title,
  v.summary,
  v.content_md,
  v.starter_code,
  v.solution_code,
  'javascript',
  v.difficulty,
  v.order_index,
  v.xp_reward,
  v.hints::jsonb,
  v.test_cases::jsonb,
  TRUE
FROM js_track t
CROSS JOIN (
  VALUES
    (
      'js-filtrar-e-mapear',
      'Filtrar, mapear e ordenar listas',
      'Selecione alunos aprovados, limpe os nomes e devolva a lista em ordem alfabética.',
      E'### Desafio\nImplemente `listarAprovados(alunos)` que recebe um array de objetos `{ nome: string, nota: number }` e retorna um array apenas com os nomes dos alunos com `nota >= 7`.\n\n### Regras\n- Remova espaços extras nas pontas de cada `nome` com `.trim()`.\n- Retorne os nomes em ordem alfabética crescente (`a.localeCompare(b)`).\n- Se ninguém for aprovado ou a lista estiver vazia, retorne `[]`.',
      E'function listarAprovados(alunos) {\n  // Filtre nota >= 7, limpe os nomes e ordene alfabeticamente\n}\n',
      E'function listarAprovados(alunos) {\n  return alunos\n    .filter((aluno) => aluno.nota >= 7)\n    .map((aluno) => String(aluno.nome).trim())\n    .sort((a, b) => a.localeCompare(b));\n}\n',
      'intermediate',
      6,
      90,
      '[
        {"level":1,"title":"Conceito","content":"Encadear .filter(), .map() e .sort() permite transformar listas sem alterar o array original."},
        {"level":2,"title":"Pista prática","content":"Filtre com aluno.nota >= 7, mapeie para String(aluno.nome).trim() e ordene com .sort((a, b) => a.localeCompare(b))."},
        {"level":3,"title":"Solução guiada","content":"Retorne alunos.filter((a) => a.nota >= 7).map((a) => String(a.nome).trim()).sort((a, b) => a.localeCompare(b))."}
      ]',
      '[
        {"id":"c1","label":"Filtra aprovados e ordena nomes","expression":"listarAprovados([{ nome: \"  Carlos \", nota: 8 }, { nome: \"Ana\", nota: 9.5 }, { nome: \"Bruno\", nota: 6.5 }])","expected":["Ana","Carlos"]},
        {"id":"c2","label":"Inclui nota exatamente igual a 7","expression":"listarAprovados([{ nome: \"Lia\", nota: 7 }, { nome: \"Dan\", nota: 6.9 }])","expected":["Lia"]},
        {"id":"c3","label":"Retorna lista vazia quando ninguém passa","expression":"listarAprovados([{ nome: \"Rui\", nota: 4 }])","expected":[]}
      ]'
    ),
    (
      'js-contar-palavras',
      'Frequência de palavras com objetos',
      'Normalize um texto e conte quantas vezes cada palavra aparece usando um mapa de frequências.',
      E'### Desafio\nImplemente `contarPalavras(texto)` que recebe uma string e retorna um objeto com a contagem de cada palavra em minúsculas.\n\n### Regras\n- Ignore espaços extras no início, no fim e múltiplos espaços entre palavras.\n- Trate maiúsculas e minúsculas como a mesma palavra (`"JS"` e `"js"` contam juntas).\n- Para texto vazio ou só com espaços, retorne `{}`.',
      E'function contarPalavras(texto) {\n  // Retorne um objeto com a contagem de cada palavra em minúsculas\n}\n',
      E'function contarPalavras(texto) {\n  const limpo = String(texto ?? "").trim().toLowerCase();\n  if (!limpo) return {};\n  const contagem = {};\n  for (const palavra of limpo.split(/\\s+/)) {\n    contagem[palavra] = (contagem[palavra] ?? 0) + 1;\n  }\n  return contagem;\n}\n',
      'intermediate',
      7,
      100,
      '[
        {"level":1,"title":"Conceito","content":"Usar .trim().toLowerCase() seguido de .split(/\\\\s+/) separa palavras ignorando múltiplos espaços."},
        {"level":2,"title":"Pista prática","content":"Crie const contagem = {}; para cada palavra faça contagem[palavra] = (contagem[palavra] ?? 0) + 1."},
        {"level":3,"title":"Solução guiada","content":"Se o texto limpo estiver vazio retorne {}; senão percorra limpo.split(/\\\\s+/) acumulando no objeto contagem."}
      ]',
      '[
        {"id":"c1","label":"Conta palavras repetidas sem diferenciar maiúsculas","expression":"contarPalavras(\"Codit JS codit  js\")","expected":{"codit":2,"js":2}},
        {"id":"c2","label":"Ignora espaços extras nas pontas","expression":"contarPalavras(\"   ola mundo ola   \")","expected":{"ola":2,"mundo":1}},
        {"id":"c3","label":"Retorna objeto vazio para string vazia","expression":"contarPalavras(\"   \")","expected":{}}
      ]'
    ),
    (
      'js-agrupar-por-categoria',
      'Agrupamento e soma por categoria',
      'Agrupe lançamentos financeiros por categoria arredondando os totais para 2 casas decimais.',
      E'### Desafio\nImplemente `somarPorCategoria(itens)` que recebe um array de objetos `{ categoria: string, valor: number }` e retorna um objeto com a soma total de cada categoria.\n\n### Regras\n- Arredonde cada total para 2 casas decimais como número.\n- Se o array estiver vazio, retorne `{}`.',
      E'function somarPorCategoria(itens) {\n  // Agrupe e some os valores por categoria com 2 casas decimais\n}\n',
      E'function somarPorCategoria(itens) {\n  const totais = {};\n  for (const item of itens) {\n    const acumulado = (totais[item.categoria] ?? 0) + item.valor;\n    totais[item.categoria] = Math.round((acumulado + Number.EPSILON) * 100) / 100;\n  }\n  return totais;\n}\n',
      'intermediate',
      8,
      120,
      '[
        {"level":1,"title":"Conceito","content":"Objetos funcionam como dicionários de acumulação: a chave é a categoria e o valor é a soma parcial."},
        {"level":2,"title":"Pista prática","content":"Some (totais[item.categoria] ?? 0) + item.valor e arredonde com Math.round((valor + Number.EPSILON) * 100) / 100."},
        {"level":3,"title":"Solução guiada","content":"Percorra itens, acumule em totais[item.categoria] e arredonde cada passo para 2 casas decimais."}
      ]',
      '[
        {"id":"c1","label":"Soma itens de categorias iguais e distintas","expression":"somarPorCategoria([{ categoria: \"livros\", valor: 39.9 }, { categoria: \"cursos\", valor: 100 }, { categoria: \"livros\", valor: 10.1 }])","expected":{"livros":50,"cursos":100}},
        {"id":"c2","label":"Mantém precisão decimal em somas de centavos","expression":"somarPorCategoria([{ categoria: \"cafe\", valor: 0.1 }, { categoria: \"cafe\", valor: 0.2 }])","expected":{"cafe":0.3}},
        {"id":"c3","label":"Retorna objeto vazio para lista vazia","expression":"somarPorCategoria([])","expected":{}}
      ]'
    )
) AS v(slug, title, summary, content_md, starter_code, solution_code, difficulty, order_index, xp_reward, hints, test_cases)
ON CONFLICT (slug) DO UPDATE SET
  track_id = EXCLUDED.track_id,
  title = EXCLUDED.title,
  summary = EXCLUDED.summary,
  content_md = EXCLUDED.content_md,
  starter_code = EXCLUDED.starter_code,
  solution_code = EXCLUDED.solution_code,
  language = EXCLUDED.language,
  difficulty = EXCLUDED.difficulty,
  order_index = EXCLUDED.order_index,
  xp_reward = EXCLUDED.xp_reward,
  hints = EXCLUDED.hints,
  test_cases = EXCLUDED.test_cases,
  is_published = EXCLUDED.is_published,
  updated_at = NOW();

-- ==============================================================================
-- Seed idempotente: +5 lições de Python (2 iniciantes + 3 intermediárias -> ordem 4..8)
-- ==============================================================================
WITH py_track AS (
  SELECT id FROM public.tracks WHERE slug = 'python-fundamentos' LIMIT 1
)
INSERT INTO public.lessons (
  track_id,
  slug,
  title,
  summary,
  content_md,
  starter_code,
  solution_code,
  language,
  difficulty,
  order_index,
  xp_reward,
  hints,
  test_cases,
  is_published
)
SELECT
  t.id,
  v.slug,
  v.title,
  v.summary,
  v.content_md,
  v.starter_code,
  v.solution_code,
  'python',
  v.difficulty,
  v.order_index,
  v.xp_reward,
  v.hints::jsonb,
  v.test_cases::jsonb,
  TRUE
FROM py_track t
CROSS JOIN (
  VALUES
    (
      'python-strings-e-formatacao',
      'Strings e geração de @usuário',
      'Normalize nomes com strip(), lower() e split() para montar um identificador @usuário.',
      E'### Desafio\nImplemente `formatar_usuario(nome)` que recebe uma string e retorna um handle no formato `@nome.sobrenome`.\n\n### Regras\n- Remova espaços extras nas pontas e converta tudo para minúsculas.\n- Una as partes separadas por espaços usando ponto (`.`).\n- Se o nome vier vazio ou só com espaços, retorne `"@estudante"`.',
      E'def formatar_usuario(nome):\n    # Retorne "@parte1.parte2" ou "@estudante" se vazio\n    return "@estudante"\n',
      E'def formatar_usuario(nome):\n    partes = str(nome).strip().lower().split()\n    if not partes:\n        return "@estudante"\n    return "@" + ".".join(partes)\n',
      'beginner',
      4,
      60,
      '[
        {"level":1,"title":"Conceito","content":"Em Python, texto.strip().lower().split() remove espaços extras, converte para minúsculas e divide em palavras."},
        {"level":2,"title":"Pista prática","content":"Verifique if not partes: return \"@estudante\". Caso contrário, junte as palavras com \".\".join(partes)."},
        {"level":3,"title":"Solução guiada","content":"Use partes = str(nome).strip().lower().split(); retorne \"@estudante\" se vazio ou \"@\" + \".\".join(partes)."}
      ]',
      '[
        {"id":"c1","label":"Formata nome composto com espaços extras","expression":"formatar_usuario(\"  Maria   Silva \")","expected":"@maria.silva"},
        {"id":"c2","label":"Formata nome simples","expression":"formatar_usuario(\"Octopy\")","expected":"@octopy"},
        {"id":"c3","label":"Usa fallback para texto vazio","expression":"formatar_usuario(\"   \")","expected":"@estudante"}
      ]'
    ),
    (
      'python-lacos-e-pares',
      'Laços e soma de números pares',
      'Percorra uma lista de inteiros somando apenas os valores divisíveis por 2.',
      E'### Desafio\nImplemente `somar_pares(numeros)` que recebe uma lista de números inteiros e retorna a soma apenas dos números pares.\n\n### Regras\n- Um número `n` é par quando `n % 2 == 0`.\n- Se a lista estiver vazia ou não tiver pares, retorne `0`.',
      E'def somar_pares(numeros):\n    # Some apenas os números pares da lista\n    return 0\n',
      E'def somar_pares(numeros):\n    return sum(n for n in numeros if n % 2 == 0)\n',
      'beginner',
      5,
      70,
      '[
        {"level":1,"title":"Conceito","content":"O operador de resto % verifica divisibilidade: n % 2 == 0 indica número par."},
        {"level":2,"title":"Pista prática","content":"Você pode usar um laço for com acumulador total = 0 ou sum(n for n in numeros if n % 2 == 0)."},
        {"level":3,"title":"Solução guiada","content":"Retorne sum(n for n in numeros if n % 2 == 0)."}
      ]',
      '[
        {"id":"c1","label":"Soma pares misturados com ímpares","expression":"somar_pares([1, 2, 3, 4, 5, 6])","expected":12},
        {"id":"c2","label":"Inclui pares negativos","expression":"somar_pares([-4, -3, 2, 7])","expected":-2},
        {"id":"c3","label":"Retorna 0 para lista sem pares","expression":"somar_pares([1, 3, 5])","expected":0}
      ]'
    ),
    (
      'python-dicionarios-e-contagem',
      'Dicionários e contagem de vogais',
      'Construa um dicionário contabilizando cada vogal (a, e, i, o, u) em um texto.',
      E'### Desafio\nImplemente `contar_vogais(texto)` que retorna um dicionário com as chaves `"a"`, `"e"`, `"i"`, `"o"` e `"u"` contendo a quantidade de ocorrências de cada vogal no texto.\n\n### Regras\n- Ignore a diferença entre maiúsculas e minúsculas.\n- Todas as 5 chaves devem estar presentes no dicionário, mesmo com valor `0`.',
      E'def contar_vogais(texto):\n    # Retorne {"a": ..., "e": ..., "i": ..., "o": ..., "u": ...}\n    return {"a": 0, "e": 0, "i": 0, "o": 0, "u": 0}\n',
      E'def contar_vogais(texto):\n    contagem = {"a": 0, "e": 0, "i": 0, "o": 0, "u": 0}\n    for ch in str(texto).lower():\n        if ch in contagem:\n            contagem[ch] += 1\n    return contagem\n',
      'intermediate',
      6,
      90,
      '[
        {"level":1,"title":"Conceito","content":"Inicializar o dicionário com as 5 vogais zeradas garante que todas as chaves existam no resultado."},
        {"level":2,"title":"Pista prática","content":"Percorra for ch in texto.lower(): e faça if ch in contagem: contagem[ch] += 1."},
        {"level":3,"title":"Solução guiada","content":"Crie contagem = {\"a\": 0, \"e\": 0, \"i\": 0, \"o\": 0, \"u\": 0}, percorra str(texto).lower() e incremente quando ch in contagem."}
      ]',
      '[
        {"id":"c1","label":"Conta vogais em maiúsculas e minúsculas","expression":"contar_vogais(\"Codit Python AI\")","expected":{"a":1,"e":0,"i":2,"o":2,"u":0}},
        {"id":"c2","label":"Retorna tudo zerado para texto sem vogais","expression":"contar_vogais(\"rhythm\")","expected":{"a":0,"e":0,"i":0,"o":0,"u":0}},
        {"id":"c3","label":"Conta vogais repetidas corretamente","expression":"contar_vogais(\"aeiouAEIOU\")","expected":{"a":2,"e":2,"i":2,"o":2,"u":2}}
      ]'
    ),
    (
      'python-compreensao-e-filtro',
      'List comprehension e filtro estatístico',
      'Use list comprehension para filtrar valores estritamente acima da média da lista.',
      E'### Desafio\nImplemente `filtrar_acima_da_media(numeros)` que retorna uma nova lista contendo apenas os valores estritamente maiores que a média aritmética da lista.\n\n### Regras\n- Preserve a ordem original dos elementos.\n- Se a lista estiver vazia, retorne `[]`.',
      E'def filtrar_acima_da_media(numeros):\n    # Retorne apenas os valores estritamente maiores que a média\n    return []\n',
      E'def filtrar_acima_da_media(numeros):\n    if not numeros:\n        return []\n    media = sum(numeros) / len(numeros)\n    return [n for n in numeros if n > media]\n',
      'intermediate',
      7,
      100,
      '[
        {"level":1,"title":"Conceito","content":"List comprehensions ([n for n in numeros if ...]) filtram listas em uma linha mantendo a ordem."},
        {"level":2,"title":"Pista prática","content":"Primeiro trate if not numeros: return []. Depois calcule media = sum(numeros) / len(numeros)."},
        {"level":3,"title":"Solução guiada","content":"Se numeros for vazia retorne []; senão calcule a média e retorne [n for n in numeros if n > media]."}
      ]',
      '[
        {"id":"c1","label":"Filtra valores acima da média mantendo a ordem","expression":"filtrar_acima_da_media([10, 4, 8, 6, 12])","expected":[10,12]},
        {"id":"c2","label":"Retorna vazio quando todos os valores são iguais","expression":"filtrar_acima_da_media([5, 5, 5])","expected":[]},
        {"id":"c3","label":"Retorna vazio para lista vazia","expression":"filtrar_acima_da_media([])","expected":[]}
      ]'
    ),
    (
      'python-validacao-de-senha',
      'Validação de força de senha',
      'Verifique comprimento mínimo e presença de maiúscula, minúscula e dígito usando any().',
      E'### Desafio\nImplemente `senha_forte(senha)` que retorna `True` se a senha atender a todos os critérios de segurança e `False` caso contrário.\n\n### Regras\n- Deve ter pelo menos `8` caracteres.\n- Deve conter ao menos uma letra maiúscula (`c.isupper()`).\n- Deve conter ao menos uma letra minúscula (`c.islower()`).\n- Deve conter ao menos um dígito numérico (`c.isdigit()`).',
      E'def senha_forte(senha):\n    # Retorne True se atender aos 4 critérios de segurança\n    return False\n',
      E'def senha_forte(senha):\n    if not isinstance(senha, str) or len(senha) < 8:\n        return False\n    tem_maiuscula = any(c.isupper() for c in senha)\n    tem_minuscula = any(c.islower() for c in senha)\n    tem_digito = any(c.isdigit() for c in senha)\n    return tem_maiuscula and tem_minuscula and tem_digito\n',
      'intermediate',
      8,
      120,
      '[
        {"level":1,"title":"Conceito","content":"A função nativa any() retorna True assim que encontra o primeiro caractere que satisfaz a condição."},
        {"level":2,"title":"Pista prática","content":"Verifique len(senha) >= 8 e combine any(c.isupper() ...), any(c.islower() ...) e any(c.isdigit() ...)."},
        {"level":3,"title":"Solução guiada","content":"Retorne len(senha) >= 8 and any(c.isupper() for c in senha) and any(c.islower() for c in senha) and any(c.isdigit() for c in senha)."}
      ]',
      '[
        {"id":"c1","label":"Aceita senha com 8+ caracteres, maiúscula, minúscula e dígito","expression":"senha_forte(\"Codit2026\")","expected":true},
        {"id":"c2","label":"Rejeita senha curta com menos de 8 caracteres","expression":"senha_forte(\"Codit26\")","expected":false},
        {"id":"c3","label":"Rejeita senha sem dígito numérico","expression":"senha_forte(\"CoditForte\")","expected":false},
        {"id":"c4","label":"Rejeita senha sem letra maiúscula","expression":"senha_forte(\"codit2026\")","expected":false}
      ]'
    )
) AS v(slug, title, summary, content_md, starter_code, solution_code, difficulty, order_index, xp_reward, hints, test_cases)
ON CONFLICT (slug) DO UPDATE SET
  track_id = EXCLUDED.track_id,
  title = EXCLUDED.title,
  summary = EXCLUDED.summary,
  content_md = EXCLUDED.content_md,
  starter_code = EXCLUDED.starter_code,
  solution_code = EXCLUDED.solution_code,
  language = EXCLUDED.language,
  difficulty = EXCLUDED.difficulty,
  order_index = EXCLUDED.order_index,
  xp_reward = EXCLUDED.xp_reward,
  hints = EXCLUDED.hints,
  test_cases = EXCLUDED.test_cases,
  is_published = EXCLUDED.is_published,
  updated_at = NOW();

NOTIFY pgrst, 'reload schema';
