import { useEffect, useRef } from "react";
import type { InstallEventPayload, LogLevel } from "../types/installer";

interface ProgressStepProps {
  percent: number;
  currentStep: string;
  logs: InstallEventPayload[];
  errorMessage: string | null;
  isInstalling: boolean;
  onRetry: () => void;
  onBack: () => void;
}

const LEVEL_STYLES: Record<LogLevel, string> = {
  INFO: "text-[#94A3B8]",
  PROCESSO: "text-[#4DEEEA]",
  OK: "text-[#4ADE80]",
  ERRO: "text-[#F87171]",
};

export function ProgressStep({
  percent,
  currentStep,
  logs,
  errorMessage,
  isInstalling,
  onRetry,
  onBack,
}: ProgressStepProps) {
  const terminalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = terminalRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs]);

  return (
    <section className="flex h-full flex-col justify-between gap-3">
      <div className="flex flex-1 flex-col rounded-lg border border-[#38305A] bg-[#13101D] p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-pixel-mono text-base font-bold tracking-[0.09em] text-[#C9BCEE]">
            INSTALANDO AMBIENTE
          </h2>
          <span className="font-pixel-mono text-sm font-bold text-[#4DEEEA]">
            {percent}%
          </span>
        </div>

        <p className="mb-2 truncate text-xs text-[#9E98B8]">
          Etapa atual: <span className="text-[#EAE6F8]">{currentStep}</span>
        </p>

        {/* Animated gradient progress bar */}
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mb-3 h-3 w-full overflow-hidden rounded bg-[#231E38]"
        >
          <div
            className="progress-bar-fill h-full rounded transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(4, percent)}%` }}
          />
        </div>

        {/* Auto-scroll terminal log */}
        <div
          ref={terminalRef}
          className="codit-scroll h-[196px] overflow-y-auto rounded border border-[#2B2444] bg-[#0B0912] p-3 font-pixel-mono text-[11px] leading-5 select-text"
        >
          {logs.length === 0 ? (
            <div className="text-[#867DA6]">
              [INFO] Inicializando instalador silencioso...
            </div>
          ) : (
            logs.map((entry, idx) => (
              <div key={`${idx}-${entry.step}-${entry.percent}`} className="break-words">
                <span className={`font-semibold ${LEVEL_STYLES[entry.level]}`}>
                  [{entry.level}]
                </span>{" "}
                <span className="text-[#DCD6F0]">{entry.message}</span>
              </div>
            ))
          )}
        </div>

        {errorMessage ? (
          <p className="mt-2 rounded border border-[#7F2A3C] bg-[#2D1420] px-2.5 py-1.5 text-[11.5px] text-[#FCA5A5]">
            {errorMessage}
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2.5">
        {errorMessage && !isInstalling ? (
          <>
            <button
              type="button"
              onClick={onBack}
              className="cursor-pointer rounded-md border border-[#453C6B] bg-[#2A2442] px-4 py-2 text-sm font-medium text-[#E5E0F5] transition-colors hover:bg-[#383059]"
            >
              Voltar
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="cursor-pointer rounded-md bg-[#8A38F6] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#9B52FF]"
            >
              Tentar novamente
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled
            className="cursor-not-allowed rounded-md bg-[#352C52] px-5 py-2 text-sm font-semibold text-[#9B92BC]"
          >
            Instalando...
          </button>
        )}
      </div>
    </section>
  );
}
