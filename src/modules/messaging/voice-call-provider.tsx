"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  dismissNativeNotificationTag,
  startOrUpdateNativeCallNotification,
  stopNativeCallNotification,
  type NativeCallActionDetail,
} from "@/lib/codit-native-bridge";
import {
  emitMessagesChanged,
  subscribeFriendshipsChanged,
} from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import {
  CALL_RINGING_TIMEOUT_MS,
  callTimeoutNoticeSchema,
  incomingCallNoticeSchema,
  type IncomingCallNotice,
} from "@/modules/messaging/messaging-schemas";
import {
  listUserConversations,
  notifyIncomingCall,
  type ConversationSummary,
} from "@/modules/messaging/messaging-service";
import {
  VoiceCallSessionManager,
  type VoiceCallSnapshot,
} from "@/modules/messaging/voice-call-manager";
import {
  startIncomingCallRingtone,
  startOutgoingCallRingback,
} from "@/modules/messaging/webrtc-media";
import { shouldDeliverNotification } from "@/modules/notifications/notification-schemas";
import {
  dispatchVoiceCallAnswer,
  dispatchVoiceCallCancel,
  dispatchVoiceCallPush,
} from "@/modules/notifications/push-notification-service";
import {
  useNotificationsOptional,
  type ChatMessageRowNotificationInput,
} from "@/modules/notifications/notifications-provider";

export interface JoinCallOptions {
  withVideo?: boolean;
  isAnswering?: boolean;
}

export interface VoiceCallContextValue {
  activeCall: VoiceCallSnapshot | null;
  incomingCall: IncomingCallNotice | null;
  callError: string | null;
  isJoiningCall: boolean;
  isOutgoingRinging: boolean;
  ringingDeadlineMs: number | null;
  joinVoiceCall: (
    summary: ConversationSummary,
    options?: JoinCallOptions,
  ) => Promise<void>;
  leaveVoiceCall: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  toggleCamera: () => Promise<void>;
  switchCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  retryMicrophone: () => Promise<void>;
  acceptIncomingCall: (options?: { withVideo?: boolean }) => Promise<void>;
  dismissIncomingCall: () => void;
  clearCallError: () => void;
}

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null);

