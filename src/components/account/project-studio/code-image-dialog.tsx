"use client";

import { useCallback } from "react";
import { ShareCardDialog } from "@/components/share/share-card-dialog";
import type { ShareCardFormat, ShareCardModel } from "@/lib/share/share-card";
import {
  detectSnippetSyntax,
  prepareSnippet,
  snippetLanguageLabel,
  tokenizeCode,
} from "@/lib/share/code-tokenizer";
import { useI18n } from "@/modules/i18n/i18n-provider";

export interface CodeImageDialogProps {
  open: boolean;
  onClose: () => void;
  fileName: string;
  code: string;
  projectTitle: string;
}

/** Imagem do código do arquivo aberto, com realce simples, para compartilhar. */
export function CodeImageDialog({ open, onClose, fileName, code, projectTitle }: CodeImageDialogProps) {
  const { t } = useI18n();
  const buildModel = useCallback(
    (format: ShareCardFormat): ShareCardModel => {
      const snippet = prepareSnippet(code, format === "square" ? 22 : 30);
      return {
        format,
        context: t("share.code.context"),
        title: projectTitle || fileName,
        octopy: null,
        footer: `${snippetLanguageLabel(fileName)} · codit`,
        code: {
          fileName,
          language: snippetLanguageLabel(fileName),
          lines: tokenizeCode(snippet.code, detectSnippetSyntax(fileName)),
        },
      };
    },
    [code, fileName, projectTitle, t],
  );

  return (
    <ShareCardDialog
      open={open}
      onClose={onClose}
      title={t("share.code.title")}
      buildModel={buildModel}
      fileBase={`codigo-${fileName}`}
    />
  );
}
