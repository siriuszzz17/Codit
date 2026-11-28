import {
  closeInstallerWindow,
  minimizeInstallerWindow,
} from "../lib/tauri-installer-client";

interface TitlebarProps {
  version: string;
  isUpdate: boolean;
  disableClose: boolean;
}

export function Titlebar({ version, isUpdate, disableClose }: TitlebarProps) {
  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between border-b border-[#342D52] bg-[#1E1A2E] px-3.5"
    >
      <div
        data-tauri-drag-region
        className="flex items-center gap-2.5 pointer-events-none"
      >
        <img
          src="/octopy/octopy-mini.svg"
          alt="Octopy"
          className="pixelated h-7 w-7 rounded-md"
        />
        <span className="font-pixel-mono text-base font-bold tracking-[0.12em] text-[#F4F3FA]">
          {isUpdate ? "CODIT UPDATE" : "CODIT SETUP"}
        </span>
        <span className="font-pixel-mono text-xs text-[#B5ABD6]">
          v{version}
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void minimizeInstallerWindow()}
          aria-label="Minimizar instalador"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#493E70] bg-[#30284D] text-[#E6E1F7] transition-colors hover:bg-[#413666]"
        >
          <span className="block h-0.5 w-3 bg-current translate-y-1" />
        </button>
        <button
          type="button"
          disabled={disableClose}
          onClick={() => void closeInstallerWindow()}
          aria-label="Fechar instalador"
          title={
            disableClose
              ? "Aguarde a conclusão da instalação"
              : "Fechar instalador"
          }
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[#493E70] bg-[#30284D] text-sm font-bold text-[#E6E1F7] transition-colors hover:border-[#7B3B65] hover:bg-[#5E284C] disabled:cursor-not-allowed disabled:opacity-40"
        >
          ✕
        </button>
      </div>
    </header>
  );
}
