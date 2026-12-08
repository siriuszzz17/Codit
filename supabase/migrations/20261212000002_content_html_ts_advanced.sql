-- ==============================================================================
-- Codit — Conteúdo (auditoria v0.1.46): +4 lições de HTML/CSS (links, formulário
-- acessível, tabela, flexbox) e +3 de TypeScript avançado (uniões discriminadas,
-- Pick/Partial, Resultado<T>). Soluções conferidas automaticamente (Chromium e
-- sucrase) antes de gerar este arquivo; os códigos iniciais não passam nos testes.
-- Idempotente: ON CONFLICT (slug) DO NOTHING.
-- ==============================================================================

UPDATE public.tracks SET description = 'Estrutura, listas, estilos, links, formulários acessíveis, tabelas e layout com flexbox em 7 desafios.', estimated_minutes = 70, updated_at = NOW() WHERE slug = 'html-css-pratica';
UPDATE public.tracks SET description = 'Tipos, interfaces, uniões, narrowing, genéricos, tipos utilitários e uniões discriminadas em 9 desafios.', estimated_minutes = 110, updated_at = NOW() WHERE slug = 'typescript-essencial';

INSERT INTO public.lessons (
  track_id, slug, title, summary, content_md, starter_code, solution_code,
  language, difficulty, order_index, xp_reward, hints, test_cases, concepts, is_published
)
SELECT t.id, v.slug, v.title, v.summary, v.content_md, v.starter_code, v.solution_code,
       v.language, v.difficulty, v.order_index, v.xp_reward, v.hints, v.test_cases, v.concepts, TRUE
