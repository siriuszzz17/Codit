"use client";

import { useEffect, useRef } from "react";
import {
  createDetachedHost,
  type DetachedState,
} from "@/modules/workspace/cross-window-bus";
import {
  clearRunLogs,
  useRunLogs,
} from "@/modules/workspace/run-session-store";

interface DetachedHostProps {
  channelId: string;
  sessionId: string;
  tool: DetachedState["tool"];
  title: string;
  preview: DetachedState["preview"];
  onGone: (channelId: string) => void;
}

/** Mantém uma janela destacada sincronizada enquanto o estúdio está aberto. */
export function DetachedHost({
  channelId,
  sessionId,
  tool,
  title,
  preview,
  onGone,
}: DetachedHostProps) {
  const logs = useRunLogs(sessionId);
  const hostRef = useRef<ReturnType<typeof createDetachedHost> | null>(null);
  const sessionRef = useRef(sessionId);
  const goneRef = useRef(onGone);

  useEffect(() => {
    sessionRef.current = sessionId;
    goneRef.current = onGone;
  });

  useEffect(() => {
    const host = createDetachedHost(channelId, {
      onClear: () => clearRunLogs(sessionRef.current),
      onGone: () => goneRef.current(channelId),
    });
    hostRef.current = host;
    const closeHost = () => host.close();
    window.addEventListener("pagehide", closeHost);
    return () => {
      window.removeEventListener("pagehide", closeHost);
      host.close();
    };
  }, [channelId]);

  useEffect(() => {
    hostRef.current?.publish({
      tool,
      title,
      logs: tool === "console" ? [...logs] : [],
      preview: tool === "preview" ? preview : null,
    });
  }, [channelId, logs, preview, title, tool]);

  return null;
}
