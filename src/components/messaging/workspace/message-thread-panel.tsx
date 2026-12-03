"use client";

import Link from "next/link";
import type { FormEvent, RefObject } from "react";
import { CallStagePanel } from "@/components/messaging/call-stage-panel";
import { ChatAudioAttachment } from "@/components/messaging/chat-audio-attachment";
import { ChatFileAttachment } from "@/components/messaging/chat-file-attachment";
import { ChatImageAttachment } from "@/components/messaging/chat-image-attachment";
import { CodeMessageBlock } from "@/components/messaging/code-message-block";
import { ConversationSearchBar } from "@/components/messaging/workspace/conversation-search-bar";
import {
  formatDateSeparatorLabel,
  formatLastSeenLabel,
  formatShortTime,
  getDayKey,
} from "@/components/messaging/workspace/messages-formatters";
import { SANDBOX_LANGUAGE_LABELS } from "@/components/social/social-labels";
import { UserAvatar } from "@/components/social/user-avatar";
import { SkeletonList } from "@/components/ui/skeleton";
import type {
  ChatReactionEmoji,
  ModerationTargetType,
} from "@/lib/supabase/database.types";
import {
  canEditChatMessage,
  CHAT_REACTION_EMOJIS,
  MAX_GROUP_MEMBERS,
  MAX_MESSAGE_LENGTH,
} from "@/modules/messaging/messaging-schemas";
import type {
  ChatMessageItem,
  ConversationSummary,
} from "@/modules/messaging/messaging-service";
import type { VoiceCallSnapshot } from "@/modules/messaging/voice-call-manager";

interface MessageThreadPanelProps {
  userId: string;
  selectedSummary: ConversationSummary;
  isOnline: boolean;
  messages: ChatMessageItem[];
  lastOwnMessageId: string | null;
  loadingMessages: boolean;
  hasMoreMessages: boolean;
  loadingOlderMessages: boolean;
  typingLabel: string | null;
  searchOpen: boolean;
  searchQuery: string;
  searchingMessages: boolean;
  searchResults: ChatMessageItem[];
  isConversationMuted: boolean;
  hasNotifications: boolean;
  activeCallInSelected: VoiceCallSnapshot | null;
  callError: string | null;
  isJoiningCall: boolean;
  isOutgoingRinging: boolean;
  ringingDeadlineMs: number | null;
  editingMessageId: string | null;
  editingDraft: string;
  savingEdit: boolean;
  highlightedMessageId: string | null;
  openReactionPickerId: string | null;
  loadingSharedProjectId: string | null;
  messagesContainerRef: RefObject<HTMLDivElement | null>;
  messagesEndRef: RefObject<HTMLDivElement | null>;
  onBackToList: () => void;
  onToggleSearch: () => void;
  onSearchQueryChange: (value: string) => void;
  onSubmitSearch: (event: FormEvent<HTMLFormElement>) => void;
  onToggleConversationMute: () => void;
  onJoinVoiceCall: (options?: { withVideo?: boolean }) => void;
  onLeaveVoiceCall: () => Promise<void>;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onToggleCamera: () => Promise<void>;
  onSwitchCamera: () => Promise<void>;
  onToggleScreenShare: () => Promise<void>;
  onRetryMicrophone: () => Promise<void>;
  onDismissCallError: () => void;
  onOpenMembersModal: () => void;
  onOpenReport: (target: {
    targetType: ModerationTargetType;
    targetId: string;
    targetLabel: string;
    blockUserId?: string | undefined;
  }) => void;
  onLoadOlderMessages: () => void;
  onScrollToMessage: (messageId: string) => void;
  onOpenSharedProject: (projectId: string) => void;
  onEditingDraftChange: (value: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (messageId: string) => void;
  onStartEdit: (item: ChatMessageItem) => void;
  onReplyToMessage: (item: ChatMessageItem) => void;
  onToggleReactionPicker: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: ChatReactionEmoji) => void;
  onDeleteMessage: (messageId: string) => void;
}

