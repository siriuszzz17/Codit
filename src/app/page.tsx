import Link from "next/link";
import { HeroWorkbench } from "@/components/home/hero-workbench";
import { FirstStepsCard } from "@/components/onboarding/first-steps-card";

const LEARNING_PILLARS: ReadonlyArray<{
  title: string;
  description: string;
}> = [
  {
    title: "Programação do básico ao avançado",
    description:
      "Fundamentos de lógica, estruturas de dados, desenvolvimento web e Python com exercícios práticos.",
  },
  {
    title: "Inteligência Artificial aplicada",
    description:
      "Uso consciente de modelos de linguagem, engenharia de prompts e integração com projetos reais.",
  },
  {
    title: "Git, GitHub e boas práticas",
    description:
      "Versionamento limpo, pull requests e organização de código alinhada a times de engenharia.",
  },
  {
    title: "Carreira tech e portfólio",
    description:
      "Mini-projetos compartilháveis, checklist de currículo e preparação estruturada para entrevistas.",
  },
];

const ROADMAP_STEPS: ReadonlyArray<{
  code: string;
  status: string;
  tone: "success" | "accent" | "muted";
  title: string;
}> = [
  {
    code: "01",
    status: "Integrado",
    tone: "success",
    title: "Estúdio de projetos, perfil personalizável, rede social e chat por voz",
  },
  {
    code: "02",
    status: "Próxima entrega",
    tone: "accent",
    title: "Catálogo de trilhas em português e execução Python via Pyodide Web Worker",
  },
  {
    code: "03",
    status: "Planejado",
    tone: "muted",
    title: "Tutor socrático Octopy via proxy seguro e expansão multi-linguagem",
  },
];

function roadmapDotClass(tone: "success" | "accent" | "muted"): string {
  if (tone === "success") return "bg-[var(--status-success)]";
  if (tone === "accent") return "bg-[var(--accent-primary)]";
  return "bg-[var(--text-muted)]";
}

