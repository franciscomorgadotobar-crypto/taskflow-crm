/**
 * Productos del cotizador: OTS, Neoff y Defender. Sin DOM ni red.
 * El producto de una cotización es el de su lista de precios.
 *
 * Defender: la lista guarda hardware, etiquetas e implementación en 12 cuotas y el
 * software por usuario al mes. Aquí se trabaja siempre con el VALOR BASE (el que se
 * conversa con el cliente) y el servidor lo reparte en el plazo del contrato.
 */
export const PRODUCTS = {
  ots: { id: 'ots', name: 'OTS', hint: 'Órdenes de trabajo, inventario y puesta en marcha', validity: 7 },
  neoff: { id: 'neoff', name: 'Neoff', hint: 'Monitoreo y automatización', validity: 7 },
  defender: { id: 'defender', name: 'Defender', hint: 'Control de entrega de equipamiento', validity: 30 }
};
export const PRODUCT_IDS = Object.keys(PRODUCTS);
export const productOfList = (list) => (PRODUCTS[list?.product] ? list.product : 'ots');

/** Título corto de las descargas: "P12 Taskflow Defender - Recoleta"; desde la segunda versión agrega "v2". */
export function quoteTitle(doc) {
  const clean = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const short = String(doc?.number || '').match(/^P-\d{6}-0*(\d+)$/);
  const number = short ? `P${short[1]}` : clean(doc?.number) || 'Cotización';
  const brand = { neoff: 'Neoff', defender: 'Taskflow Defender' }[doc?.product] || 'Taskflow';
  const company = clean(doc?.client?.company).replace(/^(ilustre |i\.? ?)?municipalidad de /i, '').slice(0, 80).trim();
  return `${number} ${brand} - ${company || 'Cliente'}${doc?.version > 1 ? ` v${doc.version}` : ''}`;
}

const round = (n, d) => Math.round((Number(n) + Number.EPSILON) * 10 ** d) / 10 ** d;
const whole = (n, max = 999999) => Math.min(max, Math.max(0, Math.round(Number(n) || 0)));

/* ---------- Defender ---------- */

export const isDefenderCode = (code) => /^DEF_/.test(String(code || ''));
export const isDefenderSoftware = (code) => /^DEF_SW_/.test(String(code || ''));
/** Valor base que se muestra a partir del precio guardado en la lista, y su inverso. */
export const defenderBasePrice = (item) =>
  isDefenderCode(item?.code) && !isDefenderSoftware(item.code) ? round(Number(item.price) * 12, 6) : Number(item?.price || 0);
export const defenderListPrice = (code, base) =>
  isDefenderCode(code) && !isDefenderSoftware(code) ? round(Number(base) / 12, 10) : Number(base);
/** Valor base de una línea ya cotizada. */
export function defenderLineBase(line, months) {
  const unit = Number(line?.unitPrice || 0);
  const m = Number(months) || 12;
  const software = isDefenderSoftware(line?.code);
  if (line?.periodicity === 'unico') return round(software ? unit / m : unit, 6);
  return round(software ? unit : unit * m, 6);
}

export const DEFENDER_GROUPS = [
  { key: 'HW', name: 'Hardware en arriendo', head: 'Equipo', subtotal: 'Subtotal hardware, incluye mantención y garantía' },
  { key: 'TAG', name: 'Etiquetas RFID', head: 'Etiqueta', subtotal: 'Subtotal etiquetas' },
  { key: 'SETUP', name: 'Implementación', head: 'Servicio', subtotal: 'Subtotal implementación' },
  { key: 'SW', name: 'Software', head: 'Tramo', subtotal: 'Software mensual, incluye soporte 8×5' }
];
export const defenderGroupOf = (code) => DEFENDER_GROUPS.find((g) => String(code || '').startsWith('DEF_' + g.key + '_'))?.key || '';

// Cantidades sugeridas: equipos por local y etiquetas por funcionario municipal.
export const DEFENDER_PER_SITE = { DEF_HW_TUNNEL: 1, DEF_HW_CONTROL: 1, DEF_HW_INDOOR: 2, DEF_HW_OUTDOOR: 2, DEF_HW_ALARM: 2,
  DEF_HW_BIOMETRIC: 1, DEF_HW_PORTABLE: 1, DEF_HW_PRINTER: 0, DEF_HW_UPS: 1, DEF_HW_ROUTER: 1 };
export const DEFENDER_PER_USER = { DEF_TAG_MINI: 3, DEF_TAG_STD: 2, DEF_TAG_TEXT: 1 };
export const defenderTier = (users) => (users <= 100 ? 'DEF_SW_001_100' : users <= 500 ? 'DEF_SW_101_500' : 'DEF_SW_501_PLUS');
export const defenderTagged = (qty = {}) => Object.keys(DEFENDER_PER_USER).reduce((n, c) => n + whole(qty[c]), 0);

