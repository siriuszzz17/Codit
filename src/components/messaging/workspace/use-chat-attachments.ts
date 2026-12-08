"use client";

import {
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import {
  withReplyPreview,
} from "@/components/messaging/workspace/messages-formatters";
import { emitMessagesChanged } from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { SandboxProjectRow } from "@/lib/supabase/database.types";
import {
  sendAudioConversationMessage,
  sendCodeConversationMessage,
  sendFileConversationMessage,
  sendImageConversationMessage,
  sendProjectShareConversationMessage,
  type ChatMessageItem,
  type ConversationSummary,
} from "@/modules/messaging/messaging-service";
import type { VoiceRecordingResult } from "@/modules/messaging/voice-recorder";
import {
  listUserSandboxProjects,
} from "@/modules/sandbox/sandbox-project-service";

const MAX_DROPPED_FILES = 5;

const FENCE_LANGUAGE_ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  sh: "bash",
  shell: "bash",
  "c++": "cpp",
  "c#": "csharp",
  cs: "csharp",
  rb: "ruby",
  md: "markdown",
};

export function normalizeFenceLanguage(language: string): string {
  const key = language.trim().toLowerCase();
  if (!key) {
    return "plaintext";
  }
  return (FENCE_LANGUAGE_ALIASES[key] ?? key).slice(0, 32);
}

interface UseChatAttachmentsParams {
  userId: string | null;
  isOnline: boolean;
  selectedSummary: ConversationSummary | null;
  sendingMessage: boolean;
  setSendingMessage: Dispatch<SetStateAction<boolean>>;
  messageInput: string;
  setMessageInput: Dispatch<SetStateAction<string>>;
  replyTarget: ChatMessageItem | null;
  setShowEmojiTray: Dispatch<SetStateAction<boolean>>;
  setMessages: Dispatch<SetStateAction<ChatMessageItem[]>>;
  setReplyTarget: Dispatch<SetStateAction<ChatMessageItem | null>>;
  setWorkspaceError: Dispatch<SetStateAction<string | null>>;
  broadcastMessageUpdate: () => void;
  refreshWorkspace: () => Promise<void>;
}

