import { captureErrorEvent } from "@/lib/error-observability";
import { reportClientError } from "@/lib/telemetry/error-reporter";

export type TurnFetchStatus =
  | "pending"
  | "ok"
  | "not_configured"
  | "provider_error"
  | "unauthorized"
  | "timeout"
  | "network_error"
  | "empty";

export type CallFailureCategory =
  | "turn_fetch_failed"
  | "ice_failed_no_turn"
  | "ice_failed_no_relay"
  | "ice_failed_with_turn"
  | "watchdog_exhausted"
  | "signaling_channel_error"
  | "signal_send_failed";

export type CallPlatform = "web" | "tauri" | "android";

export type CallRelayProtocol = "udp" | "tcp" | "tls" | "unknown";

export type CallLocalProtocol = "udp" | "tcp" | "unknown";

export type CallCandidateKind = "host" | "srflx" | "prflx" | "relay" | "unknown";

export type SanitizedTelemetryPrimitive = string | number | boolean | null;

export type SanitizedCallTelemetryContext = Record<
  string,
  SanitizedTelemetryPrimitive
>;

export interface CallFailureTelemetryInput {
  category: CallFailureCategory;
  isGroup: boolean;
  peerCount: number;
  hasTurnConfigured: boolean;
  turnFetchStatus: TurnFetchStatus;
  usingTurn: boolean;
  iceState: string;
  connectionState: string;
  candidateType: CallCandidateKind;
  localProtocol: CallLocalProtocol;
  relayProtocol: CallRelayProtocol;
  rttMs: number | null;
  packetLossPct: number | null;
  jitterMs: number | null;
  negotiationAttempts: number;
  platform?: CallPlatform;
}

export interface CallSessionSummaryInput {
  isGroup: boolean;
  maxPeers: number;
  connectedPeers: number;
  failedPeers: number;
  durationSeconds: number;
  hasTurnConfigured: boolean;
  turnFetchStatus: TurnFetchStatus;
  turnServerCount: number;
  anyUsingTurn: boolean;
  relayPeerCount: number;
  srflxPeerCount: number;
  hostPeerCount: number;
  prflxPeerCount: number;
  unknownCandidatePeerCount: number;
  relayProtocols: ReadonlyArray<CallRelayProtocol>;
  avgConnectMs: number | null;
  maxRttMs: number | null;
  maxPacketLossPct: number | null;
  maxJitterMs: number | null;
  watchdogRestarts: number;
  watchdogExhausted: number;
  signalSendFailures: number;
  signalingErrors: number;
  cameraUsed: boolean;
  screenShareUsed: boolean;
  platform?: CallPlatform;
}

export interface CallTelemetryStoredEvent {
  problem_type?: string | null;
  severity?: string | null;
  context_json?: Record<string, unknown> | null;
}

export interface CallDiagnosticsGroupStats {
  sessions: number;
  failedSessions: number;
  failureRatePct: number;
  turnUsedSessions: number;
  turnUsedRatePct: number;
  avgConnectMs: number | null;
  maxRttMs: number | null;
  maxPacketLossPct: number | null;
}

export interface CallDiagnosticsReport {
  totalSessions: number;
  dm: CallDiagnosticsGroupStats;
  group: CallDiagnosticsGroupStats;
  turnConfiguredRatePct: number;
  turnUsedRatePct: number;
  turnFetchBreakdown: Record<string, number>;
  candidateBreakdown: Record<CallCandidateKind, number>;
  relayProtocolBreakdown: Record<string, number>;
  topFailureCategories: Array<{ category: string; count: number }>;
  recommendation:
    | "insufficient_data"
    | "fix_turn_first"
    | "keep_mesh"
    | "evaluate_sfu";
  recommendationReason: string;
}

const ALLOWED_ICE_STATES = new Set([
  "new",
  "checking",
  "connected",
  "completed",
  "failed",
  "disconnected",
  "closed",
  "unknown",
]);

const ALLOWED_CONNECTION_STATES = new Set([
  "new",
  "connecting",
  "connected",
  "disconnected",
  "failed",
  "closed",
  "unknown",
]);

const ALLOWED_CANDIDATE_TYPES = new Set<CallCandidateKind>([
  "host",
  "srflx",
  "prflx",
  "relay",
  "unknown",
]);

