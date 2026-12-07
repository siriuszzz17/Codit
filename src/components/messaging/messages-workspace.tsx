"use client";

import Link from "next/link";
import { emitAppToast } from "@/lib/app-toast";
import { ForwardMessageModal } from "@/components/messaging/workspace/forward-message-modal";
import { useSharedProjectViewer } from "@/components/messaging/workspace/use-shared-project-viewer";
import { useMessageSearch } from "@/components/messaging/workspace/use-message-search";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { OctopyBadge } from "@/components/brand/octopy-badge";
import { CreateGroupModal } from "@/components/messaging/create-group-modal";
import { GroupMembersModal } from "@/components/messaging/group-members-modal";
import { ConversationListSidebar } from "@/components/messaging/workspace/conversation-list-sidebar";
import { MessageComposer } from "@/components/messaging/workspace/message-composer";
import { MessageThreadPanel } from "@/components/messaging/workspace/message-thread-panel";
import {
  filterConversationsList,
  mergeLatestMessagePage,
  MESSAGE_PAGE_SIZE,
  type InboxFilter,
} from "@/components/messaging/workspace/messages-formatters";
import { NewDirectModal } from "@/components/messaging/workspace/new-direct-modal";
import { useConversationRealtime } from "@/components/messaging/workspace/use-conversation-realtime";
import { ProjectViewerModal } from "@/components/social/project-viewer-modal";
import { ReportBlockModal } from "@/components/social/report-block-modal";
import { SkeletonList } from "@/components/ui/skeleton";
import {
  emitMessagesChanged,
  emitOpenFriendshipsDrawer,
  subscribeFriendshipsChanged,
  subscribeMessagesChanged,
} from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import type {
  ChatReactionEmoji,
  ModerationTargetType,
  SandboxProjectRow,
} from "@/lib/supabase/database.types";
import { useIsOnline } from "@/lib/use-is-online";
import { useAuth } from "@/modules/auth/auth-provider";
import { MAX_GROUP_MEMBERS } from "@/modules/messaging/messaging-schemas";
import {
  addGroupMembers,
  createGroupConversation,
  editConversationMessage,
  getOrCreateDirectConversation,
  leaveOrRemoveGroupMember,
  listConversationMessages,
  listUserConversations,
  markConversationRead,
  MessagingServiceError,
  renameGroupConversation,
  sendAudioConversationMessage,
  sendCodeConversationMessage,
  sendConversationMessage,
  sendFileConversationMessage,
  sendImageConversationMessage,
  sendProjectShareConversationMessage,
  setConversationPinnedMessage,
  softDeleteConversationMessage,
  toggleMessageReaction,
  type ChatMessageItem,
  type ConversationSummary,
} from "@/modules/messaging/messaging-service";
import {
  enqueueChatOutboxItem,
  flushChatOutbox,
  isNetworkSendError,
  readChatOutbox,
  removeChatOutboxItem,
  type ChatOutboxItem,
} from "@/modules/messaging/chat-outbox";
import { useVoiceCall } from "@/modules/messaging/voice-call-provider";
import type { VoiceRecordingResult } from "@/modules/messaging/voice-recorder";
import { useNotificationsOptional } from "@/modules/notifications/notifications-provider";
import { listUserSandboxProjects } from "@/modules/sandbox/sandbox-project-service";
import {
  listUserFriendships,
  type FriendshipListItem,
} from "@/modules/social/social-service";