/** Envio de código, imagem, arquivo, áudio e mini-projeto na conversa aberta. */
export function useChatAttachments({
  userId,
  isOnline,
  selectedSummary,
  sendingMessage,
  setSendingMessage,
  messageInput,
  setMessageInput,
  replyTarget,
  setReplyTarget,
  setShowEmojiTray,
  setMessages,
  setWorkspaceError,
  broadcastMessageUpdate,
  refreshWorkspace,
}: UseChatAttachmentsParams) {
  const [codeComposerOpen, setCodeComposerOpen] = useState(false);
  const [codeLanguage, setCodeLanguage] = useState("javascript");
  const [codeFilename, setCodeFilename] = useState("");
  const [codeContent, setCodeContent] = useState("");
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [myProjects, setMyProjects] = useState<SandboxProjectRow[]>([]);
  const [loadingMyProjects, setLoadingMyProjects] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [voiceRecorderOpen, setVoiceRecorderOpen] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleSendCodeMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId || !selectedSummary || !isOnline || sendingMessage) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setSendingMessage(true);
    setWorkspaceError(null);
    try {
      const created = await sendCodeConversationMessage(
        userId,
        selectedSummary.conversation.id,
        {
          code: codeContent,
          language: codeLanguage,
          filename: codeFilename.trim() || undefined,
        },
        client,
      );
      setMessages((current) => [...current, created]);
      setCodeContent("");
      setCodeFilename("");
      setCodeComposerOpen(false);
      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar o bloco de código.",
      );
    } finally {
      setSendingMessage(false);
    }
  }

  /** Texto em cerca ``` enviado pelo campo normal vira bloco de código. */
  async function sendFencedCode(code: string, language: string): Promise<boolean> {
    if (!userId || !selectedSummary || !isOnline || sendingMessage) {
      return false;
    }
    const client = getSupabaseClient();
    if (!client) {
      return false;
    }
    setSendingMessage(true);
    setWorkspaceError(null);
    try {
      const created = await sendCodeConversationMessage(
        userId,
        selectedSummary.conversation.id,
        { code, language: normalizeFenceLanguage(language) },
        client,
      );
      setMessages((current) => [...current, created]);
      setMessageInput("");
      setReplyTarget(null);
      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
      return true;
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar o bloco de código.",
      );
      return false;
    } finally {
      setSendingMessage(false);
    }
  }

  /** Arquivos colados (Ctrl+V) ou arrastados para a conversa. Até 5 por vez. */
  async function handleDroppedFiles(files: readonly File[]) {
    for (const file of files.slice(0, MAX_DROPPED_FILES)) {
      if (file.type.startsWith("image/")) {
        await handleImageFileSelected(file);
      } else {
        await handleAttachmentFileSelected(file);
      }
    }
  }

  async function handleImageFileSelected(file: File | null) {
    if (!file || !userId || !selectedSummary || !isOnline) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setUploadingImage(true);
    setWorkspaceError(null);
    try {
      const created = await sendImageConversationMessage(
        userId,
        selectedSummary.conversation.id,
        file,
        messageInput.trim() || undefined,
        client,
      );
      setMessages((current) => [...current, created]);
      setMessageInput("");
      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar a imagem.",
      );
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
    }
  }

  async function handleAttachmentFileSelected(file: File | null) {
    if (!file || !userId || !selectedSummary || !isOnline) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setUploadingFile(true);
    setWorkspaceError(null);
    const activeReply = replyTarget;
    try {
      const created = await sendFileConversationMessage(
        userId,
        selectedSummary.conversation.id,
        file,
        messageInput.trim() || undefined,
        client,
        activeReply ? { replyToMessageId: activeReply.message.id } : undefined,
      );
      const createdWithReply = withReplyPreview(created, activeReply);
      setMessages((current) => [...current, createdWithReply]);
      setMessageInput("");
      setReplyTarget(null);
      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar o arquivo.",
      );
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleSendVoiceRecording(recording: VoiceRecordingResult) {
    if (!userId || !selectedSummary || !isOnline || uploadingAudio) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setUploadingAudio(true);
    setWorkspaceError(null);
    const activeReply = replyTarget;
    try {
      const created = await sendAudioConversationMessage(
        userId,
        selectedSummary.conversation.id,
        {
          blob: recording.blob,
          mimeType: recording.mimeType,
          durationMs: recording.durationMs,
          waveform: recording.waveform,
        },
        client,
        { replyToMessageId: activeReply?.message.id ?? null },
      );
      const createdWithReply = withReplyPreview(created, activeReply);
      setMessages((current) => [...current, createdWithReply]);
      setReplyTarget(null);
      setVoiceRecorderOpen(false);
      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar a mensagem de voz.",
      );
    } finally {
      setUploadingAudio(false);
    }
  }

  async function handleOpenProjectPicker() {
    if (projectPickerOpen) {
      setProjectPickerOpen(false);
      return;
    }
    setCodeComposerOpen(false);
    setShowEmojiTray(false);
    setProjectPickerOpen(true);

    if (!userId || myProjects.length > 0) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setLoadingMyProjects(true);
    try {
      const list = await listUserSandboxProjects(userId, client);
      setMyProjects(list);
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar seus mini-projetos.",
      );
    } finally {
      setLoadingMyProjects(false);
    }
  }

  async function handleShareProject(project: SandboxProjectRow) {
    if (!userId || !selectedSummary || !isOnline || sendingMessage) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setSendingMessage(true);
    setWorkspaceError(null);
    try {
      const created = await sendProjectShareConversationMessage(
        userId,
        selectedSummary.conversation.id,
        project,
        messageInput.trim() || undefined,
        client,
      );
      setMessages((current) => [...current, created]);
      setMessageInput("");
      setProjectPickerOpen(false);
      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível compartilhar o projeto.",
      );
    } finally {
      setSendingMessage(false);
    }
  }

  return {
    codeComposerOpen,
    setCodeComposerOpen,
    codeLanguage,
    setCodeLanguage,
    codeFilename,
    setCodeFilename,
    codeContent,
    setCodeContent,
    projectPickerOpen,
    setProjectPickerOpen,
    myProjects,
    loadingMyProjects,
    uploadingImage,
    uploadingFile,
    voiceRecorderOpen,
    setVoiceRecorderOpen,
    uploadingAudio,
    imageInputRef,
    fileInputRef,
    handleSendCodeMessage,
    sendFencedCode,
    handleDroppedFiles,
    handleImageFileSelected,
    handleAttachmentFileSelected,
    handleSendVoiceRecording,
    handleOpenProjectPicker,
    handleShareProject,
  };
}
