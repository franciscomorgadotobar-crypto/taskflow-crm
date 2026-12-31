// Cotizaciones ficticias para las pruebas. No usar datos de clientes reales.
import { defenderListPrice, defenderQuantity, defenderTotals, isDefenderSoftware, newDefenderConfig, resizeDefender } from '../js/quote-products.js';

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const line = (code, name, periodicity, quantity, unitPrice, off = 0) => {
  const subtotal = r2(quantity * unitPrice), discount = r2(subtotal * off);
  return { id: code, priceListItemId: 'i-' + code, code, name, periodicity, quantity, unitPrice, subtotal, discount, total: r2(subtotal - discount), description: '' };
};
const totals = (lines, months, { vat = 0.19, change } = {}) => {
  const sum = (xs) => { const subtotal = r2(xs.reduce((n, x) => n + x.subtotal, 0)), discount = r2(xs.reduce((n, x) => n + x.discount, 0)), net = r2(subtotal - discount), iva = r2(net * vat);
    return { subtotal, discount, net, iva, total: r2(net + iva) }; };
  const setup = sum(lines.filter((x) => x.periodicity === 'unico')), monthly = sum(lines.filter((x) => x.periodicity !== 'unico'));
  const projection = Array.from({ length: months }, (_, i) => { const net = change && i >= change ? monthly.subtotal : monthly.net; return { month: i + 1, net, iva: r2(net * vat), total: r2(net * (1 + vat)) }; });
  const net = r2(setup.net + projection.reduce((n, x) => n + x.net, 0));
  return { setup, monthly, projection, contract: { net, iva: r2(net * vat), total: r2(net * (1 + vat)) } };
};
const base = { number: 'P-202612-9001', version: 1, status: 'borrador', currency: 'UF', quoteDate: '2026-12-30', validUntil: '2027-01-06', contractMonths: 12,
  paymentMethod: 'transferencia', paymentTerms: '5_dias_habiles', owner: 'Vendedora Prueba', sellerContact: { email: 'ventas@ejemplo.cl', phone: '+56 9 0000 0000' }, notes: '', optionalItems: [],
  issuer: { commercialName: 'TaskFlow', legalName: 'Empresa Emisora SpA', rut: '11.111.111-1' },
  client: { company: 'Empresa Ficticia Ltda.', contact: 'Ana Prueba', role: 'Jefa de operaciones', rut: '22.222.222-2', email: 'ana@ejemplo.cl' },
  commercialInfo: ['Soporte 24/7', 'Implementación guiada por 1 mes', 'Actualizaciones de la plataforma'] };

const otsLines = [line('GE_BASE', 'Gestión Externa Plan Base', 'mensual', 1, 0.7, 0.35), line('GE_APP', 'Gestión Externa Usuario App', 'mensual', 20, 0.75, 0.35),
  line('INV_BASICO', 'Inventario Plan Básico', 'mensual', 1, 2.8, 0.35), line('CFG_ADV', 'Configuración Avanzada (Hora)', 'unico', 4, 2, 1)];
export const packs = (n) => Array.from({ length: n }, (_, i) => ({ code: 'PACK_INV_' + (i + 1), priceListItemId: 'i-PACK_INV_500', name: `Pack de ítems de inventario ${i + 1}`, description: 'Capacidad adicional para ítems de inventario', quantity: 1,
  unitPrice: 0.35 + i * 0.3, total: r2((0.35 + i * 0.3) * 1.19), periodicity: 'mensual', includesIva: false }));

export const ots = { ...base, product: 'ots', lines: otsLines, optionalItems: packs(4), totals: totals(otsLines, 12, { change: 6 }) };
export const otsSmall = { ...base, number: 'P-202612-9002', product: 'ots', lines: otsLines.slice(0, 2).map((x) => ({ ...x, discount: 0, total: x.subtotal })), totals: totals(otsLines.slice(0, 2).map((x) => ({ ...x, discount: 0, total: x.subtotal })), 12) };
const many = Array.from({ length: 24 }, (_, i) => ({ ...line('SERV_' + i, `Servicio de prueba número ${i + 1}`, i % 4 ? 'mensual' : 'unico', 2, 1.5, i % 3 ? 0 : 0.2), description: 'Primera capacidad del servicio\nSegunda capacidad del servicio\nTercera capacidad, con un texto algo más largo que las anteriores' }));
export const otsStress = { ...base, number: 'P-202612-9003', product: 'ots', contractMonths: 84, lines: many, optionalItems: packs(14), totals: totals(many, 84, { change: 12 }),
  notes: Array.from({ length: 14 }, (_, i) => `Observación ${i + 1}: texto de prueba para comprobar que las observaciones largas pasan de una hoja a otra sin cortarse.`).join('\n') };
