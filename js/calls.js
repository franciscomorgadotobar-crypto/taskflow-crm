// "¿Llamaste a…?": pregunta por las llamadas a prospectos y configura el aviso
// desde el teléfono (Edge Function call-log).
import { supabase } from './supabase.js';
import { isReadOnly, session } from './auth.js';
import { state, getLead, findContact, canEditLeadLocally, recordActivityWithFollowupAtomic } from './store.js';
import { buildCallQueue, LOCAL_MAX_AGE, PHONE_MAX_AGE } from './call-queue.js';
import { $, fmtDateTime, toast } from './utils.js';

const STORAGE_KEY = 'crm-pending-calls-v1';
const TOKEN_REFRESH_MS = 30 * 1000;

let openForm = null;
let current = null;        // llamada que muestra el diálogo
let checking = false;
let checkAgain = false;
let timer = null;
let lateTimer = null;
const asked = new Set();   // preguntadas en esta sesión y dejadas para después

let tokenInfo = null;      // estado de la llave del usuario
let freshToken = '';       // llave recién generada, solo en memoria
let tokenLoadedAt = 0;

/* ---------- Llamadas iniciadas desde el CRM ---------- */

function readLocal() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeLocal(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* sin almacenamiento local no se pregunta al volver */
  }
}

const isMine = (call) => call.userId === session.user?.id;

/** Se llama al tocar "Llamar". La pregunta aparece al volver al CRM. */
export function trackCall(leadId, contactKey = '') {
  if (!session.user?.id || isReadOnly() || !leadId) return;
  const now = Date.now();
  const others = readLocal().filter((c) => now - c.at < LOCAL_MAX_AGE && !(isMine(c) && c.leadId === leadId));
  writeLocal([...others, { userId: session.user.id, leadId, contactKey, at: now }].slice(-20));
}

/* ---------- Preguntar ---------- */

async function fetchPhoneCalls() {
  const since = new Date(Date.now() - PHONE_MAX_AGE).toISOString();
  const { data, error } = await supabase
    .from('pending_calls')
    .select('id,lead_id,contact_key,called_at')
    .eq('status', 'pendiente')
    .gte('called_at', since)
    .order('called_at', { ascending: false })
    .limit(20);
  if (error) console.warn('No se pudieron leer las llamadas del teléfono', error.message);
  return data || [];
}

async function resolve(group, status) {
  writeLocal(readLocal().filter((c) => !(isMine(c) && c.leadId === group.leadId)));
  if (!group.phoneIds.length) return;
  const { error } = await supabase
    .from('pending_calls')
    .update({ status, resolved_at: new Date().toISOString() })
    .in('id', group.phoneIds);
  if (error) console.warn('No se pudo cerrar la llamada pendiente', error.message);
}

const keyOf = (group) => `${group.leadId}:${group.at}`;

function canAsk() {
  if (!session.user?.id || isReadOnly()) return false;
  if ($('appShell')?.dataset.ready !== 'true') return false;
  // Sobre la ficha sí se pregunta; en los demás formularios ya se está trabajando.
  return ![...document.querySelectorAll('dialog[open]')].some((dialog) => dialog.id !== 'detailDialog');
}

export async function checkCalls() {
  if (!canAsk()) return;
  if (checking) {
    checkAgain = true;
    return;
  }
  checking = true;
  try {
    const userId = session.user.id;
    const phone = await fetchPhoneCalls();
    if (session.user?.id !== userId) return;
    const { pending, recorded } = buildCallQueue({ local: readLocal().filter(isMine), phone, activities: state.activities });
    await Promise.all(recorded.map((group) => resolve(group, 'registrada')));
    const next = pending.find((group) => !asked.has(keyOf(group)) && canEditLeadLocally(group.leadId));
    if (next && canAsk()) show(next);
  } finally {
    checking = false;
    if (checkAgain) {
      checkAgain = false;
      scheduleCallCheck();
    }
  }
}

export function scheduleCallCheck(delay = 600) {
  clearTimeout(timer);
  timer = setTimeout(checkCalls, delay);
}

function checkAfterReturn() {
  if (document.visibilityState !== 'visible') return;
  scheduleCallCheck(700);
  // El aviso del teléfono puede tardar unos segundos en llegar.
  clearTimeout(lateTimer);
  lateTimer = setTimeout(checkCalls, 6000);
}

