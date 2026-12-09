import { SignInGate } from "@/components/ui/sign-in-gate";

interface PreviewRow {
  title: string;
  detail: string;
  meta: string;
}

function PreviewRows({ rows }: { rows: readonly PreviewRow[] }) {
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li
          key={row.title}
          className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-[var(--text-primary)]">
              {row.title}
            </span>
            <span className="block truncate text-xs text-[var(--text-secondary)]">
              {row.detail}
            </span>
          </span>
          <span className="shrink-0 text-xs font-medium text-[var(--accent-primary)]">
            {row.meta}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Exemplos ilustrativos (não são dados de ninguém): mostram ao visitante o que
// cada aba guarda depois do login, em vez de uma tela vazia (UX-10).
const PRACTICE_PREVIEW: readonly PreviewRow[] = [
  { title: "Desafio diário: inverter uma palavra", detail: "JavaScript · 5 minutos", meta: "+30 XP" },
  { title: "Revisão: laços com for", detail: "Você estudou há 6 dias", meta: "Hoje" },
  { title: "Revisão: listas em Python", detail: "Você estudou há 3 dias", meta: "Amanhã" },
];

const COMPETE_PREVIEW: readonly PreviewRow[] = [
  { title: "Duelo: soma dos pares", detail: "Quem passar nos testes primeiro vence", meta: "Aberto" },
  { title: "Ranking da semana entre amigos", detail: "1º lugar com 420 XP", meta: "Seu: 3º" },
];

const PROGRESS_PREVIEW: readonly PreviewRow[] = [
  { title: "Fundamentos de JavaScript", detail: "7 de 12 lições concluídas", meta: "58%" },
  { title: "Sequência de estudo", detail: "Dias seguidos com pelo menos uma lição", meta: "4 dias" },
  { title: "Conceitos dominados", detail: "Variáveis, condicionais, laços", meta: "3" },
];

export function PracticeSignInGate() {
  return (
    <SignInGate
      title="Entre para praticar com revisão e desafio diário"
      description="A revisão traz de volta as lições que você está começando a esquecer, e o desafio diário vale XP extra."
      preview={<PreviewRows rows={PRACTICE_PREVIEW} />}
      secondary={{ label: "Fazer uma lição sem conta", href: "/trilhas" }}
    />
  );
}

export function CompeteSignInGate() {
  return (
    <SignInGate
      title="Entre para duelar e entrar no ranking"
      description="Desafie colegas a resolver a mesma lição e compare o XP da semana com seus amigos."
      preview={<PreviewRows rows={COMPETE_PREVIEW} />}
    />
  );
}

export function ProgressSignInGate() {
  return (
    <SignInGate
      title="Entre para acompanhar seu progresso"
      description="Com uma conta, cada lição concluída fica salva, com XP, sequência de estudo e os conceitos que você já domina."
      preview={<PreviewRows rows={PROGRESS_PREVIEW} />}
    />
  );
}
