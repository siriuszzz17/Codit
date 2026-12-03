# Relatório de Diagnóstico WebRTC & Decisão SFU (Épico 6 — Etapa 1)

## 1. Telemetria Instrumentada (Zero PII)

A instrumentação em `src/modules/messaging/voice-call-manager.ts` + `src/modules/messaging/call-telemetry.ts` registra eventos sanitizados em `public.error_events` (e 1 resumo crítico por categoria em `public.client_error_logs`), **sem nenhum dado pessoal** (sem `userId`, `conversationId`, nomes, e-mails, IPs, SDP ou credenciais TURN):

- **`webrtc:call_summary`** (emitido 1x em `leaveCall()` quando houve peer remoto ou erro de TURN/sinalização): `is_group`, `max_peers`, `connected_peers`, `failed_peers`, `duration_s`, `has_turn_configured`, `turn_fetch_status`, `turn_server_count`, `any_using_turn`, `relay_peer_count`, `srflx_peer_count`, `host_peer_count`, `prflx_peer_count`, `relay_protocols`, `avg_connect_ms`, `max_rtt_ms`, `max_packet_loss_pct`, `max_jitter_ms`, `watchdog_restarts`, `watchdog_exhausted`, `signal_send_failures`, `signaling_errors`, `camera_used`, `screen_share_used`, `platform`.
- **Eventos de falha categorizados (`problem_type = 'webrtc:<categoria>'`):**
  - `webrtc:turn_fetch_failed` — `turn-credentials` retornou `503` (`not_configured`), `502` (`provider_error`), `401` (`unauthorized`), `timeout`, `empty` ou erro de rede.
  - `webrtc:ice_failed_no_turn` / `webrtc:ice_failed_no_relay` / `webrtc:ice_failed_with_turn` — falha ICE/conexão segmentada por disponibilidade e uso real de TURN.
  - `webrtc:watchdog_exhausted` — 4 tentativas de renegociação/ICE restart esgotadas sem atingir `connected`.
  - `webrtc:signaling_channel_error` / `webrtc:signal_send_failed` — falhas no canal Realtime privado `codit:call:<conversationId>`.

---

## 2. Queries SQL de Auditoria (Supabase SQL Editor)

Execute com permissão de manutenção (`service_role` / SQL Editor) para gerar o relatório dos últimos 30 dias:

### 2.1. Taxa de falha e uso real de TURN (DM vs. Grupo)

```sql
SELECT
  CASE WHEN (context_json->>'is_group')::boolean THEN 'grupo' ELSE 'dm' END AS call_type,
  COUNT(*) AS sessions,
  COUNT(*) FILTER (
    WHERE COALESCE((context_json->>'failed_peers')::int, 0) > 0
       OR COALESCE((context_json->>'watchdog_exhausted')::int, 0) > 0
       OR COALESCE((context_json->>'signaling_errors')::int, 0) > 0
  ) AS failed_sessions,
  ROUND(
    100.0 * COUNT(*) FILTER (
      WHERE COALESCE((context_json->>'failed_peers')::int, 0) > 0
         OR COALESCE((context_json->>'watchdog_exhausted')::int, 0) > 0
         OR COALESCE((context_json->>'signaling_errors')::int, 0) > 0
    ) / NULLIF(COUNT(*), 0),
    1
  ) AS failure_rate_pct,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE (context_json->>'has_turn_configured')::boolean) / NULLIF(COUNT(*), 0),
    1
  ) AS turn_configured_pct,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE (context_json->>'any_using_turn')::boolean) / NULLIF(COUNT(*), 0),
    1
  ) AS turn_used_pct,
  ROUND(AVG((context_json->>'avg_connect_ms')::numeric), 0) AS avg_connect_ms,
  MAX((context_json->>'max_rtt_ms')::int) AS worst_rtt_ms,
  MAX((context_json->>'max_packet_loss_pct')::numeric) AS worst_loss_pct
FROM public.error_events
WHERE problem_type = 'webrtc:call_summary'
  AND created_at >= NOW() - INTERVAL '30 days'
GROUP BY 1
ORDER BY 1;
```

