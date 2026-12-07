import type { RealtimeChannel } from "@supabase/supabase-js";
import type { CoditSupabaseClient } from "@/lib/supabase/client";
import {
  recordCallFailureEvent,
  recordCallSessionSummary,
  type CallFailureCategory,
  type TurnFetchStatus,
} from "@/modules/messaging/call-telemetry";
import {
  callSignalEnvelopeSchema,
  MAX_GROUP_MEMBERS,
  resolveWebRtcIceServers,
  type CallSignalEnvelope,
} from "@/modules/messaging/messaging-schemas";
import {
  acquireCameraVideoStream,
  acquireScreenShareStream,
  acquireVoiceMicrophoneStream,
  createVoiceActivityMonitor,
  isAuthorizedCameraTrack,
  isAuthorizedScreenShareTrack,
  MediaCaptureCancelledError,
  stopMediaStream,
} from "@/modules/messaging/webrtc-media";
import { voicePrefsStore } from "@/modules/settings/voice-settings";
import {
  buildCallSessionSummaryPayload,
  buildFallbackPeerDiagnostics,
  computeCallFailureHint,
  countTurnIceServers,
  extractPeerDiagnosticsFromStats,
  fetchTurnIceServersFromEdge,
  hasTurnIceServerConfigured,
} from "@/modules/messaging/voice-call/voice-call-diagnostics";
import {
  attachAudioTrackToPeers,
  attachLocalTracksToPeer,
  publishVideoTrackToPeers,
  removeVideoTrackFromPeers,
} from "@/modules/messaging/voice-call/voice-call-media";
import {
  createPeerConnectionEntry,
  executePeerNegotiationWatchdog,
  renegotiatePeerConnection,
  schedulePeerNegotiationWatchdog,
  teardownPeerEntry,
} from "@/modules/messaging/voice-call/voice-call-peer-mesh";
import {
  createCallRealtimeChannel,
  parsePresenceEntries,
  PendingSignalBuffer,
  sendCallSignalWithRetry,
} from "@/modules/messaging/voice-call/voice-call-signaling";
import {
  createSessionId,
  DIAGNOSTICS_POLL_INTERVAL_MS,
  isPolitePeer,
  type CallCandidateType,
  type CallDiagnosticsSummary,
  type CallParticipantPresence,
  type CallUserIdentity,
  type PeerCallDiagnostics,
  type PeerConnectionEntry,
  type VoiceCallManagerOptions,
  type VoiceCallSnapshot,
} from "@/modules/messaging/voice-call/voice-call-types";

export {
  computeCallFailureHint,
  countTurnIceServers,
  extractPeerDiagnosticsFromStats,
  hasTurnIceServerConfigured,
  isPolitePeer,
  type CallCandidateType,
  type CallDiagnosticsSummary,
  type CallParticipantPresence,
  type CallUserIdentity,
  type PeerCallDiagnostics,
  type VoiceCallManagerOptions,
  type VoiceCallSnapshot,
};

export class VoiceCallSessionManager {
  private readonly client: CoditSupabaseClient;
  readonly callId: string;
  private readonly conversationId: string;
  private readonly conversationTitle: string;
  private readonly isGroup: boolean;
  private readonly localUser: CallUserIdentity;
  private readonly localSessionId: string;
  private readonly onStateChange: (snapshot: VoiceCallSnapshot) => void;
  private readonly onCallTimeout?: (reason: "missed" | "timeout") => void;
  private iceServers: RTCIceServer[];

  private allowedMemberIds: Set<string>;
  private channel: RealtimeChannel | null = null;
  private localAudioStream: MediaStream | null = null;
  private localCameraStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private stopVoiceMonitor: () => void = () => {};
  private status: "connecting" | "connected" = "connecting";
  private hasMicrophone = false;
  private micWarning: string | null = null;
  private isMuted = false;
  private isDeafened = false;
  private isCameraEnabled = false;
  private cameraFacingMode: "user" | "environment" = "user";
  private isScreenSharing = false;
  private disposed = false;
  private error: string | null = null;
  private readonly startedAt = Date.now();
  private readonly joinedAt = new Date().toISOString();

  private readonly participants = new Map<string, CallParticipantPresence>();
  private readonly peers = new Map<string, PeerConnectionEntry>();
  private readonly speakingUserIds = new Set<string>();
  private readonly audioMonitors = new Map<string, () => void>();
  private readonly pendingSignalBuffer = new PendingSignalBuffer();
  private diagnostics: CallDiagnosticsSummary = {
    hasTurnConfigured: false,
    turnFetchStatus: "pending",
    peers: [],
    updatedAt: Date.now(),
    failureHint: null,
  };
  private diagnosticsTimer: ReturnType<typeof setInterval> | null = null;
  private readonly reportedFailurePeers = new Set<string>();
  private readonly reportedSessionCategories = new Set<CallFailureCategory>();
  private readonly peerTelemetrySnapshots = new Map<
    string,
    PeerCallDiagnostics
  >();
  private readonly everConnectedPeers = new Set<string>();
  private micRecoveryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly everFailedPeers = new Set<string>();
  private turnFetchStatus: TurnFetchStatus = "pending";
  private turnServerCount = 0;
  private maxPeers = 0;
  private watchdogRestarts = 0;
  private watchdogExhaustedCount = 0;
  private signalSendFailures = 0;
  private signalingErrors = 0;
  private cameraUsed = false;
  private screenShareUsed = false;
  private summaryReported = false;

