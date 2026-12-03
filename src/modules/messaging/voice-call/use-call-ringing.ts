"use client";

import { useCallback, useRef, useState } from "react";
import { dismissNativeNotificationTag } from "@/lib/codit-native-bridge";
import {
  CALL_RINGING_TIMEOUT_MS,
  type IncomingCallNotice,
} from "@/modules/messaging/messaging-schemas";
import {
  startIncomingCallRingtone,
  startOutgoingCallRingback,
} from "@/modules/messaging/webrtc-media";

export function useCallRinging() {
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRingtoneRef = useRef<(() => void) | null>(null);
  const outgoingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopOutgoingRingtoneRef = useRef<(() => void) | null>(null);

  const [incomingCall, setIncomingCall] = useState<IncomingCallNotice | null>(
    null,
  );
  const [isOutgoingRinging, setIsOutgoingRinging] = useState(false);
  const [ringingDeadlineMs, setRingingDeadlineMs] = useState<number | null>(
    null,
  );

  const stopIncomingRingtone = useCallback(() => {
    stopRingtoneRef.current?.();
    stopRingtoneRef.current = null;
  }, []);

  const clearIncomingTimer = useCallback(() => {
    if (incomingTimerRef.current !== null) {
      clearTimeout(incomingTimerRef.current);
      incomingTimerRef.current = null;
    }
  }, []);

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

  const clearIncomingForConversation = useCallback(
    (conversationId: string) => {
      stopIncomingRingtone();
      clearIncomingTimer();
      dismissNativeNotificationTag(`call:${conversationId}`);
      setIncomingCall((current) =>
        current?.conversationId === conversationId ? null : current,
      );
    },
    [clearIncomingTimer, stopIncomingRingtone],
  );

  const startIncomingAlert = useCallback(
    (notice: IncomingCallNotice, options: { allowToast: boolean; allowSound: boolean }) => {
      if (options.allowToast) {
        setIncomingCall(notice);
        clearIncomingTimer();
        const timeoutMs = notice.timeoutSeconds
          ? notice.timeoutSeconds * 1000
          : CALL_RINGING_TIMEOUT_MS;
        incomingTimerRef.current = setTimeout(() => {
          stopIncomingRingtone();
          dismissNativeNotificationTag(`call:${notice.conversationId}`);
          setIncomingCall((current) =>
            current?.conversationId === notice.conversationId ? null : current,
          );
        }, timeoutMs);
      }

      if (options.allowSound) {
        stopIncomingRingtone();
        stopRingtoneRef.current = startIncomingCallRingtone();
      }
    },
    [clearIncomingTimer, stopIncomingRingtone],
  );

  const startOutgoingAlert = useCallback(
    (options: { allowSound: boolean; onTimeout: () => void }) => {
      setIsOutgoingRinging(true);
      setRingingDeadlineMs(Date.now() + CALL_RINGING_TIMEOUT_MS);

      if (options.allowSound) {
        stopOutgoingRingtoneRef.current = startOutgoingCallRingback();
      }

      outgoingTimerRef.current = setTimeout(() => {
        options.onTimeout();
      }, CALL_RINGING_TIMEOUT_MS);
    },
    [],
  );

  const resetAllRinging = useCallback(() => {
    clearIncomingTimer();
    stopIncomingRingtone();
    stopOutgoingRingtoneRef.current?.();
    stopOutgoingRingtoneRef.current = null;
    if (outgoingTimerRef.current !== null) {
      clearTimeout(outgoingTimerRef.current);
      outgoingTimerRef.current = null;
    }
  }, [clearIncomingTimer, stopIncomingRingtone]);

  return {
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
  };
}