export function newDefenderConfig() {
  const users = 50, sites = 1, qty = {};
  for (const [c, n] of Object.entries(DEFENDER_PER_SITE)) qty[c] = n * sites;
  for (const [c, n] of Object.entries(DEFENDER_PER_USER)) qty[c] = n * users;
  return { users, sites, billing: 'mensual', payment: 'show', deployment: 'saas', install: true, hours: 16, delivery: '', conditions: 'auto', qty };
}

/** Configuración de una cotización guardada; las anteriores al rediseño se leen desde sus líneas. */
export function defenderConfigOf(quote) {
  const lines = quote?.items || [];
  const q = (code) => whole(lines.find((x) => x.code === code)?.quantity);
  const qty = {};
  for (const c of [...Object.keys(DEFENDER_PER_SITE), ...Object.keys(DEFENDER_PER_USER)]) qty[c] = q(c);
  const saved = quote?.productConfig || {};
  const legacy = !saved.billing;
  return {
    users: whole(lines.find((x) => isDefenderSoftware(x.code))?.quantity) || 1,
    sites: whole(saved.sites) || q('DEF_SETUP_SITE') || q('DEF_HW_TUNNEL') || 1,
    billing: lines.length && lines.every((x) => x.periodicity === 'unico') ? 'unico' : 'mensual',
    // 'hide' deja el documento sin forma de pago, por ejemplo en una licitación.
    payment: saved.payment === 'hide' ? 'hide' : 'show',
    deployment: saved.deployment || (q('DEF_SETUP_ONPREM') ? 'onprem' : 'saas'),
    install: q('DEF_SETUP_SITE') > 0,
    hours: q('DEF_SETUP_ONPREM') || whole(saved.hours) || 16,
    delivery: String(saved.delivery || ''),
    // Antes las condiciones completas se escribían en las observaciones: se respetan tal cual.
    conditions: saved.conditions || (legacy && String(quote?.notes || '').trim() ? 'notes' : 'auto'),
    qty
  };
}

/** Cambia usuarios o locales y mueve solo las cantidades que seguían la sugerencia. */
export function resizeDefender(config, key, value) {
  const before = config[key];
  config[key] = Math.max(1, whole(value));
  const ratios = key === 'sites' ? DEFENDER_PER_SITE : DEFENDER_PER_USER;
  for (const [code, ratio] of Object.entries(ratios)) {
    if (whole(config.qty[code]) === ratio * before) config.qty[code] = ratio * config[key];
  }
  return config;
}

/** Cantidad de cada concepto de la lista según la configuración. */
export function defenderQuantity(config, code) {
  if (code === 'DEF_SETUP_SITE') return config.install ? config.sites : 0;
  if (code === 'DEF_SETUP_TAGGED') return config.install ? defenderTagged(config.qty) : 0;
  if (code === 'DEF_SETUP_ONPREM') return config.deployment === 'onprem' ? whole(config.hours) : 0;
  if (isDefenderSoftware(code)) return defenderTier(config.users) === code ? config.users : 0;
  return whole(config.qty[code]);
}

/**
 * Totales exactos a partir de filas { code, quantity, base }: total del contrato por
 * línea y grupo, y su cuota. Es la misma cuenta que hace el servidor.
 */
export function defenderTotals(rows, months) {
  const m = Number(months) || 12;
  const lines = rows.map((r) => {
    const software = isDefenderSoftware(r.code);
    const total = r.quantity * r.base * (software ? m : 1);
    return { ...r, group: defenderGroupOf(r.code), total, monthly: total / m };
  });
  const groups = DEFENDER_GROUPS.map((g) => {
    const own = lines.filter((x) => x.group === g.key);
    const total = own.reduce((n, x) => n + x.total, 0);
    return { ...g, lines: own.filter((x) => x.quantity > 0), total, monthly: total / m };
  });
  const net = groups.reduce((n, g) => n + g.total, 0);
  return { lines, groups, net, monthly: net / m };
}

/* ---------- OTS ---------- */

export const INVENTORY_PLANS = [
  ['', 'Sin inventario', 'No se cotiza'], ['INV_ENTRADA', 'Entrada', '200 ítems, 1 usuario'],
  ['INV_BASICO', 'Básico', '500 ítems, 2 usuarios'], ['INV_MEDIO', 'Medio', '1.000 ítems, 5 usuarios'],
  ['INV_AVANZADO', 'Avanzado', '3.500 ítems, 12 usuarios'], ['INV_FULL', 'Full', 'Desde 10.000 ítems']
];
/** Servicios con su propia pregunta en el paso "Qué necesita". */
export const OTS_GUIDED = ['GE_BASE', 'GE_APP', 'GI_BASE', 'GI_WEB', 'INV_USER_ADD', 'SETUP', ...INVENTORY_PLANS.map((p) => p[0]).filter(Boolean)];
const OTS_ORDER = ['GE_BASE', 'GE_APP', 'GI_BASE', 'GI_WEB', ...INVENTORY_PLANS.map((p) => p[0]).filter(Boolean)];
export const sortOtsCodes = (a, b) => {
  const k = (c) => { const i = OTS_ORDER.indexOf(c); return i < 0 ? 99 : i; };
  return k(a) - k(b);
};
/** El plan base acompaña a sus usuarios. */
export const OTS_BASE_OF = { GE_APP: 'GE_BASE', GI_WEB: 'GI_BASE' };