export function VoiceCallProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, profile, isConfigured } = useAuth();
  const notifications = useNotificationsOptional();
  const userId = user?.id ?? null;

  const managerRef = useRef<VoiceCallSessionManager | null>(null);
  const activeCallRef = useRef<VoiceCallSnapshot | null>(null);
  const notificationsRef = useRef(notifications);
  const routerRef = useRef(router);
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRingtoneRef = useRef<(() => void) | null>(null);
  const outgoingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopOutgoingRingtoneRef = useRef<(() => void) | null>(null);
  const refreshActiveCallMembersRef = useRef<() => void>(() => undefined);

  const stopIncomingRingtone = useCallback(() => {
    stopRingtoneRef.current?.();
    stopRingtoneRef.current = null;
  }, []);

  const [activeCall, setActiveCall] = useState<VoiceCallSnapshot | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallNotice | null>(
    null,
  );
  const [callError, setCallError] = useState<string | null>(null);
  const [isJoiningCall, setIsJoiningCall] = useState(false);
  const [isOutgoingRinging, setIsOutgoingRinging] = useState(false);
  const [ringingDeadlineMs, setRingingDeadlineMs] = useState<number | null>(
    null,
  );

  const stopOutgoingRinging = useCallback(() => {
    stopOutgoingRingtoneRef.current?.();
    stopOutgoingRingtoneRef.current = null;
    if (outgoingTimerRef.current !== null) {
      clearTimeout(outgoingTimerRef.current);
      outgoingTimerRef.current = null;
    }
    setIsOutgoingRinging(false);
    setRingingDeadlineMs(null);
  }, []);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const leaveVoiceCall = useCallback(async () => {
    stopOutgoingRinging();
    const manager = managerRef.current;
    const currentSnapshot = activeCallRef.current;
    managerRef.current = null;
    setActiveCall(null);
    setIsJoiningCall(false);
    stopNativeCallNotification();
    if (currentSnapshot && currentSnapshot.participants.length <= 1) {
      const client = getSupabaseClient();
      if (client) {
        void dispatchVoiceCallCancel(
          currentSnapshot.conversationId,
          currentSnapshot.callId,
          client,
        );
      }
    }
    if (manager) {
      await manager.leaveCall();
    }
  }, [stopOutgoingRinging]);

  // Para toque e timeout de chamada efetuada assim que outro participante entrar.
  useEffect(() => {
    if (isOutgoingRinging && activeCall && activeCall.participants.length > 1) {
      void Promise.resolve().then(() => {
        stopOutgoingRinging();
      });
    }
  }, [activeCall, isOutgoingRinging, stopOutgoingRinging]);

  // Sincroniza a notificação persistente (`Ongoing`) da chamada ativa no Android.
  useEffect(() => {
    if (!activeCall) {
      stopNativeCallNotification();
      return;
    }

    const remotePeer = !activeCall.isGroup
      ? activeCall.participants.find((item) => item.userId !== userId)
      : undefined;

    startOrUpdateNativeCallNotification({
      conversationId: activeCall.conversationId,
      conversationTitle: activeCall.conversationTitle,
      isGroup: activeCall.isGroup,
      isMuted: activeCall.isMuted,
      cameraEnabled: activeCall.isCameraEnabled,
      participantCount: Math.max(1, activeCall.participants.length),
      startedAtMs: activeCall.startedAt,
      avatarUrl: remotePeer?.avatarUrl ?? null,
      username: remotePeer?.username ?? null,
    });
  }, [activeCall, userId]);

  // Recebe ações dos botões da notificação persistente Android (Mutar/Desmutar, Encerrar, Voltar).
  useEffect(() => {
    const onNativeCallAction = (event: Event) => {
      const detail = (event as CustomEvent<NativeCallActionDetail>).detail;
      if (!detail?.action) {
        return;
      }

      if (detail.action === "toggle-mute") {
        managerRef.current?.toggleMute();
        return;
      }

      if (detail.action === "hangup") {
        void leaveVoiceCall();
        return;
      }

      if (detail.action === "return") {
        const targetConvId =
          detail.conversationId || activeCallRef.current?.conversationId;
        const href =
          detail.linkHref &&
          detail.linkHref.startsWith("/") &&
          !detail.linkHref.startsWith("//")
            ? detail.linkHref
            : targetConvId
              ? `/mensagens?c=${encodeURIComponent(targetConvId)}`
              : "/mensagens";
        routerRef.current.push(href);
      }
    };

    window.addEventListener("codit:native-call-action", onNativeCallAction);
    return () => {
      window.removeEventListener(
        "codit:native-call-action",
        onNativeCallAction,
      );
    };
  }, [leaveVoiceCall]);

  // Encerrar chamada ao sair da conta.
  useEffect(() => {
    if (!userId) {
      const manager = managerRef.current;
      managerRef.current = null;
      stopIncomingRingtone();
      stopOutgoingRingtoneRef.current?.();
      stopOutgoingRingtoneRef.current = null;
      if (outgoingTimerRef.current !== null) {
        clearTimeout(outgoingTimerRef.current);
        outgoingTimerRef.current = null;
      }
      stopNativeCallNotification();
      if (manager) {
        void manager.leaveCall();
      }
      void Promise.resolve().then(() => {
        setIsOutgoingRinging(false);
        setRingingDeadlineMs(null);
        setActiveCall(null);
        setIncomingCall(null);
        setCallError(null);
        setIsJoiningCall(false);
      });
    }
  }, [stopIncomingRingtone, userId]);

  // Limpar chamada caso ocorra unmount global.
  useEffect(() => {
    return () => {
      if (incomingTimerRef.current !== null) {
        clearTimeout(incomingTimerRef.current);
      }
      stopIncomingRingtone();
      stopOutgoingRinging();
      const manager = managerRef.current;
      managerRef.current = null;
      stopNativeCallNotification();
      if (manager) {
        void manager.leaveCall();
      }
    };
  }, [stopIncomingRingtone, stopOutgoingRinging]);

  // Escutar inbox pessoal para chamadas recebidas, novas mensagens e alterações RLS.
  useEffect(() => {
    if (!userId || !isConfigured) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let membersDebounce: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let inboxChannel: ReturnType<typeof client.channel> | null = null;

    const connectInbox = () => {
      if (disposed) {
        return;
      }

      const channel = client
        .channel(`codit:user-inbox:${userId}`, {
          config: { private: true },
        })
        .on("broadcast", { event: "call:incoming" }, (event) => {
          const rawPayload =
            event && typeof event === "object" && "payload" in event
              ? event.payload
              : event;
          const parsed = incomingCallNoticeSchema.safeParse(rawPayload);
          if (!parsed.success) {
            return;
          }
          const notice = parsed.data;
          if (notice.callerId === userId) {
            return;
          }
          if (activeCallRef.current?.conversationId === notice.conversationId) {
            return;
          }

          const notif = notificationsRef.current;
          const delivery = notif
            ? shouldDeliverNotification(notif.prefs, "voice_call", {
                conversationId: notice.conversationId,
              })
            : {
                allowFeed: true,
                allowBadge: true,
                allowToast: true,
                allowSound: true,
                allowBrowserPush: false,
              };

          if (!delivery.allowFeed) {
            return;
          }

          notif?.recordIncomingVoiceCall(notice);

          if (delivery.allowToast) {
            setIncomingCall(notice);
            if (incomingTimerRef.current !== null) {
              clearTimeout(incomingTimerRef.current);
            }
            const timeoutMs = notice.timeoutSeconds
              ? notice.timeoutSeconds * 1000
              : CALL_RINGING_TIMEOUT_MS;
            incomingTimerRef.current = setTimeout(() => {
              stopIncomingRingtone();
              dismissNativeNotificationTag(`call:${notice.conversationId}`);
              setIncomingCall((current) =>
                current?.conversationId === notice.conversationId
                  ? null
                  : current,
              );
            }, timeoutMs);
          }

          if (delivery.allowSound) {
            stopIncomingRingtone();
            stopRingtoneRef.current = startIncomingCallRingtone();
          }
        })
        .on("broadcast", { event: "call:timeout" }, (event) => {
          const rawPayload =
            event && typeof event === "object" && "payload" in event
              ? event.payload
              : event;
          const parsed = callTimeoutNoticeSchema.safeParse(rawPayload);
          if (!parsed.success) {
            return;
          }
          const notice = parsed.data;
          stopIncomingRingtone();
          if (incomingTimerRef.current !== null) {
            clearTimeout(incomingTimerRef.current);
            incomingTimerRef.current = null;
          }
          dismissNativeNotificationTag(`call:${notice.conversationId}`);
          setIncomingCall((current) =>
            current?.conversationId === notice.conversationId ? null : current,
          );

          const active = activeCallRef.current;
          if (
            active &&
            active.conversationId === notice.conversationId &&
            active.participants.length <= 1
          ) {
            setCallError("Chamada não atendida (tempo esgotado).");
            void leaveVoiceCall();
          }
        })
        .on("broadcast", { event: "call:cancelled" }, (event) => {
          const rawPayload =
            event && typeof event === "object" && "payload" in event
              ? event.payload
              : event;
          const parsed = callTimeoutNoticeSchema.safeParse(rawPayload);
          if (!parsed.success) {
            return;
          }
          const notice = parsed.data;
          stopIncomingRingtone();
          if (incomingTimerRef.current !== null) {
            clearTimeout(incomingTimerRef.current);
            incomingTimerRef.current = null;
          }
          dismissNativeNotificationTag(`call:${notice.conversationId}`);
          setIncomingCall((current) =>
            current?.conversationId === notice.conversationId ? null : current,
          );
        })
        .on("broadcast", { event: "call:answered" }, (event) => {
          const rawPayload =
            event && typeof event === "object" && "payload" in event
              ? event.payload
              : event;
          const parsed = callTimeoutNoticeSchema.safeParse(rawPayload);
          if (!parsed.success) {
            return;
          }
          stopIncomingRingtone();
          if (incomingTimerRef.current !== null) {
            clearTimeout(incomingTimerRef.current);
            incomingTimerRef.current = null;
          }
          dismissNativeNotificationTag(`call:${parsed.data.conversationId}`);
          setIncomingCall((current) =>
            current?.conversationId === parsed.data.conversationId
              ? null
              : current,
          );
        })
        .on("broadcast", { event: "message:notify" }, (event) => {
          const rawPayload =
            event && typeof event === "object" && "payload" in event
              ? event.payload
              : event;
          emitMessagesChanged();
          notificationsRef.current?.notifyIncomingMessage(rawPayload);
        })
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "chat_messages" },
          (payload) => {
            emitMessagesChanged();
            const newRow = (payload?.new ??
              null) as ChatMessageRowNotificationInput | null;
            if (newRow) {
              notificationsRef.current?.notifyIncomingMessageFromRow(newRow);
            }
          },
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "chat_conversation_members" },
          () => {
            // Entrada/saída de membros: mantém a lista autorizada da chamada em dia.
            if (membersDebounce !== null) {
              clearTimeout(membersDebounce);
            }
            membersDebounce = setTimeout(() => {
              membersDebounce = null;
              refreshActiveCallMembersRef.current();
            }, 400);
          },
        )
        .subscribe((status, error) => {
          if (disposed) {
            return;
          }
          if (status === "SUBSCRIBED") {
            attempt = 0;
            return;
          }
          if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            // Sem isso, um join que falha (JWT/RLS/rede) deixa o usuário sem receber chamadas.
            console.warn("[codit] canal de inbox falhou, tentando novamente", {
              status,
              message: error?.message,
            });
            if (retryTimer !== null) {
              return;
            }
            const delayMs = Math.min(30_000, 2_000 * 2 ** attempt);
            attempt += 1;
            retryTimer = setTimeout(() => {
              retryTimer = null;
              if (disposed) {
                return;
              }
              if (inboxChannel) {
                void client.removeChannel(inboxChannel);
                inboxChannel = null;
              }
              connectInbox();
            }, delayMs);
          }
        });

      inboxChannel = channel;
    };

    connectInbox();

    return () => {
      disposed = true;
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
      }
      if (membersDebounce !== null) {
        clearTimeout(membersDebounce);
      }
      if (inboxChannel) {
        void client.removeChannel(inboxChannel);
      }
    };
  }, [isConfigured, leaveVoiceCall, stopIncomingRingtone, userId]);

  // Atualiza a lista de membros autorizados da chamada ativa e encerra a chamada se a
  // conversa deixou de estar disponível. Usada quando amizades OU membros do grupo mudam.
  const refreshActiveCallMembers = useCallback(() => {
    if (!userId) {
      return;
    }
    {
      const current = activeCallRef.current;
      const manager = managerRef.current;
      if (!current || !manager) {
        return;
      }

      const client = getSupabaseClient();
      if (!client) {
        return;
      }

      void listUserConversations(userId, client)
        .then((conversations) => {
          const match = conversations.find(
            (item) => item.conversation.id === current.conversationId,
          );
          if (!match || !match.canSendMessages) {
            setCallError(
              "A chamada foi encerrada porque a conversa não está mais disponível.",
            );
            void leaveVoiceCall();
            return;
          }
          manager.updateAllowedMembers(
            match.members.map((entry) => entry.member.user_id),
          );
        })
        .catch(() => undefined);
    }
  }, [leaveVoiceCall, userId]);

  useEffect(() => {
    refreshActiveCallMembersRef.current = refreshActiveCallMembers;
  }, [refreshActiveCallMembers]);

  // Se uma amizade for desfeita durante chamada DM, encerrar chamada na hora (RN-501).
  useEffect(() => {
    if (!userId || !isConfigured) {
      return;
    }

    return subscribeFriendshipsChanged(() => {
      refreshActiveCallMembersRef.current();
    });
  }, [isConfigured, userId]);

  const joinVoiceCall = useCallback(
    async (summary: ConversationSummary, options?: JoinCallOptions) => {
      if (!userId) {
        setCallError("Entre na sua conta para entrar em chamadas.");
        return;
      }

      if (!summary.canSendMessages) {
        setCallError(
          "Apenas amigos aceitos ou grupos ativos podem iniciar chamadas.",
        );
        return;
      }

      const client = getSupabaseClient();
      if (!client) {
        setCallError("Integração Supabase não configurada.");
        return;
      }

      setIsJoiningCall(true);
      setCallError(null);
      stopIncomingRingtone();
      stopOutgoingRinging();
      if (incomingTimerRef.current !== null) {
        clearTimeout(incomingTimerRef.current);
        incomingTimerRef.current = null;
      }
      dismissNativeNotificationTag(`call:${summary.conversation.id}`);
      setIncomingCall((current) =>
        current?.conversationId === summary.conversation.id ? null : current,
      );

      if (managerRef.current) {
        await managerRef.current.leaveCall();
        managerRef.current = null;
        setActiveCall(null);
      }

      const localName =
        profile?.full_name?.trim() ||
        (typeof user?.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : "") ||
        "Estudante Codit";
      const localUsername = profile?.username ?? "codit";

      const manager = new VoiceCallSessionManager({
        client,
        conversationId: summary.conversation.id,
        conversationTitle: summary.displayTitle,
        isGroup: summary.conversation.kind === "group",
        localUser: {
          userId,
          username: localUsername,
          fullName: localName,
          avatarUrl: profile?.avatar_url ?? null,
        },
        allowedMemberIds: summary.members.map((item) => item.member.user_id),
        onStateChange: (snapshot) => {
          setActiveCall(snapshot);
          if (snapshot.error) {
            setCallError(snapshot.error);
          }
        },
        onCallTimeout: () => {
          setCallError("Chamada não atendida (tempo esgotado).");
          void leaveVoiceCall();
        },
      });

      managerRef.current = manager;

      try {
        // Inicia a captura do microfone/canal e, em paralelo, já avisa quem está sendo
        // chamado: o prompt de permissão de microfone (comum em conta/aparelho novo) não
        // deve atrasar o toque do outro lado.
        const startPromise = manager.start();
        let notifiedRecipients = false;

        if (!options?.isAnswering) {
          const recipientIds = summary.members
            .map((item) => item.member.user_id)
            .filter((id) => id !== userId);

          if (recipientIds.length > 0) {
            notifiedRecipients = true;
            void notifyIncomingCall(
              userId,
              summary.conversation.id,
              {
                callId: manager.callId,
                hasVideo: Boolean(options?.withVideo),
              },
              client,
            ).catch(() => undefined);
            void dispatchVoiceCallPush(summary.conversation.id, client, {
              callId: manager.callId,
              hasVideo: Boolean(options?.withVideo),
            });
          }
        }

        try {
          await startPromise;
        } catch (startError) {
          if (notifiedRecipients) {
            void dispatchVoiceCallCancel(
              summary.conversation.id,
              manager.callId,
              client,
            );
          }
          throw startError;
        }

        if (options?.withVideo) {
          await manager.startCamera().catch(() => undefined);
        }
        setIsJoiningCall(false);

        if (!options?.isAnswering) {
          if (manager.getSnapshot().participants.length <= 1) {
            setIsOutgoingRinging(true);
            setRingingDeadlineMs(Date.now() + CALL_RINGING_TIMEOUT_MS);

            const notifPrefs = notificationsRef.current?.prefs;
            const allowSound =
              !notifPrefs || (!notifPrefs.muteAll && notifPrefs.soundEnabled);
            if (allowSound) {
              stopOutgoingRingtoneRef.current = startOutgoingCallRingback();
            }

            const startedCallId = manager.callId;
            outgoingTimerRef.current = setTimeout(() => {
              const current = activeCallRef.current;
              if (
                current &&
                current.callId === startedCallId &&
                current.participants.length <= 1
              ) {
                setCallError("Chamada não atendida (tempo esgotado).");
                void leaveVoiceCall();
              } else {
                stopOutgoingRinging();
              }
            }, CALL_RINGING_TIMEOUT_MS);
          }
        }
      } catch (error) {
        stopOutgoingRinging();
        managerRef.current = null;
        await manager.leaveCall();
        setActiveCall(null);
        setIsJoiningCall(false);
        setCallError(
          error instanceof Error
            ? error.message
            : "Não foi possível iniciar a chamada.",
        );
      }
    },
    [
      leaveVoiceCall,
      profile,
      stopIncomingRingtone,
      stopOutgoingRinging,
      user,
      userId,
    ],
  );

  const acceptIncomingCall = useCallback(
    async (options?: { withVideo?: boolean }) => {
      const notice = incomingCall;
      if (!notice || !userId) {
        return;
      }

      const client = getSupabaseClient();
      if (!client) {
        return;
      }

      stopIncomingRingtone();
      if (incomingTimerRef.current !== null) {
        clearTimeout(incomingTimerRef.current);
        incomingTimerRef.current = null;
      }
      setIncomingCall(null);
      void dispatchVoiceCallAnswer(
        notice.conversationId,
        notice.callId,
        client,
      );
      try {
        const conversations = await listUserConversations(userId, client);
        const target = conversations.find(
          (item) => item.conversation.id === notice.conversationId,
        );
        if (!target || !target.canSendMessages) {
          setCallError("Esta conversa não está mais disponível para chamadas.");
          return;
        }

        router.push(
          `/mensagens?c=${encodeURIComponent(notice.conversationId)}`,
        );
        await joinVoiceCall(target, {
          withVideo: options?.withVideo ?? Boolean(notice.hasVideo),
          isAnswering: true,
        });
      } catch (error) {
        setCallError(
          error instanceof Error
            ? error.message
            : "Não foi possível atender a chamada.",
        );
      }
    },
    [incomingCall, joinVoiceCall, router, stopIncomingRingtone, userId],
  );

  const dismissIncomingCall = useCallback(() => {
    stopIncomingRingtone();
    if (incomingTimerRef.current !== null) {
      clearTimeout(incomingTimerRef.current);
      incomingTimerRef.current = null;
    }
    setIncomingCall((current) => {
      if (current?.conversationId) {
        dismissNativeNotificationTag(`call:${current.conversationId}`);
      }
      return null;
    });
  }, [stopIncomingRingtone]);

  const toggleMute = useCallback(() => {
    managerRef.current?.toggleMute();
  }, []);

  const toggleDeafen = useCallback(() => {
    managerRef.current?.toggleDeafen();
  }, []);

  const toggleCamera = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) {
      return;
    }

    try {
      if (activeCallRef.current?.isCameraEnabled) {
        await manager.stopCamera();
      } else {
        await manager.startCamera();
      }
    } catch (error) {
      setCallError(
        error instanceof Error
          ? error.message
          : "Não foi possível alternar a câmera.",
      );
    }
  }, []);

  const switchCamera = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) {
      return;
    }

    try {
      await manager.switchCamera();
    } catch (error) {
      setCallError(
        error instanceof Error
          ? error.message
          : "Não foi possível alternar entre câmera frontal e traseira.",
      );
    }
  }, []);

  const toggleScreenShare = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) {
      return;
    }

    try {
      if (activeCallRef.current?.isScreenSharing) {
        await manager.stopScreenShare();
      } else {
        await manager.startScreenShare();
      }
    } catch (error) {
      setCallError(
        error instanceof Error
          ? error.message
          : "Não foi possível alternar o compartilhamento de tela.",
      );
    }
  }, []);

  const retryMicrophone = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) {
      return;
    }
    await manager.retryMicrophone();
  }, []);

  const clearCallError = useCallback(() => {
    setCallError(null);
  }, []);

  const value = useMemo<VoiceCallContextValue>(
    () => ({
      activeCall,
      incomingCall,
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
      acceptIncomingCall,
      dismissIncomingCall,
      clearCallError,
    }),
    [
      activeCall,
      incomingCall,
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
      acceptIncomingCall,
      dismissIncomingCall,
      clearCallError,
    ],
  );

  return (
    <VoiceCallContext.Provider value={value}>
      {children}
    </VoiceCallContext.Provider>
  );
}

export function useVoiceCall(): VoiceCallContextValue {
  const context = useContext(VoiceCallContext);
  if (!context) {
    throw new Error(
      "useVoiceCall deve ser utilizado dentro de <VoiceCallProvider>.",
    );
  }
  return context;
}
