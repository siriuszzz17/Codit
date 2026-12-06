import {
  COMPONENT_METADATA,
  formatDependencyBadge,
} from "../lib/wizard-logic";
import type { DependencyId, DependencyStatus } from "../types/installer";

interface ComponentsStepProps {
  dependencies: DependencyStatus[];
  loading: boolean;
  selection: Record<DependencyId, boolean>;
  installDir: string;
  onToggleDependency: (id: DependencyId) => void;
  onBrowseDir: () => void;
  onRefresh: () => void;
  onBack: () => void;
  onInstall: () => void;
}

export function ComponentsStep({
  dependencies,
  loading,
  selection,
  installDir,
  onToggleDependency,
  onBrowseDir,
  onRefresh,
  onBack,
  onInstall,
}: ComponentsStepProps) {
  return (
    <section className="flex h-full flex-col justify-between gap-3">
      <div className="rounded-lg border border-[#38305A] bg-[#13101D] p-4">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <h2 className="font-pixel-mono text-base font-bold tracking-[0.09em] text-[#C9BCEE]">
            COMPONENTES DO AMBIENTE
          </h2>
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="cursor-pointer rounded border border-[#3E3563] bg-[#211C35] px-2.5 py-1 text-[11px] text-[#C5BCE0] transition-colors hover:bg-[#2D2647] disabled:opacity-50"
          >
            {loading ? "Detectando..." : "Reverificar"}
          </button>
        </div>

        <div className="space-y-3">
          {/* Mandatory Codit main app row */}
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[#8A38F6] bg-[#8A38F6] text-white">
              <svg
                viewBox="0 0 12 10"
                className="h-3 w-3 fill-none stroke-current stroke-[2.2]"
              >
                <path d="M1 5.5 4.2 8.5 11 1.5" />
              </svg>
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold text-[#F4F3FA]">
                Instalar CODIT (Aplicativo Principal)
              </div>
              <div className="text-[11.5px] text-[#9E98B8]">
                (Obrigatório - ~7 MB para baixar)
              </div>
            </div>
          </div>

          {/* Dynamic dependencies */}
          {loading && dependencies.length === 0 ? (
            <div className="rounded border border-[#2B2444] bg-[#1A1629] px-3 py-4 text-xs text-[#9E98B8]">
              Verificando Python, Git e Visual Studio Code no sistema...
            </div>
          ) : (
            dependencies.map((dep) => {
              const meta = COMPONENT_METADATA[dep.id];
              const badge = formatDependencyBadge(dep);
              const checked = selection[dep.id];

              return (
                <label
                  key={dep.id}
                  className="flex cursor-pointer items-start gap-3"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleDependency(dep.id)}
                    className="sr-only"
                  />
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      checked
                        ? "border-[#4DEEEA] bg-[#4DEEEA] text-[#14121D]"
                        : "border-[#4B4173] bg-[#1B172C] text-transparent"
                    }`}
                  >
                    <svg
                      viewBox="0 0 12 10"
                      className="h-3 w-3 fill-none stroke-current stroke-[2.2]"
                    >
                      <path d="M1 5.5 4.2 8.5 11 1.5" />
                    </svg>
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-[#F4F3FA]">
                        {meta.title}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-pixel-mono text-[11px] font-semibold ${
                          badge.tone === "installed"
                            ? "bg-[#4ADE80] text-[#0B2415]"
                            : "border border-[#473E6B] bg-[#292340] text-[#D7D0ED]"
                        }`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-[#9E98B8]">
                      {meta.subtitle}
                    </p>
                  </div>
                </label>
              );
            })
          )}
        </div>
      </div>

      {/* Install path selector */}
      <div className="flex items-center gap-2 text-xs">
        <span className="shrink-0 text-[#D4CEE8]">Instalar em:</span>
        <span
          title={installDir}
          className="min-w-0 flex-1 truncate font-pixel-mono text-[11.5px] text-[#EDEAF8]"
        >
          {installDir}
        </span>
        <button
          type="button"
          onClick={onBrowseDir}
          className="shrink-0 cursor-pointer rounded border border-[#4B4173] bg-[#2B2542] px-3 py-1.5 text-xs font-medium text-[#F4F3FA] transition-colors hover:bg-[#3A3259]"
        >
          Procurar...
        </button>
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="cursor-pointer rounded-md border border-[#453C6B] bg-[#2A2442] px-4 py-2 text-sm font-medium text-[#E5E0F5] transition-colors hover:bg-[#383059]"
        >
          Voltar
        </button>
        <button
          type="button"
          disabled={loading || installDir.trim().length === 0}
          onClick={onInstall}
          className="cursor-pointer rounded-md bg-[#8A38F6] px-5 py-2 text-sm font-semibold text-white shadow-[0_0_16px_rgba(138,56,246,0.35)] transition-colors hover:bg-[#9B52FF] disabled:cursor-not-allowed disabled:bg-[#352C52] disabled:text-[#867DA6]"
        >
          Instalar Agora
        </button>
      </div>
    </section>
  );
}
