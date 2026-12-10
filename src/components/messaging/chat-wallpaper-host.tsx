"use client";

import { useEffect, useState } from "react";
import { ChatWallpaperDialog } from "@/components/messaging/workspace/chat-wallpaper-dialog";
import { useAuth } from "@/modules/auth/auth-provider";
import { OPEN_CHAT_WALLPAPER_EVENT } from "@/modules/messaging/chat-wallpaper-events";

/** Diálogo do fundo padrão das conversas, aberto por `openChatWallpaperSettings()`. */
export function ChatWallpaperHost() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_WALLPAPER_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_CHAT_WALLPAPER_EVENT, handleOpen);
  }, []);

  if (!open || !user) return null;
  return <ChatWallpaperDialog userId={user.id} onClose={() => setOpen(false)} />;
}
