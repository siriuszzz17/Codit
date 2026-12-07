"use client";

import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import { saveFile } from "@/modules/downloads/download-manager";
import { emitAppToast, emitProblemToast } from "@/lib/app-toast";
import { createProblemDetails } from "@/lib/problem-details";
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import {
  buildProjectZipFileName,
  exportProjectToZipBytes,
  importProjectFromLocalFiles,
  SandboxFileImportError,
} from "@/modules/sandbox/sandbox-files";

interface UseStudioFileTransferParams {
  language: SandboxLanguage;
  files: Record<string, string>;
  effectiveSourceCode: string;
  exportBaseName: string;
  setLanguage: Dispatch<SetStateAction<SandboxLanguage>>;
  setFiles: Dispatch<SetStateAction<Record<string, string>>>;
  setEntryFile: Dispatch<SetStateAction<string>>;
  setOpenTabs: Dispatch<SetStateAction<string[]>>;
  setActiveFile: Dispatch<SetStateAction<string>>;
  setRunTrigger: Dispatch<SetStateAction<number>>;
}

/** Exporta o projeto como ZIP e importa arquivos locais para o estúdio. */
export function useStudioFileTransfer({
  language,
  files,
  effectiveSourceCode,
  exportBaseName,
  setLanguage,
  setFiles,
  setEntryFile,
  setOpenTabs,
  setActiveFile,
  setRunTrigger,
}: UseStudioFileTransferParams) {
  async function handleExportProjectZip() {
    try {
      const bytes = exportProjectToZipBytes({
        language,
        sourceCode: effectiveSourceCode,
        files,
      });
      const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
      const fileName = buildProjectZipFileName(
        exportBaseName,
      );
      if ((await saveFile(fileName, blob)) === "cancelled") return;

      emitAppToast({
        tone: "success",
        title: "Projeto exportado",
        detail: `Arquivo ${fileName} salvo com ${Object.keys(files).length} arquivo(s).`,
        durationMs: 2500,
      });
    } catch (err) {
      emitProblemToast(
        createProblemDetails({
          type: "https://codit.app/problems/sandbox-export-error",
          title: "Não foi possível exportar o projeto",
          status: 500,
          detail:
            err instanceof Error
              ? err.message
              : "Tente novamente em instantes.",
        }),
      );
    }
  }

  async function handleImportFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0) {
      return;
    }

    try {
      const imported = await importProjectFromLocalFiles(selected, {
        currentLanguage: language,
        currentFiles: files,
      });

      setLanguage(imported.language);
      setFiles(imported.files);
      setEntryFile(imported.entryFile);
      const firstImported = imported.importedFileNames[0] ?? imported.entryFile;
      setOpenTabs((prev) => {
        const validPrev = prev.filter((p) =>
          Object.prototype.hasOwnProperty.call(imported.files, p),
        );
        return validPrev.includes(firstImported)
          ? validPrev
          : [...validPrev, firstImported];
      });
      setActiveFile(firstImported);
      setRunTrigger((current) => current + 1);

      const skippedSummary =
        imported.skippedFiles.length > 0
          ? ` Ignorados (${imported.skippedFiles.length}): ${imported.skippedFiles
              .slice(0, 3)
              .map((s) => `${s.name} (${s.reason})`)
              .join("; ")}.`
          : "";

      emitAppToast({
        tone: imported.skippedFiles.length > 0 ? "warning" : "success",
        title: "Arquivos importados",
        detail: `${imported.importedFileNames.length} arquivo(s) carregado(s).${skippedSummary}`,
        durationMs: imported.skippedFiles.length > 0 ? 6000 : 3000,
      });
    } catch (err) {
      const detail =
        err instanceof SandboxFileImportError
          ? err.message
          : "Não foi possível ler os arquivos selecionados.";
      emitProblemToast(
        createProblemDetails({
          type: "https://codit.app/problems/sandbox-import-error",
          title: "Falha ao importar arquivos",
          status: 422,
          detail,
        }),
      );
    }
  }

  return { handleExportProjectZip, handleImportFilesChange };
}
