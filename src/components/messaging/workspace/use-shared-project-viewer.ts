"use client";

import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  getCommunityProjectCardById,
  type CommunityProjectCard,
} from "@/modules/social/social-service";

export function useSharedProjectViewer(
  userId: string | null,
  onError: (message: string | null) => void,
) {
  const [viewingSharedProject, setViewingSharedProject] =
    useState<CommunityProjectCard | null>(null);
  const [loadingSharedProjectId, setLoadingSharedProjectId] = useState<
    string | null
  >(null);

  async function handleOpenSharedProject(projectId: string) {
    const client = getSupabaseClient();
    if (!client) {
      return;
    }
    setLoadingSharedProjectId(projectId);
    onError(null);
    try {
      const card = await getCommunityProjectCardById(projectId, userId, client);
      if (!card) {
        onError("Este mini-projeto não está mais disponível ou é privado.");
        return;
      }
      setViewingSharedProject(card);
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "Não foi possível abrir o mini-projeto compartilhado.",
      );
    } finally {
      setLoadingSharedProjectId(null);
    }
  }

  return {
    viewingSharedProject,
    setViewingSharedProject,
    loadingSharedProjectId,
    handleOpenSharedProject,
  };
}
