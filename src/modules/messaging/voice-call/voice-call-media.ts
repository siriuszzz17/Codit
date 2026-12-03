import {
  applyCameraVideoBitrateCap,
  applyScreenShareBitrateCap,
  isAuthorizedCameraTrack,
  isAuthorizedScreenShareTrack,
} from "@/modules/messaging/webrtc-media";
import type { CallSignalEnvelope } from "@/modules/messaging/messaging-schemas";
import type { PeerConnectionEntry } from "@/modules/messaging/voice-call/voice-call-types";

export function attachLocalTracksToPeer(
  entry: PeerConnectionEntry,
  streams: {
    audioStream: MediaStream | null;
    cameraStream: MediaStream | null;
    screenStream: MediaStream | null;
  },
): void {
  const { pc } = entry;
  const localAudioTrack = streams.audioStream?.getAudioTracks()[0];
  if (localAudioTrack && streams.audioStream) {
    entry.audioSender = pc.addTrack(localAudioTrack, streams.audioStream);
  } else if (typeof pc.addTransceiver === "function") {
    // Modo escuta sem microfone: negocia recebimento de áudio dos amigos.
    entry.audioTransceiver = pc.addTransceiver("audio", {
      direction: "recvonly",
    });
  }

  const localCameraTrack = streams.cameraStream?.getVideoTracks()[0];
  if (
    localCameraTrack &&
    streams.cameraStream &&
    isAuthorizedCameraTrack(localCameraTrack)
  ) {
    entry.cameraSender = pc.addTrack(localCameraTrack, streams.cameraStream);
    void applyCameraVideoBitrateCap(entry.cameraSender);
  }

  const localScreenTrack = streams.screenStream?.getVideoTracks()[0];
  if (
    localScreenTrack &&
    streams.screenStream &&
    isAuthorizedScreenShareTrack(localScreenTrack)
  ) {
    entry.screenSender = pc.addTrack(localScreenTrack, streams.screenStream);
    void applyScreenShareBitrateCap(entry.screenSender);
  }
}

export async function attachAudioTrackToPeers(
  peers: Iterable<PeerConnectionEntry>,
  audioTrack: MediaStreamTrack,
  micStream: MediaStream,
  renegotiate: (entry: PeerConnectionEntry) => Promise<void>,
): Promise<void> {
  for (const entry of peers) {
    try {
      if (entry.audioSender) {
        await entry.audioSender.replaceTrack(audioTrack);
      } else if (entry.audioTransceiver) {
        entry.audioTransceiver.direction = "sendrecv";
        await entry.audioTransceiver.sender.replaceTrack(audioTrack);
        entry.audioSender = entry.audioTransceiver.sender;
        await renegotiate(entry);
      } else {
        entry.audioSender = entry.pc.addTrack(audioTrack, micStream);
        await renegotiate(entry);
      }
    } catch {
      // Segue para os demais participantes.
    }
  }
}

export async function publishVideoTrackToPeers(params: {
  peers: Iterable<PeerConnectionEntry>;
  trackKind: "camera" | "screen";
  track: MediaStreamTrack;
  stream: MediaStream;
  conversationId: string;
  localUserId: string;
  localSessionId: string;
  sendSignal: (signal: CallSignalEnvelope) => Promise<void>;
  renegotiate: (entry: PeerConnectionEntry) => Promise<void>;
}): Promise<void> {
  const {
    peers,
    trackKind,
    track,
    stream,
    conversationId,
    localUserId,
    localSessionId,
    sendSignal,
    renegotiate,
  } = params;

  for (const entry of peers) {
    try {
      void sendSignal({
        conversationId,
        fromUserId: localUserId,
        toUserId: entry.remoteUserId,
        fromSessionId: localSessionId,
        toSessionId: entry.remoteSessionId,
        kind: "video-track-state",
        trackKind,
        active: true,
        streamId: stream.id ?? null,
        trackId: track.id ?? null,
      });

      if (trackKind === "camera") {
        if (entry.cameraSender) {
          await entry.cameraSender.replaceTrack(track);
        } else {
          entry.cameraSender = entry.pc.addTrack(track, stream);
          await renegotiate(entry);
        }
        await applyCameraVideoBitrateCap(entry.cameraSender);
      } else {
        if (entry.screenSender) {
          await entry.screenSender.replaceTrack(track);
        } else {
          entry.screenSender = entry.pc.addTrack(track, stream);
          await renegotiate(entry);
        }
        await applyScreenShareBitrateCap(entry.screenSender);
      }
    } catch {
      // Segue para os demais participantes.
    }
  }
}

export async function removeVideoTrackFromPeers(params: {
  peers: Iterable<PeerConnectionEntry>;
  trackKind: "camera" | "screen";
  conversationId: string;
  localUserId: string;
  localSessionId: string;
  sendSignal: (signal: CallSignalEnvelope) => Promise<void>;
  renegotiate: (entry: PeerConnectionEntry) => Promise<void>;
}): Promise<void> {
  const {
    peers,
    trackKind,
    conversationId,
    localUserId,
    localSessionId,
    sendSignal,
    renegotiate,
  } = params;

  for (const entry of peers) {
    const sender =
      trackKind === "camera" ? entry.cameraSender : entry.screenSender;
    if (sender) {
      try {
        entry.pc.removeTrack(sender);
        await renegotiate(entry);
      } catch {
        // noop
      }
      if (trackKind === "camera") {
        entry.cameraSender = null;
      } else {
        entry.screenSender = null;
      }
    }

    void sendSignal({
      conversationId,
      fromUserId: localUserId,
      toUserId: entry.remoteUserId,
      fromSessionId: localSessionId,
      toSessionId: entry.remoteSessionId,
      kind: trackKind === "camera" ? "camera-stopped" : "screen-share-stopped",
    });
  }
}
