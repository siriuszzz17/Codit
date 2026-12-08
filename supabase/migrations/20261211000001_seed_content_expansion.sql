-- ==============================================================================
-- Codit — Expansão de conteúdo (roadmap 2026-12): +25 lições e a trilha "Algoritmos e Lógica".
-- Soluções de JS, TS e SQL conferidas automaticamente contra os casos antes de gerar este arquivo.
-- Idempotente: ON CONFLICT (slug) DO NOTHING em trilhas e lições.
-- ==============================================================================

INSERT INTO public.tracks (
  slug, title, description, difficulty, language, estimated_minutes, order_index, is_published
) VALUES (
  'algoritmos-e-logica', 'Algoritmos e Lógica', 'Os clássicos de entrevista e de olimpíada: FizzBuzz, primos, busca binária, ordenação, pilhas e memoização em 8 desafios.', 'intermediate',
  'javascript', 120, 40, TRUE
) ON CONFLICT (slug) DO NOTHING;

UPDATE public.tracks SET description = 'Variáveis, condicionais, funções, arrays, objetos, closures e transformação de dados em 12 desafios, do iniciante ao avançado.', estimated_minutes = 130, updated_at = NOW() WHERE slug = 'fundamentos-javascript';
UPDATE public.tracks SET description = 'Python no navegador via WebAssembly (Pyodide) em 12 desafios: listas, dicionários, recursão, matrizes e cifras.', estimated_minutes = 130, updated_at = NOW() WHERE slug = 'python-fundamentos';
UPDATE public.tracks SET description = 'SELECT, filtros, agregações, JOINs, CASE e subconsultas em 9 desafios com SQLite rodando no navegador.', estimated_minutes = 100, updated_at = NOW() WHERE slug = 'sql-na-pratica';
UPDATE public.tracks SET description = 'Tipos, interfaces, uniões, narrowing e genéricos em 6 desafios com correção automática.', estimated_minutes = 75, updated_at = NOW() WHERE slug = 'typescript-essencial';

INSERT INTO public.lessons (
  track_id, slug, title, summary, content_md, starter_code, solution_code,
  language, difficulty, order_index, xp_reward, hints, test_cases, concepts, is_published
)
SELECT t.id, v.slug, v.title, v.summary, v.content_md, v.starter_code, v.solution_code,
       v.language, v.difficulty, v.order_index, v.xp_reward, v.hints, v.test_cases, v.concepts, TRUE