const foreign = [line('GE_BASE', 'Gestión Externa Plan Base', 'mensual', 1, 119)];
export const absorbed = { ...base, number: 'P-202612-9004', product: 'ots', currency: 'USD', absorbIva: true, contractMonths: 2, lines: foreign, totals: totals(foreign, 2, { vat: 0 }) };
export const neoff = { ...otsSmall, number: 'P-202612-9005', product: 'neoff', issuer: { commercialName: 'NEOFF' }, lines: [line('NEO_1', 'Servicio Neoff de prueba', 'mensual', 1, 3)], totals: totals([line('NEO_1', 'Servicio Neoff de prueba', 'mensual', 1, 3)], 12) };

// Levantamiento con una evaluación y siete componentes de referencia, precio por definir.
const demoLines = [
  line('NEOFF_STUDY_SITE','Levantamiento y evaluación técnica','unico',1,0),
  line('NEOFF_HW_SENSOR_ULTRASONIC','Sensor ultrasónico de nivel (referencia hasta 4 m)','unico',1,0),
  line('NEOFF_HW_NODE_GPS','Unidad transmisora de datos GPS y nivel','unico',1,0),
  line('NEOFF_HW_SOLAR_REG','Regulador de carga solar','unico',1,0),
  line('NEOFF_HW_SOLAR_PANEL_30W','Panel solar 30 W','unico',1,0),
  line('NEOFF_HW_SIGNAL_CONVERTERS','Conversores de señal','unico',1,0),
  line('NEOFF_HW_CABLING_ENCLOSURE','Cableado, gabinete y accesorios','unico',1,0),
  line('NEOFF_HW_BATTERY','Batería para sistema solar','unico',1,0)
].map(x=>({...x,description:'DETALLE_TECNICO_NO_CONFIRMADO', costEstimateClp:987654}));
export const neoffDemo = { ...base, number:'P-202612-9006', product:'neoff', currency:'CLP', contractMonths:1,
  productConfig:{neoff:{type:'levantamiento',contractTermPending:true,scopeText:'Evaluar monitoreo de nivel de agua de un estanque.'}},
  lines:demoLines,totals:totals(demoLines,1),notes:'Equipamiento de referencia. Selección final según condiciones del sitio.' };
const demoPricedLines = demoLines.map(x=>({...x,unitPrice:10000,subtotal:10000,total:10000}));
export const neoffDemoPriced = {...neoffDemo,lines:demoPricedLines,totals:totals(demoPricedLines,1)};

/** Lista Defender con valores inventados: [código, nombre, valor base en UF]. */
export const DEFENDER_PRICES = [['DEF_HW_TUNNEL', 'Túnel RFID Defender (huella, QR y computador)', 100], ['DEF_HW_CONTROL', 'Controlador RFID TaskFlow', 40], ['DEF_HW_INDOOR', 'Antena RFID interior', 6],
  ['DEF_HW_OUTDOOR', 'Antena RFID exterior IP67', 7], ['DEF_HW_ALARM', 'Kit alarma (sirena y baliza)', 3], ['DEF_HW_BIOMETRIC', 'Lector biométrico de enrolamiento', 4], ['DEF_HW_PORTABLE', 'Lector RFID portátil', 4],
  ['DEF_HW_PRINTER', 'Codificador / impresora RFID', 8], ['DEF_HW_UPS', 'UPS', 5], ['DEF_HW_ROUTER', 'Router 4G respaldo', 1], ['DEF_TAG_MINI', 'Tag on-metal mini (cámaras corporales, bastones y esposas)', 0.2],
  ['DEF_TAG_STD', 'Tag on-metal estándar (cascos y radios)', 0.1], ['DEF_TAG_TEXT', 'Tag textil (chalecos antibalas)', 0.1], ['DEF_SETUP_SITE', 'Instalación, configuración y capacitación (por local)', 300],
  ['DEF_SETUP_TAGGED', 'Etiquetado y registro (por elemento)', 0.2], ['DEF_SW_001_100', 'Software Defender · usuarios 1 a 100', 2], ['DEF_SW_101_500', 'Software Defender · usuarios 101 a 500', 1.5],
  ['DEF_SW_501_PLUS', 'Software Defender · usuarios sobre 500', 1], ['DEF_SETUP_ONPREM', 'Instalación on-premise (por hora)', 1]];
