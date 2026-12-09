# Conteúdo das trilhas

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

## Comandos

| Comando | O que faz |
|---|---|
| `npm run content:check` | Valida os arquivos (roda no CI). |
| `npm run content:seed` | Valida e faz upsert por slug no banco. Pode rodar quantas vezes quiser. |
| `npm run content:export` | Grava as trilhas que já estão no banco em `content/tracks` (não sobrescreve sem `-- --force`). |

`content:seed` e `content:export` precisam de `SUPABASE_URL` e
`SUPABASE_SERVICE_ROLE_KEY` no ambiente do terminal. Nunca coloque a chave de serviço
em variáveis `NEXT_PUBLIC_*`.

## Lições que ainda estão nas migrações

As trilhas criadas antes deste formato continuam nas migrações de seed, que não podem
ser editadas. Para trazê-las para cá, rode `npm run content:export` contra o banco de
produção, revise os arquivos e faça commit. Daí em diante, edite só os arquivos.
