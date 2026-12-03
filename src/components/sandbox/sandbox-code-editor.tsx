"use client";

import { useMemo } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import {
  HighlightStyle,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { yCollab } from "y-codemirror.next";
import type { SandboxLanguage } from "@/lib/supabase/database.types";
import type { SandboxCollabEditorBinding } from "@/modules/sandbox/collab/use-project-collaboration";
import { DEFAULT_EDITOR_PREFS } from "@/modules/theme/appearance-catalog";
import { useAppearanceOptional } from "@/modules/theme/appearance-provider";

export type CodeEditorLanguage =
  | "html"
  | "css"
  | "javascript"
  | "typescript"
  | "jsx"
  | "plain";

export function mapSandboxLanguageToEditor(
  language: SandboxLanguage,
): CodeEditorLanguage {
  if (language === "html_css_js" || language === "html") {
    return "html";
  }
  if (language === "css") {
    return "css";
  }
  if (language === "javascript" || language === "nodejs") {
    return "javascript";
  }
  if (language === "typescript") {
    return "typescript";
  }
  if (language === "react") {
    return "jsx";
  }
  return "plain";
}

const coditEditorTheme = EditorView.theme({
  "&": {
    backgroundColor: "var(--bg-code)",
    color: "#ECEEF2",
    fontFamily: "var(--font-mono)",
    fontSize: "12.5px",
    lineHeight: "1.6",
    height: "100%",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--font-mono)",
  },
  ".cm-content": {
    caretColor: "var(--accent-primary)",
    padding: "10px 0",
  },
  ".cm-line": {
    padding: "0 12px",
  },
  ".cm-gutters": {
    backgroundColor: "var(--bg-code)",
    color: "#666C7A",
    borderRight: "1px solid #23262F",
    userSelect: "none",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    color: "#ECEEF2",
    fontWeight: "600",
  },
  ".cm-activeLine": {
    backgroundColor: "rgba(245, 158, 11, 0.06)",
  },
  ".cm-selectionBackground, ::selection": {
    backgroundColor: "rgba(245, 158, 11, 0.22)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  "&.cm-focused .cm-cursor": {
    borderLeftColor: "var(--accent-primary)",
    borderLeftWidth: "2px",
  },
  "&.cm-focused .cm-selectionBackground": {
    backgroundColor: "rgba(245, 158, 11, 0.26)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--bg-elevated)",
    border: "1px solid var(--border-subtle)",
    borderRadius: "6px",
    color: "var(--text-primary)",
    boxShadow: "0 1px 2px rgba(0, 0, 0, 0.25)",
  },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--accent-primary)",
    color: "var(--accent-primary-fg)",
  },
  ".cm-matchingBracket": {
    backgroundColor: "rgba(16, 185, 129, 0.20)",
    outline: "1px solid rgba(16, 185, 129, 0.50)",
  },
  ".cm-ySelection": {
    borderRadius: "2px",
  },
  ".cm-ySelectionCaret": {
    position: "relative",
    borderLeft: "2px solid",
    marginLeft: "-1px",
    marginRight: "-1px",
    boxSizing: "border-box",
    display: "inline",
  },
  ".cm-ySelectionInfo": {
    position: "absolute",
    top: "-1.35em",
    left: "-1px",
    fontSize: "10px",
    fontFamily: "var(--font-mono)",
    fontWeight: "600",
    lineHeight: "1.2",
    padding: "1px 5px",
    borderRadius: "4px 4px 4px 0",
    color: "#111318",
    whiteSpace: "nowrap",
    pointerEvents: "none",
    userSelect: "none",
    zIndex: "20",
  },
});

const coditHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--accent-primary)", fontWeight: "600" },
  { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: "#ECEEF2" },
  { tag: [tags.propertyName, tags.attributeName], color: "var(--octopy-accent)" },
  { tag: [tags.function(tags.variableName), tags.labelName], color: "#FBBF24" },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: "#F59E0B" },
  { tag: [tags.definition(tags.name), tags.separator], color: "#ECEEF2" },
  { tag: [tags.typeName, tags.className, tags.number, tags.changed, tags.annotation, tags.modifier, tags.self, tags.namespace], color: "#38BDF8" },
  { tag: [tags.operator, tags.operatorKeyword, tags.url, tags.escape, tags.regexp, tags.link], color: "var(--octopy-accent)" },
  { tag: [tags.meta, tags.comment], color: "#8E95A5", fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.tagName, color: "#F87171" },
  { tag: [tags.string, tags.special(tags.string)], color: "#34D399" },
  { tag: tags.atom, color: "#F59E0B" },
  { tag: tags.bool, color: "#F59E0B", fontWeight: "600" },
  { tag: tags.invalid, color: "#EF4444", textDecoration: "underline wavy" },
]);

