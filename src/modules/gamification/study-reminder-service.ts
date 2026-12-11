import type { CoditSupabaseClient } from "@/lib/supabase/client";

let lastSignature = "";

/**
 * Sincroniza o lembrete do painel de notificações com o servidor (push com o
 * app fechado). No Android o lembrete local já cobre, então vai desligado.
 * Falhas são silenciosas: o lembrete local continua funcionando.
 */
export async function syncStudyReminderPrefs(
  client: CoditSupabaseClient,
  prefs: { enabled: boolean; localTime: string; tzOffsetMinutes: number },
): Promise<void> {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(prefs.localTime)) return;
  const signature = `${prefs.enabled}|${prefs.localTime}|${prefs.tzOffsetMinutes}`;
  if (signature === lastSignature) return;
  const { error } = await client.rpc("set_study_reminder_prefs", {
    p_enabled: prefs.enabled,
    p_local_time: prefs.localTime,
    p_tz_offset_minutes: prefs.tzOffsetMinutes,
  });
  if (!error) lastSignature = signature;
}
