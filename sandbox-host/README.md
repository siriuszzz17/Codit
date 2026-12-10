# Host do sandbox (SEC-02)

Página mínima que roda o código dos alunos **fora da origem do app**. Com ela
publicada, o Codit deixa de precisar de `script-src 'unsafe-inline'`.

Publicado em `https://codit-sandbox.vercel.app` (projeto Vercel `codit-sandbox`).
Para republicar: `npx vercel deploy --prod` dentro desta pasta.

## Publicar do zero

1. Crie um projeto separado na Vercel com a raiz em `sandbox-host/` (sem build).
   Use um domínio próprio, por exemplo `sandbox.codit.app`. **Não** use um
   subdomínio que compartilhe cookies com o app.
2. Confira em `vercel.json` a lista de `frame-ancestors` (origens do app web,
   Tauri e Android).
3. No app, defina `NEXT_PUBLIC_SANDBOX_ORIGIN=https://sandbox.codit.app` e
   `CODIT_STRICT_CSP=1`, rode `npm run csp:sync` e faça o build.

Sem a variável, o app continua usando `<iframe srcdoc>` (modo atual).