  constructor(options: VoiceCallManagerOptions) {
    this.client = options.client;
    this.callId = options.callId ?? createSessionId();
    this.conversationId = options.conversationId;
    this.conversationTitle = options.conversationTitle;
    this.isGroup = options.isGroup;
    this.localUser = options.localUser;
    this.allowedMemberIds = new Set(options.allowedMemberIds);
    this.onStateChange = options.onStateChange;
    this.onCallTimeout = options.onCallTimeout;
    this.localSessionId = createSessionId();
    this.iceServers = resolveWebRtcIceServers();
    this.turnServerCount = countTurnIceServers(this.iceServers);
    this.diagnostics = {
      hasTurnConfigured: this.turnServerCount > 0,
      turnFetchStatus: "pending",
      peers: [],
      updatedAt: Date.now(),
      failureHint: null,
    };

    this.participants.set(this.localUser.userId, this.buildLocalPresence());
  }

  private buildLocalPresence(): CallParticipantPresence {
    return {
      ...this.localUser,
      sessionId: this.localSessionId,
      muted: this.isMuted,
      deafened: this.isDeafened,
      cameraEnabled: this.isCameraEnabled,
      screenSharing: this.isScreenSharing,
      cameraStreamId: this.localCameraStream?.id ?? null,
      screenStreamId: this.localScreenStream?.id ?? null,
      joinedAt: this.joinedAt,
    };
  }

  private getLocalVideoTrackMeta(): {
    cameraStreamId: string | null;
    screenStreamId: string | null;
  } {
    return {
      cameraStreamId: this.localCameraStream?.id ?? null,
      screenStreamId: this.localScreenStream?.id ?? null,
    };
  }

  getSnapshot(): VoiceCallSnapshot {
    const remoteAudioStreams = new Map<string, MediaStream>();
    const remoteCameraStreams = new Map<string, MediaStream>();
    const remoteScreenStreams = new Map<string, MediaStream>();

    for (const [remoteUserId, entry] of this.peers.entries()) {
      if (!this.allowedMemberIds.has(remoteUserId)) {
        continue;
      }

      if (entry.remoteAudioStream) {
        remoteAudioStreams.set(remoteUserId, entry.remoteAudioStream);
      }

      const presence = this.participants.get(remoteUserId);
      if (entry.remoteCameraStream && presence?.cameraEnabled) {
        remoteCameraStreams.set(remoteUserId, entry.remoteCameraStream);
      }

      if (entry.remoteScreenStream && presence?.screenSharing) {
        remoteScreenStreams.set(remoteUserId, entry.remoteScreenStream);
      }
    }

    const orderedParticipants = Array.from(this.participants.values())
      .filter((participant) => this.allowedMemberIds.has(participant.userId))
      .slice(0, MAX_GROUP_MEMBERS)
      .sort((a, b) => {
        if (a.userId === this.localUser.userId) {
          return -1;
        }
        if (b.userId === this.localUser.userId) {
          return 1;
        }
        return a.joinedAt.localeCompare(b.joinedAt);
      });

    const peerStates = Array.from(this.peers.values())
      .filter((entry) => this.allowedMemberIds.has(entry.remoteUserId))
      .map((entry) => entry.pc.connectionState);
    const mediaStatus: VoiceCallSnapshot["mediaStatus"] =
      peerStates.length === 0
        ? "waiting"
        : peerStates.some((state) => state === "connected")
          ? "connected"
          : peerStates.every((state) => state === "failed")
            ? "failed"
            : "connecting";

    return {
      callId: this.callId,
      conversationId: this.conversationId,
      conversationTitle: this.conversationTitle,
      isGroup: this.isGroup,
      status: this.status,
      mediaStatus,
      participants: orderedParticipants,
      speakingUserIds: Array.from(this.speakingUserIds),
      remoteAudioStreams,
      remoteCameraStreams,
      remoteScreenStreams,
      localCameraStream: this.localCameraStream,
      localScreenStream: this.localScreenStream,
      hasMicrophone: this.hasMicrophone,
      micWarning: this.micWarning,
      isMuted: this.isMuted,
      isDeafened: this.isDeafened,
      isCameraEnabled: this.isCameraEnabled,
      cameraFacingMode: this.cameraFacingMode,
      isScreenSharing: this.isScreenSharing,
      startedAt: this.startedAt,
      error: this.error,
      diagnostics: this.diagnostics,
    };
  }

  async collectDiagnostics(): Promise<CallDiagnosticsSummary> {
    const hasTurn = hasTurnIceServerConfigured(this.iceServers);
    const peerDiagnostics: PeerCallDiagnostics[] = [];

    for (const [remoteUserId, entry] of this.peers.entries()) {
      if (!this.allowedMemberIds.has(remoteUserId)) {
        continue;
      }
      const participant = this.participants.get(remoteUserId);
      const remoteLabel = participant?.fullName ?? "Participante";
      const iceConnectionState = entry.pc.iceConnectionState ?? "new";
      const connectionState = entry.pc.connectionState ?? "new";
      const connectMs =
        entry.connectedAt !== null
          ? Math.max(0, entry.connectedAt - entry.createdAt)
          : null;

      if (typeof entry.pc.getStats === "function") {
        try {
          const stats = await entry.pc.getStats();
          const diag = extractPeerDiagnosticsFromStats(stats, {
            remoteUserId,
            remoteLabel,
            iceConnectionState,
            connectionState,
            connectMs,
          });
          entry.lastDiagnostics = diag;
          this.peerTelemetrySnapshots.set(remoteUserId, diag);
          peerDiagnostics.push(diag);
          continue;
        } catch {
          // fallback sem stats detalhados
        }
      }

      const fallbackDiag = buildFallbackPeerDiagnostics({
        remoteUserId,
        remoteLabel,
        iceConnectionState,
        connectionState,
        connectMs,
      });
      entry.lastDiagnostics = fallbackDiag;
      this.peerTelemetrySnapshots.set(remoteUserId, fallbackDiag);
      peerDiagnostics.push(fallbackDiag);
    }

    const summary: CallDiagnosticsSummary = {
      hasTurnConfigured: hasTurn,
      turnFetchStatus: this.turnFetchStatus,
      peers: peerDiagnostics,
      updatedAt: Date.now(),
      failureHint: computeCallFailureHint(hasTurn, peerDiagnostics),
    };
    this.diagnostics = summary;
    return summary;
  }

