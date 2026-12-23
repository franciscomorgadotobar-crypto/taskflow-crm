// Cruce de una llamada del teléfono con los prospectos del CRM.
// Módulo puro: lo usan la Edge Function (Deno) y las pruebas (Node).

const CAN_REGISTER = new Set(['super', 'admin', 'comercial']);
const CLOSED_STAGES = new Set(['Perdido']);

/** Claves comparables de un campo de teléfono: últimos 9 dígitos de cada número escrito. */
export function phoneKeys(value) {
  return String(value ?? '')
    .split(/[\/;,|]|\s[oy]\s/i)
    .map((part) => part.replace(/\D/g, ''))
    .filter((digits) => digits.length >= 8)
    .map((digits) => digits.slice(-9));
}

/** Misma regla de visibilidad y edición que el CRM. "visita" no registra actividad. */
export function canRegister(lead, profile) {
  if (!lead || !profile || !CAN_REGISTER.has(profile.role)) return false;
  if (lead.organization_id !== profile.organization_id) return false;
  if (profile.role === 'super') return true;
  if (profile.role === 'admin') return !lead.is_private || lead.owner_id === profile.id;
  return lead.owner_id === profile.id;
}

function contactsOfRow(lead) {
  const extra = Array.isArray(lead.contacts) ? lead.contacts : [];
  return [
    { key: 'primary', name: lead.contact, phone: lead.phone },
    ...extra.map((c) => ({ key: String(c?.id ?? ''), name: c?.name, phone: c?.phone }))
  ];
}

/**
 * Prospecto y contacto que corresponden al número. Si varios comparten el número,
 * prefiere el asignado a quien llama, luego el que no está perdido y el más reciente.
 */
export function findMatch(number, leads, profile) {
  const wanted = new Set(phoneKeys(number));
  if (!wanted.size) return null;
  const matches = [];
  for (const lead of leads ?? []) {
    if (!canRegister(lead, profile)) continue;
    const contact = contactsOfRow(lead).find((c) => phoneKeys(c.phone).some((key) => wanted.has(key)));
    if (contact) matches.push({ lead, contact });
  }
  if (!matches.length) return null;
  const rank = ({ lead }) => [
    lead.owner_id === profile.id ? 1 : 0,
    CLOSED_STAGES.has(lead.stage) ? 0 : 1,
    String(lead.updated_at ?? '')
  ];
  matches.sort((a, b) => {
    const [ao, ac, au] = rank(a);
    const [bo, bc, bu] = rank(b);
    return bo - ao || bc - ac || bu.localeCompare(au);
  });
  const { lead, contact } = matches[0];
  return {
    leadId: lead.id,
    contactKey: contact.key,
    contactName: String(contact.name ?? '').trim(),
    company: String(lead.company ?? '').trim()
  };
}

/** Texto de la notificación. La macro del teléfono filtra por la palabra "Hablaste". */
export function promptText(match) {
  const who = match.contactName && match.contactName !== match.company
    ? `${match.contactName} (${match.company})`
    : match.company || match.contactName;
  return `¿Hablaste con ${who}? Toca para registrarlo.`;
}

/**
 * Lee {llave, numero} desde JSON o formulario. Tolera un JSON cortado, algo que
 * puede ocurrir al pegar el cuerpo en la app de automatización.
 */
export function parseBody(raw) {
  const text = String(raw ?? '').trim();
  const pick = (source) => ({
    llave: String(source?.llave ?? '').trim(),
    numero: String(source?.numero ?? '').trim()
  });
  if (!text) return pick({});
  if (text.startsWith('{')) {
    try {
      return pick(JSON.parse(text));
    } catch {
      const field = (name) => new RegExp(`"${name}"\\s*:\\s*"([^"]*)`).exec(text)?.[1] ?? '';
      return pick({ llave: field('llave'), numero: field('numero') });
    }
  }
  const form = new URLSearchParams(text);
  return pick({ llave: form.get('llave'), numero: form.get('numero') });
}