/* ---------- NEOFF ---------- */
export const neoffType = (q = {}) => q.productConfig?.neoff?.type === 'levantamiento' ? 'levantamiento' : 'servicio';
export const neoffTypeLabel = (q) => neoffType(q) === 'levantamiento' ? 'Levantamiento / demo' : 'Servicio';
export const neoffPricePending = (q = {}) => {
  const lines = q.lines || q.items;
  return Array.isArray(lines) && lines.length
    ? lines.some((x) => Number(x.unitPrice ?? x.unit_price ?? 0) <= 0)
    : q.productConfig?.pricingPending === true;
};
export const neoffTermsPending = (q = {}) => neoffType(q) === 'servicio' && q.productConfig?.neoff?.contractTermPending === true;
export const neoffGroup = (item = {}) => {
  const code = String(item.code || '');
  return /^NEOFF_HW_/.test(code) ? 'Hardware y dispositivos'
    : /^NEOFF_STUDY_/.test(code) ? 'Levantamiento y evaluación'
    : /^NEOFF_SETUP_/.test(code) ? 'Instalación y puesta en marcha'
    : /^NEOFF_SW_/.test(code) ? 'Licencia y monitoreo' : item.category || 'Otros servicios';
};

// Un medidor completo ya incorpora estas piezas: escoger kit o desglose, nunca ambos.
export const NEOFF_TANK_KIT = 'NEOFF_HW_TANK_ULTRASONIC';
export const NEOFF_TANK_COMPONENTS = new Set([
  'NEOFF_HW_SENSOR_ULTRASONIC','NEOFF_HW_NODE_GPS','NEOFF_HW_SOLAR_REG','NEOFF_HW_SOLAR_PANEL_30W',
  'NEOFF_HW_SIGNAL_CONVERTERS','NEOFF_HW_CABLING_ENCLOSURE','NEOFF_HW_BATTERY'
]);
export const neoffTankConflict = codes => codes.includes(NEOFF_TANK_KIT) && codes.some(c=>NEOFF_TANK_COMPONENTS.has(c));

/* ---------- Montos ---------- */

/** Monto principal de una cotización, con los totales que calculó el servidor. */
export function quoteAmount(quote, product, money) {
  if (product === 'neoff' && (neoffPricePending(quote) || neoffTermsPending(quote))) return { main: 'Por definir', unit: 'valorización pendiente', contract: neoffTypeLabel(quote), extra: '' };
  const t = quote.totals || {};
  const months = Number(quote.contractMonths) || 0;
  const monthly = Number(t.monthly?.total || 0) > 0;
  const total = Number(quote.total ?? t.contract?.total ?? 0);
  const net = Number(quote.subtotalNeto ?? t.contract?.net ?? 0);
  if (product === 'defender') {
    return monthly
      ? { main: money(t.monthly.net), unit: 'al mes, más IVA', contract: `Contrato ${money(net)} neto · ${months} meses`, extra: `Con IVA, ${money(t.monthly.total)} al mes` }
      : { main: money(net), unit: 'pago único, más IVA', contract: `Contrato de ${months} meses`, extra: `Con IVA, ${money(total)}` };
  }
  return monthly
    ? { main: money(t.monthly.total), unit: 'al mes, IVA incluido', contract: `Contrato ${money(total)} · ${months} meses`, extra: '' }
    : { main: money(total), unit: 'pago único, IVA incluido', contract: `Contrato de ${months} meses`, extra: '' };
}

/* ---------- Descuentos simples ---------- */

/**
 * Los dos porcentajes del editor son descuentos al total que duran todo el contrato.
 * Los demás descuentos guardados se conservan y se ven en "Otros descuentos".
 */
export const isSimpleDiscount = (d, scope, months) =>
  d.scope === scope && (d.kind === 'percent' || (scope === 'setup_total' && d.kind === 'free')) &&
  (scope === 'setup_total' || d.months == null || Number(d.months) >= Number(months));
export function simpleDiscount(discounts, scope, months) {
  const d = discounts.find((x) => isSimpleDiscount(x, scope, months));
  return d ? (d.kind === 'free' ? 100 : Number(d.value)) : 0;
}
export function setSimpleDiscount(discounts, scope, months, value) {
  const n = Math.min(100, Math.max(0, Number(value) || 0));
  const i = discounts.findIndex((x) => isSimpleDiscount(x, scope, months));
  const next = { scope, itemRef: '', kind: 'percent', value: n, months: null };
  if (i >= 0) { if (n) discounts[i] = next; else discounts.splice(i, 1); }
  else if (n) discounts.push(next);
  return discounts;
}
