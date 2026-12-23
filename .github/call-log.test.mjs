import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Prueba la detección de llamadas con datos ficticios. No consulta Supabase.
const load = async (path) => {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
};
const { phoneKeys, canRegister, findMatch, promptText, parseBody } = await load('../supabase/functions/call-log/matching.js');
const { buildCallQueue } = await load('../js/call-queue.js');

// ---------- Teléfonos ----------
assert.deepEqual(phoneKeys('+56 9 1111 1111'), ['911111111']);
assert.deepEqual(phoneKeys('99-9-9999999'), ['999999999']);
assert.deepEqual(phoneKeys('+56911111111 / 9 2222 2222'), ['911111111', '922222222']);
assert.deepEqual(phoneKeys('911111111 o 922222222'), ['911111111', '922222222']);
assert.deepEqual(phoneKeys('103'), [], 'números cortos no se cruzan');
assert.deepEqual(phoneKeys(''), []);

// ---------- Visibilidad ----------
const org = 'org-1';
const lead = (id, owner, extra = {}) => ({
  id, organization_id: org, owner_id: owner, is_private: false, stage: 'Lead',
  company: `Empresa ${id}`, contact: `Contacto ${id}`, phone: '', contacts: [], updated_at: '2026-12-01T00:00:00Z', ...extra
});
const user = (role, id = 'u1') => ({ id, role, organization_id: org });

assert.equal(canRegister(lead('a', 'u2'), user('comercial')), false, 'comercial no ve prospectos ajenos');
assert.equal(canRegister(lead('a', 'u1'), user('comercial')), true);
assert.equal(canRegister(lead('a', 'u2'), user('admin')), true);
assert.equal(canRegister(lead('a', 'u2', { is_private: true }), user('admin')), false);
assert.equal(canRegister(lead('a', 'u2', { is_private: true }), user('super')), true);
assert.equal(canRegister(lead('a', 'u1'), user('visita')), false);
assert.equal(canRegister(lead('a', 'u1', { organization_id: 'otra' }), user('super')), false);

// ---------- Cruce ----------
const leads = [
  lead('1', 'u2', { phone: '+56911111111', updated_at: '2026-12-20T00:00:00Z' }),
  lead('2', 'u1', { phone: '9 1111 1111' }),
  lead('3', 'u1', { phone: '+56922222222', contacts: [{ id: 'c9', name: 'Jefa de taller', phone: '(9) 3333-3333' }] })
];
assert.equal(findMatch('+56911111111', leads, user('super')).leadId, '2', 'prefiere el prospecto asignado a quien llama');
assert.equal(findMatch('+56911111111', leads, user('comercial', 'u2')).leadId, '1');
assert.equal(findMatch('+56944444444', leads, user('super')), null, 'número desconocido');
assert.equal(findMatch('', leads, user('super')), null);
assert.deepEqual(findMatch('933333333', leads, user('comercial')), {
  leadId: '3', contactKey: 'c9', contactName: 'Jefa de taller', company: 'Empresa 3'
});
assert.equal(
  findMatch('911111111', [
    lead('p', 'u1', { phone: '911111111', stage: 'Perdido', updated_at: '2026-12-22T00:00:00Z' }),
    lead('q', 'u1', { phone: '911111111', stage: 'Contactado' })
  ], user('comercial')).leadId,
  'q',
  'prefiere el que no está perdido'
);
assert.equal(promptText({ contactName: 'Ana', company: 'Clima SpA' }), '¿Hablaste con Ana (Clima SpA)? Toca para registrarlo.');
assert.equal(promptText({ contactName: '', company: 'Clima SpA' }), '¿Hablaste con Clima SpA? Toca para registrarlo.');

// ---------- Cuerpo del aviso ----------
const sent = { llave: 'abc', numero: '+56911111111' };
assert.deepEqual(parseBody(JSON.stringify(sent)), sent);
assert.deepEqual(parseBody('{"llave":"abc","numero":"+56911111111"'), sent, 'tolera un JSON cortado');
assert.deepEqual(parseBody('llave=abc&numero=%2B56911111111'), sent);
assert.deepEqual(parseBody(''), { llave: '', numero: '' });

// ---------- Por qué llamadas preguntar ----------
const now = Date.parse('2026-12-23T15:00:00Z');
const minutes = (n) => now - n * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

let result = buildCallQueue({ local: [{ leadId: '1', contactKey: 'primary', at: minutes(3) }], now });
assert.equal(result.pending.length, 1);
assert.equal(result.pending[0].fromCrm, true);
assert.equal(result.pending[0].contactKey, 'primary');

result = buildCallQueue({ local: [{ leadId: '1', at: now - 1000 }], now });
assert.equal(result.pending.length, 0, 'no pregunta apenas se toca Llamar');

result = buildCallQueue({ local: [{ leadId: '1', at: minutes(25 * 60) }], now });
assert.equal(result.pending.length, 0, 'olvida llamadas de hace más de un día');

result = buildCallQueue({
  local: [{ leadId: '1', contactKey: 'primary', at: minutes(10) }],
  phone: [{ id: 'r1', lead_id: '1', contact_key: 'primary', called_at: iso(minutes(4)) }],
  now
});
assert.equal(result.pending.length, 1, 'la misma llamada vista por el CRM y el teléfono se pregunta una vez');
assert.equal(result.pending[0].at, minutes(10), 'conserva la hora de inicio');
assert.deepEqual(result.pending[0].phoneIds, ['r1']);

result = buildCallQueue({
  phone: [
    { id: 'r2', lead_id: '2', contact_key: 'primary', called_at: iso(minutes(30)) },
    { id: 'r3', lead_id: '2', contact_key: 'c9', called_at: iso(minutes(5)) },
    { id: 'r4', lead_id: '3', contact_key: 'primary', called_at: iso(minutes(20)) }
  ],
  now
});
assert.deepEqual(result.pending.map((g) => g.leadId), ['2', '3'], 'una pregunta por prospecto, la más reciente primero');
assert.equal(result.pending[0].contactKey, 'c9');
assert.deepEqual(result.pending[0].phoneIds, ['r2', 'r3']);
assert.equal(result.pending[0].fromCrm, false);

const call = [{ leadId: '1', at: minutes(8) }];
const activity = (extra) => ({ leadId: '1', type: 'Llamada', system: false, date: iso(minutes(2)), ...extra });
assert.equal(buildCallQueue({ local: call, activities: [activity()], now }).recorded.length, 1, 'ya registrada: no pregunta');
assert.equal(buildCallQueue({ local: call, activities: [activity({ date: iso(minutes(9)) })], now }).recorded.length, 1, 'margen por la hora sin segundos');
assert.equal(buildCallQueue({ local: call, activities: [activity({ date: iso(minutes(60)) })], now }).pending.length, 1, 'una actividad anterior no cuenta');
assert.equal(buildCallQueue({ local: call, activities: [activity({ type: 'WhatsApp' })], now }).pending.length, 1);
assert.equal(buildCallQueue({ local: call, activities: [activity({ system: true })], now }).pending.length, 1);
assert.equal(buildCallQueue({ local: call, activities: [activity({ leadId: '2' })], now }).pending.length, 1);

console.log('call-log: cruce de números y preguntas pendientes OK');
