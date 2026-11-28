interface FinishStepProps {
  installDir: string;
  launchCodit: boolean;
  createShortcut: boolean;
  finishing: boolean;
  errorMessage: string | null;
  onLaunchCoditChange: (checked: boolean) => void;
  onCreateShortcutChange: (checked: boolean) => void;
  onFinish: () => void;
}

export function FinishStep({
  installDir,
  launchCodit,
  createShortcut,
  finishing,
  errorMessage,
  onLaunchCoditChange,
  onCreateShortcutChange,
  onFinish,
}: FinishStepProps) {
  return (
    <section className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-1 flex-col justify-between rounded-lg border border-[#38305A] bg-[#13101D] p-5">
        <div>
          <h2 className="font-pixel-mono text-xl font-bold tracking-[0.08em] text-[#4DEEEA]">
            TUDO PRONTO!
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#DCD6F0]">
            O ambiente do Codit foi instalado e configurado no seu computador.
          </p>
          <div className="mt-3 rounded border border-[#2C2446] bg-[#0E0B18] px-3 py-2 font-pixel-mono text-[11.5px] text-[#B8AFD6]">
            Destino: <span className="text-[#F4F3FA]">{installDir}</span>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <label className="flex cursor-pointer items-center gap-3 text-sm text-[#F4F3FA]">
            <input
              type="checkbox"
              checked={launchCodit}
              onChange={(event) => onLaunchCoditChange(event.target.checked)}
              className="sr-only"
            />
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                launchCodit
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
            <span>Iniciar o Codit agora</span>
          </label>

          <label className="flex cursor-pointer items-center gap-3 text-sm text-[#F4F3FA]">
            <input
              type="checkbox"
              checked={createShortcut}
              onChange={(event) => onCreateShortcutChange(event.target.checked)}
              className="sr-only"
            />
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                createShortcut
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
            <span>Criar atalho na Área de Trabalho</span>
          </label>

          {errorMessage ? (
            <p className="rounded border border-[#7F2A3C] bg-[#2D1420] px-2.5 py-1.5 text-xs text-[#FCA5A5]">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-end">
        <button
          type="button"
          disabled={finishing}
          onClick={onFinish}
          className="cursor-pointer rounded-md bg-[#8A38F6] px-6 py-2 text-sm font-semibold text-white shadow-[0_0_16px_rgba(138,56,246,0.35)] transition-colors hover:bg-[#9B52FF] disabled:opacity-50"
        >
          {finishing ? "Finalizando..." : "Concluir"}
        </button>
      </div>
    </section>
  );
}