  private startDiagnosticsPolling(): void {
    if (this.diagnosticsTimer !== null || this.disposed) {
      return;
    }
    this.diagnosticsTimer = setInterval(() => {
      if (this.disposed) {
        return;
      }
      void this.collectDiagnostics().then(() => {
        this.emit();
      });
    }, DIAGNOSTICS_POLL_INTERVAL_MS);
  }

  private async reportCallFailureTelemetry(
    entry: PeerConnectionEntry,
    overrideCategory?: CallFailureCategory,
  ): Promise<void> {
    entry.everFailed = true;
    this.everFailedPeers.add(entry.remoteUserId);

    const dedupKey = `${entry.remoteUserId}:${entry.remoteSessionId}:${overrideCategory ?? "ice_failed"}`;
    if (this.reportedFailurePeers.has(dedupKey)) {
      return;
    }
    this.reportedFailurePeers.add(dedupKey);

    const summary = await this.collectDiagnostics();
    const peerDiag = summary.peers.find(
      (p) => p.remoteUserId === entry.remoteUserId,
    );

    const category: CallFailureCategory =
      overrideCategory ??
      (!summary.hasTurnConfigured
        ? "ice_failed_no_turn"
        : !peerDiag?.usingTurn
          ? "ice_failed_no_relay"
          : "ice_failed_with_turn");

    const shouldAlsoLogClient = !this.reportedSessionCategories.has(category);
    this.reportedSessionCategories.add(category);

    void recordCallFailureEvent(
      {
        category,
        isGroup: this.isGroup,
        peerCount: this.peers.size,
        hasTurnConfigured: summary.hasTurnConfigured,
        turnFetchStatus: this.turnFetchStatus,
        usingTurn: peerDiag?.usingTurn ?? false,
        iceState:
          peerDiag?.iceConnectionState ??
          entry.pc.iceConnectionState ??
          "unknown",
        connectionState:
          peerDiag?.connectionState ?? entry.pc.connectionState ?? "failed",
        candidateType: peerDiag?.candidateType ?? "unknown",
        localProtocol: peerDiag?.localProtocol ?? "unknown",
        relayProtocol: peerDiag?.relayProtocol ?? "unknown",
        rttMs: peerDiag?.rttMs ?? null,
        packetLossPct: peerDiag?.packetLossPct ?? null,
        jitterMs: peerDiag?.jitterMs ?? null,
        negotiationAttempts: entry.negotiationAttempts,
      },
      { alsoReportClientLog: shouldAlsoLogClient },
    );
    this.emit();
  }

  private reportSessionLevelFailure(category: CallFailureCategory): void {
    if (this.reportedSessionCategories.has(category)) {
      return;
    }
    this.reportedSessionCategories.add(category);
    const hasTurn = hasTurnIceServerConfigured(this.iceServers);
    void recordCallFailureEvent(
      {
        category,
        isGroup: this.isGroup,
        peerCount: this.peers.size,
        hasTurnConfigured: hasTurn,
        turnFetchStatus: this.turnFetchStatus,
        usingTurn: false,
        iceState: "unknown",
        connectionState: "unknown",
        candidateType: "unknown",
        localProtocol: "unknown",
        relayProtocol: "unknown",
        rttMs: null,
        packetLossPct: null,
        jitterMs: null,
        negotiationAttempts: this.watchdogRestarts,
      },
      { alsoReportClientLog: category !== "signal_send_failed" },
    );
  }

  private emitCallSessionSummary(): void {
    if (this.summaryReported) {
      return;
    }
    const hasNotableEvent =
      this.maxPeers > 0 ||
      this.signalingErrors > 0 ||
      (this.turnFetchStatus !== "ok" && this.turnFetchStatus !== "pending");
    if (!hasNotableEvent) {
      return;
    }
    this.summaryReported = true;

    void recordCallSessionSummary(
      buildCallSessionSummaryPayload({
        isGroup: this.isGroup,
        maxPeers: this.maxPeers,
        connectedPeers: this.everConnectedPeers.size,
        failedPeers: this.everFailedPeers.size,
        startedAt: this.startedAt,
        iceServers: this.iceServers,
        turnFetchStatus: this.turnFetchStatus,
        turnServerCount: this.turnServerCount,
        snapshots: Array.from(this.peerTelemetrySnapshots.values()),
        watchdogRestarts: this.watchdogRestarts,
        watchdogExhausted: this.watchdogExhaustedCount,
        signalSendFailures: this.signalSendFailures,
        signalingErrors: this.signalingErrors,
        cameraUsed: this.cameraUsed,
        screenShareUsed: this.screenShareUsed,
      }),
    );
  }

  private emit(): void {
    if (!this.disposed) {
      this.onStateChange(this.getSnapshot());
    }
  }