function show(group) {
  const lead = getLead(group.leadId);
  const contact = findContact(lead, group.contactKey || 'primary');
  const name = contact?.name && contact.name !== 'Contacto principal' ? contact.name : lead.company;
  current = group;
  asked.add(keyOf(group));
  $('callPromptTitle').textContent = `¿${group.fromCrm ? 'Llamaste a' : 'Hablaste con'} ${name}?`;
  $('callPromptSubtitle').textContent = [name === lead.company ? '' : lead.company, fmtDateTime(group.at)]
    .filter(Boolean)
    .join(' · ');
  $('callPromptDismiss').textContent = group.fromCrm ? 'No llamé' : 'Descartar';
  $('callPromptDialog').showModal();
}

async function answer(choice) {
  const group = current;
  if (!group) return;
  current = null;
  $('callPromptDialog').close();
  if (choice === 'register') {
    openForm?.({ leadId: group.leadId, contactKey: group.contactKey, at: group.at });
    return;
  }
  if (choice === 'dismiss') {
    await resolve(group, 'descartada');
    return;
  }
  const lead = getLead(group.leadId);
  if (!lead) return;
  const saved = await recordActivityWithFollowupAtomic({
    leadId: group.leadId,
    contactId: group.contactKey,
    type: 'Llamada',
    date: new Date(group.at).toISOString(),
    owner: lead.owner || session.profile?.name || '',
    detail: 'Llamada sin respuesta.'
  });
  if (!saved) return;
  await resolve(group, 'registrada');
  toast('Quedó registrada como llamada sin respuesta.');
}

export function initCalls({ onRegister }) {
  openForm = onRegister;
  $('callPromptDialog').querySelectorAll('[data-call-answer]').forEach((button) => {
    button.addEventListener('click', () => answer(button.dataset.callAnswer));
  });
  // Al cerrar cualquier formulario se revisa si quedó algo por preguntar.
  document.addEventListener('close', () => scheduleCallCheck(), true);
  document.addEventListener('visibilitychange', checkAfterReturn);
  window.addEventListener('focus', checkAfterReturn);
}

export function clearCalls() {
  clearTimeout(timer);
  clearTimeout(lateTimer);
  asked.clear();
  current = null;
  tokenInfo = null;
  freshToken = '';
  tokenLoadedAt = 0;
  if ($('callPromptDialog')?.open) $('callPromptDialog').close();
}

/* ---------- Llave para el teléfono ---------- */

export function callSetup() {
  return {
    info: tokenInfo,
    token: freshToken,
    url: `${window.CRM_PERSONAL_CONFIG.supabaseUrl}/functions/v1/call-log`,
    body: `{"llave":"${freshToken || 'TU_LLAVE'}","numero":"{call_number}"}`
  };
}

/** Actualiza el estado de la llave. Devuelve true si cambió. */
export async function refreshCallSetup() {
  if (!session.user?.id || Date.now() - tokenLoadedAt < TOKEN_REFRESH_MS) return false;
  tokenLoadedAt = Date.now();
  const { data, error } = await supabase
    .from('call_tokens')
    .select('active,created_at,last_used_at')
    .eq('user_id', session.user.id)
    .maybeSingle();
  if (error) return false;
  const changed = JSON.stringify(data) !== JSON.stringify(tokenInfo);
  tokenInfo = data;
  return changed;
}

export async function createCallToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const row = {
    user_id: session.user.id,
    token_hash: tokenHash,
    active: true,
    created_at: new Date().toISOString(),
    last_used_at: null
  };
  const { error } = await supabase.from('call_tokens').upsert(row, { onConflict: 'user_id' });
  if (error) {
    toast('No se pudo generar la llave: ' + error.message, 'error');
    return false;
  }
  freshToken = token;
  tokenInfo = { active: true, created_at: row.created_at, last_used_at: null };
  tokenLoadedAt = Date.now();
  return true;
}

export async function disableCallToken() {
  const { error } = await supabase.from('call_tokens').update({ active: false }).eq('user_id', session.user.id);
  if (error) {
    toast('No se pudo desactivar la llave: ' + error.message, 'error');
    return false;
  }
  freshToken = '';
  tokenInfo = tokenInfo && { ...tokenInfo, active: false };
  return true;
}