export function defender({ users = 52, months = 12, billing = 'mensual', company = 'Municipalidad Ficticia · Seguridad Municipal', product = {}, qty = {}, notes = '', currency = 'UF' } = {}) {
  const clp = currency === 'CLP', inCur = (v) => (clp ? Math.round(v * 40000) : v), r2 = (n) => (clp ? Math.round(n) : Math.round((n + Number.EPSILON) * 100) / 100);
  const config = resizeDefender(newDefenderConfig(), 'users', users);
  Object.assign(config.qty, qty);
  const rows = DEFENDER_PRICES.map(([code, name, value]) => ({ code, name, base: inCur(value), quantity: defenderQuantity(config, code) })).filter((x) => x.quantity > 0);
  const t = defenderTotals(rows, months), single = billing === 'unico';
  const money = (net) => ({ subtotal: r2(net), discount: 0, net: r2(net), iva: r2(net * 0.19), total: r2(net * 1.19) });
  return { ...base, currency, number: 'P-202612-9010', product: 'defender', contractMonths: months, notes, validUntil: '2027-01-29', client: { ...base.client, company }, issuer: { commercialName: 'Taskflow Defender' }, commercialInfo: [],
    ufValue: 40000, ufDate: '2026-12-24', productConfig: { billing, sites: 1, users, deployment: 'saas', install: true, hours: 16, delivery: '45 días', conditions: 'auto', ...product },
    softwareTiers: DEFENDER_PRICES.filter((x) => isDefenderSoftware(x[0])).map(([code, name, price]) => ({ code, name, price: inCur(price) })),
    lines: rows.map((x) => { const software = isDefenderSoftware(x.code), unitPrice = single ? x.base * (software ? months : 1) : software ? x.base : x.base / months, subtotal = r2(unitPrice * x.quantity);
      return { ...x, id: x.code, priceListItemId: 'i-' + x.code, periodicity: single ? 'unico' : 'mensual', unitPrice, subtotal, discount: 0, total: subtotal, description: '' }; }),
    totals: { setup: money(single ? t.net : 0), monthly: money(single ? 0 : t.monthly), projection: Array.from({ length: months }, (_, i) => ({ month: i + 1, ...money(single ? (i ? 0 : t.net) : t.monthly) })), contract: money(t.net) } };
}
export const scenarios = { ots, otsSmall, otsStress, absorbed, neoff, neoffDemo, neoffDemoPriced, defender: defender(), defenderUnico: defender({ users: 45, months: 24, billing: 'unico' }),
  defenderCorto: defender({ users: 45, months: 24, billing: 'unico', qty: { DEF_HW_INDOOR: 0, DEF_HW_OUTDOOR: 1, DEF_HW_PORTABLE: 0, DEF_HW_ALARM: 1, DEF_TAG_STD: 45 }, product: { delivery: '' } }),
  defenderSinPago: defender({ users: 45, months: 24, billing: 'unico', product: { payment: 'hide' } }), defenderSinPagoMensual: defender({ product: { payment: 'hide' } }),
  defenderAviso: defender({ users: 45, months: 24, billing: 'unico', product: { payment: 'hide', listNotice: true } }), defenderPesos: defender({ currency: 'CLP' }), defenderPesosUnico: defender({ users: 45, months: 24, billing: 'unico', currency: 'CLP', product: { payment: 'hide', listNotice: true } }), otsAviso: { ...otsSmall, productConfig: { listNotice: true } } };