  async start(): Promise<void> {
    this.emit();
    const turnReady = this.loadTurnIceServers();

    try {
      const micStream = await acquireVoiceMicrophoneStream();
      if (this.disposed) {
        stopMediaStream(micStream);
        return;
      }

      this.localAudioStream = micStream;
      this.hasMicrophone = true;
      this.micWarning = null;
      this.isMuted = voicePrefsStore.read().joinMuted;
      if (this.isMuted) {
        for (const track of micStream.getAudioTracks()) {
          track.enabled = false;
        }
      }
      this.stopVoiceMonitor = createVoiceActivityMonitor(
        micStream,
        (speaking) => {
          if (speaking && !this.isMuted) {
            this.speakingUserIds.add(this.localUser.userId);
          } else {
            this.speakingUserIds.delete(this.localUser.userId);
          }
          this.emit();
        },
      );
      this.watchMicrophone(micStream);
    } catch (micErr) {
      if (this.disposed) {
        return;
      }
      this.localAudioStream = null;
      this.hasMicrophone = false;
      this.isMuted = true;
      this.micWarning =
        micErr instanceof Error
          ? micErr.message
          : "Microfone indisponível. Você entrou em modo escuta.";
    }

    this.emit();

    await turnReady;
    if (this.disposed) {
      return;
    }
    this.diagnostics = {
      ...this.diagnostics,
      hasTurnConfigured: hasTurnIceServerConfigured(this.iceServers),
      turnFetchStatus: this.turnFetchStatus,
      updatedAt: Date.now(),
    };
    this.startDiagnosticsPolling();

    const channel = createCallRealtimeChannel(
      this.client,
      this.conversationId,
      this.localUser.userId,
    );
    this.channel = channel;

    channel
      .on("presence", { event: "sync" }, () => {
        this.handlePresenceSync();
      })
      .on("broadcast", { event: "webrtc:signal" }, (event) => {
        const rawPayload =
          event && typeof event === "object" && "payload" in event
            ? event.payload
            : event;
        void this.handleIncomingSignalPayload(rawPayload);
      })
      .subscribe((status) => {
        if (this.disposed) {
          return;
        }
        if (status === "SUBSCRIBED") {
          this.status = "connected";
          this.error = null;
          void this.publishPresence();
          this.handlePresenceSync();
          this.emit();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          this.signalingErrors += 1;
          this.reportSessionLevelFailure("signaling_channel_error");
          this.error =
            "Conexão de sinalização instável. Tentando restabelecer a chamada...";
          this.emit();
        }
      });
  }

  private async loadTurnIceServers(): Promise<void> {
    const result = await fetchTurnIceServersFromEdge(
      this.client,
      this.iceServers,
    );
    this.iceServers = result.iceServers;
    this.turnServerCount = result.turnServerCount;
    this.turnFetchStatus = result.turnFetchStatus;
    if (result.failed) {
      this.reportSessionLevelFailure("turn_fetch_failed");
    }
  }

  /**
   * Trocar ou desligar o fone encerra a trilha do microfone ("ended"). Reabre o
   * microfone padrão sem derrubar a chamada e sem desfazer o mudo do usuário.
   */
  private watchMicrophone(stream: MediaStream): void {
    for (const track of stream.getAudioTracks()) {
      if (typeof track.addEventListener !== "function") {
        continue;
      }
      track.addEventListener("ended", () => {
        if (
          this.disposed ||
          this.localAudioStream !== stream ||
          this.micRecoveryTimer !== null
        ) {
          return;
        }
        const keepMuted = this.isMuted;
        this.micRecoveryTimer = setTimeout(() => {
          this.micRecoveryTimer = null;
          if (this.disposed || this.localAudioStream !== stream) {
            return;
          }
          void this.retryMicrophone({ keepMuted });
        }, 500);
      });
    }
  }

  async retryMicrophone(
    options: { keepMuted?: boolean } = {},
  ): Promise<boolean> {
    if (this.disposed) {
      return false;
    }

    try {
      const micStream = await acquireVoiceMicrophoneStream();
      if (this.disposed) {
        stopMediaStream(micStream);
        return false;
      }

      this.stopVoiceMonitor();
      stopMediaStream(this.localAudioStream);

      this.localAudioStream = micStream;
      this.hasMicrophone = true;
      this.micWarning = null;
      this.isMuted = options.keepMuted === true;
      if (this.isMuted) {
        for (const track of micStream.getAudioTracks()) {
          track.enabled = false;
        }
      }
      this.watchMicrophone(micStream);
      this.stopVoiceMonitor = createVoiceActivityMonitor(
        micStream,
        (speaking) => {
          if (speaking && !this.isMuted) {
            this.speakingUserIds.add(this.localUser.userId);
          } else {
            this.speakingUserIds.delete(this.localUser.userId);
          }
          this.emit();
        },
      );

      const audioTrack = micStream.getAudioTracks()[0];
      if (audioTrack) {
        await attachAudioTrackToPeers(
          this.peers.values(),
          audioTrack,
          micStream,
          (entry) => this.renegotiatePeer(entry),
        );
      }

      await this.publishPresence();
      this.emit();
      return true;
    } catch (err) {
      this.micWarning =
        err instanceof Error
          ? err.message
          : "Não foi possível ativar o microfone.";
      this.emit();
      return false;
    }
  }

  private async publishPresence(): Promise<void> {
    if (!this.channel || this.disposed) {
      return;
    }

    const localPresence = this.buildLocalPresence();
    this.participants.set(this.localUser.userId, localPresence);

    try {
      await this.channel.track(localPresence);
    } catch {
      // Falhas transitórias de presence não encerram a chamada ativa.
    }
  }

  updateAllowedMembers(memberIds: ReadonlyArray<string>): void {
    this.allowedMemberIds = new Set(memberIds);

    for (const remoteUserId of Array.from(this.peers.keys())) {
      if (!this.allowedMemberIds.has(remoteUserId)) {
        this.teardownPeer(remoteUserId);
      }
    }

    for (const userId of Array.from(this.participants.keys())) {
      if (userId !== this.localUser.userId && !this.allowedMemberIds.has(userId)) {
        this.participants.delete(userId);
      }
    }

    this.emit();
  }

