"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  pickCollabUserColor,
  type CollabConnectionStatus,
  type CollabPresencePeer,
} from "@/modules/sandbox/collab/collab-schemas";
import { SupabaseYjsProvider } from "@/modules/sandbox/collab/supabase-yjs-provider";

export interface SandboxCollabEditorBinding {
  yText: Y.Text;
  awareness: Awareness;
  undoManager: Y.UndoManager;
}

export interface UseProjectCollaborationOptions {
  enabled: boolean;
  projectId: string | null;
  userId: string | null;
  username: string;
  displayName: string;
  isOwner: boolean;
  isMultiFile: boolean;
  activeTab: string;
  initialFiles: Record<string, string>;
  onRemoteOrLocalDocSync: (files: Record<string, string>) => void;
  onOwnerSaved?: (info: { version: number; savedAt: string }) => void;
  onRevoked?: () => void;
  onLimitWarning?: (message: string) => void;
}

export interface UseProjectCollaborationResult {
  isActive: boolean;
  status: CollabConnectionStatus;
  peers: CollabPresencePeer[];
  ownerOnline: boolean;
  lastOwnerSavedVersion: number | null;
  bindings: Record<string, SandboxCollabEditorBinding> | null;
  replaceFileText: (fileKey: string, nextValue: string) => void;
  notifyOwnerSaved: (version: number) => void;
  notifyCollaboratorRevoked: (targetUserId: string) => void;
}

export function useProjectCollaboration({
  enabled,
  projectId,
  userId,
  username,
  displayName,
  isOwner,
  isMultiFile,
  activeTab,
  initialFiles,
  onRemoteOrLocalDocSync,
  onOwnerSaved,
  onRevoked,
  onLimitWarning,
}: UseProjectCollaborationOptions): UseProjectCollaborationResult {
  const [status, setStatus] = useState<CollabConnectionStatus>("idle");
  const [peers, setPeers] = useState<CollabPresencePeer[]>([]);
  const [lastOwnerSavedVersion, setLastOwnerSavedVersion] = useState<
    number | null
  >(null);
  const [bindings, setBindings] = useState<Record<
    string,
    SandboxCollabEditorBinding
  > | null>(null);

  const docRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<SupabaseYjsProvider | null>(null);
  const initialFilesRef = useRef<Record<string, string>>(initialFiles);
  const callbacksRef = useRef({
    onRemoteOrLocalDocSync,
    onOwnerSaved,
    onRevoked,
    onLimitWarning,
  });

  useEffect(() => {
    callbacksRef.current = {
      onRemoteOrLocalDocSync,
      onOwnerSaved,
      onRevoked,
      onLimitWarning,
    };
  }, [onLimitWarning, onOwnerSaved, onRemoteOrLocalDocSync, onRevoked]);

  useEffect(() => {
    initialFilesRef.current = initialFiles;
  }, [initialFiles]);

  const fileKeysSignature = useMemo(
    () => Object.keys(initialFiles).sort().join("|"),
    [initialFiles],
  );

  const fileKeys = useMemo<readonly string[]>(() => {
    const dynamicKeys = fileKeysSignature
      ? fileKeysSignature.split("|").filter(Boolean)
      : [];
    if (dynamicKeys.length > 0) {
      return dynamicKeys;
    }
    return isMultiFile
      ? ["file:index.html", "file:styles.css", "file:script.js"]
      : ["file:main"];
  }, [fileKeysSignature, isMultiFile]);

  // A aba ativa entra só na conexão; depois o efeito dedicado abaixo a sincroniza
  // sem reconectar o canal.
  const readActiveTab = useEffectEvent(() => activeTab);

  useEffect(() => {
    if (!enabled || !projectId || !userId) {
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      return;
    }

    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    docRef.current = doc;

    const nextBindings: Record<string, SandboxCollabEditorBinding> = {};
    const undoManagers: Y.UndoManager[] = [];

    for (const key of fileKeys) {
      const yText = doc.getText(key);
      const undoManager = new Y.UndoManager(yText);
      undoManagers.push(undoManager);
      nextBindings[key] = { yText, awareness, undoManager };
    }

    const seedMap: Record<string, string> = {};
    for (const key of fileKeys) {
      seedMap[key] = initialFilesRef.current[key] ?? "";
    }

    const emitSnapshot = () => {
      const snapshot: Record<string, string> = {};
      for (const key of fileKeys) {
        snapshot[key] = doc.getText(key).toString();
      }
      callbacksRef.current.onRemoteOrLocalDocSync(snapshot);
    };

    const handleAfterTransaction = (tr: Y.Transaction) => {
      if (tr.changed.size > 0) {
        emitSnapshot();
      }
    };
    doc.on("afterTransaction", handleAfterTransaction);

    const provider = new SupabaseYjsProvider({
      client,
      projectId,
      doc,
      awareness,
      fileKeys,
      localPeer: {
        userId,
        username: username || "colega",
        displayName: displayName || username || "Estudante",
        color: pickCollabUserColor(userId),
        activeTab: readActiveTab(),
        isOwner,
      },
      initialSeedValues: seedMap,
      onStatusChange: (nextStatus) => {
        setStatus(nextStatus);
      },
      onPeersChange: (nextPeers) => {
        setPeers(nextPeers);
      },
      onOwnerSaved: (info) => {
        setLastOwnerSavedVersion(info.version);
        callbacksRef.current.onOwnerSaved?.(info);
      },
      onRevoked: () => {
        callbacksRef.current.onRevoked?.();
      },
      onLimitWarning: (message) => {
        callbacksRef.current.onLimitWarning?.(message);
      },
    });

    providerRef.current = provider;
    const frame = window.requestAnimationFrame(() => {
      setBindings(nextBindings);
    });
    provider.connect();

    return () => {
      window.cancelAnimationFrame(frame);
      doc.off("afterTransaction", handleAfterTransaction);
      provider.destroy();
      providerRef.current = null;
      for (const manager of undoManagers) {
        manager.destroy();
      }
      awareness.destroy();
      doc.destroy();
      docRef.current = null;
      setBindings(null);
      setPeers([]);
      setStatus("idle");
    };
  }, [displayName, enabled, fileKeys, isOwner, projectId, userId, username]);

  useEffect(() => {
    providerRef.current?.setActiveTab(activeTab);
  }, [activeTab]);

  const replaceFileText = useCallback((fileKey: string, nextValue: string) => {
    const doc = docRef.current;
    if (!doc) {
      return;
    }
    const yText = doc.getText(fileKey);
    const current = yText.toString();
    if (current === nextValue) {
      return;
    }
    doc.transact(() => {
      yText.delete(0, current.length);
      if (nextValue.length > 0) {
        yText.insert(0, nextValue);
      }
    });
  }, []);

  const notifyOwnerSaved = useCallback((version: number) => {
    setLastOwnerSavedVersion(version);
    providerRef.current?.broadcastOwnerSaved(version);
  }, []);

  const notifyCollaboratorRevoked = useCallback((targetUserId: string) => {
    providerRef.current?.broadcastCollaboratorRevoked(targetUserId);
  }, []);

  const ownerOnline = useMemo(
    () => isOwner || peers.some((peer) => peer.isOwner),
    [isOwner, peers],
  );

  return {
    isActive: Boolean(enabled && bindings),
    status,
    peers,
    ownerOnline,
    lastOwnerSavedVersion,
    bindings,
    replaceFileText,
    notifyOwnerSaved,
    notifyCollaboratorRevoked,
  };
}