export function MessagesWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedConversationId = searchParams.get("c");
  const requestedDirectFriendId = searchParams.get("dm");

  const isOnline = useIsOnline();
  const { user, profile, isLoading: isAuthLoading, isConfigured } = useAuth();
  const userId = user?.id ?? null;

  const {
    activeCall,
    callError,
    isJoiningCall,
    isOutgoingRinging,
    ringingDeadlineMs,
    joinVoiceCall,
    leaveVoiceCall,
    toggleMute,
    toggleDeafen,
    toggleCamera,
    switchCamera,
    toggleScreenShare,
    retryMicrophone,
    clearCallError,
  } = useVoiceCall();
  const notifications = useNotificationsOptional();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [friends, setFriends] = useState<FriendshipListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    requestedConversationId,
  );
  const [mobileView, setMobileView] = useState<"list" | "thread">(
    requestedConversationId || requestedDirectFriendId ? "thread" : "list",
  );

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [conversationFilter, setConversationFilter] = useState("");
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>("all");
  const [messageInput, setMessageInput] = useState("");
  const [showEmojiTray, setShowEmojiTray] = useState(false);

  const [isInitialLoading, setIsInitialLoading] =
    useState<boolean>(isConfigured);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [creatingDirect, setCreatingDirect] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const [newDirectModalOpen, setNewDirectModalOpen] = useState(false);
  const [newDirectSearch, setNewDirectSearch] = useState("");
  const [createGroupModalOpen, setCreateGroupModalOpen] = useState(false);
  const [membersModalOpen, setMembersModalOpen] = useState(false);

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
  const [openReactionPickerId, setOpenReactionPickerId] = useState<
    string | null
  >(null);
  const [replyTarget, setReplyTarget] = useState<ChatMessageItem | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<
    string | null
  >(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [forwardItem, setForwardItem] = useState<ChatMessageItem | null>(null);
  const [forwarding, setForwarding] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: ModerationTargetType;
    targetId: string;
    targetLabel: string;
    blockUserId?: string | undefined;
  } | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const skipNextAutoScrollRef = useRef(false);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handledDmRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const conversationsRef = useRef<ConversationSummary[]>([]);
  const messagesConversationIdRef = useRef<string | null>(null);
  const seenConversationIdsRef = useRef<Set<string>>(new Set());

  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [permissionGrantMissing, setPermissionGrantMissing] = useState(false);

  useEffect(() => {
    conversationsRef.current = conversations;
    // Quem foi removido de um grupo (ou saiu em outro dispositivo) deixa de ver
    // a conversa na lista: fecha o painel para encerrar o canal em tempo real.
    // Só vale para conversas que já apareceram na lista, para não fechar um
    // grupo recém-criado antes de a lista ser recarregada.
    if (
      selectedId &&
      seenConversationIdsRef.current.has(selectedId) &&
      !conversations.some((item) => item.conversation.id === selectedId)
    ) {
      seenConversationIdsRef.current.delete(selectedId);
      void Promise.resolve().then(() => setSelectedId(null));
    }
    for (const item of conversations) {
      seenConversationIdsRef.current.add(item.conversation.id);
    }
  }, [conversations, selectedId]);

  const refreshWorkspace = useCallback(async () => {
    if (!userId || !isConfigured) {
      setConversations([]);
      setFriends([]);
      setIsInitialLoading(false);
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      setIsInitialLoading(false);
      return;
    }

    try {
      const [conversationsData, friendshipsBundle] = await Promise.all([
        listUserConversations(userId, client),
        listUserFriendships(userId, client),
      ]);

      setConversations(conversationsData);
      setFriends(friendshipsBundle.friends);
      setWorkspaceError(null);
      setMigrationMissing(false);
      setPermissionGrantMissing(false);
    } catch (error) {
      if (error instanceof MessagingServiceError) {
        setPermissionGrantMissing(error.isPermissionGrantMissing);
        setMigrationMissing(
          error.isMigrationMissing && !error.isPermissionGrantMissing,
        );
      }
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar suas mensagens.",
      );
    } finally {
      setIsInitialLoading(false);
    }
  }, [isConfigured, userId]);

  useEffect(() => {
    if (!isConfigured || isAuthLoading) {
      return;
    }

    void Promise.resolve().then(() => refreshWorkspace());
    const unsubFriends = subscribeFriendshipsChanged(() => {
      void refreshWorkspace();
    });
    const unsubMessages = subscribeMessagesChanged(() => {
      void refreshWorkspace();
    });

    return () => {
      unsubFriends();
      unsubMessages();
    };
  }, [isAuthLoading, isConfigured, refreshWorkspace]);

  useEffect(() => {
    if (requestedConversationId) {
      void Promise.resolve().then(() => {
        setSelectedId(requestedConversationId);
        setMobileView("thread");
      });
    }
  }, [requestedConversationId]);

  useEffect(() => {
    if (
      !requestedDirectFriendId ||
      !userId ||
      !isConfigured ||
      isAuthLoading ||
      handledDmRef.current === requestedDirectFriendId
    ) {
      return;
    }

    handledDmRef.current = requestedDirectFriendId;
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    void getOrCreateDirectConversation(userId, requestedDirectFriendId, client)
      .then(async (conversationId) => {
        await refreshWorkspace();
        setSelectedId(conversationId);
        setMobileView("thread");
        router.replace(`/mensagens?c=${encodeURIComponent(conversationId)}`);
      })
      .catch((error) => {
        setWorkspaceError(
          error instanceof Error
            ? error.message
            : "Não foi possível abrir a conversa com este amigo.",
        );
      });
  }, [
    isAuthLoading,
    isConfigured,
    refreshWorkspace,
    requestedDirectFriendId,
    router,
    userId,
  ]);

  const selectedSummary = useMemo(
    () =>
      conversations.find((item) => item.conversation.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const {
    searchOpen,
    searchQuery,
    setSearchQuery,
    searchResults,
    searchingMessages,
    handleSearchMessages,
    toggleSearch,
  } = useMessageSearch({
    userId,
    conversationId: selectedSummary?.conversation.id ?? null,
    isOnline,
    onError: setWorkspaceError,
  });

  const {
    viewingSharedProject,
    setViewingSharedProject,
    loadingSharedProjectId,
    handleOpenSharedProject,
  } = useSharedProjectViewer(userId, setWorkspaceError);

  const lastOwnMessageId = useMemo(() => {
    if (!userId) {
      return null;
    }
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i]?.message;
      if (msg && msg.message_type !== "system" && msg.sender_id === userId) {
        return msg.id;
      }
    }
    return null;
  }, [messages, userId]);

  useEffect(() => {
    notifications?.setActiveViewedConversationId(
      selectedSummary?.conversation.id ?? null,
    );
    return () => {
      notifications?.setActiveViewedConversationId(null);
    };
  }, [notifications, selectedSummary?.conversation.id]);

  const loadSelectedMessages = useCallback(
    async (
      conversationId: string,
      options?: { mode?: "replace" | "merge" },
    ) => {
      if (!userId || !isConfigured) {
        return;
      }
      const client = getSupabaseClient();
      if (!client) {
        return;
      }

      // "merge" (ressincronização em tempo real) substitui só a página mais
      // recente e preserva as mensagens antigas já carregadas pelo scroll.
      const merge =
        options?.mode === "merge" &&
        messagesConversationIdRef.current === conversationId;
      if (!merge) {
        setLoadingMessages(true);
      }
      try {
        const items = await listConversationMessages(
          userId,
          conversationId,
          { limit: MESSAGE_PAGE_SIZE },
          client,
        );
        if (merge) {
          setMessages((current) =>
            mergeLatestMessagePage(current, items, MESSAGE_PAGE_SIZE),
          );
        } else {
          messagesConversationIdRef.current = conversationId;
          setMessages(items);
          setHasMoreMessages(items.length >= MESSAGE_PAGE_SIZE);
        }
        // Recibo de leitura só quando a pessoa está de fato vendo a conversa.
        if (
          typeof document !== "undefined" &&
          document.visibilityState !== "visible"
        ) {
          return;
        }
        await markConversationRead(userId, conversationId, client).catch(
          () => false,
        );
        setConversations((current) =>
          current.map((item) =>
            item.conversation.id === conversationId
              ? { ...item, unreadCount: 0 }
              : item,
          ),
        );
      } catch (error) {
        setWorkspaceError(
          error instanceof Error
            ? error.message
            : "Não foi possível carregar as mensagens desta conversa.",
        );
      } finally {
        if (!merge) {
          setLoadingMessages(false);
        }
      }
    },
    [isConfigured, userId],
  );

  const loadOlderMessages = useCallback(async () => {
    if (
      !userId ||
      !selectedId ||
      !isConfigured ||
      loadingOlderMessages ||
      !hasMoreMessages ||
      messages.length === 0
    ) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const oldest = messages[0];
    if (!oldest) {
      return;
    }

    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;

    setLoadingOlderMessages(true);
    try {
      const older = await listConversationMessages(
        userId,
        selectedId,
        {
          limit: MESSAGE_PAGE_SIZE,
          before: {
            createdAt: oldest.message.created_at,
            id: oldest.message.id,
          },
        },
        client,
      );

      setHasMoreMessages(older.length >= MESSAGE_PAGE_SIZE);
      if (older.length > 0) {
        skipNextAutoScrollRef.current = true;
        setMessages((current) => {
          const existingIds = new Set(current.map((item) => item.message.id));
          const uniqueOlder = older.filter(
            (item) => !existingIds.has(item.message.id),
          );
          return [...uniqueOlder, ...current];
        });

        requestAnimationFrame(() => {
          const el = messagesContainerRef.current;
          if (el) {
            el.scrollTop = el.scrollHeight - prevScrollHeight + prevScrollTop;
          }
        });
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar mensagens anteriores.",
      );
    } finally {
      setLoadingOlderMessages(false);
    }
  }, [
    hasMoreMessages,
    isConfigured,
    loadingOlderMessages,
    messages,
    selectedId,
    userId,
  ]);

  const handleResetEmptyConversation = useCallback(() => {
    messagesConversationIdRef.current = null;
    setMessages([]);
  }, []);

  const { typingLabel, broadcastMessageUpdate, broadcastTyping } =
    useConversationRealtime({
      selectedId,
      userId,
      isConfigured,
      isOnline,
      conversationsRef,
      loadSelectedMessages,
      refreshWorkspace,
      onResetEmptyConversation: handleResetEmptyConversation,
    });

  const [outbox, setOutbox] = useState<ChatOutboxItem[]>([]);
  const flushingOutboxRef = useRef(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setOutbox(userId ? readChatOutbox(userId) : []);
    });
  }, [userId]);

  // Ao reconectar (ou ao abrir com fila pendente), envia a fila em ordem.
  useEffect(() => {
    if (
      !userId ||
      !isOnline ||
      !isConfigured ||
      outbox.length === 0 ||
      flushingOutboxRef.current
    ) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    flushingOutboxRef.current = true;
    void flushChatOutbox(userId, async (item) => {
      await sendConversationMessage(
        userId,
        item.conversationId,
        item.content,
        client,
        item.replyToMessageId
          ? { replyToMessageId: item.replyToMessageId }
          : undefined,
      );
    })
      .then((result) => {
        setOutbox(result.remaining);
        if (result.dropped.length > 0) {
          setWorkspaceError(
            result.dropped.length === 1
              ? "Uma mensagem da fila foi recusada e não foi enviada."
              : `${result.dropped.length} mensagens da fila foram recusadas e não foram enviadas.`,
          );
        }
        if (result.sent > 0) {
          broadcastMessageUpdate();
          if (selectedId) {
            void loadSelectedMessages(selectedId, { mode: "merge" });
          }
          void refreshWorkspace();
          emitMessagesChanged();
        }
      })
      .finally(() => {
        flushingOutboxRef.current = false;
      });
  }, [
    broadcastMessageUpdate,
    isConfigured,
    isOnline,
    loadSelectedMessages,
    outbox.length,
    refreshWorkspace,
    selectedId,
    userId,
  ]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      setReplyTarget(null);
      setEditingMessageId(null);
      setEditingDraft("");
      setHasMoreMessages(false);
    });
  }, [selectedId]);

  useEffect(() => {
    if (skipNextAutoScrollRef.current) {
      skipNextAutoScrollRef.current = false;
      return;
    }
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedId]);

  const totalUnreadCount = useMemo(
    () => conversations.reduce((sum, item) => sum + item.unreadCount, 0),
    [conversations],
  );

  const filteredConversations = useMemo(
    () =>
      filterConversationsList(conversations, inboxFilter, conversationFilter),
    [conversationFilter, conversations, inboxFilter],
  );

  const filteredDirectFriends = useMemo(() => {
    const query = newDirectSearch.trim().toLowerCase().replace(/^@+/, "");
    if (!query) {
      return friends;
    }
    return friends.filter(
      ({ profile: friendProfile }) =>
        friendProfile.username.toLowerCase().includes(query) ||
        friendProfile.full_name.toLowerCase().includes(query),
    );
  }, [friends, newDirectSearch]);

  async function handleStartDirectConversation(friendId: string) {
    if (!userId || !isOnline) {
      setWorkspaceError("Conecte-se à internet para iniciar uma conversa.");
      return;
    }

    const existingDm = conversations.find(
      (item) =>
        item.conversation.kind === "direct" && item.directPeer?.id === friendId,
    );
    if (existingDm) {
      setNewDirectModalOpen(false);
      setSelectedId(existingDm.conversation.id);
      setMobileView("thread");
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setCreatingDirect(true);
    setWorkspaceError(null);
    try {
      const conversationId = await getOrCreateDirectConversation(
        userId,
        friendId,
        client,
      );
      setNewDirectModalOpen(false);
      await refreshWorkspace();
      setSelectedId(conversationId);
      setMobileView("thread");
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível abrir a conversa com este amigo.",
      );
    } finally {
      setCreatingDirect(false);
    }
  }

  async function handleCreateGroup(title: string, memberIds: string[]) {
    if (!userId || !isOnline) {
      setWorkspaceError("Conecte-se à internet para criar um grupo.");
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setCreatingGroup(true);
    setWorkspaceError(null);
    try {
      const groupId = await createGroupConversation(
        userId,
        { title, memberIds },
        client,
      );
      setCreateGroupModalOpen(false);
      await refreshWorkspace();
      setSelectedId(groupId);
      setMobileView("thread");
      emitMessagesChanged();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível criar o grupo.",
      );
    } finally {
      setCreatingGroup(false);
    }
  }

  function handleMessageInputChange(nextValue: string) {
    setMessageInput(nextValue);
    if (profile?.username && nextValue.trim()) {
      broadcastTyping(profile.username);
    }
  }

  async function sendTextPayload(rawContent: string, clearComposer: boolean) {
    if (!userId || !selectedSummary || sendingMessage) {
      return;
    }

    const trimmed = rawContent.trim();
    if (!trimmed) {
      return;
    }

    const activeReply = replyTarget;
    const conversationId = selectedSummary.conversation.id;
    // Sem rede, a mensagem vai para a fila local e sai quando a conexão voltar.
    const queueForLater = () => {
      setOutbox(
        enqueueChatOutboxItem(userId, {
          conversationId,
          content: trimmed,
          replyToMessageId: activeReply?.message.id ?? null,
        }),
      );
      if (clearComposer) {
        setMessageInput("");
        setShowEmojiTray(false);
        setReplyTarget(null);
      }
    };

    if (!isOnline) {
      queueForLater();
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setSendingMessage(true);
    setWorkspaceError(null);
    try {
      const created = await sendConversationMessage(
        userId,
        selectedSummary.conversation.id,
        trimmed,
        client,
        activeReply ? { replyToMessageId: activeReply.message.id } : undefined,
      );
      if (clearComposer) {
        setMessageInput("");
        setShowEmojiTray(false);
        setReplyTarget(null);
      }
      const createdWithReply: ChatMessageItem = activeReply
        ? {
            ...created,
            replyTo: {
              id: activeReply.message.id,
              senderId: activeReply.message.sender_id,
              senderName: activeReply.sender?.full_name ?? null,
              content: activeReply.message.content,
              messageType: activeReply.message.message_type,
              isDeleted: false,
            },
          }
        : created;
      setMessages((current) => [...current, createdWithReply]);

      broadcastMessageUpdate();
      await refreshWorkspace();
      emitMessagesChanged();
    } catch (error) {
      if (isNetworkSendError(error)) {
        queueForLater();
        return;
      }
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar a mensagem.",
      );
    } finally {
      setSendingMessage(false);
    }
  }

  function handleCancelPendingMessage(clientId: string) {
    if (!userId) {
      return;
    }
    setOutbox(removeChatOutboxItem(userId, clientId));
  }

  async function handleSendMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    await sendTextPayload(messageInput, true);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSendMessage();
    }
  }

  function handleInsertEmoji(emoji: string) {
    setMessageInput((current) => `${current}${emoji}`);
    setShowEmojiTray(false);
    composerRef.current?.focus();
  }

  async function handleDeleteMessage(messageId: string) {
    if (!userId || !isOnline) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    try {
      const deleted = await softDeleteConversationMessage(
        userId,
        messageId,
        client,
      );
      if (deleted) {
        setMessages((current) =>
          current
            .filter((item) => item.message.id !== messageId)
            .map((item) =>
              item.message.reply_to_message_id === messageId
                ? {
                    ...item,
                    replyTo: {
                      id: messageId,
                      senderId: item.replyTo?.senderId ?? null,
                      senderName: item.replyTo?.senderName ?? null,
                      content: "[Mensagem removida]",
                      messageType: "text",
                      isDeleted: true,
                    },
                  }
                : item,
            ),
        );
        if (editingMessageId === messageId) {
          setEditingMessageId(null);
          setEditingDraft("");
        }
        if (replyTarget?.message.id === messageId) {
          setReplyTarget(null);
        }
        await refreshWorkspace();
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível apagar esta mensagem.",
      );
    }
  }

  async function handleForwardMessage(conversationId: string) {
    if (!userId || !forwardItem || !isOnline) return;
    const client = getSupabaseClient();
    if (!client) return;
    const source = forwardItem.message;
    setForwarding(true);
    setWorkspaceError(null);
    try {
      if (source.message_type === "code") {
        await sendCodeConversationMessage(
          userId,
          conversationId,
          {
            code: source.content,
            ...(source.metadata_json?.language
              ? { language: source.metadata_json.language }
              : {}),
            ...(source.metadata_json?.filename
              ? { filename: source.metadata_json.filename }
              : {}),
          },
          client,
        );
      } else {
        await sendConversationMessage(
          userId,
          conversationId,
          source.content,
          client,
        );
      }
      setForwardItem(null);
      await refreshWorkspace();
      emitMessagesChanged();
      emitAppToast({
        tone: "success",
        title: "Mensagem encaminhada",
        detail: "A mensagem foi enviada para a conversa escolhida.",
        durationMs: 2500,
      });
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível encaminhar a mensagem.",
      );
    } finally {
      setForwarding(false);
    }
  }

  async function handlePinMessage(messageId: string | null) {
    const conversationId = selectedSummary?.conversation.id;
    if (!userId || !isOnline || !conversationId) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    try {
      await setConversationPinnedMessage(
        userId,
        conversationId,
        messageId,
        client,
      );
      await refreshWorkspace();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível fixar esta mensagem.",
      );
    }
  }

  function handleStartEditMessage(item: ChatMessageItem) {
    setEditingMessageId(item.message.id);
    setEditingDraft(item.message.content);
    setWorkspaceError(null);
  }

  async function handleSaveMessageEdit(messageId: string) {
    if (!userId || !isOnline || savingEdit) {
      return;
    }
    const trimmed = editingDraft.trim();
    if (!trimmed) {
      setWorkspaceError("A mensagem não pode ficar vazia.");
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    setSavingEdit(true);
    setWorkspaceError(null);
    try {
      const updated = await editConversationMessage(
        userId,
        messageId,
        trimmed,
        client,
      );
      setMessages((current) =>
        current.map((item) => {
          if (item.message.id === messageId) {
            return { ...item, message: updated };
          }
          if (item.replyTo?.id === messageId && !item.replyTo.isDeleted) {
            return {
              ...item,
              replyTo: { ...item.replyTo, content: updated.content },
            };
          }
          return item;
        }),
      );
      setEditingMessageId(null);
      setEditingDraft("");
      broadcastMessageUpdate();
      await refreshWorkspace();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível editar esta mensagem.",
      );
    } finally {
      setSavingEdit(false);
    }
  }

  function scrollToMessage(targetMessageId: string) {
    const container = messagesContainerRef.current;
    const node = container?.querySelector<HTMLElement>(
      `[data-message-id="${targetMessageId}"]`,
    );
    if (!node) {
      setWorkspaceError(
        "A mensagem original é mais antiga. Role para cima para carregar o histórico.",
      );
      return;
    }
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(targetMessageId);
    if (highlightTimerRef.current !== null) {
      clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedMessageId((cur) => (cur === targetMessageId ? null : cur));
    }, 1800);
  }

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
      const createdWithReply: ChatMessageItem = activeReply
        ? {
            ...created,
            replyTo: {
              id: activeReply.message.id,
              senderId: activeReply.message.sender_id,
              senderName: activeReply.sender?.full_name ?? null,
              content: activeReply.message.content,
              messageType: activeReply.message.message_type,
              isDeleted: false,
            },
          }
        : created;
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
      const createdWithReply: ChatMessageItem = activeReply
        ? {
            ...created,
            replyTo: {
              id: activeReply.message.id,
              senderId: activeReply.message.sender_id,
              senderName: activeReply.sender?.full_name ?? null,
              content: activeReply.message.content,
              messageType: activeReply.message.message_type,
              isDeleted: false,
            },
          }
        : created;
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

  async function handleToggleReaction(
    messageId: string,
    emoji: ChatReactionEmoji,
  ) {
    if (!userId || !isOnline) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const targetItem = messages.find((item) => item.message.id === messageId);
    const existing = targetItem?.reactions ?? [];
    const alreadyReacted = existing.some(
      (r) => r.user_id === userId && r.emoji === emoji,
    );

    setOpenReactionPickerId(null);
    try {
      await toggleMessageReaction(
        userId,
        messageId,
        emoji,
        alreadyReacted,
        client,
      );
      setMessages((current) =>
        current.map((item) => {
          if (item.message.id !== messageId) {
            return item;
          }
          const list = item.reactions ?? [];
          const nextReactions = alreadyReacted
            ? list.filter((r) => !(r.user_id === userId && r.emoji === emoji))
            : [
                ...list,
                {
                  message_id: messageId,
                  user_id: userId,
                  emoji,
                  created_at: new Date().toISOString(),
                },
              ];
          return { ...item, reactions: nextReactions };
        }),
      );
      broadcastMessageUpdate();
    } catch (error) {
      setWorkspaceError(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar a reação.",
      );
    }
  }

  if (!isConfigured) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
        <div className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] p-6 text-sm text-foreground">
          <h1 className="text-lg font-bold">Mensagens indisponíveis</h1>
          <p className="mt-1 text-xs text-muted sm:text-sm">
            Configure{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> e{" "}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> no{" "}
            <code className="font-mono">.env.local</code> para habilitar o chat
            entre amigos, grupos e chamadas de voz.
          </p>
        </div>
      </main>
    );
  }

  if (isAuthLoading || isInitialLoading) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-10">
        <SkeletonList count={4} label="Carregando suas mensagens..." />
      </main>
    );
  }

  if (!userId) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <section className="space-y-4 rounded-lg border border-border bg-surface p-7 text-center ">
          <div className="flex justify-center">
            <OctopyBadge
              size={64}
              variant="headphones"
              decorative={false}
              className="rounded-lg "
            />
          </div>
          <h1 className="text-xl font-bold text-foreground sm:text-2xl">
            Mensagens, Grupos e Voz no Codit
          </h1>
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-muted">
            Entre na sua conta para conversar com seus amigos aceitos, criar
            grupos de até {MAX_GROUP_MEMBERS} pessoas e fazer chamadas de voz
            com compartilhamento de tela.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/auth"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground hover:opacity-90"
            >
              Entrar / Criar conta
            </Link>
            <Link
              href="/comunidade"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface-muted px-4 py-2.5 text-sm font-semibold text-foreground hover:border-accent"
            >
              Explorar Comunidade
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const activeCallInSelected =
    selectedSummary &&
    activeCall?.conversationId === selectedSummary.conversation.id
      ? activeCall
      : null;

  return (
    <main className="codit-messages-viewport flex w-full flex-col overflow-hidden px-0 py-0">
      {(permissionGrantMissing || migrationMissing) && (
        <div
          role="alert"
          className="mx-3 my-2 space-y-1 rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] p-3.5 text-xs text-foreground sm:mx-0"
        >
          <p className="font-bold">
            {permissionGrantMissing
              ? "Permissões SQL pendentes no Supabase (código 42501)"
              : "Migração do sistema de mensagens pendente no Supabase"}
          </p>
          <p className="text-muted">
            Execute{" "}
            <code className="font-mono text-foreground">
              supabase/migrations/20261124000002_add_embedded_messaging.sql
            </code>{" "}
            no SQL Editor do Supabase e atualize a página.
          </p>
        </div>
      )}

      {workspaceError && !migrationMissing && !permissionGrantMissing ? (
        <div
          role="alert"
          className="mx-3 my-2 flex items-center justify-between gap-3 rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/10 px-4 py-2.5 text-xs font-medium text-foreground sm:mx-0"
        >
          <span>{workspaceError}</span>
          <button
            type="button"
            onClick={() => setWorkspaceError(null)}
            className="shrink-0 font-semibold text-accent-strong hover:underline"
          >
            Fechar
          </button>
        </div>
      ) : null}

      {callError && !activeCallInSelected ? (
        <div
          role="alert"
          className="mx-3 my-2 flex items-center justify-between gap-3 rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-medium text-foreground sm:mx-0"
        >
          <span>{callError}</span>
          <button
            type="button"
            onClick={clearCallError}
            className="shrink-0 font-semibold text-accent-strong hover:underline"
          >
            Fechar
          </button>
        </div>
      ) : null}

      <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface md:grid md:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)]">
        <ConversationListSidebar
          username={profile?.username ?? null}
          totalUnreadCount={totalUnreadCount}
          friends={friends}
          filteredConversations={filteredConversations}
          selectedId={selectedId}
          activeCallConversationId={activeCall?.conversationId ?? null}
          mobileView={mobileView}
          hasSelectedSummary={Boolean(selectedSummary)}
          conversationFilter={conversationFilter}
          inboxFilter={inboxFilter}
          creatingDirect={creatingDirect}
          isOnline={isOnline}
          isConversationMuted={(conversationId) =>
            notifications?.isConversationMuted(conversationId) ?? false
          }
          onConversationFilterChange={setConversationFilter}
          onInboxFilterChange={setInboxFilter}
          onOpenCreateGroup={() => setCreateGroupModalOpen(true)}
          onOpenNewDirect={() => setNewDirectModalOpen(true)}
          onStartDirectConversation={(friendId) =>
            void handleStartDirectConversation(friendId)
          }
          onSelectConversation={(conversationId) => {
            setSelectedId(conversationId);
            setMobileView("thread");
          }}
        />

        <div
          className={`flex min-h-0 flex-1 flex-col ${
            mobileView === "list" || !selectedSummary
              ? "hidden md:flex"
              : "flex"
          }`}
        >
          {!selectedSummary ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3.5 p-8 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-border bg-surface-muted/60">
                <OctopyBadge
                  size={52}
                  variant="happy"
                  decorative={false}
                  className="rounded-full"
                />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-foreground">
                  Suas mensagens no Codit
                </h2>
                <p className="max-w-sm text-xs leading-relaxed text-muted sm:text-sm">
                  Envie mensagens diretas aos seus amigos, crie grupos de até{" "}
                  {MAX_GROUP_MEMBERS} pessoas e faça chamadas de voz com
                  compartilhamento de tela.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setNewDirectModalOpen(true)}
                  className="inline-flex min-h-10 items-center justify-center rounded-full bg-accent px-5 py-2 text-xs font-semibold text-accent-foreground hover:opacity-90"
                >
                  Enviar mensagem
                </button>
                <button
                  type="button"
                  onClick={() => setCreateGroupModalOpen(true)}
                  className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-surface-muted px-5 py-2 text-xs font-semibold text-foreground hover:border-accent"
                >
                  Criar grupo
                </button>
              </div>
            </div>
          ) : (
            <>
              <MessageThreadPanel
                pendingMessages={outbox.filter(
                  (item) => item.conversationId === selectedId,
                )}
                onCancelPendingMessage={handleCancelPendingMessage}
                userId={userId}
                selectedSummary={selectedSummary}
                isOnline={isOnline}
                messages={messages}
                lastOwnMessageId={lastOwnMessageId}
                loadingMessages={loadingMessages}
                hasMoreMessages={hasMoreMessages}
                loadingOlderMessages={loadingOlderMessages}
                typingLabel={typingLabel}
                searchOpen={searchOpen}
                searchQuery={searchQuery}
                searchingMessages={searchingMessages}
                searchResults={searchResults}
                isConversationMuted={
                  notifications?.isConversationMuted(
                    selectedSummary.conversation.id,
                  ) ?? false
                }
                hasNotifications={Boolean(notifications)}
                activeCallInSelected={activeCallInSelected}
                callError={callError}
                isJoiningCall={isJoiningCall}
                isOutgoingRinging={isOutgoingRinging}
                ringingDeadlineMs={ringingDeadlineMs}
                editingMessageId={editingMessageId}
                editingDraft={editingDraft}
                savingEdit={savingEdit}
                highlightedMessageId={highlightedMessageId}
                openReactionPickerId={openReactionPickerId}
                loadingSharedProjectId={loadingSharedProjectId}
                messagesContainerRef={messagesContainerRef}
                messagesEndRef={messagesEndRef}
                onBackToList={() => setMobileView("list")}
                onToggleSearch={toggleSearch}
                onSearchQueryChange={setSearchQuery}
                onSubmitSearch={(event) => void handleSearchMessages(event)}
                onToggleConversationMute={() =>
                  notifications?.toggleConversationMute(
                    selectedSummary.conversation.id,
                  )
                }
                onJoinVoiceCall={(options) =>
                  void joinVoiceCall(selectedSummary, options)
                }
                onLeaveVoiceCall={leaveVoiceCall}
                onToggleMute={toggleMute}
                onToggleDeafen={toggleDeafen}
                onToggleCamera={toggleCamera}
                onSwitchCamera={switchCamera}
                onToggleScreenShare={toggleScreenShare}
                onRetryMicrophone={retryMicrophone}
                onDismissCallError={clearCallError}
                onOpenMembersModal={() => setMembersModalOpen(true)}
                onOpenReport={setReportTarget}
                onLoadOlderMessages={() => void loadOlderMessages()}
                onScrollToMessage={scrollToMessage}
                onOpenSharedProject={(projectId) =>
                  void handleOpenSharedProject(projectId)
                }
                onEditingDraftChange={setEditingDraft}
                onCancelEdit={() => {
                  setEditingMessageId(null);
                  setEditingDraft("");
                }}
                onSaveEdit={(messageId) =>
                  void handleSaveMessageEdit(messageId)
                }
                onStartEdit={handleStartEditMessage}
                onReplyToMessage={(item) => {
                  setReplyTarget(item);
                  composerRef.current?.focus();
                }}
                onToggleReactionPicker={(messageId) =>
                  setOpenReactionPickerId((cur) =>
                    cur === messageId ? null : messageId,
                  )
                }
                onToggleReaction={(messageId, emoji) =>
                  void handleToggleReaction(messageId, emoji)
                }
                onDeleteMessage={(messageId) =>
                  void handleDeleteMessage(messageId)
                }
                onPinMessage={(messageId) => void handlePinMessage(messageId)}
                onForwardMessage={setForwardItem}
              />

              <MessageComposer
                selectedSummary={selectedSummary}
                isOnline={isOnline}
                sendingMessage={sendingMessage}
                messageInput={messageInput}
                showEmojiTray={showEmojiTray}
                codeComposerOpen={codeComposerOpen}
                codeLanguage={codeLanguage}
                codeFilename={codeFilename}
                codeContent={codeContent}
                projectPickerOpen={projectPickerOpen}
                loadingMyProjects={loadingMyProjects}
                myProjects={myProjects}
                voiceRecorderOpen={voiceRecorderOpen}
                uploadingImage={uploadingImage}
                uploadingFile={uploadingFile}
                uploadingAudio={uploadingAudio}
                replyTarget={replyTarget}
                imageInputRef={imageInputRef}
                fileInputRef={fileInputRef}
                composerRef={composerRef}
                onMessageInputChange={handleMessageInputChange}
                onComposerKeyDown={handleComposerKeyDown}
                onSendMessage={(event) => void handleSendMessage(event)}
                onToggleEmojiTray={() => {
                  setCodeComposerOpen(false);
                  setProjectPickerOpen(false);
                  setShowEmojiTray((prev) => !prev);
                }}
                onInsertEmoji={handleInsertEmoji}
                onToggleCodeComposer={() => {
                  setShowEmojiTray(false);
                  setProjectPickerOpen(false);
                  setCodeComposerOpen((prev) => !prev);
                }}
                onCloseCodeComposer={() => setCodeComposerOpen(false)}
                onCodeLanguageChange={setCodeLanguage}
                onCodeFilenameChange={setCodeFilename}
                onCodeContentChange={setCodeContent}
                onSendCodeMessage={(event) => void handleSendCodeMessage(event)}
                onOpenProjectPicker={() => void handleOpenProjectPicker()}
                onCloseProjectPicker={() => setProjectPickerOpen(false)}
                onShareProject={(proj) => void handleShareProject(proj)}
                onToggleVoiceRecorder={() => {
                  setShowEmojiTray(false);
                  setCodeComposerOpen(false);
                  setProjectPickerOpen(false);
                  setVoiceRecorderOpen((prev) => !prev);
                }}
                onCancelVoiceRecorder={() => setVoiceRecorderOpen(false)}
                onSendVoiceRecording={handleSendVoiceRecording}
                onCancelReply={() => setReplyTarget(null)}
                onImageFileSelected={(file) =>
                  void handleImageFileSelected(file)
                }
                onAttachmentFileSelected={(file) =>
                  void handleAttachmentFileSelected(file)
                }
              />
            </>
          )}
        </div>
      </section>

      <NewDirectModal
        isOpen={newDirectModalOpen}
        friends={friends}
        filteredDirectFriends={filteredDirectFriends}
        newDirectSearch={newDirectSearch}
        creatingDirect={creatingDirect}
        isOnline={isOnline}
        onClose={() => setNewDirectModalOpen(false)}
        onSearchChange={setNewDirectSearch}
        onStartDirectConversation={(friendId) =>
          void handleStartDirectConversation(friendId)
        }
      />

      <CreateGroupModal
        key={createGroupModalOpen ? "open" : "closed"}
        isOpen={createGroupModalOpen}
        friends={friends}
        isSubmitting={creatingGroup}
        error={workspaceError}
        onClose={() => setCreateGroupModalOpen(false)}
        onCreateGroup={handleCreateGroup}
        onOpenFindFriends={() => emitOpenFriendshipsDrawer("find")}
      />

      <ForwardMessageModal
        item={forwardItem}
        conversations={conversations}
        currentConversationId={selectedSummary?.conversation.id ?? null}
        sending={forwarding}
        onForward={(conversationId) =>
          void handleForwardMessage(conversationId)
        }
        onClose={() => setForwardItem(null)}
      />

      {selectedSummary && selectedSummary.conversation.kind === "group" ? (
        <GroupMembersModal
          key={`${selectedSummary.conversation.id}:${membersModalOpen ? "open" : "closed"}`}
          isOpen={membersModalOpen}
          summary={selectedSummary}
          currentUserId={userId}
          friends={friends}
          isOnline={isOnline}
          onClose={() => setMembersModalOpen(false)}
          onRenameGroup={async (nextTitle) => {
            const client = getSupabaseClient();
            if (!client) {
              return;
            }
            await renameGroupConversation(
              userId,
              selectedSummary.conversation.id,
              nextTitle,
              client,
            );
            await refreshWorkspace();
            await loadSelectedMessages(selectedSummary.conversation.id);
          }}
          onAddMembers={async (memberIds) => {
            const client = getSupabaseClient();
            if (!client) {
              return;
            }
            await addGroupMembers(
              userId,
              selectedSummary.conversation.id,
              memberIds,
              client,
            );
            await refreshWorkspace();
            await loadSelectedMessages(selectedSummary.conversation.id);
          }}
          onRemoveMember={async (targetUserId) => {
            const client = getSupabaseClient();
            if (!client) {
              return;
            }
            await leaveOrRemoveGroupMember(
              userId,
              selectedSummary.conversation.id,
              targetUserId,
              client,
            );
            await refreshWorkspace();
            await loadSelectedMessages(selectedSummary.conversation.id);
          }}
          onLeaveGroup={async () => {
            const client = getSupabaseClient();
            if (!client) {
              return;
            }
            await leaveOrRemoveGroupMember(
              userId,
              selectedSummary.conversation.id,
              userId,
              client,
            );
            setMembersModalOpen(false);
            if (
              activeCall?.conversationId === selectedSummary.conversation.id
            ) {
              await leaveVoiceCall();
            }
            setSelectedId(null);
            setMobileView("list");
            await refreshWorkspace();
          }}
        />
      ) : null}

      {viewingSharedProject ? (
        <ProjectViewerModal
          key={viewingSharedProject.project.id}
          item={viewingSharedProject}
          viewerId={userId}
          isOnline={isOnline}
          onClose={() => setViewingSharedProject(null)}
        />
      ) : null}

      {userId && reportTarget ? (
        <ReportBlockModal
          isOpen={Boolean(reportTarget)}
          viewerId={userId}
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.targetLabel}
          blockUserId={reportTarget.blockUserId}
          isOnline={isOnline}
          onClose={() => setReportTarget(null)}
          onBlockedChange={() => {
            void refreshWorkspace();
          }}
        />
      ) : null}
    </main>
  );
}