  private handlePresenceSync(): void {
    if (!this.channel || this.disposed) {
      return;
    }

    const rawState = this.channel.presenceState<CallParticipantPresence>();
    const { nextParticipants, activeRemoteIds } = parsePresenceEntries(
      rawState,
      this.buildLocalPresence(),
      this.allowedMemberIds,
    );

    for (const remoteUserId of activeRemoteIds) {
      const normalized = nextParticipants.get(remoteUserId);
      if (!normalized) {
        continue;
      }

      const existingPeer = this.peers.get(remoteUserId);
      if (
        !existingPeer ||
        existingPeer.remoteSessionId !== normalized.sessionId
      ) {
        const created = this.ensurePeerConnection(
          remoteUserId,
          normalized.sessionId,
        );
        if (created) {
          created.expectedCameraStreamId = normalized.cameraStreamId ?? null;
          created.expectedScreenStreamId = normalized.screenStreamId ?? null;
        }
      } else {
        if (normalized.cameraStreamId) {
          existingPeer.expectedCameraStreamId = normalized.cameraStreamId;
        }
        if (normalized.screenStreamId) {
          existingPeer.expectedScreenStreamId = normalized.screenStreamId;
        }
        if (!normalized.cameraEnabled && existingPeer.remoteCameraStream) {
          existingPeer.remoteCameraStream = null;
          existingPeer.expectedCameraStreamId = null;
        }
        if (!normalized.screenSharing && existingPeer.remoteScreenStream) {
          existingPeer.remoteScreenStream = null;
          existingPeer.expectedScreenStreamId = null;
        }
      }
    }

    for (const remoteUserId of Array.from(this.peers.keys())) {
      if (!activeRemoteIds.has(remoteUserId)) {
        this.teardownPeer(remoteUserId);
      }
    }

    this.participants.clear();
    for (const [id, entry] of nextParticipants.entries()) {
      this.participants.set(id, entry);
    }

    for (const remoteUserId of activeRemoteIds) {
      const presence = this.participants.get(remoteUserId);
      if (presence) {
        void this.flushPendingSignals(remoteUserId, presence.sessionId);
      }
    }

    this.emit();
  }

  private ensurePeerConnection(
    remoteUserId: string,
    remoteSessionId: string,
  ): PeerConnectionEntry | null {
    if (
      this.disposed ||
      remoteUserId === this.localUser.userId ||
      !this.allowedMemberIds.has(remoteUserId)
    ) {
      return null;
    }

    const existing = this.peers.get(remoteUserId);
    if (existing && existing.remoteSessionId === remoteSessionId) {
      return existing;
    }

    if (existing) {
      this.teardownPeer(remoteUserId);
    }

    if (this.peers.size >= MAX_GROUP_MEMBERS - 1) {
      return null;
    }

    const entry = createPeerConnectionEntry({
      iceServers: this.iceServers,
      localUserId: this.localUser.userId,
      localSessionId: this.localSessionId,
      remoteUserId,
      remoteSessionId,
    });
    const { pc } = entry;

    this.peers.set(remoteUserId, entry);
    if (this.peers.size > this.maxPeers) {
      this.maxPeers = this.peers.size;
    }

    attachLocalTracksToPeer(entry, {
      audioStream: this.localAudioStream,
      cameraStream: this.localCameraStream,
      screenStream: this.localScreenStream,
    });

    pc.onnegotiationneeded = async () => {
      await this.renegotiatePeer(entry);
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.disposed) {
        return;
      }

      const init = event.candidate.toJSON();
      void this.sendSignal({
        conversationId: this.conversationId,
        fromUserId: this.localUser.userId,
        toUserId: remoteUserId,
        fromSessionId: this.localSessionId,
        toSessionId: remoteSessionId,
        kind: "ice-candidate",
        candidate: {
          candidate: init.candidate ?? "",
          sdpMid: init.sdpMid ?? null,
          sdpMLineIndex: init.sdpMLineIndex ?? null,
          usernameFragment: init.usernameFragment ?? null,
        },
      });
    };

    pc.oniceconnectionstatechange = () => {
      if (this.disposed) {
        return;
      }
      if (pc.iceConnectionState === "failed") {
        void this.reportCallFailureTelemetry(entry);
      } else {
        void this.collectDiagnostics().then(() => this.emit());
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.disposed) {
        return;
      }
      if (pc.connectionState === "connected") {
        entry.negotiationAttempts = 0;
        if (entry.connectedAt === null) {
          entry.connectedAt = Date.now();
        }
        entry.everConnected = true;
        this.everConnectedPeers.add(entry.remoteUserId);
        if (entry.watchdogTimer !== null) {
          clearTimeout(entry.watchdogTimer);
          entry.watchdogTimer = null;
        }
        void this.collectDiagnostics().then(() => this.emit());
      } else if (pc.connectionState === "failed") {
        void this.reportCallFailureTelemetry(entry);
        try {
          pc.restartIce();
        } catch {
          // noop
        }
        this.scheduleNegotiationWatchdog(entry);
      } else if (pc.connectionState === "disconnected") {
        this.scheduleNegotiationWatchdog(entry);
        void this.collectDiagnostics().then(() => this.emit());
      }
      this.emit();
    };

    pc.ontrack = (event) => {
      if (this.disposed) {
        return;
      }

      const stream = event.streams[0] ?? new MediaStream([event.track]);

      if (event.track.kind === "audio") {
        entry.remoteAudioStream = stream;
        this.audioMonitors.get(remoteUserId)?.();
        const stopMonitor = createVoiceActivityMonitor(stream, (speaking) => {
          if (speaking) {
            this.speakingUserIds.add(remoteUserId);
          } else {
            this.speakingUserIds.delete(remoteUserId);
          }
          this.emit();
        });
        this.audioMonitors.set(remoteUserId, stopMonitor);
        this.emit();
        return;
      }

      if (event.track.kind === "video") {
        const presence = this.participants.get(remoteUserId);
        const streamId = stream.id ?? "";
        const expectedScreenId =
          entry.expectedScreenStreamId ?? presence?.screenStreamId ?? null;
        const expectedCameraId =
          entry.expectedCameraStreamId ?? presence?.cameraStreamId ?? null;

        const isCameraTrack =
          (expectedCameraId !== null && streamId === expectedCameraId) ||
          (expectedScreenId !== null &&
            streamId !== expectedScreenId &&
            Boolean(presence?.cameraEnabled)) ||
          (Boolean(presence?.cameraEnabled) && !presence?.screenSharing);

        if (isCameraTrack) {
          entry.remoteCameraStream = stream;
          event.track.onended = () => {
            if (entry.remoteCameraStream === stream) {
              entry.remoteCameraStream = null;
              this.emit();
            }
          };
        } else {
          entry.remoteScreenStream = stream;
          event.track.onended = () => {
            if (entry.remoteScreenStream === stream) {
              entry.remoteScreenStream = null;
              this.emit();
            }
          };
        }
        this.emit();
      }
    };