FROM (
  VALUES
    (
      'html-css-pratica', 'html-links-e-imagens', 'Links e imagens', 'Ligue páginas e descreva imagens para quem usa leitor de tela.',
      '### Desafio
Crie um link `<a>` com o texto **Documentação** que aponte para `https://developer.mozilla.org` e abra em nova aba. Depois, adicione uma imagem `<img>` com `src` igual a `logo.png` e um texto alternativo (`alt`) que descreva a imagem.

### Regras
- Link aberto em nova aba precisa de `target="_blank"` e `rel="noopener"`.
- O `alt` não pode ficar vazio: é o que o leitor de tela fala no lugar da imagem.',
      '<!-- Crie o link e a imagem aqui -->
',
      '<a href="https://developer.mozilla.org" target="_blank" rel="noopener">Documentação</a>
<img src="logo.png" alt="Logotipo do Codit" />
',
      'html', 'beginner', 4, 50,
      '[{"level":1,"title":"Conceito","content":"<a href=\"...\"> cria um link; <img> é uma tag sem fechamento com src e alt."},{"level":2,"title":"Pista prática","content":"Use target=\"_blank\" com rel=\"noopener\" para abrir em nova aba com segurança."},{"level":3,"title":"Solução guiada","content":"<a href=\"https://developer.mozilla.org\" target=\"_blank\" rel=\"noopener\">Documentação</a> <img src=\"logo.png\" alt=\"Logotipo\" />"}]'::jsonb,
      '[{"id":"c1","label":"Link aponta para o MDN","expression":"(document.querySelector(\"a\") || {}).getAttribute ? document.querySelector(\"a\").getAttribute(\"href\") : null","expected":"https://developer.mozilla.org"},{"id":"c2","label":"Abre em nova aba com segurança","expression":"Boolean(document.querySelector(\"a[target=_blank]\") && /noopener/.test(document.querySelector(\"a\").getAttribute(\"rel\") || \"\"))","expected":true},{"id":"c3","label":"Imagem com texto alternativo","expression":"Boolean(document.querySelector(\"img[src=''logo.png'']\") && (document.querySelector(\"img\").getAttribute(\"alt\") || \"\").trim().length > 0)","expected":true}]'::jsonb,
      ARRAY['html-css']::TEXT[]
    ),
    (
      'html-css-pratica', 'html-formulario-acessivel', 'Formulário acessível', 'Monte um campo de e-mail com rótulo ligado e validação nativa.',
      '### Desafio
Crie um campo de e-mail acessível:
- um `<label>` com o texto **E-mail** ligado ao campo pelo atributo `for`;
- um `<input>` do tipo `email`, com `id` igual a `email` e obrigatório (`required`);
- um `<button>` do tipo `submit` com o texto **Enviar**.

### Por que importa
Sem o `for`, o leitor de tela anuncia só "campo de texto", e tocar no rótulo não foca o campo.',
      '<!-- Rótulo, campo e botão -->
<input type="text" />
',
      '<label for="email">E-mail</label>
<input id="email" type="email" required />
<button type="submit">Enviar</button>
',
      'html', 'intermediate', 5, 70,
      '[{"level":1,"title":"Conceito","content":"O atributo for do label deve ser igual ao id do input."},{"level":2,"title":"Pista prática","content":"type=\"email\" ativa a validação nativa; required impede envio vazio."},{"level":3,"title":"Solução guiada","content":"<label for=\"email\">E-mail</label><input id=\"email\" type=\"email\" required /><button type=\"submit\">Enviar</button>"}]'::jsonb,
      '[{"id":"c1","label":"Rótulo ligado ao campo","expression":"Boolean(document.querySelector(\"label[for=email]\") && document.getElementById(\"email\") && document.getElementById(\"email\").labels.length === 1)","expected":true},{"id":"c2","label":"Campo do tipo e-mail e obrigatório","expression":"(function () { var i = document.getElementById(\"email\"); return Boolean(i && i.type === \"email\" && i.required); })()","expected":true},{"id":"c3","label":"Botão de envio","expression":"(document.querySelector(\"button[type=submit]\") || {}).textContent","expected":"Enviar"}]'::jsonb,
      ARRAY['html-css']::TEXT[]
    ),
    (
      'html-css-pratica', 'html-tabela-de-notas', 'Tabela de notas', 'Organize dados em linhas e colunas com cabeçalho semântico.',
      '### Desafio
Crie uma `<table>` com:
- um `<thead>` com dois cabeçalhos `<th>`: **Aluno** e **Nota**;
- um `<tbody>` com duas linhas: **Ana / 9** e **Bruno / 7**.

### Regras
- Use `<th>` só no cabeçalho e `<td>` nas células de dados.',
      '<table>
  <!-- thead e tbody aqui -->
</table>
',
      '<table>
  <thead>
    <tr><th>Aluno</th><th>Nota</th></tr>
  </thead>
  <tbody>
    <tr><td>Ana</td><td>9</td></tr>
    <tr><td>Bruno</td><td>7</td></tr>
  </tbody>
</table>
',
      'html', 'intermediate', 6, 70,
      '[{"level":1,"title":"Conceito","content":"thead agrupa o cabeçalho e tbody os dados; cada linha é um <tr>."},{"level":2,"title":"Pista prática","content":"Cabeçalho: <tr><th>Aluno</th><th>Nota</th></tr>. Dados: <tr><td>Ana</td><td>9</td></tr>."},{"level":3,"title":"Solução guiada","content":"<table><thead><tr><th>Aluno</th><th>Nota</th></tr></thead><tbody><tr><td>Ana</td><td>9</td></tr><tr><td>Bruno</td><td>7</td></tr></tbody></table>"}]'::jsonb,
      '[{"id":"c1","label":"Cabeçalhos corretos","expression":"Array.from(document.querySelectorAll(\"thead th\")).map(function (th) { return th.textContent.trim(); })","expected":["Aluno","Nota"]},{"id":"c2","label":"Duas linhas de dados","expression":"document.querySelectorAll(\"tbody tr\").length","expected":2},{"id":"c3","label":"Dados na ordem pedida","expression":"Array.from(document.querySelectorAll(\"tbody td\")).map(function (td) { return td.textContent.trim(); })","expected":["Ana","9","Bruno","7"]}]'::jsonb,
      ARRAY['html-css']::TEXT[]
    ),
    (
      'html-css-pratica', 'css-flexbox-barra', 'Barra com flexbox', 'Alinhe itens lado a lado com espaço entre eles.',
      '### Desafio
Crie um `<nav>` com a classe `barra` contendo três links. Com CSS (em uma tag `<style>`), faça a barra:
- usar `display: flex`;
- distribuir os itens com `justify-content: space-between`;
- centralizar verticalmente com `align-items: center`.

### Dica
Flexbox organiza os filhos diretos em linha por padrão.',
      '<style>
  .barra {
    /* seu CSS aqui */
  }
</style>
<nav class="barra">
  <a href="#">Início</a>
  <a href="#">Trilhas</a>
  <a href="#">Perfil</a>
</nav>
',
      '<style>
  .barra {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
</style>
<nav class="barra">
  <a href="#">Início</a>
  <a href="#">Trilhas</a>
  <a href="#">Perfil</a>
</nav>
',
      'html', 'intermediate', 7, 80,
      '[{"level":1,"title":"Conceito","content":"display: flex transforma o elemento em um contêiner flexível."},{"level":2,"title":"Pista prática","content":"justify-content controla o eixo principal; align-items o eixo cruzado."},{"level":3,"title":"Solução guiada","content":".barra { display: flex; justify-content: space-between; align-items: center; }"}]'::jsonb,
      '[{"id":"c1","label":"Barra é flex","expression":"getComputedStyle(document.querySelector(\"nav.barra\")).display","expected":"flex"},{"id":"c2","label":"Espaço entre os itens","expression":"getComputedStyle(document.querySelector(\"nav.barra\")).justifyContent","expected":"space-between"},{"id":"c3","label":"Itens centralizados na vertical","expression":"getComputedStyle(document.querySelector(\"nav.barra\")).alignItems","expected":"center"},{"id":"c4","label":"Três links","expression":"document.querySelectorAll(\"nav.barra > a\").length","expected":3}]'::jsonb,
      ARRAY['html-css']::TEXT[]
    ),
    (
      'typescript-essencial', 'ts-uniao-discriminada', 'Uniões discriminadas', 'Calcule a área de formas diferentes usando um campo que identifica o tipo.',
      '### Desafio
Dado o tipo
```ts
type Forma =
  | { tipo: "circulo"; raio: number }
  | { tipo: "retangulo"; largura: number; altura: number }
  | { tipo: "triangulo"; base: number; altura: number };
```
implemente `area(forma: Forma): number`, arredondando para 2 casas decimais.

### Regras
- Use `switch (forma.tipo)`: o TypeScript estreita o tipo em cada `case`.
- Círculo: `Math.PI * raio²`. Triângulo: `base * altura / 2`.',
      'type Forma =
  | { tipo: "circulo"; raio: number }
  | { tipo: "retangulo"; largura: number; altura: number }
  | { tipo: "triangulo"; base: number; altura: number };

function area(forma: Forma): number {
  return 0;
}
',
      'type Forma =
  | { tipo: "circulo"; raio: number }
  | { tipo: "retangulo"; largura: number; altura: number }
  | { tipo: "triangulo"; base: number; altura: number };

function area(forma: Forma): number {
  let valor: number;
  switch (forma.tipo) {
    case "circulo":
      valor = Math.PI * forma.raio ** 2;
      break;
    case "retangulo":
      valor = forma.largura * forma.altura;
      break;
    case "triangulo":
      valor = (forma.base * forma.altura) / 2;
      break;
  }
  return Math.round(valor * 100) / 100;
}
',
      'typescript', 'advanced', 7, 120,
      '[{"level":1,"title":"Conceito","content":"O campo tipo é o discriminante: cada valor corresponde a um formato de objeto."},{"level":2,"title":"Pista prática","content":"Dentro de case \"circulo\", forma.raio existe; fora dele, não."},{"level":3,"title":"Solução guiada","content":"switch (forma.tipo) { case \"circulo\": ...; case \"retangulo\": ...; case \"triangulo\": ... } e depois Math.round(valor * 100) / 100"}]'::jsonb,
      '[{"id":"c1","label":"Círculo de raio 1","expression":"area({ tipo: \"circulo\", raio: 1 })","expected":3.14},{"id":"c2","label":"Retângulo 3 × 4","expression":"area({ tipo: \"retangulo\", largura: 3, altura: 4 })","expected":12},{"id":"c3","label":"Triângulo base 5, altura 3","expression":"area({ tipo: \"triangulo\", base: 5, altura: 3 })","expected":7.5}]'::jsonb,
      ARRAY['tipagem', 'condicionais', 'matematica']::TEXT[]
    ),
    (
      'typescript-essencial', 'ts-pick-e-partial', 'Pick e Partial na prática', 'Aplique uma atualização parcial a um perfil sem perder os outros campos.',
      '### Desafio
Com a interface
```ts
interface Perfil { nome: string; email: string; bio: string; xp: number }
```
implemente:
- `atualizar(perfil: Perfil, mudancas: Partial<Perfil>): Perfil`, que devolve um **novo** objeto com as mudanças aplicadas;
- `resumo(perfil: Perfil): Pick<Perfil, "nome" | "xp">`, que devolve só nome e xp.

### Regras
- Não altere o objeto recebido.',
      'interface Perfil {
  nome: string;
  email: string;
  bio: string;
  xp: number;
}

function atualizar(perfil: Perfil, mudancas: Partial<Perfil>): Perfil {
  return perfil;
}

function resumo(perfil: Perfil): Pick<Perfil, "nome" | "xp"> {
  return perfil;
}
',
      'interface Perfil {
  nome: string;
  email: string;
  bio: string;
  xp: number;
}

function atualizar(perfil: Perfil, mudancas: Partial<Perfil>): Perfil {
  return { ...perfil, ...mudancas };
}

function resumo(perfil: Perfil): Pick<Perfil, "nome" | "xp"> {
  return { nome: perfil.nome, xp: perfil.xp };
}
',
      'typescript', 'advanced', 8, 120,
      '[{"level":1,"title":"Conceito","content":"Partial<T> deixa todos os campos opcionais; Pick<T, K> mantém só as chaves K."},{"level":2,"title":"Pista prática","content":"O spread { ...a, ...b } cria um objeto novo em que b sobrescreve a."},{"level":3,"title":"Solução guiada","content":"return { ...perfil, ...mudancas }; e return { nome: perfil.nome, xp: perfil.xp };"}]'::jsonb,
      '[{"id":"c1","label":"Aplica a mudança","expression":"atualizar({ nome: \"Ana\", email: \"a@x.com\", bio: \"\", xp: 10 }, { bio: \"Dev\" })","expected":{"nome":"Ana","email":"a@x.com","bio":"Dev","xp":10}},{"id":"c2","label":"Não altera o original","expression":"(function () { var p = { nome: \"Ana\", email: \"a@x.com\", bio: \"\", xp: 10 }; atualizar(p, { xp: 50 }); return p.xp; })()","expected":10},{"id":"c3","label":"Resumo só com nome e xp","expression":"resumo({ nome: \"Bia\", email: \"b@x.com\", bio: \"Oi\", xp: 7 })","expected":{"nome":"Bia","xp":7}}]'::jsonb,
      ARRAY['tipagem', 'objetos']::TEXT[]
    ),
    (
      'typescript-essencial', 'ts-resultado-tipado', 'Resultado tipado', 'Troque exceções por um retorno que obriga a tratar o erro.',
      '### Desafio
Com o tipo
```ts
type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };
```
implemente `lerIdade(texto: string): Resultado<number>`:
- texto vazio (depois de `trim`) retorna `{ ok: false, erro: "vazio" }`;
- texto que não é número inteiro retorna `{ ok: false, erro: "invalido" }`;
- número fora de 0 a 130 retorna `{ ok: false, erro: "fora-do-limite" }`;
- caso contrário, `{ ok: true, valor: idade }`.',
      'type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };

function lerIdade(texto: string): Resultado<number> {
  return { ok: true, valor: Number(texto) };
}
',
      'type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };

function lerIdade(texto: string): Resultado<number> {
  const limpo = texto.trim();
  if (limpo === "") return { ok: false, erro: "vazio" };
  if (!/^-?\d+$/.test(limpo)) return { ok: false, erro: "invalido" };
  const idade = Number(limpo);
  if (idade < 0 || idade > 130) return { ok: false, erro: "fora-do-limite" };
  return { ok: true, valor: idade };
}
',
      'typescript', 'advanced', 9, 130,
      '[{"level":1,"title":"Conceito","content":"Um tipo genérico Resultado<T> descreve sucesso ou falha no próprio retorno."},{"level":2,"title":"Pista prática","content":"Valide na ordem: vazio, formato (regex /^-?\\d+$/), depois o limite."},{"level":3,"title":"Solução guiada","content":"const limpo = texto.trim(); if (limpo === \"\") return { ok: false, erro: \"vazio\" }; ..."}]'::jsonb,
      '[{"id":"c1","label":"Idade válida","expression":"lerIdade(\" 25 \")","expected":{"ok":true,"valor":25}},{"id":"c2","label":"Texto vazio","expression":"lerIdade(\"   \")","expected":{"ok":false,"erro":"vazio"}},{"id":"c3","label":"Não é número","expression":"lerIdade(\"vinte\")","expected":{"ok":false,"erro":"invalido"}},{"id":"c4","label":"Fora do limite","expression":"lerIdade(\"200\")","expected":{"ok":false,"erro":"fora-do-limite"}}]'::jsonb,
      ARRAY['tipagem', 'funcoes', 'strings']::TEXT[]
    )
) AS v(track_slug, slug, title, summary, content_md, starter_code, solution_code,
       language, difficulty, order_index, xp_reward, hints, test_cases, concepts)
JOIN public.tracks t ON t.slug = v.track_slug
ON CONFLICT (slug) DO NOTHING;

