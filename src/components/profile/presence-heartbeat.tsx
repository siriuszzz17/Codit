"use client";

import { useEffect } from "react";
import { useAuth } from "@/modules/auth/auth-provider";
import { startActivitySync } from "@/modules/profiles/activity";
import {
  refreshPresence,
  setPresenceViewer,
  startPresenceHeartbeat,
} from "@/modules/profiles/presence-store";

export function PresenceHeartbeat() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    setPresenceViewer(userId);
    if (!userId) {
      return undefined;
    }
    const stopHeartbeat = startPresenceHeartbeat(userId);
    const stopActivity = startActivitySync(userId, () =>
      refreshPresence(userId),
    );
    return () => {
      stopHeartbeat();
      stopActivity();
    };
  }, [userId]);

  return null;
}
