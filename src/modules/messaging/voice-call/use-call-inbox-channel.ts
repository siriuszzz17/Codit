"use client";

import { fetchRingingCall } from "@/modules/messaging/voice-call/ringing-recovery";
import { useEffect, type MutableRefObject } from "react";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  startOrUpdateNativeCallNotification,
  stopNativeCallNotification,
  type NativeCallActionDetail,
} from "@/lib/codit-native-bridge";
import {
  emitMessagesChanged,
  subscribeFriendshipsChanged,
} from "@/lib/social-events";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  callTimeoutNoticeSchema,
  incomingCallNoticeSchema,
  type IncomingCallNotice,
} from "@/modules/messaging/messaging-schemas";
import { listUserConversations } from "@/modules/messaging/messaging-service";
import type {
  VoiceCallSessionManager,
  VoiceCallSnapshot,
} from "@/modules/messaging/voice-call-manager";
import { shouldDeliverNotification } from "@/modules/notifications/notification-schemas";
import type {
  ChatMessageRowNotificationInput,
  NotificationsContextValue,
} from "@/modules/notifications/notifications-provider";

interface UseCallInboxChannelParams {
  userId: string | null;
  isConfigured: boolean;
  activeCall: VoiceCallSnapshot | null;
  activeCallRef: MutableRefObject<VoiceCallSnapshot | null>;
  managerRef: MutableRefObject<VoiceCallSessionManager | null>;
  notificationsRef: MutableRefObject<NotificationsContextValue | null>;
  routerRef: MutableRefObject<AppRouterInstance>;
  leaveVoiceCall: () => Promise<void>;
  setCallError: (error: string | null) => void;
  startIncomingAlert: (
    notice: IncomingCallNotice,
    options: { allowToast: boolean; allowSound: boolean },
  ) => void;
  clearIncomingForConversation: (conversationId: string) => void;
}

export function useCallInboxChannel({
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
}: UseCallInboxChannelParams): void {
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
          !detail.linkHref.startsWith("//") &&
          !detail.linkHref.includes("\\")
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
  }, [activeCallRef, leaveVoiceCall, managerRef, routerRef]);

  // Escutar inbox pessoal para chamadas recebidas, novas mensagens e alterações RLS.
  useEffect(() => {
    if (!userId || !isConfigured) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const inboxChannel = client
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
        startIncomingAlert(notice, {
          allowToast: delivery.allowToast,
          allowSound: delivery.allowSound,
        });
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
        clearIncomingForConversation(notice.conversationId);

        const active = activeCallRef.current;
        // O aviso de "não atendida" vale só para a chamada que ainda toca. Ignora
        // aviso de outra chamada e chamada que já conectou: mutar/trocar fone faz a
        // presença oscilar, e isso não pode derrubar uma ligação em andamento.
        if (
          active &&
          active.conversationId === notice.conversationId &&
          (!notice.callId || notice.callId === active.callId) &&
          !managerRef.current?.hasEverConnected() &&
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
        clearIncomingForConversation(parsed.data.conversationId);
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
        clearIncomingForConversation(parsed.data.conversationId);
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
          const newRow = (payload?.new ?? null) as
            | ChatMessageRowNotificationInput
            | null;
          if (newRow) {
            notificationsRef.current?.notifyIncomingMessageFromRow(newRow);
          }
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(inboxChannel);
    };
  }, [
    activeCallRef,
    managerRef,
    clearIncomingForConversation,
    isConfigured,
    leaveVoiceCall,
    notificationsRef,
    setCallError,
    startIncomingAlert,
    userId,
  ]);

  // Chamada que começou antes de o app abrir (ou voltar ao primeiro plano).
  useEffect(() => {
    if (!userId || !isConfigured) {
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    let cancelled = false;
    let lastCallId: string | null = null;

    const recover = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      void fetchRingingCall(userId, client)
        .then((notice) => {
          if (cancelled || !notice || notice.callId === lastCallId) {
            return;
          }
          if (activeCallRef.current?.conversationId === notice.conversationId) {
            return;
          }
          const delivery = notificationsRef.current
            ? shouldDeliverNotification(notificationsRef.current.prefs, "voice_call", {
                conversationId: notice.conversationId,
              })
            : { allowToast: true, allowSound: true };
          lastCallId = notice.callId ?? null;
          startIncomingAlert(notice, {
            allowToast: delivery.allowToast,
            allowSound: delivery.allowSound,
          });
        })
        .catch(() => undefined);
    };

    recover();
    document.addEventListener("visibilitychange", recover);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", recover);
    };
  }, [activeCallRef, isConfigured, notificationsRef, startIncomingAlert, userId]);

  // Se uma amizade for desfeita durante chamada DM, encerrar chamada na hora (RN-501).
  useEffect(() => {
    if (!userId || !isConfigured) {
      return;
    }

    return subscribeFriendshipsChanged(() => {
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
    });
  }, [activeCallRef, isConfigured, leaveVoiceCall, managerRef, setCallError, userId]);
}
