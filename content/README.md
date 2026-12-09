# Conteúdo das trilhas

Para criar lições novas, leia primeiro o [guia de autoria](GUIA-DE-AUTORIA.md).

As lições ficam aqui, em arquivos versionados, e não em migrações SQL. As migrações
cuidam só do schema do banco.

## Formato

Uma trilha por arquivo: `content/tracks/<slug-da-trilha>.json`. O formato completo
está em `content/schema.mjs`. Exemplo mínimo:

```json
{
  "slug": "fundamentos-javascript",
  "title": "Fundamentos de JavaScript",
  "language": "javascript",
  "lessons": [
    {
      "slug": "variaveis-e-saudacao",
      "title": "Variáveis e saudação",
      "language": "javascript",
      "starter_code": "function saudar(nome) {\n}\n",
      "test_cases": [
        { "id": "t1", "label": "Saúda pelo nome", "expression": "saudar('Ana')", "expected": "Olá, Ana!" }
      ]
    }
  ]
}
```

- A ordem das lições no arquivo define `order_index`.
- Toda lição precisa de pelo menos um teste.
- Um slug de lição só pode aparecer em uma trilha.

## Lições interativas

O `content_md` pode ter um bloco ` ```codit-interaction ` com JSON. O enunciado não
mostra esse bloco, e o Octopy não o recebe. O schema está em
`src/modules/learning/lesson-interaction.ts` e é espelhado em `content/schema.mjs`.

```json
{
  "version": 1,
  "mode": "blocks",
  "scene": { "kind": "lamp", "caption": "...", "success": "...", "fail": "..." },
  "blocks": { "template": "return {{0}} and {{1}}", "chips": ["tem_energia", "interruptor", "or"] },
  "playground": {
    "prompt": "...",
    "expression": "lampada_acende({{energia}}, {{interruptor}})",
    "output": "boolean",
    "controls": [{ "type": "toggle", "id": "energia", "label": "Energia", "default": true }]
  }
}
```

- `mode`:
  - `code`: editor normal.
  - `blocks`: o aluno arrasta chips para as lacunas `{{n}}` do `template`.
  - `order`: o aluno ordena `order.lines`. A ordem do arquivo é a correta; o app embaralha com o slug como semente.
- `scene.kind`: uma das 16 cenas animadas em `src/components/learning/scenes/`:
  - lamp, plant, traffic, rocket, vault, coffee, cake, robot
  - thermostat, register, conveyor, bridge, aquarium, music, heart, weather
- A cena reage aos testes: acende, falha ou mostra o progresso.
- `playground` (opcional): é o laboratório. Roda a função do aluno com os valores dos controles e mostra a resposta na cena.
  - `output`: `boolean`, `number` (com `max`) ou `text` (com `onValues` opcional).
- A correção continua pelos `test_cases`. XP, revisão e certificados não mudam.
- O `content:check` confere duas coisas:
  - `blocks`: a `solution_code` precisa sair do template preenchido com os chips.
  - `order`: as linhas precisam formar a `solution_code`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run content:check` | Valida os arquivos (roda no CI). |
| `npm run content:verify` | Roda a `solution_code` de cada lição contra os testes (JS/TS no Node, Python no `python` local, SQL no sql.js, HTML no Chromium do Playwright). Também roda o laboratório com os valores padrão e confere que o código inicial do modo `code` não passa. Aceita slugs de trilha como argumento. |
| `npm run content:seed` | Valida e faz upsert por slug no banco. Pode rodar quantas vezes quiser. |
| `npm run content:export` | Grava as trilhas que já estão no banco em `content/tracks` (não sobrescreve sem `-- --force`). |

`content:seed` e `content:export` precisam de `SUPABASE_URL` e
`SUPABASE_SERVICE_ROLE_KEY` no ambiente do terminal. Nunca coloque a chave de serviço
em variáveis `NEXT_PUBLIC_*`.

## Lições que ainda estão nas migrações

As trilhas criadas antes deste formato continuam nas migrações de seed, que não podem
ser editadas. Para trazê-las para cá, rode `npm run content:export` contra o banco de
produção, revise os arquivos e faça commit. Daí em diante, edite só os arquivos.