const ALLOWED_LOCAL_PROTOCOLS = new Set<CallLocalProtocol>([
  "udp",
  "tcp",
  "unknown",
]);

const ALLOWED_RELAY_PROTOCOLS = new Set<CallRelayProtocol>([
  "udp",
  "tcp",
  "tls",
  "unknown",
]);

const ALLOWED_TURN_FETCH_STATUSES = new Set<TurnFetchStatus>([
  "pending",
  "ok",
  "not_configured",
  "provider_error",
  "unauthorized",
  "timeout",
  "network_error",
  "empty",
]);

const ALLOWED_PLATFORMS = new Set<CallPlatform>(["web", "tauri", "android"]);

const FAILURE_CATEGORY_MESSAGES: Record<CallFailureCategory, string> = {
  turn_fetch_failed: "Falha ao obter credenciais temporárias de TURN.",
  ice_failed_no_turn:
    "ICE falhou sem servidor TURN configurado (possível bloqueio de NAT/firewall).",
  ice_failed_no_relay:
    "ICE falhou sem conseguir negociar candidato TURN/relay.",
  ice_failed_with_turn:
    "Conexão falhou mesmo com TURN ativo (instabilidade de rede ou credencial expirada).",
  watchdog_exhausted:
    "Watchdog de renegociação WebRTC esgotou tentativas sem estabilizar mídia.",
  signaling_channel_error:
    "Canal Realtime privado de sinalização entrou em erro ou expirou.",
  signal_send_failed:
    "Falha ao confirmar envio de sinal WebRTC no canal privado.",
};

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampNullableInt(
  value: number | null,
  min: number,
  max: number,
): number | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampNullableDecimal(
  value: number | null,
  min: number,
  max: number,
): number | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  const bounded = Math.min(max, Math.max(min, value));
  return Math.round(bounded * 10) / 10;
}

function sanitizeEnum<T extends string>(
  raw: string,
  allowed: ReadonlySet<T>,
  fallback: T,
): T {
  const normalized = raw.trim().toLowerCase() as T;
  return allowed.has(normalized) ? normalized : fallback;
}

export function detectCallPlatform(): CallPlatform {
  if (typeof window === "undefined") {
    return "web";
  }
  const win = window as unknown as Record<string, unknown>;
  if (win.CoditNative && typeof win.CoditNative === "object") {
    return "android";
  }
  if (win.__TAURI_INTERNALS__ || win.__TAURI__) {
    return "tauri";
  }
  return "web";
}

export function classifyTurnInvokeError(error: unknown): TurnFetchStatus {
  if (!error || typeof error !== "object") {
    return "network_error";
  }
  const record = error as Record<string, unknown>;
  const context =
    record.context && typeof record.context === "object"
      ? (record.context as Record<string, unknown>)
      : null;
  const status =
    typeof context?.status === "number"
      ? context.status
      : typeof record.status === "number"
        ? record.status
        : null;

  if (status === 401 || status === 403) {
    return "unauthorized";
  }
  if (status === 503) {
    return "not_configured";
  }
  if (status === 502 || status === 500 || status === 504) {
    return "provider_error";
  }

  const message =
    typeof record.message === "string" ? record.message.toLowerCase() : "";
  if (message.includes("turn_not_configured") || message.includes("503")) {
    return "not_configured";
  }
  if (message.includes("turn_provider_error") || message.includes("502")) {
    return "provider_error";
  }
  if (message.includes("unauthorized") || message.includes("401")) {
    return "unauthorized";
  }
  if (message.includes("timeout") || message.includes("abort")) {
    return "timeout";
  }
  return "network_error";
}

