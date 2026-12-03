"use client";

import Link from "next/link";
import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { VoiceNoteRecorder } from "@/components/messaging/voice-note-recorder";
import { QUICK_EMOJIS } from "@/components/messaging/workspace/messages-formatters";
import { SANDBOX_LANGUAGE_LABELS } from "@/components/social/social-labels";
import type { SandboxProjectRow } from "@/lib/supabase/database.types";
import {
  MAX_CODE_MESSAGE_LENGTH,
  MAX_MESSAGE_LENGTH,
} from "@/modules/messaging/messaging-schemas";
import type {
  ChatMessageItem,
  ConversationSummary,
} from "@/modules/messaging/messaging-service";
import type { VoiceRecordingResult } from "@/modules/messaging/voice-recorder";

interface MessageComposerProps {
  selectedSummary: ConversationSummary;
  isOnline: boolean;
  sendingMessage: boolean;
  messageInput: string;
  showEmojiTray: boolean;
  codeComposerOpen: boolean;
  codeLanguage: string;
  codeFilename: string;
  codeContent: string;
  projectPickerOpen: boolean;
  loadingMyProjects: boolean;
  myProjects: SandboxProjectRow[];
  voiceRecorderOpen: boolean;
  uploadingImage: boolean;
  uploadingFile: boolean;
  uploadingAudio: boolean;
  replyTarget: ChatMessageItem | null;
  imageInputRef: RefObject<HTMLInputElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  composerRef: RefObject<HTMLTextAreaElement | null>;
  onMessageInputChange: (value: string) => void;
  onComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSendMessage: (event: FormEvent<HTMLFormElement>) => void;
  onSendQuickHeart: () => void;
  onToggleEmojiTray: () => void;
  onInsertEmoji: (emoji: string) => void;
  onToggleCodeComposer: () => void;
  onCloseCodeComposer: () => void;
  onCodeLanguageChange: (value: string) => void;
  onCodeFilenameChange: (value: string) => void;
  onCodeContentChange: (value: string) => void;
  onSendCodeMessage: (event: FormEvent<HTMLFormElement>) => void;
  onOpenProjectPicker: () => void;
  onCloseProjectPicker: () => void;
  onShareProject: (project: SandboxProjectRow) => void;
  onToggleVoiceRecorder: () => void;
  onCancelVoiceRecorder: () => void;
  onSendVoiceRecording: (recording: VoiceRecordingResult) => Promise<void>;
  onCancelReply: () => void;
  onImageFileSelected: (file: File | null) => void;
  onAttachmentFileSelected: (file: File | null) => void;
}