FROM (
  VALUES
    (
      'fundamentos-javascript', 'js-agrupar-com-reduce', 'Agrupar com reduce', 'Transforme uma lista de produtos em um catálogo agrupado por categoria.',
      '### Desafio
Implemente `agruparPorCategoria(produtos)` que recebe um array de objetos `{ nome, categoria }` e retorna um objeto em que cada chave é uma categoria e o valor é a lista de nomes daquela categoria.

### Regras
- Mantenha os nomes na ordem em que aparecem.
- Lista vazia retorna `{}`.

### Exemplo
`agruparPorCategoria([{ nome: "Maçã", categoria: "fruta" }])` retorna `{ fruta: ["Maçã"] }`.',
      'function agruparPorCategoria(produtos) {
  // Use reduce para montar o objeto { categoria: [nomes] }
}
',
      'function agruparPorCategoria(produtos) {
  return produtos.reduce((grupos, produto) => {
    (grupos[produto.categoria] ??= []).push(produto.nome);
    return grupos;
  }, {});
}
',
      'javascript', 'intermediate', 9, 100,
      '[{"level":1,"title":"Conceito","content":"reduce percorre a lista carregando um acumulador; aqui o acumulador é um objeto."},{"level":2,"title":"Pista prática","content":"Comece com {} e, para cada produto, crie a lista da categoria se ela não existir."},{"level":3,"title":"Solução guiada","content":"produtos.reduce((g, p) => { (g[p.categoria] ??= []).push(p.nome); return g; }, {})"}]'::jsonb,
      '[{"id":"c1","label":"Agrupa duas categorias","expression":"agruparPorCategoria([{ nome: \"Maçã\", categoria: \"fruta\" }, { nome: \"Alface\", categoria: \"verdura\" }, { nome: \"Uva\", categoria: \"fruta\" }])","expected":{"fruta":["Maçã","Uva"],"verdura":["Alface"]}},{"id":"c2","label":"Lista vazia","expression":"agruparPorCategoria([])","expected":{}}]'::jsonb,
      ARRAY['listas', 'objetos']::TEXT[]
    ),
    (
      'fundamentos-javascript', 'js-remover-duplicados', 'Remover duplicados', 'Limpe uma lista mantendo só a primeira ocorrência de cada valor.',
      '### Desafio
Implemente `semDuplicados(lista)` que retorna um novo array sem valores repetidos, mantendo a ordem da primeira ocorrência.

### Regras
- Não altere o array recebido.
- Funciona para números e textos.',
      'function semDuplicados(lista) {
  // Dica: um Set lembra o que você já viu
}
',
      'function semDuplicados(lista) {
  return [...new Set(lista)];
}
',
      'javascript', 'intermediate', 10, 90,
      '[{"level":1,"title":"Conceito","content":"Um Set guarda cada valor uma única vez e preserva a ordem de inserção."},{"level":2,"title":"Pista prática","content":"Crie new Set(lista) e converta de volta para array."},{"level":3,"title":"Solução guiada","content":"return [...new Set(lista)];"}]'::jsonb,
      '[{"id":"c1","label":"Números repetidos","expression":"semDuplicados([3, 1, 3, 2, 1])","expected":[3,1,2]},{"id":"c2","label":"Textos","expression":"semDuplicados([\"a\", \"b\", \"a\"])","expected":["a","b"]},{"id":"c3","label":"Sem repetição","expression":"semDuplicados([1, 2])","expected":[1,2]}]'::jsonb,
      ARRAY['listas']::TEXT[]
    ),
    (
      'fundamentos-javascript', 'js-palindromo', 'Detectar palíndromos', 'Diga se uma frase se lê igual de trás para frente, ignorando espaços e pontuação.',
      '### Desafio
Implemente `ehPalindromo(texto)` que retorna `true` se o texto for um palíndromo.

### Regras
- Ignore maiúsculas/minúsculas.
- Ignore tudo que não for letra ou número (espaços, vírgulas, hífens).
- Ignore acentos: use `texto.normalize("NFD")` e remova as marcas com `/[\u0300-\u036f]/g`.',
      'function ehPalindromo(texto) {
  // Limpe o texto e compare com ele mesmo invertido
}
',
      'function ehPalindromo(texto) {
  const limpo = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return limpo === [...limpo].reverse().join("");
}
',
      'javascript', 'intermediate', 11, 100,
      '[{"level":1,"title":"Conceito","content":"Normalize o texto antes de comparar: tudo minúsculo, sem acentos e só com letras e números."},{"level":2,"title":"Pista prática","content":"Depois de limpar, compare limpo com [...limpo].reverse().join(\"\")."},{"level":3,"title":"Solução guiada","content":"normalize(\"NFD\") → remover acentos → toLowerCase() → replace(/[^a-z0-9]/g, \"\") → comparar com o inverso."}]'::jsonb,
      '[{"id":"c1","label":"Frase clássica","expression":"ehPalindromo(\"A base do teto desaba\")","expected":true},{"id":"c2","label":"Com acento e pontuação","expression":"ehPalindromo(\"Socorram-me, subi no ônibus em Marrocos\")","expected":true},{"id":"c3","label":"Não é palíndromo","expression":"ehPalindromo(\"Codit\")","expected":false}]'::jsonb,
      ARRAY['strings']::TEXT[]
    ),
    (
      'fundamentos-javascript', 'js-contador-closure', 'Closures: um contador privado', 'Crie uma função que devolve um contador com estado escondido.',
      '### Desafio
Implemente `criarContador(inicio)` que retorna um objeto com dois métodos:
- `incrementar()` soma 1 ao contador;
- `valor()` retorna o valor atual.

O número não pode ficar exposto como propriedade do objeto: ele vive só dentro da função (closure).

### Regras
- Se `inicio` não for informado, comece em `0`.
- Cada contador criado tem seu próprio estado.',
      'function criarContador(inicio = 0) {
  // Guarde o estado numa variável local
}
',
      'function criarContador(inicio = 0) {
  let atual = inicio;
  return {
    incrementar() {
      atual += 1;
    },
    valor() {
      return atual;
    },
  };
}
',
      'javascript', 'advanced', 12, 120,
      '[{"level":1,"title":"Conceito","content":"Uma função interna continua enxergando as variáveis da função onde foi criada, mesmo depois que ela terminou."},{"level":2,"title":"Pista prática","content":"Declare let atual = inicio e retorne um objeto cujos métodos leem e alteram atual."},{"level":3,"title":"Solução guiada","content":"let atual = inicio; return { incrementar() { atual += 1; }, valor() { return atual; } };"}]'::jsonb,
      '[{"id":"c1","label":"Conta a partir de 5","expression":"(() => { const c = criarContador(5); c.incrementar(); c.incrementar(); return c.valor(); })()","expected":7},{"id":"c2","label":"Começa em zero","expression":"criarContador().valor()","expected":0},{"id":"c3","label":"Contadores independentes","expression":"(() => { const a = criarContador(); const b = criarContador(10); a.incrementar(); return [a.valor(), b.valor()]; })()","expected":[1,10]},{"id":"c4","label":"Estado não fica exposto","expression":"Object.keys(criarContador(3)).sort()","expected":["incrementar","valor"]}]'::jsonb,
      ARRAY['funcoes', 'objetos']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-fizzbuzz', 'FizzBuzz', 'O aquecimento mais famoso das entrevistas de programação.',
      '### Desafio
Implemente `fizzBuzz(n)` que retorna um array de textos de `1` até `n`:
- múltiplos de 3 viram `"Fizz"`;
- múltiplos de 5 viram `"Buzz"`;
- múltiplos de 3 e 5 viram `"FizzBuzz"`;
- os demais viram o próprio número como texto.',
      'function fizzBuzz(n) {
  const saida = [];
  // Percorra de 1 até n
  return saida;
}
',
      'function fizzBuzz(n) {
  const saida = [];
  for (let i = 1; i <= n; i += 1) {
    if (i % 15 === 0) saida.push("FizzBuzz");
    else if (i % 3 === 0) saida.push("Fizz");
    else if (i % 5 === 0) saida.push("Buzz");
    else saida.push(String(i));
  }
  return saida;
}
',
      'javascript', 'beginner', 1, 60,
      '[{"level":1,"title":"Conceito","content":"O operador % devolve o resto da divisão: i % 3 === 0 significa múltiplo de 3."},{"level":2,"title":"Pista prática","content":"Teste primeiro o caso de 3 e 5 juntos (múltiplo de 15), senão ele nunca acontece."},{"level":3,"title":"Solução guiada","content":"for de 1 a n; if i % 15 → FizzBuzz; else if i % 3 → Fizz; else if i % 5 → Buzz; else String(i)."}]'::jsonb,
      '[{"id":"c1","label":"Até 5","expression":"fizzBuzz(5)","expected":["1","2","Fizz","4","Buzz"]},{"id":"c2","label":"Chega ao 15","expression":"fizzBuzz(15).slice(-3)","expected":["13","14","FizzBuzz"]},{"id":"c3","label":"Zero itens","expression":"fizzBuzz(0)","expected":[]}]'::jsonb,
      ARRAY['lacos', 'condicionais', 'matematica']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-numeros-primos', 'Números primos até N', 'Liste os primos com um teste que pare cedo.',
      '### Desafio
Implemente `primosAte(n)` que retorna, em ordem crescente, todos os números primos menores ou iguais a `n`.

