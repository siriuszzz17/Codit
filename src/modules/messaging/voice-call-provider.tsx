"use client";

import { resolveAvatarSrc } from "@/modules/profiles/profile-media-service";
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
  stopNativeCallNotification,
} from "@/lib/codit-native-bridge";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/modules/auth/auth-provider";
import type { IncomingCallNotice } from "@/modules/messaging/messaging-schemas";
import {
  listUserConversations,
  notifyIncomingCall,
  type ConversationSummary,
} from "@/modules/messaging/messaging-service";
import type {
  VoiceCallSessionManager,
  VoiceCallSnapshot,
} from "@/modules/messaging/voice-call-manager";
import { uiFeedback } from "@/lib/feedback/ui-feedback";
import { diffCallFeedback } from "@/modules/messaging/voice-call/call-feedback";
import { useCallInboxChannel } from "@/modules/messaging/voice-call/use-call-inbox-channel";
import { useCallRinging } from "@/modules/messaging/voice-call/use-call-ringing";
import { useNotificationsOptional } from "@/modules/notifications/notifications-provider";
import {
  dispatchVoiceCallAnswer,
  dispatchVoiceCallCancel,
  dispatchVoiceCallPush,
} from "@/modules/notifications/push-notification-service";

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

  // Com sessão ativa, baixa o gerenciador WebRTC em segundo plano para que
  // atender/iniciar uma chamada não espere o chunk.
  useEffect(() => {
    if (!userId || typeof window === "undefined") {
      return;
    }
    const preload = () => {
      void import("@/modules/messaging/voice-call-manager").catch(
        () => undefined,
      );
    };
    if ("requestIdleCallback" in window) {
      const handle = window.requestIdleCallback(preload, { timeout: 5_000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(preload, 2_000);
    return () => clearTimeout(timer);
  }, [userId]);

  const [activeCall, setActiveCall] = useState<VoiceCallSnapshot | null>(null);
  const [callError, setCallError] = useState<string | null>(null);

  // Sons de entrar/sair/mutar, como em apps de voz.
  const previousCallRef = useRef<VoiceCallSnapshot | null>(null);
  useEffect(() => {
    const event = diffCallFeedback(previousCallRef.current, activeCall);
    previousCallRef.current = activeCall;
    if (event) {
      uiFeedback(event);
    }
  }, [activeCall]);
  const [isJoiningCall, setIsJoiningCall] = useState(false);

  const {
    incomingCall,
    setIncomingCall,
    isOutgoingRinging,
    setIsOutgoingRinging,
    ringingDeadlineMs,
    setRingingDeadlineMs,
    stopIncomingRingtone,
    clearIncomingTimer,
    stopOutgoingRinging,
    clearIncomingForConversation,
    startIncomingAlert,
    startOutgoingAlert,
    resetAllRinging,
  } = useCallRinging();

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

  useCallInboxChannel({
    userId,
    isConfigured,
    activeCall,
    activeCallRef,
    managerRef,
    notificationsRef,
    routerRef,
    leaveVoiceCall,
    setCallError,
    startIncomingAlert,
    clearIncomingForConversation,
  });

  // Encerrar chamada ao sair da conta.
  useEffect(() => {
    if (!userId) {
      const manager = managerRef.current;
      managerRef.current = null;
      resetAllRinging();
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
  }, [
    resetAllRinging,
    setIncomingCall,
    setIsOutgoingRinging,
    setRingingDeadlineMs,
    userId,
  ]);

  // Limpar chamada caso ocorra unmount global.
  useEffect(() => {
    return () => {
      resetAllRinging();
      const manager = managerRef.current;
      managerRef.current = null;
      stopNativeCallNotification();
      if (manager) {
        void manager.leaveCall();
      }
    };
  }, [resetAllRinging]);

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
      clearIncomingTimer();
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

      // Carregado sob demanda: o gerenciador WebRTC (~1.5k linhas) fica fora
      // do bundle do layout raiz, que toda rota baixa.
      const { VoiceCallSessionManager: SessionManager } = await import(
        "@/modules/messaging/voice-call-manager"
      );
      const manager: VoiceCallSessionManager = new SessionManager({
        client,
        conversationId: summary.conversation.id,
        conversationTitle: summary.displayTitle,
        isGroup: summary.conversation.kind === "group",
        localUser: {
          userId,
          username: localUsername,
          fullName: localName,
          avatarUrl: resolveAvatarSrc(profile),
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
        await manager.start();
        if (options?.withVideo) {
          await manager.startCamera().catch(() => undefined);
        }
        setIsJoiningCall(false);

        if (!options?.isAnswering) {
          const recipientIds = summary.members
            .map((item) => item.member.user_id)
            .filter((id) => id !== userId);

          if (recipientIds.length > 0) {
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

          if (manager.getSnapshot().participants.length <= 1) {
            const notifPrefs = notificationsRef.current?.prefs;
            const allowSound =
              !notifPrefs ||
              (!notifPrefs.muteAll && notifPrefs.soundEnabled);
            const startedCallId = manager.callId;
            startOutgoingAlert({
              allowSound,
              onTimeout: () => {
                const current = activeCallRef.current;
                if (
                  current &&
                  current.callId === startedCallId &&
                  !managerRef.current?.hasEverConnected() &&
                  current.participants.length <= 1
                ) {
                  setCallError("Chamada não atendida (tempo esgotado).");
                  void leaveVoiceCall();
                } else {
                  stopOutgoingRinging();
                }
              },
            });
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
      clearIncomingTimer,
      leaveVoiceCall,
      profile,
      setIncomingCall,
      startOutgoingAlert,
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
      clearIncomingTimer();
      setIncomingCall(null);
      void dispatchVoiceCallAnswer(notice.conversationId, notice.callId, client);
      try {
        const conversations = await listUserConversations(userId, client);
        const target = conversations.find(
          (item) => item.conversation.id === notice.conversationId,
        );
        if (!target || !target.canSendMessages) {
          setCallError(
            "Esta conversa não está mais disponível para chamadas.",
          );
          return;
        }

        router.push(`/mensagens?c=${encodeURIComponent(notice.conversationId)}`);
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
    [
      clearIncomingTimer,
      incomingCall,
      joinVoiceCall,
      router,
      setIncomingCall,
      stopIncomingRingtone,
      userId,
    ],
  );

  const dismissIncomingCall = useCallback(() => {
    stopIncomingRingtone();
    clearIncomingTimer();
    setIncomingCall((current) => {
      if (current?.conversationId) {
        dismissNativeNotificationTag(`call:${current.conversationId}`);
      }
      return null;
    });
  }, [clearIncomingTimer, setIncomingCall, stopIncomingRingtone]);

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
    managerRef.current?.clearError();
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
    throw new Error("useVoiceCall precisa ser usado dentro de VoiceCallProvider.");
  }
  return context;
}
