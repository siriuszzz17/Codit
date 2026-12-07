"use client";

import { useEffect } from "react";
import { useAuth } from "@/modules/auth/auth-provider";
import {
  setPresenceViewer,
  startPresenceHeartbeat,
} from "@/modules/profiles/presence-store";

export function PresenceHeartbeat() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    setPresenceViewer(userId);
    return userId ? startPresenceHeartbeat(userId) : undefined;
  }, [userId]);

  return null;
}