export function buildSanitizedCallFailureContext(
  input: CallFailureTelemetryInput,
): SanitizedCallTelemetryContext {
  const platform = sanitizeEnum(
    input.platform ?? detectCallPlatform(),
    ALLOWED_PLATFORMS,
    "web",
  );

  return {
    event: "webrtc_call_failure",
    category: input.category,
    is_group: Boolean(input.isGroup),
    peer_count: clampInt(input.peerCount, 0, 20),
    has_turn_configured: Boolean(input.hasTurnConfigured),
    turn_fetch_status: sanitizeEnum(
      input.turnFetchStatus,
      ALLOWED_TURN_FETCH_STATUSES,
      "network_error",
    ),
    using_turn: Boolean(input.usingTurn),
    ice_state: sanitizeEnum(input.iceState, ALLOWED_ICE_STATES, "unknown"),
    connection_state: sanitizeEnum(
      input.connectionState,
      ALLOWED_CONNECTION_STATES,
      "unknown",
    ),
    candidate_type: sanitizeEnum(
      input.candidateType,
      ALLOWED_CANDIDATE_TYPES,
      "unknown",
    ),
    local_protocol: sanitizeEnum(
      input.localProtocol,
      ALLOWED_LOCAL_PROTOCOLS,
      "unknown",
    ),
    relay_protocol: sanitizeEnum(
      input.relayProtocol,
      ALLOWED_RELAY_PROTOCOLS,
      "unknown",
    ),
    rtt_ms: clampNullableInt(input.rttMs, 0, 60_000),
    packet_loss_pct: clampNullableDecimal(input.packetLossPct, 0, 100),
    jitter_ms: clampNullableDecimal(input.jitterMs, 0, 10_000),
    negotiation_attempts: clampInt(input.negotiationAttempts, 0, 20),
    platform,
  };
}

export function buildSanitizedCallSummaryContext(
  input: CallSessionSummaryInput,
): SanitizedCallTelemetryContext {
  const platform = sanitizeEnum(
    input.platform ?? detectCallPlatform(),
    ALLOWED_PLATFORMS,
    "web",
  );
  const sanitizedProtocols = Array.from(
    new Set(
      input.relayProtocols
        .map((protocol) =>
          sanitizeEnum(protocol, ALLOWED_RELAY_PROTOCOLS, "unknown"),
        )
        .filter((protocol) => protocol !== "unknown"),
    ),
  )
    .sort()
    .join(",");

  return {
    event: "webrtc_call_summary",
    is_group: Boolean(input.isGroup),
    max_peers: clampInt(input.maxPeers, 0, 20),
    connected_peers: clampInt(input.connectedPeers, 0, 20),
    failed_peers: clampInt(input.failedPeers, 0, 20),
    duration_s: clampInt(input.durationSeconds, 0, 86_400),
    has_turn_configured: Boolean(input.hasTurnConfigured),
    turn_fetch_status: sanitizeEnum(
      input.turnFetchStatus,
      ALLOWED_TURN_FETCH_STATUSES,
      "pending",
    ),
    turn_server_count: clampInt(input.turnServerCount, 0, 20),
    any_using_turn: Boolean(input.anyUsingTurn),
    relay_peer_count: clampInt(input.relayPeerCount, 0, 20),
    srflx_peer_count: clampInt(input.srflxPeerCount, 0, 20),
    host_peer_count: clampInt(input.hostPeerCount, 0, 20),
    prflx_peer_count: clampInt(input.prflxPeerCount, 0, 20),
    unknown_candidate_peer_count: clampInt(
      input.unknownCandidatePeerCount,
      0,
      20,
    ),
    relay_protocols: sanitizedProtocols || null,
    avg_connect_ms: clampNullableInt(input.avgConnectMs, 0, 120_000),
    max_rtt_ms: clampNullableInt(input.maxRttMs, 0, 60_000),
    max_packet_loss_pct: clampNullableDecimal(input.maxPacketLossPct, 0, 100),
    max_jitter_ms: clampNullableDecimal(input.maxJitterMs, 0, 10_000),
    watchdog_restarts: clampInt(input.watchdogRestarts, 0, 200),
    watchdog_exhausted: clampInt(input.watchdogExhausted, 0, 20),
    signal_send_failures: clampInt(input.signalSendFailures, 0, 500),
    signaling_errors: clampInt(input.signalingErrors, 0, 100),
    camera_used: Boolean(input.cameraUsed),
    screen_share_used: Boolean(input.screenShareUsed),
    platform,
  };
}