### Lembrete
Um primo é maior que 1 e só é divisível por 1 e por ele mesmo. Basta testar divisores até a raiz quadrada.',
      'function primosAte(n) {
  // Teste cada número de 2 até n
}
',
      'function primosAte(n) {
  const primos = [];
  for (let candidato = 2; candidato <= n; candidato += 1) {
    let primo = true;
    for (let d = 2; d * d <= candidato; d += 1) {
      if (candidato % d === 0) {
        primo = false;
        break;
      }
    }
    if (primo) primos.push(candidato);
  }
  return primos;
}
',
      'javascript', 'intermediate', 2, 90,
      '[{"level":1,"title":"Conceito","content":"Se um número tem um divisor maior que a raiz, ele também tem um menor. Testar até a raiz basta."},{"level":2,"title":"Pista prática","content":"Para cada candidato, procure d com d * d <= candidato e candidato % d === 0."},{"level":3,"title":"Solução guiada","content":"Dois laços: o de fora percorre candidatos, o de dentro procura divisor e para no primeiro (break)."}]'::jsonb,
      '[{"id":"c1","label":"Até 20","expression":"primosAte(20)","expected":[2,3,5,7,11,13,17,19]},{"id":"c2","label":"Nenhum primo","expression":"primosAte(1)","expected":[]},{"id":"c3","label":"Inclui o próprio N","expression":"primosAte(29).at(-1)","expected":29},{"id":"c4","label":"Quantidade até 1000","expression":"primosAte(1000).length","expected":168}]'::jsonb,
      ARRAY['lacos', 'matematica']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-busca-binaria', 'Busca binária', 'Encontre um valor numa lista ordenada cortando o problema pela metade.',
      '### Desafio
Implemente `buscaBinaria(lista, alvo)` que recebe um array de números **em ordem crescente** e retorna o índice do `alvo`, ou `-1` se ele não existir.

### Regras
- Não use `indexOf`, `includes` nem `find`: compare com o meio e descarte metade a cada passo.',
      'function buscaBinaria(lista, alvo) {
  let inicio = 0;
  let fim = lista.length - 1;
  // Enquanto houver intervalo, olhe o meio
  return -1;
}
',
      'function buscaBinaria(lista, alvo) {
  let inicio = 0;
  let fim = lista.length - 1;
  while (inicio <= fim) {
    const meio = Math.floor((inicio + fim) / 2);
    if (lista[meio] === alvo) return meio;
    if (lista[meio] < alvo) inicio = meio + 1;
    else fim = meio - 1;
  }
  return -1;
}
',
      'javascript', 'intermediate', 3, 100,
      '[{"level":1,"title":"Conceito","content":"Numa lista ordenada, comparar com o elemento do meio diz em qual metade o alvo está."},{"level":2,"title":"Pista prática","content":"while (inicio <= fim) { meio = Math.floor((inicio + fim) / 2); ... }"},{"level":3,"title":"Solução guiada","content":"Se lista[meio] < alvo, inicio = meio + 1; se for maior, fim = meio - 1; se for igual, retorne meio."}]'::jsonb,
      '[{"id":"c1","label":"Encontra no meio","expression":"buscaBinaria([1, 3, 5, 7, 9], 7)","expected":3},{"id":"c2","label":"Primeiro elemento","expression":"buscaBinaria([2, 4, 6], 2)","expected":0},{"id":"c3","label":"Valor ausente","expression":"buscaBinaria([2, 4, 6], 5)","expected":-1},{"id":"c4","label":"Lista vazia","expression":"buscaBinaria([], 1)","expected":-1}]'::jsonb,
      ARRAY['lacos', 'listas']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-ordenacao-bolha', 'Ordenação por bolha', 'Ordene uma lista trocando vizinhos fora de ordem.',
      '### Desafio
Implemente `ordenar(lista)` que retorna **um novo array** em ordem crescente usando o algoritmo da bolha (bubble sort).

### Regras
- Não use `.sort()`.
- Não altere o array recebido: copie antes com `[...lista]`.',
      'function ordenar(lista) {
  const copia = [...lista];
  // Compare vizinhos e troque quando estiverem fora de ordem
  return copia;
}
',
      'function ordenar(lista) {
  const copia = [...lista];
  for (let fim = copia.length - 1; fim > 0; fim -= 1) {
    let trocou = false;
    for (let i = 0; i < fim; i += 1) {
      if (copia[i] > copia[i + 1]) {
        [copia[i], copia[i + 1]] = [copia[i + 1], copia[i]];
        trocou = true;
      }
    }
    if (!trocou) break;
  }
  return copia;
}
',
      'javascript', 'intermediate', 4, 100,
      '[{"level":1,"title":"Conceito","content":"A cada passada, o maior valor ainda fora do lugar \"borbulha\" até o fim."},{"level":2,"title":"Pista prática","content":"Dois laços: o externo encolhe o fim; o interno compara copia[i] com copia[i + 1]."},{"level":3,"title":"Solução guiada","content":"Troque com [a[i], a[i + 1]] = [a[i + 1], a[i]] e pare cedo se uma passada não trocou nada."}]'::jsonb,
      '[{"id":"c1","label":"Ordena números","expression":"ordenar([5, 1, 4, 2, 8])","expected":[1,2,4,5,8]},{"id":"c2","label":"Com repetidos e negativos","expression":"ordenar([3, -1, 3, 0])","expected":[-1,0,3,3]},{"id":"c3","label":"Não altera o original","expression":"(() => { const l = [2, 1]; ordenar(l); return l; })()","expected":[2,1]}]'::jsonb,
      ARRAY['lacos', 'listas']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-anagramas', 'Anagramas', 'Descubra se duas palavras usam exatamente as mesmas letras.',
      '### Desafio
Implemente `saoAnagramas(a, b)` que retorna `true` quando os dois textos têm as mesmas letras na mesma quantidade.

