"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEDUP_WINDOW_MS,
  MAX_ACTIVE_TOASTS,
  TOAST_TTL_MS,
  type ActiveNotificationToast,
} from "@/modules/notifications/provider/notifications-types";

export function useNotificationToasts() {
  const [toasts, setToasts] = useState<ActiveNotificationToast[]>([]);
  const dedupTimestampsRef = useRef<Map<string, number>>(new Map());
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((toastId: string) => {
    const existingTimer = toastTimersRef.current.get(toastId);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      toastTimersRef.current.delete(toastId);
    }
    setToasts((current) => current.filter((item) => item.id !== toastId));
  }, []);

  const pushToast = useCallback((toast: ActiveNotificationToast) => {
    setToasts((current) => {
      const filtered = current.filter((item) => item.id !== toast.id);
      return [toast, ...filtered].slice(0, MAX_ACTIVE_TOASTS);
    });

    const oldTimer = toastTimersRef.current.get(toast.id);
    if (oldTimer !== undefined) {
      clearTimeout(oldTimer);
    }
    const nextTimer = setTimeout(() => {
      toastTimersRef.current.delete(toast.id);
      setToasts((current) => current.filter((item) => item.id !== toast.id));
    }, TOAST_TTL_MS);
    toastTimersRef.current.set(toast.id, nextTimer);
  }, []);

  const shouldSkipDuplicateKey = useCallback((key: string): boolean => {
    const now = Date.now();
    const map = dedupTimestampsRef.current;
    const prev = map.get(key);
    if (prev !== undefined && now - prev < DEDUP_WINDOW_MS) {
      return true;
    }
    map.set(key, now);
    if (map.size > 80) {
      for (const [entryKey, ts] of map.entries()) {
        if (now - ts > DEDUP_WINDOW_MS * 3) {
          map.delete(entryKey);
        }
      }
    }
    return false;
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  return {
    toasts,
    pushToast,
    dismissToast,
    clearToasts,
    shouldSkipDuplicateKey,
  };
}