export async function recordCallFailureEvent(
  input: CallFailureTelemetryInput,
  options?: { alsoReportClientLog?: boolean },
): Promise<void> {
  const context = buildSanitizedCallFailureContext(input);
  const message = FAILURE_CATEGORY_MESSAGES[input.category];

  await captureErrorEvent({
    source: "frontend",
    severity: input.category === "signal_send_failed" ? "warning" : "error",
    title: `WebRTC ${input.category}`,
    message,
    route: "/mensagens",
    problemType: `webrtc:${input.category}`,
    context,
  });

  if (options?.alsoReportClientLog) {
    // client_error_logs mantém no máximo 12 chaves de metadados por registro.
    void reportClientError(new Error(message), {
      source: "manual",
      route: "/mensagens",
      metadata: {
        event: "webrtc_call_failure",
        category: context.category,
        is_group: context.is_group,
        peer_count: context.peer_count,
        has_turn_configured: context.has_turn_configured,
        turn_fetch_status: context.turn_fetch_status,
        using_turn: context.using_turn,
        ice_state: context.ice_state,
        candidate_type: context.candidate_type,
        relay_protocol: context.relay_protocol,
        rtt_ms: context.rtt_ms,
        packet_loss_pct: context.packet_loss_pct,
      },
    });
  }
}

export async function recordCallSessionSummary(
  input: CallSessionSummaryInput,
): Promise<void> {
  const context = buildSanitizedCallSummaryContext(input);
  const hadFailure =
    input.failedPeers > 0 ||
    input.watchdogExhausted > 0 ||
    input.signalingErrors > 0 ||
    (input.turnFetchStatus !== "ok" && input.turnFetchStatus !== "pending");

  const modeLabel = input.isGroup ? "grupo" : "dm";
  const statusLabel = hadFailure ? "com falhas" : "concluída";

  await captureErrorEvent({
    source: "frontend",
    severity: hadFailure ? "error" : "warning",
    title: `Resumo WebRTC (${modeLabel})`,
    message: `Chamada ${modeLabel} ${statusLabel}: ${context.connected_peers}/${context.max_peers} peers conectados, TURN ${context.any_using_turn ? "usado" : "não usado"}.`,
    route: "/mensagens",
    problemType: "webrtc:call_summary",
    context,
  });
}

function readNum(ctx: Record<string, unknown>, key: string): number {
  const val = ctx[key];
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
}

