// Sincroniza planillas de leads (Google Sheets) con el CRM. Dos modos:
//
// - Envío desde la planilla (fuentes con push_key_hash): un script de Google en la
//   planilla envía sus filas con una llave; la planilla puede seguir privada.
// - Lectura por enlace (fuentes sin llave): la invoca el cron "lead-sheet-sync"
//   cada 10 minutos con la llave interna de Vault (header x-lead-sync-cron) y
//   descarga la hoja como CSV; requiere compartirla para lectura por enlace.
//
// En ambos, lead_sheet_import() crea solo los leads nuevos. Nunca se escribe en
// la planilla.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { mapSheetRows, parseCsv } from "./mapping.js";

const MAX_CSV_CHARS = 5_000_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Admin = ReturnType<typeof createClient>;

async function markError(admin: Admin, sourceId: string, message: string) {
  await admin
    .from("lead_sheet_sources")
    .update({ last_sync_at: new Date().toISOString(), last_sync_status: "error", last_sync_error: message })
    .eq("id", sourceId);
}

/** Filas enviadas por el script de la propia planilla. */
async function handlePush(req: Request, admin: Admin) {
  const raw = await req.text();
  if (raw.length > MAX_CSV_CHARS) return json({ error: "too_large" }, 413);
  let body: { llave?: unknown; filas?: unknown; gestion?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const llave = String(body?.llave || "");
  if (!llave) return json({ error: "unauthorized" }, 401);

  const { data: source, error: sourceError } = await admin
    .from("lead_sheet_sources")
    .select("id,name,lead_source")
    .eq("push_key_hash", await sha256Hex(llave))
    .eq("active", true)
    .maybeSingle();
  if (sourceError) return json({ error: "sources_unavailable" }, 500);
  if (!source) return json({ error: "unauthorized" }, 401);

  const isTable = (value: unknown) => Array.isArray(value) && value.every(Array.isArray);
  if (!isTable(body.filas)) {
    await markError(admin, source.id, "El envío no trae las filas de la planilla");
    return json({ error: "invalid_rows" }, 400);
  }

  const { rows, skipped } = mapSheetRows(body.filas, {
    sourceLabel: source.lead_source || "Meta Ads",
    management: isTable(body.gestion) ? body.gestion : undefined,
  });
  const { data, error } = await admin.rpc("lead_sheet_import", { p_source_id: source.id, p_rows: rows });
  if (error) {
    await markError(admin, source.id, error.message.slice(0, 500));
    return json({ error: error.message }, 500);
  }
  return json({ ok: true, ...data, skipped });
}

async function fetchSheetCsv(spreadsheetId: string, gid: string) {
  const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv&gid=${
    encodeURIComponent(gid || "0")
  }`;
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Google respondió ${res.status} al leer la planilla`);
  const type = res.headers.get("content-type") || "";
  if (!type.includes("text/csv")) {
    throw new Error("La planilla no está compartida para lectura por enlace");
  }
  const text = await res.text();
  if (text.length > MAX_CSV_CHARS) throw new Error("La planilla supera el tamaño máximo admitido");
  return text;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "server_config_missing" }, 500);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const provided = req.headers.get("x-lead-sync-cron") || "";
  if (!provided) return handlePush(req, admin);
  const { data: expected, error: keyError } = await admin.rpc("internal_lead_sheet_cron_key");
  if (keyError || !sameSecret(provided, String(expected || ""))) return json({ error: "unauthorized" }, 401);

  const { data: sources, error: sourcesError } = await admin
    .from("lead_sheet_sources")
    .select("id,name,spreadsheet_id,sheet_gid,lead_source")
    .eq("active", true)
    .is("push_key_hash", null)
    .order("created_at");
  if (sourcesError) return json({ error: "sources_unavailable" }, 500);

  const results = [];
  for (const source of sources ?? []) {
    try {
      const csv = await fetchSheetCsv(source.spreadsheet_id, source.sheet_gid);
      const { rows, skipped } = mapSheetRows(parseCsv(csv), { sourceLabel: source.lead_source || "Meta Ads" });
      const { data, error } = await admin.rpc("lead_sheet_import", { p_source_id: source.id, p_rows: rows });
      if (error) throw new Error(error.message);
      results.push({ source: source.name, ...data, skipped });
    } catch (err) {
      const message = String((err as Error)?.message || err).slice(0, 500);
      console.error("lead-sheet-sync", source.name, message);
      await markError(admin, source.id, message);
      results.push({ source: source.name, error: message });
    }
  }

  return json({ ok: true, results });
});