export function MessageThreadPanel({
  userId,
  selectedSummary,
  isOnline,
  messages,
  lastOwnMessageId,
  loadingMessages,
  hasMoreMessages,
  loadingOlderMessages,
  typingLabel,
  searchOpen,
  searchQuery,
  searchingMessages,
  searchResults,
  isConversationMuted,
  hasNotifications,
  activeCallInSelected,
  callError,
  isJoiningCall,
  isOutgoingRinging,
  ringingDeadlineMs,
  editingMessageId,
  editingDraft,
  savingEdit,
  highlightedMessageId,
  openReactionPickerId,
  loadingSharedProjectId,
  messagesContainerRef,
  messagesEndRef,
  onBackToList,
  onToggleSearch,
  onSearchQueryChange,
  onSubmitSearch,
  onToggleConversationMute,
  onJoinVoiceCall,
  onLeaveVoiceCall,
  onToggleMute,
  onToggleDeafen,
  onToggleCamera,
  onSwitchCamera,
  onToggleScreenShare,
  onRetryMicrophone,
  onDismissCallError,
  onOpenMembersModal,
  onOpenReport,
  onLoadOlderMessages,
  onScrollToMessage,
  onOpenSharedProject,
  onEditingDraftChange,
  onCancelEdit,
  onSaveEdit,
  onStartEdit,
  onReplyToMessage,
  onToggleReactionPicker,
  onToggleReaction,
  onDeleteMessage,
}: MessageThreadPanelProps) {
  return (
    <>
      {/* Topbar da conversa */}
      <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToList}
            aria-label="Voltar para conversas"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-surface-muted md:hidden"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>

          {selectedSummary.conversation.kind === "group" ? (
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-accent-soft text-xs font-extrabold text-accent-strong">
              G{selectedSummary.activeMemberCount}
            </span>
          ) : (
            <UserAvatar
              name={
                selectedSummary.directPeer?.full_name ??
                selectedSummary.displayTitle
              }
              username={selectedSummary.directPeer?.username}
              avatarUrl={selectedSummary.directPeer?.avatar_url}
              size="sm"
              className="rounded-full"
            />
          )}

          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-foreground sm:text-base">
              {selectedSummary.displayTitle}
            </h2>
            <p className="truncate text-[11px] text-muted">
              {selectedSummary.conversation.kind === "group"
                ? `${selectedSummary.activeMemberCount}/${MAX_GROUP_MEMBERS} participantes · voz, vídeo e tela`
                : selectedSummary.directPeer
                  ? `@${selectedSummary.directPeer.username} · ${
                      selectedSummary.isDirectFriendActive
                        ? (formatLastSeenLabel(
                            selectedSummary.directPeer.last_seen_at,
                          ) ?? "Amigo no Codit")
                        : "Amizade encerrada"
                    }`
                  : "Conversa direta"}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSearch}
            title="Buscar mensagens nesta conversa"
            aria-label="Buscar mensagens nesta conversa"
            className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-full border px-2.5 text-xs font-semibold transition-colors ${
              searchOpen
                ? "border-accent bg-accent-soft text-accent-strong"
                : "border-border bg-surface-muted text-muted hover:border-accent hover:text-foreground"
            }`}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>

          {hasNotifications ? (
            <button
              type="button"
              onClick={onToggleConversationMute}
              title={
                isConversationMuted
                  ? "Reativar notificações desta conversa"
                  : "Silenciar notificações desta conversa"
              }
              aria-label={
                isConversationMuted
                  ? "Reativar notificações desta conversa"
                  : "Silenciar notificações desta conversa"
              }
              className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                isConversationMuted
                  ? "border-[var(--accent-primary)]/50 bg-[var(--accent-soft)] text-foreground"
                  : "border-border bg-surface-muted text-muted hover:border-accent hover:text-foreground"
              }`}
            >
              {isConversationMuted ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" />
                  <path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" />
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                  <line x1="2" x2="22" y1="2" y2="22" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                </svg>
              )}
            </button>
          ) : null}

          {activeCallInSelected ? (
            <button
              type="button"
              onClick={() => void onLeaveVoiceCall()}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--status-voice)] px-3 py-1.5 text-xs font-semibold text-[var(--bg-canvas)] hover:opacity-90"
            >
              Sair da chamada
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={
                  isJoiningCall ||
                  !selectedSummary.canSendMessages ||
                  !isOnline
                }
                onClick={() => onJoinVoiceCall()}
                title="Iniciar chamada de voz"
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--status-voice)] px-3 py-1.5 text-xs font-semibold text-[var(--bg-canvas)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span>{isJoiningCall ? "Conectando..." : "Voz"}</span>
              </button>

              <button
                type="button"
                disabled={
                  isJoiningCall ||
                  !selectedSummary.canSendMessages ||
                  !isOnline
                }
                onClick={() => onJoinVoiceCall({ withVideo: true })}
                title="Iniciar chamada de vídeo"
                aria-label="Iniciar chamada de vídeo"
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-55"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
                  <rect x="2" y="6" width="14" height="12" rx="2" />
                </svg>
                <span className="hidden sm:inline">Vídeo</span>
              </button>
            </>
          )}

          {selectedSummary.conversation.kind === "group" ? (
            <button
              type="button"
              onClick={onOpenMembersModal}
              aria-label="Gerenciar membros do grupo"
              className="inline-flex min-h-9 items-center justify-center rounded-full border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent"
            >
              Membros ({selectedSummary.activeMemberCount}/{MAX_GROUP_MEMBERS})
            </button>
          ) : selectedSummary.directPeer ? (
            <>
              <Link
                href={`/comunidade/perfil?u=${encodeURIComponent(selectedSummary.directPeer.username)}`}
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-foreground hover:border-accent"
              >
                Perfil
              </Link>
              <button
                type="button"
                onClick={() => {
                  if (!selectedSummary.directPeer) {
                    return;
                  }
                  onOpenReport({
                    targetType: "user",
                    targetId: selectedSummary.directPeer.id,
                    targetLabel: `${selectedSummary.directPeer.full_name} (@${selectedSummary.directPeer.username})`,
                    blockUserId: selectedSummary.directPeer.id,
                  });
                }}
                title="Denunciar ou bloquear usuário"
                aria-label="Denunciar ou bloquear usuário"
                className="inline-flex min-h-9 items-center justify-center rounded-full border border-[var(--status-error)]/30 bg-[var(--status-error)]/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--status-error)] hover:bg-[var(--status-error)]/20"
              >
                Moderar
              </button>
            </>
          ) : null}
        </div>
      </header>

      {/* Busca textual dentro da conversa */}
      {searchOpen ? (
        <ConversationSearchBar
          searchQuery={searchQuery}
          searchingMessages={searchingMessages}
          searchResults={searchResults}
          onSearchQueryChange={onSearchQueryChange}
          onSubmitSearch={onSubmitSearch}
        />
      ) : null}

      {/* Painel de chamada de voz, vídeo e compartilhamento de tela */}
      {activeCallInSelected ? (
        <CallStagePanel
          activeCall={activeCallInSelected}
          currentUserId={userId}
          callError={callError}
          isOutgoingRinging={isOutgoingRinging}
          ringingDeadlineMs={ringingDeadlineMs}
          targetPeer={
            selectedSummary.directPeer
              ? {
                  fullName: selectedSummary.directPeer.full_name,
                  username: selectedSummary.directPeer.username,
                  avatarUrl: selectedSummary.directPeer.avatar_url,
                }
              : null
          }
          onToggleMute={onToggleMute}
          onToggleDeafen={onToggleDeafen}
          onToggleCamera={onToggleCamera}
          onSwitchCamera={onSwitchCamera}
          onToggleScreenShare={onToggleScreenShare}
          onRetryMicrophone={onRetryMicrophone}
          onLeaveCall={onLeaveVoiceCall}
          onDismissError={onDismissCallError}
        />
      ) : null}

      {/* Histórico de mensagens */}
      <div
        ref={messagesContainerRef}
        onScroll={(event) => {
          const target = event.currentTarget;
          if (
            target.scrollTop <= 80 &&
            hasMoreMessages &&
            !loadingOlderMessages &&
            !loadingMessages
          ) {
            onLoadOlderMessages();
          }
        }}
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-4 sm:px-5"
      >
        {/* Cartão de introdução no topo da conversa */}
        <div className="mb-6 flex flex-col items-center space-y-2 border-b border-border/50 pb-5 text-center">
          {selectedSummary.conversation.kind === "group" ? (
            <>
              <span className="inline-flex h-16 w-16 items-center justify-center rounded-full border border-border bg-accent-soft text-lg font-extrabold text-accent-strong">
                G{selectedSummary.activeMemberCount}
              </span>
              <div>
                <p className="text-base font-bold text-foreground">
                  {selectedSummary.displayTitle}
                </p>
                <p className="text-xs text-muted">
                  Grupo Codit · {selectedSummary.activeMemberCount} de{" "}
                  {MAX_GROUP_MEMBERS} pessoas · Voz e compartilhamento de tela
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenMembersModal}
                className="rounded-full border border-border bg-surface-muted px-3.5 py-1 text-xs font-semibold text-foreground hover:border-accent"
              >
                Ver participantes
              </button>
            </>
          ) : (
            <>
              <UserAvatar
                name={
                  selectedSummary.directPeer?.full_name ??
                  selectedSummary.displayTitle
                }
                username={selectedSummary.directPeer?.username}
                avatarUrl={selectedSummary.directPeer?.avatar_url}
                size="lg"
                className="rounded-full"
              />
              <div>
                <p className="text-base font-bold text-foreground">
                  {selectedSummary.displayTitle}
                </p>
                {selectedSummary.directPeer ? (
                  <p className="font-mono text-xs text-accent-strong">
                    @{selectedSummary.directPeer.username} · Codit
                  </p>
                ) : null}
              </div>
              {selectedSummary.directPeer ? (
                <Link
                  href={`/comunidade/perfil?u=${encodeURIComponent(selectedSummary.directPeer.username)}`}
                  className="rounded-full border border-border bg-surface-muted px-3.5 py-1 text-xs font-semibold text-foreground hover:border-accent"
                >
                  Ver perfil
                </Link>
              ) : null}
            </>
          )}
        </div>

        {hasMoreMessages ? (
          <div className="flex justify-center pb-3">
            <button
              type="button"
              disabled={loadingOlderMessages || !isOnline}
              onClick={onLoadOlderMessages}
              className="rounded-full border border-border bg-surface-muted px-3.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-accent disabled:opacity-60"
            >
              {loadingOlderMessages
                ? "Carregando mensagens anteriores..."
                : "Carregar mensagens anteriores"}
            </button>
          </div>
        ) : null}

        {loadingMessages && messages.length === 0 ? (
          <SkeletonList
            count={3}
            compact
            label="Carregando mensagens..."
            className="py-4"
          />
        ) : messages.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted">
            Envie um oi ou comece uma chamada de voz acima!
          </div>
        ) : (
          messages.map((item, index) => {
            const { message, sender, reactions, replyTo } = item;
            const prev = messages[index - 1]?.message;
            const next = messages[index + 1]?.message;
            const showDateDivider =
              !prev ||
              getDayKey(prev.created_at) !== getDayKey(message.created_at);

            if (message.message_type === "system") {
              return (
                <div key={message.id} className="space-y-2 py-1">
                  {showDateDivider ? (
                    <div className="flex justify-center py-2">
                      <span className="text-[11px] font-semibold text-muted">
                        {formatDateSeparatorLabel(message.created_at)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-center">
                    <span className="rounded-full border border-border bg-surface-muted px-3 py-1 text-[11px] text-muted">
                      {message.content}
                    </span>
                  </div>
                </div>
              );
            }

            const isOwn = message.sender_id === userId;
            const meta = message.metadata_json;
            const msgCreatedMs = Date.parse(message.created_at);
            const isDirectConversation =
              selectedSummary.conversation.kind === "direct";
            const directPeerMember = isDirectConversation
              ? selectedSummary.members.find(
                  (entry) => entry.member.user_id !== userId,
                )
              : null;
            const directPeerAllowsReceipt =
              directPeerMember?.profile.send_read_receipts !== false;
            const showDirectReadReceipt =
              isOwn &&
              isDirectConversation &&
              message.id === lastOwnMessageId &&
              directPeerAllowsReceipt &&
              Boolean(directPeerMember) &&
              !Number.isNaN(msgCreatedMs) &&
              Date.parse(directPeerMember!.member.last_read_at) >= msgCreatedMs;
            const isEditable =
              selectedSummary.canSendMessages &&
              canEditChatMessage(message, userId);
            const isEditing = editingMessageId === message.id;
            const isHighlighted = highlightedMessageId === message.id;

            const reactionCounts = new Map<
              ChatReactionEmoji,
              { count: number; byMe: boolean }
            >();
            for (const reaction of reactions ?? []) {
              const prevCount = reactionCounts.get(reaction.emoji) ?? {
                count: 0,
                byMe: false,
              };
              reactionCounts.set(reaction.emoji, {
                count: prevCount.count + 1,
                byMe: prevCount.byMe || reaction.user_id === userId,
              });
            }

            const prevSameSender =
              Boolean(prev) &&
              prev?.message_type === "text" &&
              message.message_type === "text" &&
              prev?.sender_id === message.sender_id &&
              !showDateDivider &&
              Math.abs(
                Date.parse(message.created_at) - Date.parse(prev.created_at),
              ) < 180_000;

            const nextSameSender =
              Boolean(next) &&
              next?.message_type === "text" &&
              message.message_type === "text" &&
              next?.sender_id === message.sender_id &&
              getDayKey(next.created_at) === getDayKey(message.created_at) &&
              Math.abs(
                Date.parse(next.created_at) - Date.parse(message.created_at),
              ) < 180_000;

            const bubbleRadius = isOwn
              ? `${prevSameSender ? "rounded-tr-md" : "rounded-tr-2xl"} ${
                  nextSameSender ? "rounded-br-md" : "rounded-br-2xl"
                } rounded-l-2xl`
              : `${prevSameSender ? "rounded-tl-md" : "rounded-tl-2xl"} ${
                  nextSameSender ? "rounded-bl-md" : "rounded-bl-2xl"
                } rounded-r-2xl`;

            return (
              <div
                key={message.id}
                data-message-id={message.id}
                className={`space-y-1 rounded-xl transition-colors ${
                  isHighlighted ? "bg-accent-soft/60 ring-1 ring-accent" : ""
                }`}
              >
                {showDateDivider ? (
                  <div className="flex justify-center py-2.5">
                    <span className="rounded-full bg-surface-muted/75 px-3 py-0.5 text-[11px] font-semibold text-muted">
                      {formatDateSeparatorLabel(message.created_at)}
                    </span>
                  </div>
                ) : null}

                <div
                  className={`group flex items-end gap-2 ${
                    isOwn ? "justify-end" : "justify-start"
                  } ${prevSameSender ? "mt-0.5" : "mt-2.5"}`}
                >
                  {!isOwn ? (
                    <div className="w-7 shrink-0">
                      {!nextSameSender ? (
                        <UserAvatar
                          name={sender?.full_name ?? "Amigo"}
                          username={sender?.username}
                          avatarUrl={sender?.avatar_url}
                          size="sm"
                          className="h-7 w-7 rounded-full"
                        />
                      ) : null}
                    </div>
                  ) : null}

                  <div
                    className={`max-w-[82%] space-y-1 sm:max-w-[68%] ${
                      isOwn ? "items-end" : "items-start"
                    } flex flex-col`}
                  >
                    {!isOwn &&
                    !prevSameSender &&
                    selectedSummary.conversation.kind === "group" ? (
                      <p className="px-2 text-[11px] font-semibold text-muted">
                        {sender?.full_name ?? "Participante"}{" "}
                        {sender?.username ? (
                          <span className="font-mono opacity-80">
                            @{sender.username}
                          </span>
                        ) : null}
                      </p>
                    ) : null}

                    {replyTo ? (
                      <button
                        type="button"
                        disabled={replyTo.isDeleted}
                        onClick={() => {
                          if (!replyTo.isDeleted) {
                            onScrollToMessage(replyTo.id);
                          }
                        }}
                        className={`w-full max-w-full rounded-lg border-l-2 border-accent bg-surface-muted/80 px-2.5 py-1 text-left text-[11px] transition-colors ${
                          replyTo.isDeleted
                            ? "cursor-default opacity-75"
                            : "hover:bg-surface-muted"
                        }`}
                      >
                        <p className="truncate font-semibold text-accent-strong">
                          {replyTo.isDeleted
                            ? "Mensagem original"
                            : (replyTo.senderName ?? "Participante")}
                        </p>
                        <p className="truncate text-muted">
                          {replyTo.isDeleted
                            ? "[Mensagem removida]"
                            : replyTo.content}
                        </p>
                      </button>
                    ) : null}

                    {message.message_type === "code" ? (
                      <CodeMessageBlock
                        code={message.content}
                        language={meta?.language ?? "javascript"}
                        filename={meta?.filename}
                        compact
                      />
                    ) : message.message_type === "image" ? (
                      <div
                        className={`p-2 ${bubbleRadius} ${
                          isOwn
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-muted text-foreground"
                        }`}
                      >
                        <ChatImageAttachment
                          storagePath={meta?.storage_path}
                          caption={message.content}
                        />
                      </div>
                    ) : message.message_type === "file" ? (
                      <div
                        className={`p-2 ${bubbleRadius} ${
                          isOwn
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-muted text-foreground"
                        }`}
                      >
                        <ChatFileAttachment
                          storagePath={meta?.storage_path}
                          filename={meta?.filename ?? message.content}
                          fileSize={meta?.file_size}
                          isOwn={isOwn}
                        />
                      </div>
                    ) : message.message_type === "audio" ? (
                      <div
                        className={`p-2 ${bubbleRadius} ${
                          isOwn
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-muted text-foreground"
                        }`}
                      >
                        <ChatAudioAttachment
                          storagePath={meta?.storage_path}
                          durationMs={meta?.duration_ms}
                          waveform={meta?.waveform}
                          isOwn={isOwn}
                        />
                      </div>
                    ) : message.message_type === "project_share" ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (meta?.project_id) {
                            onOpenSharedProject(meta.project_id);
                          }
                        }}
                        disabled={
                          !meta?.project_id ||
                          loadingSharedProjectId === meta?.project_id
                        }
                        className="w-full min-w-[230px] rounded-lg border border-border bg-surface-elevated p-3 text-left transition-colors hover:border-accent disabled:opacity-65"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-strong">
                            {meta?.project_language
                              ? (SANDBOX_LANGUAGE_LABELS[
                                  meta.project_language
                                ] ?? meta.project_language)
                              : "Mini-projeto"}
                          </span>
                          <span className="text-[10px] font-semibold text-accent-strong">
                            {loadingSharedProjectId === meta?.project_id
                              ? "Abrindo..."
                              : "Abrir preview"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-bold text-foreground">
                          {meta?.project_title ?? "Mini-projeto Sandbox"}
                        </p>
                        {meta?.project_description ? (
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                            {meta.project_description}
                          </p>
                        ) : null}
                        {message.content ? (
                          <p className="mt-1.5 text-xs text-foreground/85">
                            {message.content}
                          </p>
                        ) : null}
                      </button>
                    ) : isEditing ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          onSaveEdit(message.id);
                        }}
                        className="w-full min-w-[220px] space-y-1.5 rounded-xl border border-accent bg-surface p-2.5"
                      >
                        <textarea
                          rows={2}
                          maxLength={MAX_MESSAGE_LENGTH}
                          value={editingDraft}
                          onChange={(event) =>
                            onEditingDraftChange(event.target.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              onCancelEdit();
                            } else if (
                              event.key === "Enter" &&
                              !event.shiftKey
                            ) {
                              event.preventDefault();
                              onSaveEdit(message.id);
                            }
                          }}
                          aria-label="Editar texto da mensagem"
                          className="w-full resize-none rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={onCancelEdit}
                            className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-foreground"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            disabled={savingEdit || !editingDraft.trim()}
                            className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground disabled:opacity-50"
                          >
                            {savingEdit ? "Salvando..." : "Salvar"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div
                        className={`px-3.5 py-2 ${bubbleRadius} ${
                          isOwn
                            ? "bg-accent text-accent-foreground"
                            : "bg-surface-muted text-foreground"
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {message.content}
                        </p>
                      </div>
                    )}

                    {/* Reações existentes */}
                    {reactionCounts.size > 0 ? (
                      <div className="flex flex-wrap items-center gap-1 px-1">
                        {Array.from(reactionCounts.entries()).map(
                          ([emoji, info]) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => onToggleReaction(message.id, emoji)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${
                                info.byMe
                                  ? "border-accent bg-accent-soft text-accent-strong"
                                  : "border-border bg-surface text-foreground hover:border-accent"
                              }`}
                            >
                              <span>{emoji}</span>
                              <span className="font-semibold">{info.count}</span>
                            </button>
                          ),
                        )}
                      </div>
                    ) : null}

                    {/* Seletor rápido de reações */}
                    {openReactionPickerId === message.id ? (
                      <div className="flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2 py-1 ">
                        {CHAT_REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => onToggleReaction(message.id, emoji)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-sm transition-transform hover:scale-115 hover:bg-surface-muted"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    ) : null}

                    <div
                      className={`flex flex-wrap items-center gap-2 px-1.5 text-[10px] text-muted ${
                        nextSameSender && !showDirectReadReceipt
                          ? "opacity-0 transition-opacity group-hover:opacity-100"
                          : ""
                      }`}
                    >
                      <span>{formatShortTime(message.created_at)}</span>
                      {message.edited_at ? (
                        <span className="italic">(editada)</span>
                      ) : null}
                      {showDirectReadReceipt ? (
                        <span className="font-medium text-accent-strong">
                          Visto
                        </span>
                      ) : null}
                      {selectedSummary.canSendMessages ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onReplyToMessage(item)}
                            className="font-medium hover:text-foreground hover:underline"
                          >
                            Responder
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleReactionPicker(message.id)}
                            className="font-medium hover:text-foreground hover:underline"
                          >
                            Reagir
                          </button>
                        </>
                      ) : null}
                      {isEditable ? (
                        <button
                          type="button"
                          onClick={() => onStartEdit(item)}
                          className="font-medium hover:text-foreground hover:underline"
                        >
                          Editar
                        </button>
                      ) : null}
                      {isOwn ? (
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(message.id)}
                          className="font-medium hover:text-foreground hover:underline"
                        >
                          Apagar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReport({
                              targetType: "message",
                              targetId: message.id,
                              targetLabel: `Mensagem de ${sender?.full_name ?? "Participante"}`,
                              blockUserId: message.sender_id,
                            })
                          }
                          className="font-medium hover:text-[var(--status-error)] hover:underline"
                        >
                          Denunciar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {typingLabel ? (
          <div className="flex items-center gap-2 pl-9 pt-1">
            <span className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-3 py-1.5 text-[11px] font-medium text-muted">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" />
              <span>{typingLabel}</span>
            </span>
          </div>
        ) : null}
        <div ref={messagesEndRef} />
      </div>
    </>
  );
}
