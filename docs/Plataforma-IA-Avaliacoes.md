# Plataforma de IA — Avaliações de Provedores, Agentes e Dependências

Levantamento de **05/12/2026** por busca na web. **Nenhum item está aprovado.** Os textos abaixo vêm de resumos de busca (parte de fontes de terceiros) e precisam de leitura dos termos oficiais antes de o `founder` aprovar uma avaliação em `ai_provider_assessments`. "n/c" = não confirmado.

## 1. Provedores (T0.2)

| Provedor | Treinamento com dados | Retenção | Região / transferência | Restrições | Parecer sugerido | Fonte |
|---|---|---|---|---|---|---|
| Gemini API, cota não paga | Sim, com revisão humana possível | n/c | n/c | Google orienta não enviar dados pessoais; EEE/CH/UK exigem serviço pago | **Reprovar** para o grupo "grátis do provedor" | [termos](https://ai.google.dev/gemini-api/terms-archive/terms_10_07_25) (versão arquivada) |
| Gemini API, paga | Não usa para melhorar produtos | Log por período limitado (abuso/lei) | n/c | n/c | Candidato a "subsidiado" e BYOK | mesma |
| Groq | Termos citados por terceiro: não sem permissão | Não retém por padrão; até 30 dias em falha/abuso; há ZDR (fontes divergem) | n/c | Proibido contornar limites gratuitos | Candidato, após ler DPA | [your-data](https://console.groq.com/docs/your-data), [services agreement](https://console.groq.com/docs/legal/services-agreement) |
| OpenRouter | OpenRouter não loga conteúdo por padrão; modelos `:free` dependem do provedor final | n/c por provedor | Variável | Limite diário gratuito (50 ou 1000, fontes divergem) | **Só BYOK**; roteamento variável impede declarar condições | [logging](https://openrouter.ai/docs/guides/privacy/logging), [faq](https://openrouter.ai/docs/faq) |
| Cloudflare Workers AI | Não treina com conteúdo do cliente | Armazena só se recurso com estado for usado | n/c | 10.000 neurons/dia grátis; alguns modelos exigem plano pago | Melhor candidato a "grátis do provedor" | [privacy](https://developers.cloudflare.com/workers-ai/platform/privacy/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| Mistral, plano Experiment | Pode treinar (há opção de opt-out; fontes divergem) | n/c | n/c | Telefone verificado | **Reprovar** o plano gratuito | [help](https://help.mistral.ai/en/articles/450104-how-can-i-try-the-api-for-free-with-the-experiment-plan) |
| DeepSeek | Sem garantia documentada para API | Sem prazo fixo | Armazenamento na China (política de 2025) | Termos da plataforma n/c | **Só BYOK**, com aviso | [privacy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) |

## 2. Agentes (T0.2)

| Agente | Integração oficial | Autenticação permitida | Parecer |
|---|---|---|---|
| Claude (Agent SDK) | SDK Node, aprovações por callback | API key do usuário (ou Bedrock/Vertex/Foundry). **Proibido oferecer login claude.ai** sem aprovação da Anthropic | Implementar só com API key. [overview](https://code.claude.com/docs/en/agent-sdk/overview), [legal](https://code.claude.com/docs/en/legal-and-compliance) |
| Codex | `codex app-server` (JSON-RPC por stdio; WebSocket é experimental) | Login do usuário no próprio CLI ou API key | Implementar via stdio. [docs](https://developers.openai.com/codex/app-server) |
| Antigravity | SDK Python; termos permitem ACP ou CLI headless com runtime inalterado (cobertura de terceiros) | API key Gemini / Google Cloud; não usa plano do usuário | **Adiado**: exige Python e leitura dos termos oficiais. [sdk](https://antigravity.google/docs/sdk/overview/) |
| Cursor, Windsurf, Copilot | Consomem MCP | n/a | Atender via servidor MCP local do Codit |

## 3. Dependências (T0.3)

| Pacote | Versão | Licença | Tamanho descompactado |
|---|---|---|---|
| `@xterm/xterm` | 6.0.0 | MIT | 5,9 MB (inclui fontes e mapas) |
| `@xterm/addon-fit` | 0.11.0 | MIT | 21 KB |
| `portable-pty` (crate) | 0.9.0 | MIT | n/c |
| `@anthropic-ai/claude-agent-sdk` | 0.3.337 | Proprietária (`SEE LICENSE`) | 5,4 MB + binário `win32-x64` de **381 MB** |
| `@openai/codex-sdk` / `@openai/codex` | 0.174.0 | Apache-2.0 | binário nativo n/c |
| Node (runtime) | 26.7.0 local | MIT | ~98 MB (`node.exe`) |

**Decisão:** não empacotar Node nem SDKs no instalador. O sidecar usa o Node (>= 18) já instalado e os SDKs/CLIs que o usuário instalar; sem eles, o agente aparece como indisponível. Memória por agente ativo: **não medida**.

## Anthropic (somente chave própria)
Usa a camada compatível com OpenAI, que a Anthropic descreve como voltada a testes e comparação, não como solução de produção para a maioria dos casos. Migrar para a API nativa se o uso crescer. Fonte: https://platform.claude.com/docs/en/api/openai-sdk (consultado em 05/12/2026).