### Regras
- Ignore maiúsculas/minúsculas e espaços.',
      'function saoAnagramas(a, b) {
  // Normalize e compare as letras
}
',
      'function saoAnagramas(a, b) {
  const chave = (texto) => texto.toLowerCase().replace(/\s+/g, "").split("").sort().join("");
  return chave(a) === chave(b);
}
',
      'javascript', 'intermediate', 5, 90,
      '[{"level":1,"title":"Conceito","content":"Duas palavras são anagramas se, com as letras ordenadas, ficam iguais."},{"level":2,"title":"Pista prática","content":"Crie uma função chave(texto): minúsculas, sem espaços, letras ordenadas."},{"level":3,"title":"Solução guiada","content":"chave = t => t.toLowerCase().replace(/\\s+/g, \"\").split(\"\").sort().join(\"\"); compare chave(a) com chave(b)."}]'::jsonb,
      '[{"id":"c1","label":"Roma e amor","expression":"saoAnagramas(\"Roma\", \"amor\")","expected":true},{"id":"c2","label":"Com espaços","expression":"saoAnagramas(\"dormitory\", \"dirty room\")","expected":true},{"id":"c3","label":"Letras diferentes","expression":"saoAnagramas(\"casa\", \"saca\") && saoAnagramas(\"bola\", \"lobo\")","expected":false}]'::jsonb,
      ARRAY['strings', 'objetos']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-fibonacci-memo', 'Fibonacci com memoização', 'Torne uma recursão exponencial instantânea guardando resultados.',
      '### Desafio
Implemente `fibonacci(n)` que retorna o n-ésimo número de Fibonacci (`fibonacci(0) = 0`, `fibonacci(1) = 1`).

### Regra de desempenho
O teste chama `fibonacci(50)`. A recursão ingênua leva minutos e estoura o tempo limite: guarde os valores já calculados (memoização) ou use um laço.',
      'function fibonacci(n) {
  if (n < 2) return n;
  return fibonacci(n - 1) + fibonacci(n - 2); // lento demais para n = 50
}
',
      'function fibonacci(n, memo = new Map()) {
  if (n < 2) return n;
  if (memo.has(n)) return memo.get(n);
  const valor = fibonacci(n - 1, memo) + fibonacci(n - 2, memo);
  memo.set(n, valor);
  return valor;
}
',
      'javascript', 'advanced', 6, 130,
      '[{"level":1,"title":"Conceito","content":"A versão ingênua recalcula os mesmos valores bilhões de vezes."},{"level":2,"title":"Pista prática","content":"Guarde cada fibonacci(k) num Map e devolva do Map quando já existir."},{"level":3,"title":"Solução guiada","content":"fibonacci(n, memo = new Map()): se memo.has(n) retorne memo.get(n); senão calcule, memo.set(n, valor) e retorne."}]'::jsonb,
      '[{"id":"c1","label":"Casos base","expression":"[fibonacci(0), fibonacci(1)]","expected":[0,1]},{"id":"c2","label":"Décimo termo","expression":"fibonacci(10)","expected":55},{"id":"c3","label":"Rápido para n = 50","expression":"fibonacci(50)","expected":12586269025}]'::jsonb,
      ARRAY['recursao', 'matematica']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-maior-sequencia', 'Maior sequência crescente', 'Meça o maior trecho seguido em que os valores só sobem.',
      '### Desafio
Implemente `maiorSequenciaCrescente(lista)` que retorna o tamanho do maior trecho **contíguo** em que cada valor é estritamente maior que o anterior.