function readNullableNum(
  ctx: Record<string, unknown>,
  key: string,
): number | null {
  const val = ctx[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

function computeGroupBucket(
  summaries: ReadonlyArray<Record<string, unknown>>,
): CallDiagnosticsGroupStats {
  const sessions = summaries.length;
  let failedSessions = 0;
  let turnUsedSessions = 0;
  let connectSum = 0;
  let connectCount = 0;
  let maxRttMs: number | null = null;
  let maxPacketLossPct: number | null = null;

  for (const ctx of summaries) {
    const failedPeers = readNum(ctx, "failed_peers");
    const watchdogExhausted = readNum(ctx, "watchdog_exhausted");
    const signalingErrors = readNum(ctx, "signaling_errors");
    if (failedPeers > 0 || watchdogExhausted > 0 || signalingErrors > 0) {
      failedSessions += 1;
    }
    if (ctx.any_using_turn === true) {
      turnUsedSessions += 1;
    }
    const connectMs = readNullableNum(ctx, "avg_connect_ms");
    if (connectMs !== null) {
      connectSum += connectMs;
      connectCount += 1;
    }
    const rtt = readNullableNum(ctx, "max_rtt_ms");
    if (rtt !== null && (maxRttMs === null || rtt > maxRttMs)) {
      maxRttMs = rtt;
    }
    const loss = readNullableNum(ctx, "max_packet_loss_pct");
    if (
      loss !== null &&
      (maxPacketLossPct === null || loss > maxPacketLossPct)
    ) {
      maxPacketLossPct = loss;
    }
  }

  return {
    sessions,
    failedSessions,
    failureRatePct:
      sessions > 0 ? Math.round((failedSessions / sessions) * 1000) / 10 : 0,
    turnUsedSessions,
    turnUsedRatePct:
      sessions > 0 ? Math.round((turnUsedSessions / sessions) * 1000) / 10 : 0,
    avgConnectMs:
      connectCount > 0 ? Math.round(connectSum / connectCount) : null,
    maxRttMs,
    maxPacketLossPct,
  };
}

export function aggregateCallTelemetryEvents(
  events: ReadonlyArray<CallTelemetryStoredEvent>,
): CallDiagnosticsReport {
  const dmSummaries: Array<Record<string, unknown>> = [];
  const groupSummaries: Array<Record<string, unknown>> = [];
  const turnFetchBreakdown: Record<string, number> = {};
  const candidateBreakdown: Record<CallCandidateKind, number> = {
    host: 0,
    srflx: 0,
    prflx: 0,
    relay: 0,
    unknown: 0,
  };
  const relayProtocolBreakdown: Record<string, number> = {};
  const failureCounts = new Map<string, number>();

  let turnConfiguredCount = 0;
  let turnUsedCount = 0;

  for (const event of events) {
    const ctx =
      event.context_json && typeof event.context_json === "object"
        ? event.context_json
        : null;
    if (!ctx) {
      continue;
    }

    const problemType = event.problem_type ?? "";
    if (
      problemType === "webrtc:call_summary" ||
      ctx.event === "webrtc_call_summary"
    ) {
      if (ctx.is_group === true) {
        groupSummaries.push(ctx);
      } else {
        dmSummaries.push(ctx);
      }

      if (ctx.has_turn_configured === true) {
        turnConfiguredCount += 1;
      }
      if (ctx.any_using_turn === true) {
        turnUsedCount += 1;
      }

      const fetchStatus =
        typeof ctx.turn_fetch_status === "string"
          ? ctx.turn_fetch_status
          : "unknown";
      turnFetchBreakdown[fetchStatus] =
        (turnFetchBreakdown[fetchStatus] ?? 0) + 1;

      candidateBreakdown.host += readNum(ctx, "host_peer_count");
      candidateBreakdown.srflx += readNum(ctx, "srflx_peer_count");
      candidateBreakdown.prflx += readNum(ctx, "prflx_peer_count");
      candidateBreakdown.relay += readNum(ctx, "relay_peer_count");
      candidateBreakdown.unknown += readNum(ctx, "unknown_candidate_peer_count");

      if (typeof ctx.relay_protocols === "string" && ctx.relay_protocols) {
        for (const proto of ctx.relay_protocols.split(",")) {
          const clean = proto.trim();
          if (clean) {
            relayProtocolBreakdown[clean] =
              (relayProtocolBreakdown[clean] ?? 0) + 1;
          }
        }
      }
      continue;
    }

    if (
      problemType.startsWith("webrtc:") ||
      ctx.event === "webrtc_call_failure"
    ) {
      const category =
        typeof ctx.category === "string"
          ? ctx.category
          : problemType.replace(/^webrtc:/, "") || "unknown";
      failureCounts.set(category, (failureCounts.get(category) ?? 0) + 1);
    }
  }

  const totalSessions = dmSummaries.length + groupSummaries.length;
  const dm = computeGroupBucket(dmSummaries);
  const group = computeGroupBucket(groupSummaries);
  const turnConfiguredRatePct =
    totalSessions > 0
      ? Math.round((turnConfiguredCount / totalSessions) * 1000) / 10
      : 0;
  const turnUsedRatePct =
    totalSessions > 0
      ? Math.round((turnUsedCount / totalSessions) * 1000) / 10
      : 0;

  const topFailureCategories = Array.from(failureCounts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  let recommendation: CallDiagnosticsReport["recommendation"] = "keep_mesh";
  let recommendationReason =
    "Taxa de falha em grupos dentro do limite aceitável com WebRTC mesh.";

  if (group.sessions < 10 && totalSessions < 20) {
    recommendation = "insufficient_data";
    recommendationReason =
      "Amostra insuficiente (coletar ao menos 20 sessões totais ou 10 sessões de grupo antes de decidir por SFU).";
  } else if (turnConfiguredRatePct < 80) {
    recommendation = "fix_turn_first";
    recommendationReason =
      "TURN ausente ou falhando em mais de 20% das chamadas; corrigir credenciais/Edge Function turn-credentials antes de avaliar SFU.";
  } else if (
    group.failureRatePct > 10 ||
    (group.maxPacketLossPct !== null && group.maxPacketLossPct > 5) ||
    (group.maxRttMs !== null && group.maxRttMs > 300)
  ) {
    recommendation = "evaluate_sfu";
    recommendationReason =
      "Grupos apresentam falhas > 10% ou degradação severa de rede mesmo com TURN ativo; dados justificam propor Etapa 2 (SFU gerenciado para grupos).";
  }

  return {
    totalSessions,
    dm,
    group,
    turnConfiguredRatePct,
    turnUsedRatePct,
    turnFetchBreakdown,
    candidateBreakdown,
    relayProtocolBreakdown,
    topFailureCategories,
    recommendation,
    recommendationReason,
  };
}