    this.scheduleNegotiationWatchdog(entry);
    return entry;
  }

  async handleIncomingSignalPayload(rawPayload: unknown): Promise<void> {
    if (this.disposed) {
      return;
    }

    const parsed = callSignalEnvelopeSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return;
    }

    const signal = parsed.data;
    if (
      signal.conversationId !== this.conversationId ||
      signal.toUserId !== this.localUser.userId ||
      signal.fromUserId === this.localUser.userId ||
      !this.allowedMemberIds.has(signal.fromUserId)
    ) {
      return;
    }

    if (
      signal.toSessionId &&
      signal.toSessionId !== this.localSessionId
    ) {
      return;
    }

    const activeParticipant = this.participants.get(signal.fromUserId);
    if (
      !activeParticipant ||
      activeParticipant.sessionId !== signal.fromSessionId
    ) {
      if (
        signal.kind === "offer" ||
        signal.kind === "answer" ||
        signal.kind === "ice-candidate"
      ) {
        this.pendingSignalBuffer.enqueue(
          `${signal.fromUserId}:${signal.fromSessionId}`,
          rawPayload,
        );
      }
      return;
    }

    const existingPeer = this.peers.get(signal.fromUserId);
    if (existingPeer && existingPeer.remoteSessionId !== signal.fromSessionId) {
      return;
    }

    if (signal.kind === "hangup") {
      this.teardownPeer(signal.fromUserId);
      this.participants.delete(signal.fromUserId);
      this.emit();
      return;
    }

    if (signal.kind === "video-track-state") {
      const existing = this.peers.get(signal.fromUserId);
      const participant = this.participants.get(signal.fromUserId);
      if (signal.trackKind === "camera") {
        if (existing) {
          existing.expectedCameraStreamId = signal.active
            ? (signal.streamId ?? existing.expectedCameraStreamId)
            : null;
          if (!signal.active) {
            existing.remoteCameraStream = null;
          }
        }
        if (participant) {
          this.participants.set(signal.fromUserId, {
            ...participant,
            cameraEnabled: signal.active,
            cameraStreamId: signal.active ? (signal.streamId ?? null) : null,
          });
        }
      } else {
        if (existing) {
          existing.expectedScreenStreamId = signal.active
            ? (signal.streamId ?? existing.expectedScreenStreamId)
            : null;
          if (!signal.active) {
            existing.remoteScreenStream = null;
          }
        }
        if (participant) {
          this.participants.set(signal.fromUserId, {
            ...participant,
            screenSharing: signal.active,
            screenStreamId: signal.active ? (signal.streamId ?? null) : null,
          });
        }
      }
      this.emit();
      return;
    }

    if (signal.kind === "camera-stopped") {
      const existing = this.peers.get(signal.fromUserId);
      if (existing) {
        existing.remoteCameraStream = null;
        existing.expectedCameraStreamId = null;
      }
      const participant = this.participants.get(signal.fromUserId);
      if (participant) {
        this.participants.set(signal.fromUserId, {
          ...participant,
          cameraEnabled: false,
          cameraStreamId: null,
        });
      }
      this.emit();
      return;
    }

    if (signal.kind === "screen-share-stopped") {
      const existing = this.peers.get(signal.fromUserId);
      if (existing) {
        existing.remoteScreenStream = null;
        existing.expectedScreenStreamId = null;
      }
      const participant = this.participants.get(signal.fromUserId);
      if (participant) {
        this.participants.set(signal.fromUserId, {
          ...participant,
          screenSharing: false,
          screenStreamId: null,
        });
      }
      this.emit();
      return;
    }

    const entry = this.ensurePeerConnection(
      signal.fromUserId,
      signal.fromSessionId,
    );
    if (!entry) {
      return;
    }

    const { pc } = entry;

    if (signal.kind === "ice-candidate") {
      if (!pc.remoteDescription) {
        entry.pendingCandidates.push(signal.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(signal.candidate);
      } catch {
        // Ignorar candidatos atrasados após troca de descrição.
      }
      return;
    }

    const offerCollision =
      signal.kind === "offer" &&
      (entry.makingOffer || pc.signalingState !== "stable");

    entry.ignoreOffer = !entry.polite && offerCollision;
    if (entry.ignoreOffer) {
      return;
    }

    if (signal.videoTrackMeta) {
      if (signal.videoTrackMeta.cameraStreamId !== undefined) {
        entry.expectedCameraStreamId =
          signal.videoTrackMeta.cameraStreamId ?? null;
      }
      if (signal.videoTrackMeta.screenStreamId !== undefined) {
        entry.expectedScreenStreamId =
          signal.videoTrackMeta.screenStreamId ?? null;
      }
    }

    try {
      await pc.setRemoteDescription(signal.sdp);

      while (entry.pendingCandidates.length > 0) {
        const candidate = entry.pendingCandidates.shift();
        if (candidate) {
          await pc.addIceCandidate(candidate).catch(() => undefined);
        }
      }

      if (signal.kind === "offer") {
        await pc.setLocalDescription();
        if (pc.localDescription && pc.localDescription.type === "answer") {
          await this.sendSignal({
            conversationId: this.conversationId,
            fromUserId: this.localUser.userId,
            toUserId: signal.fromUserId,
            fromSessionId: this.localSessionId,
            toSessionId: signal.fromSessionId,
            kind: "answer",
            sdp: {
              type: "answer",
              sdp: pc.localDescription.sdp,
            },
            videoTrackMeta: this.getLocalVideoTrackMeta(),
          });
        }
      }
    } catch {
      // Colisões ou estados encerrados podem falhar de forma segura.
    }
  }

  private async flushPendingSignals(
    remoteUserId: string,
    remoteSessionId: string,
  ): Promise<void> {
    const payloads = this.pendingSignalBuffer.drain(
      `${remoteUserId}:${remoteSessionId}`,
    );
    for (const payload of payloads) {
      if (this.disposed) {
        return;
      }
      await this.handleIncomingSignalPayload(payload);
    }
  }

  private async renegotiatePeer(entry: PeerConnectionEntry): Promise<void> {
    await renegotiatePeerConnection({
      entry,
      isDisposed: () => this.disposed,
      conversationId: this.conversationId,
      localUserId: this.localUser.userId,
      localSessionId: this.localSessionId,
      getVideoTrackMeta: () => this.getLocalVideoTrackMeta(),
      sendSignal: (signal) => this.sendSignal(signal),
    });
  }

  private scheduleNegotiationWatchdog(entry: PeerConnectionEntry): void {
    schedulePeerNegotiationWatchdog(entry, (target) =>
      executePeerNegotiationWatchdog({
        entry: target,
        isDisposed: () => this.disposed,
        isCurrentEntry: () => this.peers.get(target.remoteUserId) === target,
        onRestart: () => {
          this.watchdogRestarts += 1;
        },
        onExhausted: (exhaustedEntry) => {
          this.watchdogExhaustedCount += 1;
          void this.reportCallFailureTelemetry(
            exhaustedEntry,
            "watchdog_exhausted",
          );
        },
        renegotiate: (peer) => this.renegotiatePeer(peer),
        reschedule: (peer) => this.scheduleNegotiationWatchdog(peer),
      }),
    );
  }

  private async sendSignal(signal: CallSignalEnvelope): Promise<void> {
    const sent = await sendCallSignalWithRetry(
      () => this.channel,
      () => this.disposed,
      signal,
    );
    if (!sent && !this.disposed && signal.kind !== "hangup") {
      this.signalSendFailures += 1;
      this.reportSessionLevelFailure("signal_send_failed");
    }
  }

  /** True quando algum peer já chegou a conectar nesta sessão (a chamada foi atendida). */
  hasEverConnected(): boolean {
    return this.everConnectedPeers.size > 0;
  }

  toggleMute(): boolean {
    if (!this.hasMicrophone) {
      this.isMuted = true;
      void this.retryMicrophone();
      return true;
    }

    this.isMuted = !this.isMuted;
    if (this.localAudioStream) {
      for (const track of this.localAudioStream.getAudioTracks()) {
        track.enabled = !this.isMuted;
      }
    }
    if (this.isMuted) {
      this.speakingUserIds.delete(this.localUser.userId);
    }
    void this.publishPresence();
    this.emit();
    return this.isMuted;
  }

  toggleDeafen(): boolean {
    this.isDeafened = !this.isDeafened;
    if (this.isDeafened && !this.isMuted) {
      this.isMuted = true;
      if (this.localAudioStream) {
        for (const track of this.localAudioStream.getAudioTracks()) {
          track.enabled = false;
        }
      }
      this.speakingUserIds.delete(this.localUser.userId);
    }
    void this.publishPresence();
    this.emit();
    return this.isDeafened;
  }

  async startCamera(
    facingMode: "user" | "environment" = this.cameraFacingMode,
  ): Promise<boolean> {
    if (this.disposed) {
      return false;
    }

    if (this.isCameraEnabled && this.localCameraStream) {
      return true;
    }

    try {
      const cameraStream = await acquireCameraVideoStream(undefined, facingMode);
      if (this.disposed) {
        stopMediaStream(cameraStream);
        return false;
      }

      const cameraTrack = cameraStream.getVideoTracks()[0];
      if (!cameraTrack || !isAuthorizedCameraTrack(cameraTrack)) {
        stopMediaStream(cameraStream);
        return false;
      }

      this.localCameraStream = cameraStream;
      this.cameraFacingMode = facingMode;
      this.isCameraEnabled = true;
      this.cameraUsed = true;
      this.error = null;

      cameraTrack.onended = () => {
        if (this.localCameraStream === cameraStream) {
          void this.stopCamera();
        }
      };

      await publishVideoTrackToPeers({
        peers: this.peers.values(),
        trackKind: "camera",
        track: cameraTrack,
        stream: cameraStream,
        conversationId: this.conversationId,
        localUserId: this.localUser.userId,
        localSessionId: this.localSessionId,
        sendSignal: (signal) => this.sendSignal(signal),
        renegotiate: (entry) => this.renegotiatePeer(entry),
      });

      await this.publishPresence();
      this.emit();
      return true;
    } catch (err) {
      this.error =
        err instanceof Error
          ? err.message
          : "Não foi possível ativar sua câmera.";
      this.emit();
      throw err;
    }
  }

  async switchCamera(): Promise<boolean> {
    if (this.disposed || !this.isCameraEnabled) {
      return false;
    }

    const nextFacingMode: "user" | "environment" =
      this.cameraFacingMode === "user" ? "environment" : "user";
    const previousStream = this.localCameraStream;

    try {
      const nextStream = await acquireCameraVideoStream(
        undefined,
        nextFacingMode,
      );
      if (this.disposed) {
        stopMediaStream(nextStream);
        return false;
      }

      const nextTrack = nextStream.getVideoTracks()[0];
      if (!nextTrack || !isAuthorizedCameraTrack(nextTrack)) {
        stopMediaStream(nextStream);
        return false;
      }

      this.localCameraStream = nextStream;
      this.cameraFacingMode = nextFacingMode;
      this.error = null;

      nextTrack.onended = () => {
        if (this.localCameraStream === nextStream) {
          void this.stopCamera();
        }
      };

      await publishVideoTrackToPeers({
        peers: this.peers.values(),
        trackKind: "camera",
        track: nextTrack,
        stream: nextStream,
        conversationId: this.conversationId,
        localUserId: this.localUser.userId,
        localSessionId: this.localSessionId,
        sendSignal: (signal) => this.sendSignal(signal),
        renegotiate: (entry) => this.renegotiatePeer(entry),
      });

      stopMediaStream(previousStream);
      await this.publishPresence();
      this.emit();
      return true;
    } catch (err) {
      this.error =
        err instanceof Error
          ? err.message
          : "Não foi possível alternar a câmera neste dispositivo.";
      this.emit();
      return false;
    }
  }

  async stopCamera(): Promise<void> {
    if (!this.isCameraEnabled && !this.localCameraStream) {
      return;
    }

    const currentStream = this.localCameraStream;
    this.localCameraStream = null;
    this.isCameraEnabled = false;
    stopMediaStream(currentStream);

    await removeVideoTrackFromPeers({
      peers: this.peers.values(),
      trackKind: "camera",
      conversationId: this.conversationId,
      localUserId: this.localUser.userId,
      localSessionId: this.localSessionId,
      sendSignal: (signal) => this.sendSignal(signal),
      renegotiate: (entry) => this.renegotiatePeer(entry),
    });

    await this.publishPresence();
    this.emit();
  }

  async startScreenShare(): Promise<boolean> {
    if (this.disposed) {
      return false;
    }

    if (this.isScreenSharing && this.localScreenStream) {
      return true;
    }

    try {
      const screenStream = await acquireScreenShareStream();
      if (this.disposed) {
        stopMediaStream(screenStream);
        return false;
      }

      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack || !isAuthorizedScreenShareTrack(screenTrack)) {
        stopMediaStream(screenStream);
        return false;
      }

      this.localScreenStream = screenStream;
      this.isScreenSharing = true;
      this.screenShareUsed = true;
      this.error = null;

      screenTrack.onended = () => {
        void this.stopScreenShare();
      };

      await publishVideoTrackToPeers({
        peers: this.peers.values(),
        trackKind: "screen",
        track: screenTrack,
        stream: screenStream,
        conversationId: this.conversationId,
        localUserId: this.localUser.userId,
        localSessionId: this.localSessionId,
        sendSignal: (signal) => this.sendSignal(signal),
        renegotiate: (entry) => this.renegotiatePeer(entry),
      });

      await this.publishPresence();
      this.emit();
      return true;
    } catch (err) {
      if (err instanceof MediaCaptureCancelledError) {
        return false;
      }
      this.error =
        err instanceof Error
          ? err.message
          : "Não foi possível compartilhar sua tela.";
      this.emit();
      throw err;
    }
  }

  async stopScreenShare(): Promise<void> {
    if (!this.isScreenSharing && !this.localScreenStream) {
      return;
    }

    const currentStream = this.localScreenStream;
    this.localScreenStream = null;
    this.isScreenSharing = false;
    stopMediaStream(currentStream);

    await removeVideoTrackFromPeers({
      peers: this.peers.values(),
      trackKind: "screen",
      conversationId: this.conversationId,
      localUserId: this.localUser.userId,
      localSessionId: this.localSessionId,
      sendSignal: (signal) => this.sendSignal(signal),
      renegotiate: (entry) => this.renegotiatePeer(entry),
    });

    await this.publishPresence();
    this.emit();
  }

  private teardownPeer(remoteUserId: string): void {
    const entry = this.peers.get(remoteUserId);
    if (!entry) {
      return;
    }

    this.audioMonitors.get(remoteUserId)?.();
    this.audioMonitors.delete(remoteUserId);
    this.speakingUserIds.delete(remoteUserId);
    teardownPeerEntry(entry);
    this.peers.delete(remoteUserId);
  }

  async leaveCall(): Promise<void> {
    if (this.disposed) {
      return;
    }
    if (this.peers.size > 0) {
      try {
        await this.collectDiagnostics();
      } catch {
        // noop
      }
    }
    this.emitCallSessionSummary();
    this.disposed = true;
    if (this.micRecoveryTimer !== null) {
      clearTimeout(this.micRecoveryTimer);
      this.micRecoveryTimer = null;
    }
    if (this.diagnosticsTimer !== null) {
      clearInterval(this.diagnosticsTimer);
      this.diagnosticsTimer = null;
    }

    for (const entry of this.peers.values()) {
      void this.sendSignal({
        conversationId: this.conversationId,
        fromUserId: this.localUser.userId,
        toUserId: entry.remoteUserId,
        fromSessionId: this.localSessionId,
        toSessionId: entry.remoteSessionId,
        kind: "hangup",
      });
    }

    for (const remoteUserId of Array.from(this.peers.keys())) {
      this.teardownPeer(remoteUserId);
    }
    this.pendingSignalBuffer.clear();

    this.stopVoiceMonitor();
    stopMediaStream(this.localAudioStream);
    stopMediaStream(this.localCameraStream);
    stopMediaStream(this.localScreenStream);
    this.localAudioStream = null;
    this.localCameraStream = null;
    this.localScreenStream = null;

    if (this.channel) {
      const ch = this.channel;
      this.channel = null;
      try {
        await ch.untrack();
      } catch {
        // noop
      }
      try {
        await this.client.removeChannel(ch);
      } catch {
        // noop
      }
    }
  }
}