interface SandboxCodeEditorProps {
  value: string;
  language: CodeEditorLanguage;
  ariaLabel: string;
  onChange: (nextValue: string) => void;
  onRunShortcut?: () => void;
  onFormatShortcut?: () => void;
  minHeight?: string;
  readOnly?: boolean;
  collabBinding?: SandboxCollabEditorBinding | null;
}

export function SandboxCodeEditor({
  value,
  language,
  ariaLabel,
  onChange,
  onRunShortcut,
  onFormatShortcut,
  minHeight = "280px",
  readOnly = false,
  collabBinding = null,
}: SandboxCodeEditorProps) {
  const appearance = useAppearanceOptional();
  const editorPrefs = appearance?.editorPrefs ?? DEFAULT_EDITOR_PREFS;
  const isCollab = Boolean(collabBinding);

  const extensions = useMemo<Extension[]>(() => {
    const langExt: Extension[] = [];
    if (language === "html") {
      langExt.push(html({ autoCloseTags: true, matchClosingTags: true }));
    } else if (language === "css") {
      langExt.push(css());
    } else if (language === "javascript") {
      langExt.push(javascript());
    } else if (language === "typescript") {
      langExt.push(javascript({ typescript: true }));
    } else if (language === "jsx") {
      langExt.push(javascript({ jsx: true }));
    }

    const shortcutsExt = Prec.highest(
      keymap.of([
        {
          key: "Mod-Enter",
          preventDefault: true,
          run: () => {
            onRunShortcut?.();
            return true;
          },
        },
        {
          key: "Shift-Alt-f",
          preventDefault: true,
          run: () => {
            onFormatShortcut?.();
            return true;
          },
        },
      ]),
    );

    const fontSizeTheme = EditorView.theme({
      "&": {
        fontSize: `${editorPrefs.fontSize}px`,
      },
    });

    const baseExtensions: Extension[] = [
      ...langExt,
      coditEditorTheme,
      fontSizeTheme,
      syntaxHighlighting(coditHighlightStyle),
      EditorState.tabSize.of(editorPrefs.tabSize),
      indentUnit.of(" ".repeat(editorPrefs.tabSize)),
      EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
      shortcutsExt,
    ];

    if (collabBinding) {
      baseExtensions.push(
        yCollab(collabBinding.yText, collabBinding.awareness, {
          undoManager: collabBinding.undoManager,
        }),
      );
    }

    if (editorPrefs.lineWrapping) {
      baseExtensions.push(EditorView.lineWrapping);
    }

    return baseExtensions;
  }, [
    ariaLabel,
    collabBinding,
    editorPrefs.fontSize,
    editorPrefs.lineWrapping,
    editorPrefs.tabSize,
    language,
    onFormatShortcut,
    onRunShortcut,
  ]);

  const initialCollabValue = useMemo(
    () => (collabBinding ? collabBinding.yText.toString() : ""),
    [collabBinding],
  );

  return (
    <div className="codit-cm-wrapper flex-1 overflow-hidden bg-[var(--bg-code)] font-mono">
      <CodeMirror
        key={isCollab ? "collab" : "local"}
        value={isCollab ? initialCollabValue : value}
        height="100%"
        minHeight={minHeight}
        theme="none"
        readOnly={readOnly}
        extensions={extensions}
        onChange={isCollab ? undefined : onChange}
        basicSetup={{
          lineNumbers: editorPrefs.lineNumbers,
          highlightActiveLineGutter: editorPrefs.lineNumbers,
          highlightSpecialChars: true,
          history: !isCollab,
          foldGutter: editorPrefs.lineNumbers,
          drawSelection: true,
          dropCursor: true,
          allowMultipleSelections: true,
          indentOnInput: true,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: true,
          rectangularSelection: true,
          crosshairCursor: false,
          highlightActiveLine: true,
          highlightSelectionMatches: true,
          closeBracketsKeymap: true,
          defaultKeymap: true,
          searchKeymap: true,
          historyKeymap: !isCollab,
          foldKeymap: true,
          completionKeymap: true,
          lintKeymap: false,
          tabSize: editorPrefs.tabSize,
        }}
      />
    </div>
  );
}