### 2.2. Top pontos de falha e saúde do `turn-credentials`

```sql
SELECT
  problem_type,
  context_json->>'turn_fetch_status' AS turn_fetch_status,
  context_json->>'candidate_type' AS candidate_type,
  context_json->>'relay_protocol' AS relay_protocol,
  context_json->>'platform' AS platform,
  COUNT(*) AS occurrences
FROM public.error_events
WHERE problem_type LIKE 'webrtc:%'
  AND problem_type <> 'webrtc:call_summary'
  AND created_at >= NOW() - INTERVAL '30 days'
GROUP BY 1, 2, 3, 4, 5
ORDER BY occurrences DESC
LIMIT 25;
```

### 2.3. Distribuição de candidatos ICE (`host` / `srflx` / `prflx` / `relay`)

```sql
SELECT
  SUM(COALESCE((context_json->>'host_peer_count')::int, 0)) AS host_peers,
  SUM(COALESCE((context_json->>'srflx_peer_count')::int, 0)) AS srflx_peers,
  SUM(COALESCE((context_json->>'prflx_peer_count')::int, 0)) AS prflx_peers,
  SUM(COALESCE((context_json->>'relay_peer_count')::int, 0)) AS relay_peers,
  SUM(COALESCE((context_json->>'unknown_candidate_peer_count')::int, 0)) AS unknown_peers
FROM public.error_events
WHERE problem_type = 'webrtc:call_summary'
  AND created_at >= NOW() - INTERVAL '30 days';
```

---

## 3. Matriz de Decisão Go / No-Go para Etapa 2 (SFU Gerenciado)

| Resultado da Etapa 1 | Recomendação (`aggregateCallTelemetryEvents`) | Ação |
| :--- | :--- | :--- |
| `< 20` sessões totais e `< 10` sessões de grupo | `insufficient_data` | Manter coleta em produção/homologação antes de decidir. |
| `turn_configured_pct < 80%` | `fix_turn_first` | Corrigir secrets `CLOUDFLARE_TURN_KEY_ID` / `CLOUDFLARE_TURN_KEY_API_TOKEN` ou erro na Edge Function `turn-credentials` antes de cogitar SFU. |
| `turn_configured_pct >= 80%` e grupos com `failure_rate_pct <= 10%`, `worst_loss_pct <= 5%`, `worst_rtt_ms <= 300ms` | `keep_mesh` | Manter WebRTC mesh atual (custo zero de SFU). |
| `turn_configured_pct >= 80%` e grupos com `failure_rate_pct > 10%` ou `worst_loss_pct > 5%` ou `worst_rtt_ms > 300ms` | `evaluate_sfu` | Propor aprovação formal da **Etapa 2** (LiveKit Cloud SFU para grupos, mantendo mesh em DMs). |

### Resumo de Custos, Limites e Fallback da Etapa 2 (Condicional)
- **Provedor proposto:** LiveKit Cloud apenas para grupos (`isGroup === true`), DMs 1:1 continuam em WebRTC mesh.
- **Limites/Custos:** Build (gratuito) — 5.000 min/mês de participante, 50 GB egress, 100 conexões simultâneas; Ship — US$ 50/mês (150k min/mês).
- **Segurança:** Nova Edge Function `livekit-token` valida JWT + membro ativo (`is_active_chat_member`) + ausência de bloqueio (`user_blocks`), emite token HS256 com TTL de 15 min usando secrets server-side (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`).
- **Fallback automático:** Se `livekit-token` retornar `503`/5xx/timeout, o cliente cai automaticamente para o `VoiceCallSessionManager` mesh atual preservando `notify_incoming_call`, `call_sessions`, timeout 60s, `CallForegroundService` (Android) e compartilhamento de tela.
