#!/usr/bin/env node
// DB-02: publica as trilhas de content/tracks/*.json no banco (upsert por slug).
//
//   node scripts/seed-content.mjs --dry-run   só valida os arquivos
//   node scripts/seed-content.mjs             valida e faz upsert
//   node scripts/seed-content.mjs --export    grava as trilhas do banco em content/tracks
//                                             (não sobrescreve sem --force)
//
// Precisa de SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY
// no ambiente. A chave de serviço nunca vai para o app: use só no terminal ou no CI.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { contentTrackSchema, EXAM_SIZE, fromDatabaseRows, toDatabaseRows } from "../content/schema.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const tracksDir = join(root, "content", "tracks");
const args = new Set(process.argv.slice(2));

export function loadContentTracks(dir = tracksDir) {
  if (!existsSync(dir)) return { tracks: [], errors: [] };
  const tracks = [];
  const errors = [];
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".json")).sort()) {
    let raw;
    try {
      raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
    } catch (error) {
      errors.push(`${file}: JSON inválido (${error.message})`);
      continue;
    }
    const parsed = contentTrackSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${file}: ${issue.path.join(".") || "(raiz)"}: ${issue.message}`);
      }
      continue;
    }
    if (`${parsed.data.slug}.json` !== file) {
      errors.push(`${file}: o nome do arquivo deve ser ${parsed.data.slug}.json`);
      continue;
    }
    tracks.push(parsed.data);
  }
  const lessonOwner = new Map();
  for (const track of tracks) {
    for (const lesson of track.lessons) {
      const owner = lessonOwner.get(lesson.slug);
      if (owner) errors.push(`lição ${lesson.slug} aparece em ${owner} e ${track.slug}`);
      lessonOwner.set(lesson.slug, track.slug);
    }
    // Toda trilha publicada termina com a mini prova: sem ela, a próxima etapa abriria sem avaliação.
    if (track.is_published && track.exam.length === 0) {
      errors.push(`${track.slug}: falta a mini prova (exam com ${EXAM_SIZE} questões)`);
    }
  }
  const tutorials = tracks.filter((track) => track.category === "tutorial");
  if (tutorials.length > 1) {
    errors.push(`só pode haver uma trilha tutorial: ${tutorials.map((track) => track.slug).join(", ")}`);
  }
  return { tracks, errors };
}

async function createAdminClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.");
  }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, { auth: { persistSession: false } });
}

async function seed(tracks) {
  const client = await createAdminClient();
  for (const content of tracks) {
    const { track, lessons, exam } = toDatabaseRows(content);
    const { data, error } = await client
      .from("tracks")
      .upsert(track, { onConflict: "slug" })
      .select("id")
      .single();
    if (error) throw new Error(`trilha ${track.slug}: ${error.message}`);
    if (lessons.length > 0) {
      const rows = lessons.map((lesson) => ({ ...lesson, track_id: data.id }));
      const { error: lessonError } = await client.from("lessons").upsert(rows, { onConflict: "slug" });
      if (lessonError) throw new Error(`lições de ${track.slug}: ${lessonError.message}`);
    }
    if (exam.length > 0) {
      const rows = exam.map((question) => ({ ...question, track_id: data.id, updated_at: new Date().toISOString() }));
      const { error: examError } = await client
        .from("track_exam_questions")
        .upsert(rows, { onConflict: "track_id,position" });
      if (examError) throw new Error(`mini prova de ${track.slug}: ${examError.message}`);
    }
    console.log(`ok  ${track.slug} (${lessons.length} lições, ${exam.length} questões)`);
  }
}

async function exportFromDatabase() {
  const client = await createAdminClient();
  const { data: tracks, error } = await client
    .from("tracks")
    .select("*")
    .is("classroom_id", null)
    .order("order_index");
  if (error) throw new Error(error.message);
  mkdirSync(tracksDir, { recursive: true });
  for (const track of tracks) {
    const target = join(tracksDir, `${track.slug}.json`);
    if (existsSync(target) && !args.has("--force")) {
      console.log(`pulado ${track.slug}: arquivo já existe (use --force)`);
      continue;
    }
    const { data: lessons, error: lessonError } = await client
      .from("lessons")
      .select("*")
      .eq("track_id", track.id);
    if (lessonError) throw new Error(lessonError.message);
    const { data: exam, error: examError } = await client
      .from("track_exam_questions")
      .select("*")
      .eq("track_id", track.id);
    if (examError) throw new Error(examError.message);
    writeFileSync(target, `${JSON.stringify(fromDatabaseRows(track, lessons, exam ?? []), null, 2)}\n`);
    console.log(`exportado ${track.slug} (${lessons.length} lições)`);
  }
}

async function main() {
  if (args.has("--export")) {
    await exportFromDatabase();
    return;
  }
  const { tracks, errors } = loadContentTracks();
  if (errors.length > 0) {
    for (const message of errors) console.error(`erro ${message}`);
    process.exit(1);
  }
  const lessonCount = tracks.reduce((sum, track) => sum + track.lessons.length, 0);
  console.log(`${tracks.length} trilhas e ${lessonCount} lições válidas em content/tracks.`);
  if (args.has("--dry-run") || tracks.length === 0) return;
  await seed(tracks);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