### Exemplos
- `[1, 2, 3, 1, 2]` → `3`
- `[5, 4, 3]` → `1`
- `[]` → `0`',
      'function maiorSequenciaCrescente(lista) {
  // Conte o trecho atual e guarde o maior
}
',
      'function maiorSequenciaCrescente(lista) {
  if (lista.length === 0) return 0;
  let atual = 1;
  let maior = 1;
  for (let i = 1; i < lista.length; i += 1) {
    atual = lista[i] > lista[i - 1] ? atual + 1 : 1;
    maior = Math.max(maior, atual);
  }
  return maior;
}
',
      'javascript', 'advanced', 7, 120,
      '[{"level":1,"title":"Conceito","content":"Uma passada basta: carregue o tamanho do trecho atual e o recorde."},{"level":2,"title":"Pista prática","content":"Se lista[i] > lista[i - 1], o trecho cresce; senão, recomeça em 1."},{"level":3,"title":"Solução guiada","content":"atual = lista[i] > lista[i - 1] ? atual + 1 : 1; maior = Math.max(maior, atual)."}]'::jsonb,
      '[{"id":"c1","label":"Trecho no começo","expression":"maiorSequenciaCrescente([1, 2, 3, 1, 2])","expected":3},{"id":"c2","label":"Sempre caindo","expression":"maiorSequenciaCrescente([5, 4, 3])","expected":1},{"id":"c3","label":"Lista vazia","expression":"maiorSequenciaCrescente([])","expected":0},{"id":"c4","label":"Iguais quebram o trecho","expression":"maiorSequenciaCrescente([1, 2, 2, 3, 4, 5])","expected":4}]'::jsonb,
      ARRAY['lacos', 'listas']::TEXT[]
    ),
    (
      'algoritmos-e-logica', 'alg-validar-parenteses', 'Parênteses balanceados', 'Use uma pilha para validar (), [] e {}.',
      '### Desafio
Implemente `balanceado(texto)` que retorna `true` se todos os `()`, `[]` e `{}` do texto abrem e fecham na ordem certa.

### Regras
- Outros caracteres são ignorados.
- `"([)]"` não é balanceado: a ordem de fechamento importa.',
      'function balanceado(texto) {
  const pilha = [];
  // Empilhe aberturas, confira cada fechamento
}
',
      'function balanceado(texto) {
  const pares = { ")": "(", "]": "[", "}": "{" };
  const pilha = [];
  for (const ch of texto) {
    if (ch === "(" || ch === "[" || ch === "{") pilha.push(ch);
    else if (ch in pares) {
      if (pilha.pop() !== pares[ch]) return false;
    }
  }
  return pilha.length === 0;
}
',
      'javascript', 'advanced', 8, 130,
      '[{"level":1,"title":"Conceito","content":"Uma pilha devolve primeiro o último que entrou: exatamente a ordem em que os símbolos devem fechar."},{"level":2,"title":"Pista prática","content":"Ao ver um fechamento, o topo da pilha precisa ser a abertura correspondente."},{"level":3,"title":"Solução guiada","content":"pares = {\")\":\"(\", \"]\":\"[\", \"}\":\"{\"}; push nas aberturas; no fechamento, if (pilha.pop() !== pares[ch]) return false; no fim, pilha vazia."}]'::jsonb,
      '[{"id":"c1","label":"Aninhado correto","expression":"balanceado(\"{[()()]}\")","expected":true},{"id":"c2","label":"Ordem errada","expression":"balanceado(\"([)]\")","expected":false},{"id":"c3","label":"Sobra abertura","expression":"balanceado(\"((\")","expected":false},{"id":"c4","label":"Ignora outros caracteres","expression":"balanceado(\"f(x) = [a + b] * {c}\")","expected":true}]'::jsonb,
      ARRAY['strings', 'listas']::TEXT[]
    ),
    (
      'python-fundamentos', 'python-recursao-fatorial', 'Recursão: fatorial', 'Uma função que chama a si mesma até chegar no caso base.',
      '### Desafio
Implemente `fatorial(n)` de forma **recursiva**: `fatorial(0)` e `fatorial(1)` valem `1`, e `fatorial(n) = n * fatorial(n - 1)`.',
      'def fatorial(n):
    # Caso base primeiro, depois a chamada recursiva
    pass
',
      'def fatorial(n):
    if n <= 1:
        return 1
    return n * fatorial(n - 1)
',
      'python', 'intermediate', 9, 90,
      '[{"level":1,"title":"Conceito","content":"Toda recursão precisa de um caso base que para as chamadas."},{"level":2,"title":"Pista prática","content":"if n <= 1: return 1"},{"level":3,"title":"Solução guiada","content":"return n * fatorial(n - 1) depois do caso base."}]'::jsonb,
      '[{"id":"c1","label":"Fatorial de 5","expression":"fatorial(5)","expected":120},{"id":"c2","label":"Caso base","expression":"fatorial(0)","expected":1},{"id":"c3","label":"Fatorial de 10","expression":"fatorial(10)","expected":3628800}]'::jsonb,
      ARRAY['recursao', 'matematica']::TEXT[]
    ),
    (
      'python-fundamentos', 'python-palavra-mais-frequente', 'Palavra mais frequente', 'Conte palavras com um dicionário e desempate pela primeira que apareceu.',
      '### Desafio
Implemente `palavra_mais_frequente(texto)` que retorna, em minúsculas, a palavra que mais aparece no texto.

### Regras
- Separe as palavras por espaço com `texto.split()`.
- Ignore maiúsculas/minúsculas.
- Em caso de empate, vence a que apareceu primeiro.',
      'def palavra_mais_frequente(texto):
    contagem = {}
    # Conte e escolha a vencedora
    return ""
',
      'def palavra_mais_frequente(texto):
    contagem = {}
    for palavra in texto.lower().split():
        contagem[palavra] = contagem.get(palavra, 0) + 1
    melhor = ""
    for palavra, total in contagem.items():
        if melhor == "" or total > contagem[melhor]:
            melhor = palavra
    return melhor
',
      'python', 'intermediate', 10, 100,
      '[{"level":1,"title":"Conceito","content":"Dicionários em Python preservam a ordem de inserção: útil para desempatar."},{"level":2,"title":"Pista prática","content":"contagem[palavra] = contagem.get(palavra, 0) + 1 para cada palavra."},{"level":3,"title":"Solução guiada","content":"Percorra contagem.items() e troque a vencedora só quando o total for estritamente maior."}]'::jsonb,
      '[{"id":"c1","label":"Uma vencedora","expression":"palavra_mais_frequente(\"o gato e o rato e o queijo\")","expected":"o"},{"id":"c2","label":"Ignora maiúsculas","expression":"palavra_mais_frequente(\"Python python JS\")","expected":"python"},{"id":"c3","label":"Empate: a primeira vence","expression":"palavra_mais_frequente(\"azul verde azul verde\")","expected":"azul"}]'::jsonb,
      ARRAY['strings', 'objetos']::TEXT[]
    ),
    (
      'python-fundamentos', 'python-matriz-transposta', 'Transpor uma matriz', 'Troque linhas por colunas em uma lista de listas.',
      '### Desafio
Implemente `transpor(matriz)` que recebe uma lista de listas (todas do mesmo tamanho) e retorna a matriz transposta: a linha `i` vira a coluna `i`.

### Exemplo
`transpor([[1, 2, 3], [4, 5, 6]])` retorna `[[1, 4], [2, 5], [3, 6]]`.',
      'def transpor(matriz):
    # Monte uma nova lista de listas
    return []
',
      'def transpor(matriz):
    if not matriz:
        return []
    return [[linha[i] for linha in matriz] for i in range(len(matriz[0]))]
',
      'python', 'intermediate', 11, 100,
      '[{"level":1,"title":"Conceito","content":"A coluna i da matriz original é a lista com o elemento i de cada linha."},{"level":2,"title":"Pista prática","content":"[linha[i] for linha in matriz] monta a coluna i."},{"level":3,"title":"Solução guiada","content":"return [[linha[i] for linha in matriz] for i in range(len(matriz[0]))] (cuide da matriz vazia)."}]'::jsonb,
      '[{"id":"c1","label":"2 x 3","expression":"transpor([[1, 2, 3], [4, 5, 6]])","expected":[[1,4],[2,5],[3,6]]},{"id":"c2","label":"Quadrada","expression":"transpor([[1, 2], [3, 4]])","expected":[[1,3],[2,4]]},{"id":"c3","label":"Vazia","expression":"transpor([])","expected":[]}]'::jsonb,
      ARRAY['listas', 'lacos']::TEXT[]
    ),
    (
      'python-fundamentos', 'python-cifra-de-cesar', 'Cifra de César', 'Desloque letras no alfabeto mantendo maiúsculas e pontuação.',
      '### Desafio
Implemente `cifrar(texto, deslocamento)` que troca cada letra de `a` a `z` (e de `A` a `Z`) pela letra `deslocamento` posições à frente, dando a volta no alfabeto.

### Regras
- Maiúsculas continuam maiúsculas.
- Espaços, números, acentos e pontuação ficam como estão.
- O deslocamento pode ser negativo (decifrar).',
      'def cifrar(texto, deslocamento):
    resultado = ""
    # Use ord() e chr() com % 26
    return resultado
',
      'def cifrar(texto, deslocamento):
    resultado = []
    for ch in texto:
        if "a" <= ch <= "z":
            resultado.append(chr((ord(ch) - 97 + deslocamento) % 26 + 97))
        elif "A" <= ch <= "Z":
            resultado.append(chr((ord(ch) - 65 + deslocamento) % 26 + 65))
        else:
            resultado.append(ch)
    return "".join(resultado)
',
      'python', 'advanced', 12, 120,
      '[{"level":1,"title":"Conceito","content":"ord(''a'') é 97 e chr(97) é ''a''. O operador % 26 faz o alfabeto dar a volta."},{"level":2,"title":"Pista prática","content":"Para minúsculas: chr((ord(ch) - 97 + deslocamento) % 26 + 97)."},{"level":3,"title":"Solução guiada","content":"Trate minúsculas, maiúsculas (base 65) e deixe o resto igual; junte com \"\".join(...)."}]'::jsonb,
      '[{"id":"c1","label":"Desloca 3","expression":"cifrar(\"abc xyz\", 3)","expected":"def abc"},{"id":"c2","label":"Mantém maiúsculas e pontuação","expression":"cifrar(\"Oi, Ana!\", 1)","expected":"Pj, Bob!"},{"id":"c3","label":"Decifra com negativo","expression":"cifrar(\"Frglw\", -3)","expected":"Codit"}]'::jsonb,
      ARRAY['strings', 'matematica']::TEXT[]
    ),
    (
      'sql-na-pratica', 'sql-distinct-cidades', 'Valores únicos com DISTINCT', 'Liste cada cidade uma única vez.',
      '### Desafio
A tabela `clientes_lab (nome, cidade)` tem várias pessoas na mesma cidade. Retorne cada `cidade` uma única vez, em ordem alfabética.',
      '-- Escreva sua consulta
SELECT
',
      'SELECT DISTINCT cidade FROM clientes_lab ORDER BY cidade;
',
      'sql', 'beginner', 4, 50,
      '[{"level":1,"title":"Conceito","content":"DISTINCT remove linhas repetidas do resultado."},{"level":2,"title":"Pista prática","content":"SELECT DISTINCT cidade FROM clientes_lab ..."},{"level":3,"title":"Solução guiada","content":"SELECT DISTINCT cidade FROM clientes_lab ORDER BY cidade;"}]'::jsonb,
      '[{"id":"c1","label":"Três cidades","expression":"CREATE TABLE clientes_lab (nome TEXT, cidade TEXT); INSERT INTO clientes_lab VALUES (''Ana'',''Recife''), (''Bia'',''Natal''), (''Caio'',''Recife''), (''Davi'',''Belém'');","expected":[["Belém"],["Natal"],["Recife"]]}]'::jsonb,
      ARRAY['consultas-sql']::TEXT[]
    ),
    (
      'sql-na-pratica', 'sql-top-n-limit', 'Os mais caros com LIMIT', 'Ordene e corte o resultado.',
      '### Desafio
Com a tabela `produtos_lab (nome, preco)`, retorne `nome` e `preco` dos **2 produtos mais caros**, do mais caro para o mais barato.',
      '-- Escreva sua consulta
SELECT
',
      'SELECT nome, preco FROM produtos_lab ORDER BY preco DESC LIMIT 2;
',
      'sql', 'beginner', 5, 60,
      '[{"level":1,"title":"Conceito","content":"ORDER BY ... DESC ordena do maior para o menor; LIMIT corta o resultado."},{"level":2,"title":"Pista prática","content":"ORDER BY preco DESC LIMIT 2"},{"level":3,"title":"Solução guiada","content":"SELECT nome, preco FROM produtos_lab ORDER BY preco DESC LIMIT 2;"}]'::jsonb,
      '[{"id":"c1","label":"Top 2","expression":"CREATE TABLE produtos_lab (nome TEXT, preco REAL); INSERT INTO produtos_lab VALUES (''Caneta'', 3.5), (''Mochila'', 120), (''Caderno'', 25), (''Fone'', 89.9);","expected":[["Mochila","120"],["Fone","89.9"]]}]'::jsonb,
      ARRAY['consultas-sql']::TEXT[]
    ),
    (
      'sql-na-pratica', 'sql-join-pedidos', 'Juntar tabelas com JOIN', 'Mostre o nome do cliente ao lado de cada pedido.',
      '### Desafio
Existem as tabelas `clientes_lab (id, nome)` e `pedidos_lab (id, cliente_id, valor)`. Retorne `nome` do cliente e `valor` de cada pedido, do maior valor para o menor.',
      '-- Escreva sua consulta
SELECT
',
      'SELECT c.nome, p.valor FROM pedidos_lab p JOIN clientes_lab c ON c.id = p.cliente_id ORDER BY p.valor DESC;
',
      'sql', 'intermediate', 6, 70,
      '[{"level":1,"title":"Conceito","content":"JOIN combina linhas de duas tabelas que batem na condição ON."},{"level":2,"title":"Pista prática","content":"FROM pedidos_lab p JOIN clientes_lab c ON c.id = p.cliente_id"},{"level":3,"title":"Solução guiada","content":"SELECT c.nome, p.valor FROM pedidos_lab p JOIN clientes_lab c ON c.id = p.cliente_id ORDER BY p.valor DESC;"}]'::jsonb,
      '[{"id":"c1","label":"Pedidos com nome","expression":"CREATE TABLE clientes_lab (id INTEGER, nome TEXT); CREATE TABLE pedidos_lab (id INTEGER, cliente_id INTEGER, valor REAL); INSERT INTO clientes_lab VALUES (1,''Ana''), (2,''Bia''); INSERT INTO pedidos_lab VALUES (10,1,30), (11,2,75), (12,1,12);","expected":[["Bia","75"],["Ana","30"],["Ana","12"]]}]'::jsonb,
      ARRAY['consultas-sql']::TEXT[]
    ),
    (
      'sql-na-pratica', 'sql-left-join-sem-pedidos', 'Quem nunca comprou (LEFT JOIN)', 'Encontre linhas sem par na outra tabela.',
      '### Desafio
Com `clientes_lab (id, nome)` e `pedidos_lab (id, cliente_id, valor)`, retorne o `nome` dos clientes **sem nenhum pedido**, em ordem alfabética.',
      '-- Escreva sua consulta
SELECT
',
      'SELECT c.nome FROM clientes_lab c LEFT JOIN pedidos_lab p ON p.cliente_id = c.id WHERE p.id IS NULL ORDER BY c.nome;
',
      'sql', 'intermediate', 7, 80,
      '[{"level":1,"title":"Conceito","content":"LEFT JOIN mantém todas as linhas da esquerda; quando não há par, as colunas da direita vêm NULL."},{"level":2,"title":"Pista prática","content":"LEFT JOIN pedidos_lab p ON p.cliente_id = c.id WHERE p.id IS NULL"},{"level":3,"title":"Solução guiada","content":"SELECT c.nome FROM clientes_lab c LEFT JOIN pedidos_lab p ON p.cliente_id = c.id WHERE p.id IS NULL ORDER BY c.nome;"}]'::jsonb,
      '[{"id":"c1","label":"Dois sem pedidos","expression":"CREATE TABLE clientes_lab (id INTEGER, nome TEXT); CREATE TABLE pedidos_lab (id INTEGER, cliente_id INTEGER, valor REAL); INSERT INTO clientes_lab VALUES (1,''Ana''), (2,''Bia''), (3,''Caio''), (4,''Duda''); INSERT INTO pedidos_lab VALUES (10,1,30), (11,3,75);","expected":[["Bia"],["Duda"]]}]'::jsonb,
      ARRAY['consultas-sql']::TEXT[]
    ),
    (
      'sql-na-pratica', 'sql-case-situacao', 'Classificar com CASE', 'Transforme notas em situação: aprovado, recuperação ou reprovado.',
      '### Desafio
Com `alunos_lab (nome, nota)`, retorne `nome` e uma coluna `situacao`:
- `aprovado` quando `nota >= 7`;
- `recuperacao` quando `nota >= 5`;
- `reprovado` nos demais casos.

Ordene por `nome`.',
      '-- Escreva sua consulta
SELECT
',
      'SELECT nome, CASE WHEN nota >= 7 THEN ''aprovado'' WHEN nota >= 5 THEN ''recuperacao'' ELSE ''reprovado'' END AS situacao FROM alunos_lab ORDER BY nome;
',
      'sql', 'intermediate', 8, 80,
      '[{"level":1,"title":"Conceito","content":"CASE WHEN ... THEN ... ELSE ... END funciona como um if dentro da consulta."},{"level":2,"title":"Pista prática","content":"As condições são testadas em ordem: coloque a mais exigente primeiro."},{"level":3,"title":"Solução guiada","content":"SELECT nome, CASE WHEN nota >= 7 THEN ''aprovado'' WHEN nota >= 5 THEN ''recuperacao'' ELSE ''reprovado'' END AS situacao FROM alunos_lab ORDER BY nome;"}]'::jsonb,
      '[{"id":"c1","label":"Três situações","expression":"CREATE TABLE alunos_lab (nome TEXT, nota REAL); INSERT INTO alunos_lab VALUES (''Caio'', 4), (''Ana'', 9), (''Bia'', 5.5);","expected":[["Ana","aprovado"],["Bia","recuperacao"],["Caio","reprovado"]]},{"id":"c2","label":"Limites exatos","expression":"CREATE TABLE alunos_lab (nome TEXT, nota REAL); INSERT INTO alunos_lab VALUES (''Lia'', 7), (''Rui'', 5);","expected":[["Lia","aprovado"],["Rui","recuperacao"]]}]'::jsonb,
      ARRAY['consultas-sql', 'condicionais']::TEXT[]
    ),
    (
      'sql-na-pratica', 'sql-subconsulta-media', 'Acima da média (subconsulta)', 'Use o resultado de uma consulta dentro de outra.',
      '### Desafio
Com `produtos_lab (nome, preco)`, retorne o `nome` dos produtos cujo preço é **maior que a média** de todos os preços, em ordem alfabética.',
      '-- Escreva sua consulta
SELECT
',
      'SELECT nome FROM produtos_lab WHERE preco > (SELECT AVG(preco) FROM produtos_lab) ORDER BY nome;
',
      'sql', 'advanced', 9, 100,
      '[{"level":1,"title":"Conceito","content":"Uma subconsulta entre parênteses pode virar um valor dentro do WHERE."},{"level":2,"title":"Pista prática","content":"WHERE preco > (SELECT AVG(preco) FROM produtos_lab)"},{"level":3,"title":"Solução guiada","content":"SELECT nome FROM produtos_lab WHERE preco > (SELECT AVG(preco) FROM produtos_lab) ORDER BY nome;"}]'::jsonb,
      '[{"id":"c1","label":"Média 40","expression":"CREATE TABLE produtos_lab (nome TEXT, preco REAL); INSERT INTO produtos_lab VALUES (''Caneta'', 10), (''Mochila'', 90), (''Caderno'', 20), (''Fone'', 40);","expected":[["Mochila"]]},{"id":"c2","label":"Dois acima","expression":"CREATE TABLE produtos_lab (nome TEXT, preco REAL); INSERT INTO produtos_lab VALUES (''A'', 1), (''B'', 5), (''C'', 6);","expected":[["B"],["C"]]}]'::jsonb,
      ARRAY['consultas-sql', 'matematica']::TEXT[]
    ),
    (
      'typescript-essencial', 'ts-uniao-e-narrowing', 'Uniões e narrowing', 'Trate um valor que pode ser texto ou número.',
      '### Desafio
Implemente `descrever(valor: string | number): string`:
- para texto, retorne `texto: <valor>`;
- para número, retorne `número: <valor com 2 casas>` (use `toFixed(2)`).

Use `typeof` para estreitar o tipo (narrowing).',
      'function descrever(valor: string | number): string {
  // Use typeof para separar os casos
  return "";
}
',
      'function descrever(valor: string | number): string {
  if (typeof valor === "string") {
    return `texto: ${valor}`;
  }
  return `número: ${valor.toFixed(2)}`;
}
',
      'typescript', 'intermediate', 4, 90,
      '[{"level":1,"title":"Conceito","content":"Depois de um if (typeof valor === \"string\"), o TypeScript sabe que valor é string dentro do bloco."},{"level":2,"title":"Pista prática","content":"Fora do if, só sobra number: toFixed(2) passa a ser permitido."},{"level":3,"title":"Solução guiada","content":"if (typeof valor === \"string\") return `texto: ${valor}`; return `número: ${valor.toFixed(2)}`;"}]'::jsonb,
      '[{"id":"c1","label":"Texto","expression":"descrever(\"oi\")","expected":"texto: oi"},{"id":"c2","label":"Número","expression":"descrever(3.14159)","expected":"número: 3.14"}]'::jsonb,
      ARRAY['tipagem', 'condicionais']::TEXT[]
    ),
    (
      'typescript-essencial', 'ts-genericos-ultimo', 'Funções genéricas', 'Escreva uma função que funciona para qualquer tipo de lista.',
      '### Desafio
Implemente `ultimo<T>(lista: T[], padrao: T): T` que retorna o último item da lista, ou `padrao` quando a lista estiver vazia.

O genérico `T` garante que o retorno tem o mesmo tipo dos itens.',
      'function ultimo<T>(lista: T[], padrao: T): T {
  // Retorne o último item ou o padrão
  return padrao;
}
',
      'function ultimo<T>(lista: T[], padrao: T): T {
  return lista.length > 0 ? lista[lista.length - 1] : padrao;
}
',
      'typescript', 'intermediate', 5, 100,
      '[{"level":1,"title":"Conceito","content":"<T> é um parâmetro de tipo: quem chama decide se é number, string ou outro."},{"level":2,"title":"Pista prática","content":"lista.length > 0 ? lista[lista.length - 1] : padrao"},{"level":3,"title":"Solução guiada","content":"return lista.length > 0 ? lista[lista.length - 1] : padrao;"}]'::jsonb,
      '[{"id":"c1","label":"Números","expression":"ultimo([1, 2, 3], 0)","expected":3},{"id":"c2","label":"Lista vazia usa o padrão","expression":"ultimo([], \"vazio\")","expected":"vazio"}]'::jsonb,
      ARRAY['tipagem', 'listas']::TEXT[]
    ),
    (
      'typescript-essencial', 'ts-interface-carrinho', 'Interface de carrinho', 'Descreva itens com uma interface e some o total.',
      '### Desafio
Declare a interface `Item` com `nome: string`, `preco: number` e `quantidade: number`. Depois implemente `totalCarrinho(itens: Item[]): number` que retorna a soma de `preco * quantidade`, arredondada para 2 casas.

Dica: `Math.round(total * 100) / 100`.',
      'interface Item {
  // nome, preco e quantidade
}

