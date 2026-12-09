<div align="center">

<img src="public/icons/octopy-default.png" alt="Octopy, mascote do Codit" width="120" />

# Codit

**Aprenda código criando projetos reais.**

Estúdio de código multi-arquivo, trilhas práticas, comunidade por `@usuário` e mensagens com voz em grupo, tudo em uma plataforma mobile-first.

[Acessar o app](https://codit-omega.vercel.app) · [Reportar vulnerabilidade](https://github.com/siriuszzz17/Codit/security/advisories/new) · [Política de segurança](SECURITY.md)

`Web` · `PWA` · `Windows` · `Android`

</div>

---

## Sobre o projeto

O **Codit** é uma plataforma educacional e rede de estudos para quem quer aprender programação na prática. Em vez de apenas assistir aulas, você escreve, executa e compartilha código real, com o apoio de um tutor de IA e de uma comunidade de estudantes.

O projeto nasceu como TCC e evoluiu para um produto completo, disponível na web (PWA), no desktop (Windows, via Tauri) e no Android (via Capacitor).

## Principais recursos

### Estúdio & Sandbox
- Editor **multi-arquivo** (ex.: `index.html`, `styles.css`, `script.js`, `main.py`)
- Execução **isolada** direto no navegador, sem instalar nada
- Suporte a **15 linguagens**, incluindo Web (HTML/CSS/JS), TypeScript, SQL e Python (Pyodide/WASM)
- **Histórico de versões** e formatação de código
- Saída (`stdout`) em tempo real

### Trilhas práticas
- Lições guiadas em **JavaScript** e **Python**
- **Validação automática** com casos de teste
- Sistema de **XP**, **revisão espaçada** e **desafio diário**
- Dicas do **Octopy**, tutor de IA com abordagem socrática (ele orienta o raciocínio em vez de entregar a resposta)

### Comunidade
- Perfis e busca de colegas por **`@usuário`**
- **Feed de projetos públicos** com curtidas e comentários
- **Clonagem** de projetos para estudar e evoluir soluções de outras pessoas
- Portfólio público compartilhável

### Mensagens & Voz
- Conversas entre amigos e **grupos de até 10 pessoas**
- Envio de **trechos de código** e anexos
- **Salas de voz** em grupo com **compartilhamento de tela** (WebRTC)
- Notificações push e sistema de **bloqueio** e **denúncia**

### Multiplataforma
- **Web / PWA** instalável
- **Desktop Windows** (Tauri v2) com atualizações assinadas
- **Android** (Capacitor) com APK distribuído via GitHub Releases

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Front-end | Next.js, React, TypeScript, PostCSS |
| Back-end / Dados | Supabase (Postgres, Auth, Realtime, Edge Functions, RLS) |
| Execução de código | `iframe` sandbox (HTML/CSS/JS), Pyodide (Python WASM) em Web Worker |
| Chamadas de voz | WebRTC com credenciais TURN temporárias (Cloudflare) |
| Notificações | Firebase (push) |
| Desktop | Tauri v2 |
| Mobile | Capacitor (Android) |
| Testes | Vitest, Playwright, testes de RLS |
| Deploy | Vercel |

## Segurança e privacidade

A segurança é tratada como requisito central do projeto. Detalhes completos em [SECURITY.md](SECURITY.md).

- **Zero segredos no cliente ou no Git:** chaves privadas ficam apenas no servidor e nos Supabase Secrets
- **Execução de código isolada:** HTML/CSS/JS em `iframe` com `sandbox="allow-scripts"` (sem `allow-same-origin`) e Python em Web Worker, ambos com limite de tempo e encerramento forçado
- **Isolamento por usuário:** Row-Level Security em todas as tabelas e canais Realtime privados
- **Moderação e LGPD:** bloqueio bilateral, denúncias, aceite versionado de privacidade, exportação dos dados da conta e exclusão completa da conta
- **Rate limit persistente** no Tutor IA
- **Credenciais TURN efêmeras** para chamadas
- **Android:** sessão armazenada com criptografia via `AndroidKeyStore` (AES-GCM)
- **Desktop:** atualizações validadas por assinatura Minisign

Encontrou uma vulnerabilidade? **Não abra uma issue pública.** Use o [GitHub Security Advisories](https://github.com/siriuszzz17/Codit/security/advisories/new).

## Estrutura do repositório

```
Codit/
├── src/          # Aplicação Next.js (páginas, componentes, lógica)
├── public/       # Assets estáticos e ícones (incluindo o Octopy)
├── supabase/     # Migrações, políticas RLS e Edge Functions
├── src-tauri/    # App desktop (Tauri v2)
├── android/      # App Android (Capacitor)
├── sidecar/      # Serviços auxiliares
├── installer/    # Instalador do desktop
├── scripts/      # Scripts de automação
├── tests/        # Testes (Vitest, Playwright, RLS)
├── docs/         # Documentação adicional
└── .github/      # Workflows e configurações do GitHub
```

## Como rodar localmente

### Pré-requisitos
- Node.js (versão LTS recomendada) e npm
- Um projeto no [Supabase](https://supabase.com)
- Para o desktop: [Rust](https://www.rust-lang.org/) e os pré-requisitos do [Tauri v2](https://v2.tauri.app/)
- Para o Android: Android Studio

### Instalação

```bash
# 1. Clone o repositório
git clone https://github.com/siriuszzz17/Codit.git
cd Codit

# 2. Instale as dependências
npm install

# 3. Configure as variáveis de ambiente
cp .env.example .env.local
# preencha os valores no arquivo .env.local

# 4. Inicie o servidor de desenvolvimento
npm run dev
```

O app ficará disponível em `http://localhost:3000`.

### Variáveis de ambiente

Use o arquivo [`.env.example`](.env.example) como referência. Variáveis privadas (service role, chaves de IA, Firebase, TURN) **nunca** devem usar o prefixo `NEXT_PUBLIC_` e devem ficar apenas no servidor ou nos Supabase Secrets.

## Testes

```bash
npm run test          # testes unitários (Vitest)
npm run test:e2e      # testes end-to-end (Playwright)
npm run lint          # análise estática (ESLint)
```

> Os nomes exatos dos scripts estão no `package.json`.

## Distribuição

| Plataforma | Como obter |
| --- | --- |
| Web / PWA | [codit-omega.vercel.app](https://codit-omega.vercel.app) (instalável pelo navegador) |
| Windows | Instalador e atualizações via GitHub Releases |
| Android | APK via GitHub Releases |

## Roadmap

- [x] Estúdio multi-arquivo com Sandbox isolado
- [x] Trilhas práticas, revisão espaçada, desafio diário e tutor Octopy
- [x] Comunidade, mensagens e chamadas WebRTC
- [ ] Mais linguagens e trilhas
- [ ] Publicação nas lojas de aplicativos
- [ ] Novos recursos de colaboração em tempo real

> Ajuste esta seção conforme os próximos planos do projeto.

## Contribuindo

Contribuições são bem-vindas.

1. Faça um fork do projeto
2. Crie uma branch: `git checkout -b feature/minha-feature`
3. Faça commit das mudanças: `git commit -m "feat: minha feature"`
4. Envie para o seu fork: `git push origin feature/minha-feature`
5. Abra um Pull Request

Para problemas de segurança, siga a [política de segurança](SECURITY.md).

## Licença

Todos os direitos reservados. Veja [LICENSE](LICENSE) para os termos de uso e de contribuição.

## Autor

Feito por **[@siriuszzz17](https://github.com/siriuszzz17)**.

Se o projeto te ajudou ou te inspirou, deixe uma estrela no repositório.

---

<div align="center">
<sub>Codit · Estúdio de código, rede de estudos e mensagens em grupo.</sub>
</div>
