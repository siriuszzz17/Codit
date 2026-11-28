import type { DependencyId, DependencyStatus } from "../types/installer";

export const COMPONENT_METADATA: Record<
  DependencyId,
  { title: string; subtitle: string }
> = {
  python: {
    title: "Ambiente Python 3",
    subtitle: "Recomendado para as aulas e desafios de backend",
  },
  git: {
    title: "Git (Controle de Versão)",
    subtitle: "Necessário para salvar e compartilhar seus códigos na rede",
  },
  vscode: {
    title: "Visual Studio Code",
    subtitle: "Editor para suas práticas integradas",
  },
};

export function buildInitialSelection(
  dependencies: DependencyStatus[],
): Record<DependencyId, boolean> {
  const selection: Record<DependencyId, boolean> = {
    python: false,
    git: false,
    vscode: false,
  };
  for (const dep of dependencies) {
    selection[dep.id] = dep.default_checked;
  }
  return selection;
}

export function getSelectedDependencyIds(
  selection: Record<DependencyId, boolean>,
): DependencyId[] {
  const order: DependencyId[] = ["python", "git", "vscode"];
  return order.filter((id) => selection[id]);
}

export function formatDependencyBadge(dep: DependencyStatus): {
  label: string;
  tone: "installed" | "missing";
} {
  if (!dep.installed) {
    return { label: "[Não Detectado]", tone: "missing" };
  }
  if (dep.version && dep.version !== "Instalado") {
    const shortVer = dep.version.split(".").slice(0, 2).join(".");
    return { label: `[Já Instalado - v${shortVer}]`, tone: "installed" };
  }
  return { label: "[Já Instalado]", tone: "installed" };
}
