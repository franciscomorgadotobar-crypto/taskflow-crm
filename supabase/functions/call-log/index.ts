// Recibe el aviso "terminó una llamada" desde el teléfono (MacroDroid).
//
// La llave de cada usuario se genera en el CRM (Mi cuenta) y aquí solo se guarda
// su huella SHA-256. Si el número corresponde a un prospecto que ese usuario puede
// gestionar, se crea una llamada pendiente y se responde el texto de la
// notificación. Los números que no coinciden no se guardan ni se registran en logs.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { findMatch, parseBody, phoneKeys, promptText } from "./matching.js";

const MAX_BODY_CHARS = 4_000;
const PAGE = 1_000;
const REPEAT_WINDOW_MS = 2 * 60 * 1000;

function reply(message: string, status = 200) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply("Método no permitido", 405);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return reply("", 500);

  const raw = await req.text();
  if (raw.length > MAX_BODY_CHARS) return reply("", 413);
  const { llave, numero } = parseBody(raw);
  if (!llave) return reply("Falta la llave", 401);

  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: token, error: tokenError } = await admin
    .from("call_tokens")
    .select("user_id,active")
    .eq("token_hash", await sha256Hex(llave))
    .maybeSingle();
  if (tokenError) return reply("", 500);
  if (!token?.active) return reply("Llave no válida: genera una nueva en el CRM, en Mi cuenta.", 401);

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id,organization_id,role,active")
    .eq("id", token.user_id)
    .maybeSingle();
  if (profileError) return reply("", 500);
  if (!profile?.active || !profile.organization_id || profile.role === "visita") {
    return reply("Tu usuario no puede registrar actividad en el CRM.", 403);
  }

  await admin.from("call_tokens").update({ last_used_at: new Date().toISOString() }).eq("user_id", profile.id);

  if (numero.includes("{call_number}")) {
    return reply("El número no se reemplazó: insértalo en MacroDroid con el botón de texto mágico.");
  }
  if (!phoneKeys(numero).length) return reply("");

  const leads = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("leads")
      .select("id,organization_id,company,contact,phone,contacts,owner_id,is_private,stage,updated_at")
      .eq("organization_id", profile.organization_id)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return reply("", 500);
    leads.push(...data);
    if (data.length < PAGE) break;
  }

  const match = findMatch(numero, leads, profile);
  if (!match) return reply("");

  // La app del teléfono puede avisar dos veces la misma llamada.
  const { data: recent, error: recentError } = await admin
    .from("pending_calls")
    .select("id")
    .eq("user_id", profile.id)
    .eq("lead_id", match.leadId)
    .gte("called_at", new Date(Date.now() - REPEAT_WINDOW_MS).toISOString())
    .limit(1);
  if (recentError) return reply("", 500);

  if (!recent.length) {
    const { error } = await admin.from("pending_calls").insert({
      organization_id: profile.organization_id,
      user_id: profile.id,
      lead_id: match.leadId,
      contact_key: match.contactKey,
    });
    if (error) return reply("", 500);
  }

  return reply(promptText(match));
});