/** Muchos largos distintos, para que los cortes de hoja caigan en todos los lugares posibles. */
const lines = (n) => Array.from({ length: n }, (_, i) => `Condición adicional ${i + 1}, con un texto de prueba.`).join('\n');
export const sweep = [
  ...['mensual', 'unico'].flatMap((billing) => Array.from({ length: 31 }, (_, n) => [`defender ${billing} ${n}`, defender({ billing, notes: lines(n) })])),
  ...Array.from({ length: 31 }, (_, n) => [`defender sin pago ${n}`, defender({ notes: lines(n), product: { payment: 'hide' } })]),
  ...Array.from({ length: 24 }, (_, n) => [`defender aviso ${n}`, defender({ notes: lines(n), billing: n % 2 ? 'unico' : 'mensual', product: { listNotice: true } })]),
  ...Array.from({ length: 24 }, (_, n) => [`ots aviso ${n + 1}`, { ...otsSmall, productConfig: { listNotice: true }, lines: many.slice(0, n + 1) }]),
  ...Array.from({ length: 24 }, (_, n) => [`defender pesos ${n}`, defender({ notes: lines(n), currency: 'CLP', billing: n % 2 ? 'unico' : 'mensual' })]),
  ...Array.from({ length: 10 }, (_, n) => [`defender sin ${n} equipos`, defender({ billing: 'unico', qty: Object.fromEntries(DEFENDER_PRICES.filter((x) => x[0].startsWith('DEF_HW_')).slice(0, n).map((x) => [x[0], 0])) })]),
  ...Array.from({ length: 31 }, (_, n) => [`ots notas ${n}`, { ...ots, notes: lines(n) }]),
  ...Array.from({ length: 31 }, (_, n) => [`ots complementos ${n}`, { ...ots, optionalItems: packs(n) }]),
  ...Array.from({ length: 24 }, (_, n) => [`ots servicios ${n + 1}`, { ...otsStress, notes: '', optionalItems: [], lines: many.slice(0, n + 1) }])
];

/** Catálogo y cotizaciones guardadas, con la forma que usa el CRM en memoria. */
export const lists = [{ id: 'l-ots', name: 'Lista OTS de prueba', currency: 'UF', status: 'vigente', product: 'ots', isDefault: true }, { id: 'l-def', name: 'Lista Defender de prueba', currency: 'UF', status: 'vigente', product: 'defender' }]
  .map((x) => ({ issuerProfile: { commercialName: 'TaskFlow' }, commercialInfo: [], updatedAt: '2026-12-30T12:00:00Z', ...x }));
export const listItems = [...[['GE_BASE', 'Gestión Externa Plan Base', 0.7], ['GE_APP', 'Gestión Externa Usuario App', 0.75], ['GI_BASE', 'Gestión Interna Plan Base', 0.7], ['GI_WEB', 'Gestión Interna Usuario Técnico Web', 0.35],
  ['INV_ENTRADA', 'Inventario Plan Entrada', 1.2], ['INV_BASICO', 'Inventario Plan Básico', 2.8], ['INV_MEDIO', 'Inventario Plan Medio', 4.5], ['INV_AVANZADO', 'Inventario Plan Avanzado', 7], ['INV_FULL', 'Inventario Plan Full', 15],
  ['INV_USER_ADD', 'Inventario Usuario adicional', 0.09], ['PACK_INV_500', 'Packs de Ítems de Inventario 500', 0.35], ['SETUP', 'Habilitación Inicial (Hora)', 0.5, 'unico'], ['CFG_ADV', 'Configuración Avanzada (Hora)', 2, 'unico']]
  .map(([code, name, price, periodicity = 'mensual']) => ({ id: 'i-' + code, priceListId: 'l-ots', code, name, price, periodicity, description: '', category: '', active: true })),
  ...DEFENDER_PRICES.map(([code, name, value]) => ({ id: 'i-' + code, priceListId: 'l-def', code, name, price: defenderListPrice(code, value), periodicity: 'mensual', description: '', category: '', active: true }))];
const saved = (doc, more) => ({ ...doc, items: doc.lines, priceListId: doc.product === 'defender' ? 'l-def' : 'l-ots', leadId: '', ownerId: 'u1', sellerName: doc.owner, total: doc.totals.contract.total,
  subtotalNeto: doc.totals.contract.net, discounts: [], productConfig: doc.productConfig || {}, alternativeOfRootId: '', isCurrent: true, createdAt: '2026-12-30T12:00:00Z', updatedAt: '2026-12-30T12:00:00Z', ...more });
export const quotes = [
  saved(ots, { id: 'a2', rootId: 'a1', version: 2 }), saved(ots, { id: 'a1', rootId: 'a1', version: 1, isCurrent: false, status: 'enviada' }),
  saved(otsSmall, { id: 'b1', rootId: 'b1', number: 'P-202612-9006', alternativeOfRootId: 'a1', status: 'enviada', client: ots.client }),
  saved(otsSmall, { id: 'c1', rootId: 'c1', client: { company: 'Servicios Industriales de Nombre Muy Largo y Mantención General del Sur Limitada' } }),
  saved(defender(), { id: 'd1', rootId: 'd1' })];
