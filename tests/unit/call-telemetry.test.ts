import { describe, expect, it } from "vitest";
import {
  aggregateCallTelemetryEvents,
  buildSanitizedCallFailureContext,
  buildSanitizedCallSummaryContext,
  classifyTurnInvokeError,
  type CallTelemetryStoredEvent,
} from "@/modules/messaging/call-telemetry";

describe("call-telemetry", () => {
  it("sanitizes failure context with strict allowlist and zero PII", () => {
    const context = buildSanitizedCallFailureContext({
      category: "ice_failed_no_relay",
      isGroup: true,
      peerCount: 4,
      hasTurnConfigured: true,
      turnFetchStatus: "ok",
      usingTurn: false,
      iceState: "failed; ip=192.168.0.10" as string,
      connectionState: "failed",
      candidateType: "srflx",
      localProtocol: "udp",
      relayProtocol: "tls",
      rttMs: 142.7,
      packetLossPct: 6.456,
      jitterMs: 18.24,
      negotiationAttempts: 2,
      platform: "web",
    });

    expect(context).toEqual({
      event: "webrtc_call_failure",
      category: "ice_failed_no_relay",
      is_group: true,
      peer_count: 4,
      has_turn_configured: true,
      turn_fetch_status: "ok",
      using_turn: false,
      ice_state: "unknown",
      connection_state: "failed",
      candidate_type: "srflx",
      local_protocol: "udp",
      relay_protocol: "tls",
      rtt_ms: 143,
      packet_loss_pct: 6.5,
      jitter_ms: 18.2,
      negotiation_attempts: 2,
      platform: "web",
    });

    const serialized = JSON.stringify(context);
    expect(serialized).not.toContain("192.168.0.10");
  });

  it("sanitizes session summary context and deduplicates relay protocols", () => {
    const summary = buildSanitizedCallSummaryContext({
      isGroup: true,
      maxPeers: 5,
      connectedPeers: 4,
      failedPeers: 1,
      durationSeconds: 325.4,
      hasTurnConfigured: true,
      turnFetchStatus: "ok",
      turnServerCount: 2,
      anyUsingTurn: true,
      relayPeerCount: 2,
      srflxPeerCount: 2,
      hostPeerCount: 1,
      prflxPeerCount: 0,
      unknownCandidatePeerCount: 0,
      relayProtocols: ["tls", "udp", "tls", "unknown"],
      avgConnectMs: 1840.2,
      maxRttMs: 215,
      maxPacketLossPct: 3.18,
      maxJitterMs: 12.66,
      watchdogRestarts: 2,
      watchdogExhausted: 1,
      signalSendFailures: 0,
      signalingErrors: 0,
      cameraUsed: true,
      screenShareUsed: false,
      platform: "android",
    });

    expect(summary.relay_protocols).toBe("tls,udp");
    expect(summary.duration_s).toBe(325);
    expect(summary.max_packet_loss_pct).toBe(3.2);
    expect(summary.max_jitter_ms).toBe(12.7);
    expect(summary.platform).toBe("android");
  });

  it("classifies turn-credentials invoke errors accurately", () => {
    expect(classifyTurnInvokeError({ context: { status: 401 } })).toBe(
      "unauthorized",
    );
    expect(classifyTurnInvokeError({ context: { status: 503 } })).toBe(
      "not_configured",
    );
    expect(classifyTurnInvokeError({ context: { status: 502 } })).toBe(
      "provider_error",
    );
    expect(
      classifyTurnInvokeError({ message: "Request timeout exceeded" }),
    ).toBe("timeout");
    expect(classifyTurnInvokeError(new Error("Failed to fetch"))).toBe(
      "network_error",
    );
  });

  it("returns insufficient_data when sample size is too small", () => {
    const report = aggregateCallTelemetryEvents([
      {
        problem_type: "webrtc:call_summary",
        context_json: {
          is_group: true,
          failed_peers: 1,
          has_turn_configured: true,
          turn_fetch_status: "ok",
          any_using_turn: true,
          relay_peer_count: 1,
        },
      },
    ]);

    expect(report.totalSessions).toBe(1);
    expect(report.recommendation).toBe("insufficient_data");
  });

  it("recommends fix_turn_first when TURN is missing in more than 20% of sessions", () => {
    const events: CallTelemetryStoredEvent[] = Array.from(
      { length: 12 },
      () => ({
        problem_type: "webrtc:call_summary",
        context_json: {
          is_group: true,
          failed_peers: 1,
          has_turn_configured: false,
          turn_fetch_status: "not_configured",
          any_using_turn: false,
          srflx_peer_count: 2,
        },
      }),
    );
    events.push({
      problem_type: "webrtc:turn_fetch_failed",
      context_json: { category: "turn_fetch_failed" },
    });

    const report = aggregateCallTelemetryEvents(events);
    expect(report.turnConfiguredRatePct).toBe(0);
    expect(report.recommendation).toBe("fix_turn_first");
    expect(report.topFailureCategories[0]).toEqual({
      category: "turn_fetch_failed",
      count: 1,
    });
  });

  it("recommends evaluate_sfu when TURN is healthy but group failure rate exceeds 10%", () => {
    const events: CallTelemetryStoredEvent[] = Array.from(
      { length: 10 },
      (_, index) => ({
        problem_type: "webrtc:call_summary",
        context_json: {
          is_group: true,
          failed_peers: index < 3 ? 1 : 0,
          has_turn_configured: true,
          turn_fetch_status: "ok",
          any_using_turn: true,
          relay_peer_count: 2,
          relay_protocols: "udp,tls",
          avg_connect_ms: 1500,
          max_rtt_ms: 190,
          max_packet_loss_pct: 2.5,
        },
      }),
    );

    const report = aggregateCallTelemetryEvents(events);
    expect(report.group.sessions).toBe(10);
    expect(report.group.failureRatePct).toBe(30);
    expect(report.turnUsedRatePct).toBe(100);
    expect(report.relayProtocolBreakdown).toEqual({ udp: 10, tls: 10 });
    expect(report.recommendation).toBe("evaluate_sfu");
  });

  it("recommends keep_mesh when TURN is healthy and group calls stay reliable", () => {
    const events: CallTelemetryStoredEvent[] = Array.from(
      { length: 12 },
      () => ({
        problem_type: "webrtc:call_summary",
        context_json: {
          is_group: true,
          failed_peers: 0,
          has_turn_configured: true,
          turn_fetch_status: "ok",
          any_using_turn: true,
          relay_peer_count: 1,
          srflx_peer_count: 2,
          avg_connect_ms: 900,
          max_rtt_ms: 85,
          max_packet_loss_pct: 0.4,
        },
      }),
    );

    const report = aggregateCallTelemetryEvents(events);
    expect(report.group.failureRatePct).toBe(0);
    expect(report.candidateBreakdown.relay).toBe(12);
    expect(report.candidateBreakdown.srflx).toBe(24);
    expect(report.recommendation).toBe("keep_mesh");
  });
});
