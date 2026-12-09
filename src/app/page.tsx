import Link from "next/link";
import {
  HeroChallenge,
  HomeLearningProgressSlot,
} from "@/components/home/hero-workbench";

// Primeira lição da trilha de JavaScript: abre sem conta (UX-04).
const FIRST_LESSON_HREF = "/trilhas/licao?slug=variaveis-e-saudacao";

const HOW_IT_WORKS: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: "Escolha uma trilha",
    description:
      "JavaScript, Python, HTML e CSS ou lógica. Cada lição é curta e cabe num intervalo.",
  },
  {
    title: "Escreva o código e teste na hora",
    description:
      "O código roda no navegador, sem instalar nada. Os testes mostram o que era esperado e o que saiu.",
  },
  {
    title: "Travou? Peça uma pista",
    description:
      "O Octopy, o tutor do Codit, responde com perguntas que te levam à resposta, em vez de entregar a solução.",
  },
];

const BEYOND_LESSONS: ReadonlyArray<{
  title: string;
  description: string;
  href: string;
  linkLabel: string;
}> = [
  {
    title: "Projetos",
    description:
      "Monte páginas e programas com vários arquivos e veja o resultado ao lado do código.",
    href: "/projetos",
    linkLabel: "Ver projetos",
  },
  {
    title: "Comunidade",
    description:
      "Publique o que você criou, veja o que outras pessoas estão fazendo e estude junto.",
    href: "/comunidade",
    linkLabel: "Ver a Comunidade",
  },
  {
    title: "Certificados",
    description:
      "Ao concluir uma trilha, você recebe um certificado com código de verificação.",
    href: "/certificado",
    linkLabel: "Verificar um certificado",
  },
];

export default function HomePage() {
  return (
    <div className="flex w-full flex-col gap-14 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <main className="space-y-16">
        <section
          aria-labelledby="hero-title"
          className="grid items-center gap-8 lg:grid-cols-[1.04fr_0.96fr] lg:gap-12"
        >
          <div className="min-w-0 space-y-5">
            <h1
              id="hero-title"
              className="font-display max-w-[18ch] text-3xl font-semibold leading-[1.1] tracking-[-0.025em] text-[var(--text-primary)] md:text-5xl"
            >
              Aprenda a programar resolvendo desafios, com um tutor que te faz pensar.
            </h1>

            <p className="max-w-[52ch] text-base leading-relaxed text-[var(--text-secondary)]">
              Para quem está começando: lições curtas no navegador, correção na
              hora e um tutor que faz perguntas em vez de dar a resposta pronta.
              Grátis e sem instalar nada.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={FIRST_LESSON_HREF}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] transition-colors hover:bg-[var(--accent-primary-hover)]"
              >
                Começar a primeira lição
              </Link>
              <Link
                href="/auth?mode=signup"
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)]"
              >
                Criar conta grátis
              </Link>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              A primeira lição não pede cadastro. A conta guarda seu progresso.
            </p>
          </div>

          <HeroChallenge />
        </section>

        <HomeLearningProgressSlot />

        <section aria-labelledby="how-title" className="space-y-6">
          <h2
            id="how-title"
            className="font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-2xl"
          >
            Como funciona
          </h2>
          <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
            {HOW_IT_WORKS.map((step, index) => (
              <li key={step.title} className="space-y-2">
                <span
                  aria-hidden="true"
                  className="font-display text-3xl font-semibold text-[var(--accent-primary)]"
                >
                  {index + 1}
                </span>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {step.title}
                </h3>
                <p className="max-w-[40ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="teachers-title"
          className="grid gap-6 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-center"
        >
          <div className="space-y-3">
            <h2
              id="teachers-title"
              className="font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-2xl"
            >
              Para professores: acompanhe a turma em tempo real
            </h2>
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Crie uma turma, passe o código de entrada para os alunos e defina
              as lições com prazo. Durante a aula, o quadro ao vivo mostra quem
              passou nos testes, quem ainda está errando e quem pediu ajuda.
            </p>
          </div>
          <Link
            href="/turmas"
            className="inline-flex min-h-11 items-center justify-center self-start rounded-md border border-[var(--border-strong)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] lg:self-center"
          >
            Conhecer as Turmas
          </Link>
        </section>

        <section aria-labelledby="beyond-title" className="space-y-6">
          <h2
            id="beyond-title"
            className="font-display text-xl font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-2xl"
          >
            Depois das lições
          </h2>
          <ul className="grid gap-6 divide-y divide-[var(--border-subtle)] md:grid-cols-3 md:gap-8 md:divide-y-0">
            {BEYOND_LESSONS.map((item) => (
              <li key={item.title} className="space-y-2 pt-6 first:pt-0 md:pt-0">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {item.title}
                </h3>
                <p className="max-w-[40ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                  {item.description}
                </p>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--accent-primary)] underline-offset-4 hover:underline"
                >
                  {item.linkLabel}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-5 text-sm text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
        <p>Codit · Aprenda a programar resolvendo desafios.</p>
        <p>No navegador, no Windows e no Android.</p>
      </footer>
    </div>
  );
}