export function MessageComposer({
  selectedSummary,
  isOnline,
  sendingMessage,
  messageInput,
  showEmojiTray,
  codeComposerOpen,
  codeLanguage,
  codeFilename,
  codeContent,
  projectPickerOpen,
  loadingMyProjects,
  myProjects,
  voiceRecorderOpen,
  uploadingImage,
  uploadingFile,
  uploadingAudio,
  replyTarget,
  imageInputRef,
  fileInputRef,
  composerRef,
  onMessageInputChange,
  onComposerKeyDown,
  onSendMessage,
  onSendQuickHeart,
  onToggleEmojiTray,
  onInsertEmoji,
  onToggleCodeComposer,
  onCloseCodeComposer,
  onCodeLanguageChange,
  onCodeFilenameChange,
  onCodeContentChange,
  onSendCodeMessage,
  onOpenProjectPicker,
  onCloseProjectPicker,
  onShareProject,
  onToggleVoiceRecorder,
  onCancelVoiceRecorder,
  onSendVoiceRecording,
  onCancelReply,
  onImageFileSelected,
  onAttachmentFileSelected,
}: MessageComposerProps) {
  return (
    <footer className="border-t border-border bg-surface px-3 py-2.5 sm:px-4 sm:py-3">
      {!selectedSummary.canSendMessages ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-4 py-2.5 text-xs text-foreground">
          <p>
            Apenas <strong>amigos aceitos</strong> podem enviar mensagens ou
            iniciar chamadas de voz entre si.
          </p>
          {selectedSummary.directPeer ? (
            <Link
              href={`/comunidade/perfil?u=${encodeURIComponent(selectedSummary.directPeer.username)}`}
              className="inline-flex min-h-8 items-center justify-center rounded-full border border-border bg-surface px-3 py-1 font-semibold text-accent-strong hover:border-accent"
            >
              Abrir perfil de @{selectedSummary.directPeer.username}
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          {showEmojiTray ? (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-muted/75 px-2.5 py-1.5">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onInsertEmoji(emoji)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-base transition-transform hover:scale-110 hover:bg-surface"
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}

          {codeComposerOpen ? (
            <form
              onSubmit={onSendCodeMessage}
              className="space-y-2 rounded-lg border border-border bg-surface-muted/75 p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Linguagem do código"
                  value={codeLanguage}
                  onChange={(event) => onCodeLanguageChange(event.target.value)}
                  className="min-h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:border-accent focus:outline-none"
                >
                  <option value="javascript">JavaScript</option>
                  <option value="typescript">TypeScript</option>
                  <option value="python">Python</option>
                  <option value="html">HTML</option>
                  <option value="css">CSS</option>
                  <option value="sql">SQL</option>
                  <option value="java">Java</option>
                  <option value="cpp">C++</option>
                  <option value="go">Go</option>
                  <option value="rust">Rust</option>
                </select>
                <input
                  type="text"
                  value={codeFilename}
                  onChange={(event) => onCodeFilenameChange(event.target.value)}
                  maxLength={80}
                  placeholder="Arquivo (opcional, ex.: app.ts)"
                  className="min-h-8 flex-1 rounded-lg border border-border bg-background px-2.5 font-mono text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={onCloseCodeComposer}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-muted hover:text-foreground"
                >
                  Fechar
                </button>
              </div>
              <textarea
                rows={4}
                maxLength={MAX_CODE_MESSAGE_LENGTH}
                value={codeContent}
                onChange={(event) => onCodeContentChange(event.target.value)}
                placeholder="Cole ou escreva seu trecho de código aqui..."
                className="w-full rounded-xl border border-border bg-background p-2.5 font-mono text-xs text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted">
                  {codeContent.length}/{MAX_CODE_MESSAGE_LENGTH}
                </span>
                <button
                  type="submit"
                  disabled={!isOnline || sendingMessage || !codeContent.trim()}
                  className="inline-flex min-h-8 items-center justify-center rounded-full bg-accent px-3.5 text-xs font-semibold text-accent-foreground disabled:opacity-60"
                >
                  {sendingMessage ? "Enviando..." : "Enviar código"}
                </button>
              </div>
            </form>
          ) : null}

          {projectPickerOpen ? (
            <div className="space-y-2 rounded-lg border border-border bg-surface-muted/75 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-foreground">
                  Compartilhar mini-projeto do Sandbox
                </p>
                <button
                  type="button"
                  onClick={onCloseProjectPicker}
                  className="text-xs font-semibold text-muted hover:text-foreground"
                >
                  Fechar
                </button>
              </div>
              {loadingMyProjects ? (
                <p className="text-xs text-muted">
                  Carregando seus projetos...
                </p>
              ) : myProjects.length === 0 ? (
                <p className="text-xs text-muted">
                  Você ainda não possui mini-projetos salvos.
                </p>
              ) : (
                <ul className="max-h-44 space-y-1.5 overflow-y-auto">
                  {myProjects.map((proj) => (
                    <li key={proj.id}>
                      <button
                        type="button"
                        disabled={sendingMessage || !isOnline}
                        onClick={() => onShareProject(proj)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-left text-xs transition-colors hover:border-accent disabled:opacity-60"
                      >
                        <span className="min-w-0 truncate font-semibold text-foreground">
                          {proj.title}
                        </span>
                        <span className="shrink-0 rounded bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-strong">
                          {SANDBOX_LANGUAGE_LABELS[proj.primary_language] ??
                            proj.primary_language}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {voiceRecorderOpen ? (
            <VoiceNoteRecorder
              disabled={!isOnline}
              sending={uploadingAudio}
              onCancel={onCancelVoiceRecorder}
              onSend={onSendVoiceRecording}
            />
          ) : null}

          {replyTarget ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border border-l-2 border-l-accent bg-surface-muted/75 px-3 py-1.5 text-xs">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-accent-strong">
                  Respondendo a{" "}
                  {replyTarget.sender?.full_name ?? "Participante"}
                </p>
                <p className="truncate text-muted">
                  {replyTarget.message.content}
                </p>
              </div>
              <button
                type="button"
                onClick={onCancelReply}
                aria-label="Cancelar resposta"
                className="shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold text-muted hover:text-foreground"
              >
                Cancelar
              </button>
            </div>
          ) : null}

          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(event) =>
              onImageFileSelected(event.target.files?.[0] ?? null)
            }
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.pdf,.zip,.json,.csv,text/plain,text/markdown,application/pdf,application/zip,application/json,text/csv"
            className="hidden"
            onChange={(event) =>
              onAttachmentFileSelected(event.target.files?.[0] ?? null)
            }
          />

          <form
            onSubmit={onSendMessage}
            className="flex items-end gap-1.5 rounded-lg border border-border bg-surface-muted/65 px-2.5 py-1.5 focus-within:border-accent"
          >
            <button
              type="button"
              onClick={onToggleEmojiTray}
              aria-label="Inserir emoji"
              title="Emojis rápidos"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-foreground"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                <line x1="9" x2="9.01" y1="9" y2="9" />
                <line x1="15" x2="15.01" y1="9" y2="9" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onToggleCodeComposer}
              aria-label="Enviar bloco de código"
              title="Bloco de código"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold transition-colors ${
                codeComposerOpen
                  ? "bg-accent-soft text-accent-strong"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              {"</>"}
            </button>

            <button
              type="button"
              disabled={!isOnline || uploadingImage}
              onClick={() => imageInputRef.current?.click()}
              aria-label="Anexar imagem"
              title="Enviar imagem (até 5 MB)"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
            >
              {uploadingImage ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-border border-t-accent" />
              ) : (
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                  <circle cx="9" cy="9" r="2" />
                  <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                </svg>
              )}
            </button>

            <button
              type="button"
              disabled={!isOnline || uploadingFile}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Anexar arquivo"
              title="Anexar arquivo (TXT, MD, PDF, ZIP, JSON, CSV até 5 MB)"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface hover:text-foreground disabled:opacity-50"
            >
              {uploadingFile ? (
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-border border-t-accent" />
              ) : (
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                </svg>
              )}
            </button>

            <button
              type="button"
              disabled={!isOnline || uploadingAudio}
              onClick={onToggleVoiceRecorder}
              aria-label={
                voiceRecorderOpen
                  ? "Fechar gravador de áudio"
                  : "Gravar mensagem de voz"
              }
              title="Gravar mensagem de voz (até 2 min)"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50 ${
                voiceRecorderOpen
                  ? "bg-accent-soft text-accent-strong"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" x2="12" y1="19" y2="22" />
              </svg>
            </button>

            <button
              type="button"
              onClick={onOpenProjectPicker}
              aria-label="Compartilhar mini-projeto"
              title="Compartilhar mini-projeto do Sandbox"
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                projectPickerOpen
                  ? "bg-accent-soft text-accent-strong"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
            </button>

            <label htmlFor="codit-message-composer" className="sr-only">
              Escrever mensagem
            </label>
            <textarea
              ref={composerRef}
              id="codit-message-composer"
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
              value={messageInput}
              onChange={(event) => onMessageInputChange(event.target.value)}
              onKeyDown={onComposerKeyDown}
              disabled={!isOnline || sendingMessage}
              placeholder={
                isOnline ? "Mensagem..." : "Sem conexão com a internet..."
              }
              className="max-h-28 min-h-9 min-w-0 flex-1 resize-none bg-transparent py-2 text-base text-foreground placeholder:text-muted focus:outline-none sm:text-sm"
            />

            {messageInput.trim() ? (
              <button
                type="submit"
                disabled={!isOnline || sendingMessage}
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-accent px-4 text-xs font-bold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {sendingMessage ? "..." : "Enviar"}
              </button>
            ) : (
              <button
                type="button"
                disabled={!isOnline || sendingMessage}
                onClick={onSendQuickHeart}
                title="Enviar curtida rápida"
                aria-label="Enviar coração"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base transition-transform hover:scale-110 hover:bg-surface disabled:opacity-55"
              >
                ❤️
              </button>
            )}
          </form>
        </div>
      )}
    </footer>
  );
}