function totalCarrinho(itens: Item[]): number {
  return 0;
}
',
      'interface Item {
  nome: string;
  preco: number;
  quantidade: number;
}

function totalCarrinho(itens: Item[]): number {
  const total = itens.reduce((soma, item) => soma + item.preco * item.quantidade, 0);
  return Math.round(total * 100) / 100;
}
',
      'typescript', 'intermediate', 6, 100,
      '[{"level":1,"title":"Conceito","content":"Uma interface descreve o formato de um objeto sem gerar código."},{"level":2,"title":"Pista prática","content":"itens.reduce((soma, item) => soma + item.preco * item.quantidade, 0)"},{"level":3,"title":"Solução guiada","content":"Some com reduce e arredonde com Math.round(total * 100) / 100."}]'::jsonb,
      '[{"id":"c1","label":"Dois itens","expression":"totalCarrinho([{ nome: \"Café\", preco: 12.5, quantidade: 2 }, { nome: \"Pão\", preco: 0.75, quantidade: 6 }])","expected":29.5},{"id":"c2","label":"Arredonda centavos","expression":"totalCarrinho([{ nome: \"Bala\", preco: 0.1, quantidade: 3 }])","expected":0.3},{"id":"c3","label":"Carrinho vazio","expression":"totalCarrinho([])","expected":0}]'::jsonb,
      ARRAY['tipagem', 'objetos', 'matematica']::TEXT[]
    )
) AS v(track_slug, slug, title, summary, content_md, starter_code, solution_code,
       language, difficulty, order_index, xp_reward, hints, test_cases, concepts)
JOIN public.tracks t ON t.slug = v.track_slug
ON CONFLICT (slug) DO NOTHING;
