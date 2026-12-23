// Decide por qué llamadas hay que preguntar. Módulo puro (sin DOM ni red).

const HOUR = 60 * 60 * 1000;
export const LOCAL_MAX_AGE = 24 * HOUR;
export const PHONE_MAX_AGE = 48 * HOUR;
/** Segundos mínimos tras tocar "Llamar" antes de preguntar. */
export const MIN_LOCAL_AGE = 5 * 1000;
/** Margen para reconocer una actividad registrada con la hora de la llamada. */
const RECORDED_MARGIN = 2 * 60 * 1000;
/** Enviar un WhatsApp o correo no cuenta como haber registrado la llamada. */
const OTHER_CHANNELS = new Set(['WhatsApp', 'Correo']);

/**
 * Agrupa por prospecto las llamadas iniciadas en el CRM y las detectadas por el
 * teléfono. Separa las que ya quedaron registradas de las que hay que preguntar,
 * de la más reciente a la más antigua.
 */
export function buildCallQueue({ local = [], phone = [], activities = [], now = Date.now() }) {
  const groups = new Map();
  const groupFor = (leadId) => {
    if (!groups.has(leadId)) {
      groups.set(leadId, { leadId, contactKey: '', at: 0, fromCrm: false, phoneIds: [] });
    }
    return groups.get(leadId);
  };

  for (const call of local) {
    const age = now - call.at;
    if (!call.leadId || age > LOCAL_MAX_AGE) continue;
    const group = groupFor(call.leadId);
    group.fromCrm = true;
    group.at = Math.max(group.at, call.at);
    group.contactKey = call.contactKey || group.contactKey;
    group.tooSoon = age < MIN_LOCAL_AGE;
  }

  for (const row of phone) {
    const calledAt = Date.parse(row.called_at);
    if (!row.lead_id || Number.isNaN(calledAt) || now - calledAt > PHONE_MAX_AGE) continue;
    const group = groupFor(row.lead_id);
    group.phoneIds.push(row.id);
    // El teléfono avisa al terminar: ya no hace falta esperar. Si la llamada se
    // inició en el CRM, se conserva la hora de inicio.
    group.tooSoon = false;
    if (!group.fromCrm) {
      if (calledAt > group.at) group.contactKey = row.contact_key || group.contactKey;
      group.at = Math.max(group.at, calledAt);
    }
  }

  const recorded = [];
  const pending = [];
  for (const group of groups.values()) {
    const done = activities.some((activity) =>
      activity.leadId === group.leadId &&
      !activity.system &&
      !OTHER_CHANNELS.has(activity.type) &&
      Date.parse(activity.date) >= group.at - RECORDED_MARGIN);
    if (done) recorded.push(group);
    else if (!group.tooSoon) pending.push(group);
  }
  pending.sort((a, b) => b.at - a.at);
  return { pending, recorded };
}