export default function HomePage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 py-6 sm:px-6 sm:py-10">
      <main className="space-y-12">
        {/* Hero assimétrico (2 colunas no desktop) */}
        <section
          aria-labelledby="hero-title"
          className="grid items-center gap-8 lg:grid-cols-[1.04fr_0.96fr] lg:gap-10"
        >
          <div className="min-w-0 space-y-4">
            <h1
              id="hero-title"
              className="font-display max-w-[17ch] text-3xl font-semibold tracking-[-0.025em] leading-[1.1] text-[var(--text-primary)] md:text-5xl"
            >
              Aprenda código criando projetos reais.
            </h1>

            <p className="max-w-[52ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Estúdio multi-arquivo com Sandbox isolado, trilhas práticas em JS e
              Python, comunidade por{" "}
              <code className="font-mono text-[var(--text-primary)]">
                @usuário
              </code>{" "}
              e salas de voz em grupo.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/projetos"
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                Abrir estúdio
              </Link>
              <Link
                href="/trilhas"
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
              >
                Explorar trilhas
              </Link>
            </div>
          </div>

          <HeroWorkbench />
        </section>

        <FirstStepsCard />

        {/* Bento assimétrico com miniaturas funcionais de cada módulo */}
        <section aria-labelledby="areas-title" className="space-y-4">
          <div className="space-y-1">
            <h2
              id="areas-title"
              className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl"
            >
              Tudo no lugar certo
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Fluxos dedicados para escrever código, concluir trilhas, publicar
              com{" "}
              <code className="font-mono text-[var(--text-primary)]">
                @usuário
              </code>{" "}
              e estudar por voz.
            </p>
          </div>

          <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {/* Linha 1: 7 / 5 */}
            <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              <Link
                href="/projetos"
                className="group flex min-w-0 flex-col justify-between gap-4 p-4 transition-colors hover:bg-[var(--bg-elevated)]/60 sm:p-6 lg:col-span-7"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                      Estúdio & Sandbox
                    </h3>
                    <span className="font-mono text-[11px] tracking-tight text-[var(--text-secondary)]">
                      15 linguagens · Pyodide WASM
                    </span>
                  </div>
                  <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                    Editor multi-arquivo com histórico de versões, formatação e
                    execução isolada direto no navegador.
                  </p>
                </div>

                {/* Miniatura funcional do Estúdio */}
                <div className="overflow-hidden rounded-md bg-[var(--bg-code)] text-[var(--text-primary)]">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 font-mono text-[11px]">
                    <div className="flex items-center gap-3 overflow-x-auto">
                      <span className="text-[var(--text-primary)]">index.html</span>
                      <span className="text-[var(--text-secondary)]">styles.css</span>
                      <span className="text-[var(--text-secondary)]">script.js</span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--status-success)]">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]"
                      />
                      pronto
                    </span>
                  </div>
                  <pre className="overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed">
                    <code>{`<button id="run">Calcular</button>
<script>
  run.onclick = () => console.log("ok");
</script>`}</code>
                  </pre>
                </div>
              </Link>

              <Link
                href="/trilhas"
                className="group flex min-w-0 flex-col justify-between gap-4 p-4 transition-colors hover:bg-[var(--bg-elevated)]/60 sm:p-6 lg:col-span-5"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                      Trilhas práticas
                    </h3>
                    <span className="font-mono text-[11px] tracking-tight text-[var(--text-secondary)]">
                      JS · Python
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    Lições guiadas com validação automática de casos de teste, XP
                    e dicas do Octopy.
                  </p>
                </div>

                {/* Miniatura funcional das Trilhas */}
                <div className="space-y-2.5 rounded-md bg-[var(--bg-elevated)] p-3">
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="truncate text-[var(--text-primary)]">
                      funcoes-puras.js
                    </span>
                    <span className="shrink-0 text-[var(--status-success)]">
                      3/3 testes · +50 XP
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--bg-canvas)]">
                    <div className="h-full w-3/4 bg-[var(--accent-primary)]" />
                  </div>
                  <p className="border-l-2 border-l-[var(--octopy-accent)] pl-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    <span className="font-mono text-[var(--octopy-accent)]">
                      Octopy:
                    </span>{" "}
                    valide entradas vazias antes de otimizar o laço.
                  </p>
                </div>
              </Link>
            </div>

            {/* Linha 2: 5 / 7 */}
            <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              <Link
                href="/comunidade"
                className="group flex min-w-0 flex-col justify-between gap-4 p-4 transition-colors hover:bg-[var(--bg-elevated)]/60 sm:p-6 lg:col-span-5"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                      Comunidade Codit
                    </h3>
                    <span className="font-mono text-[11px] tracking-tight text-[var(--text-secondary)]">
                      feed · clones
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    Descubra projetos públicos, busque colegas por{" "}
                    <code className="font-mono text-[var(--text-primary)]">
                      @usuário
                    </code>{" "}
                    e clone soluções para estudar.
                  </p>
                </div>

                {/* Miniatura funcional da Comunidade */}
                <div className="space-y-2 rounded-md bg-[var(--bg-elevated)] p-3">
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="text-[var(--text-primary)]">
                      @marina.py
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      pomodoro.js
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    Simulador de Pomodoros com histórico local
                  </p>
                  <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] text-[var(--text-secondary)]">
                    <span>18 curtidas</span>
                    <span>6 comentários</span>
                    <span className="text-[var(--text-primary)]">clonar</span>
                  </div>
                </div>
              </Link>

              <Link
                href="/mensagens"
                className="group flex min-w-0 flex-col justify-between gap-4 p-4 transition-colors hover:bg-[var(--bg-elevated)]/60 sm:p-6 lg:col-span-7"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]">
                      Mensagens & Voz
                    </h3>
                    <span className="font-mono text-[11px] tracking-tight text-[var(--text-secondary)]">
                      grupos · até 10 pessoas
                    </span>
                  </div>
                  <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                    Converse em tempo real com trechos de código, anexos e salas
                    de voz com compartilhamento de tela.
                  </p>
                </div>

                {/* Miniatura funcional de Mensagens & Sala de Voz */}
                <div className="overflow-hidden rounded-md bg-[var(--bg-elevated)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] border-l-2 border-l-[var(--status-voice)] px-3 py-2 font-mono text-xs">
                    <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full bg-[var(--status-voice)]"
                      />
                      sala-voz · #frontend
                    </span>
                    <span className="text-[var(--text-secondary)]">08:24</span>
                  </div>
                  <div className="space-y-1.5 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      <span>
                        <span className="text-[var(--text-primary)]">
                          @lucas.dev
                        </span>{" "}
                        compartilhando tela
                      </span>
                      <span>
                        <span className="text-[var(--text-primary)]">
                          @ana.sql
                        </span>{" "}
                        ouvindo
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)]">
                      <code className="font-mono text-[var(--text-primary)]">
                        @lucas.dev
                      </code>{" "}
                      Confere o retorno na linha 14 antes de dar push.
                    </p>
                  </div>
                </div>
              </Link>
            </div>
          </div>
        </section>

        {/* Pilares editoriais separados por hairlines */}
        <section
          aria-labelledby="pillars-title"
          className="space-y-4 border-t border-[var(--border-subtle)] pt-8"
        >
          <div className="space-y-1">
            <h2
              id="pillars-title"
              className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl"
            >
              O que você constrói no Codit
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Base pensada para celular e computador, pronta para instalar como
              PWA ou aplicativo nativo.
            </p>
          </div>

          <dl className="grid grid-cols-1 gap-x-10 border-t border-[var(--border-subtle)] sm:grid-cols-2">
            {LEARNING_PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="border-b border-[var(--border-subtle)] py-4"
              >
                <dt className="text-base font-medium text-[var(--text-primary)]">
                  {pillar.title}
                </dt>
                <dd className="mt-1 max-w-[58ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                  {pillar.description}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Roadmap em timeline/tabela horizontal compacta em font-mono */}
        <section aria-labelledby="roadmap-title" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="roadmap-title"
              className="font-display text-xl font-semibold tracking-[-0.025em] text-[var(--text-primary)] md:text-2xl"
            >
              Evolução da plataforma
            </h2>
            <p className="font-mono text-xs tracking-tight text-[var(--text-secondary)]">
              Web · PWA · Windows · Android
            </p>
          </div>

          <ol className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] md:grid-cols-3 md:divide-x md:divide-y-0">
            {ROADMAP_STEPS.map((item) => (
              <li key={item.code} className="flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2 font-mono text-xs tracking-tight">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${roadmapDotClass(item.tone)}`}
                  />
                  <span className="font-semibold text-[var(--text-primary)]">
                    {item.code}
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">
                    ·
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {item.status}
                  </span>
                </div>
                <p className="font-mono text-xs leading-relaxed tracking-tight text-[var(--text-primary)]">
                  {item.title}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
        <p>Codit · Estúdio de código, rede de estudos e mensagens em grupo.</p>
        <p className="font-mono tracking-tight">
          Web · PWA · Windows · Android
        </p>
      </footer>
    </div>
  );
}
