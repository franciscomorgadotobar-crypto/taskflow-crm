/**
 * Documento de cotización con el manual de marca TaskFlow: es el mismo para la
 * vista en pantalla y para el PDF. `quoteDocHtml(doc)` arma portada, secciones y
 * cierre; `paginateQuoteDoc` los reparte en hojas A4 midiendo cada bloque.
 */
import { PAYMENT_METHODS, PAYMENT_TERMS } from './catalog.js';
import { clientServiceName, clientServiceScope, catalogServiceName } from './quote-client-copy.js';
import { quoteDiscountComparison, quoteDiscountPercent } from './quote-commercial-pricing.js';
import { QUOTE_IMPLEMENTATION_STEPS } from './quote-implementation.js';
import { readOptionalQuoteData } from './quote-optionals.js';
import {
  DEFENDER_GROUPS, DEFENDER_PER_USER, defenderConfigOf, defenderGroupOf, defenderLineBase, defenderTagged, defenderTier,
  defenderTotals, isDefenderCode, isDefenderSoftware, neoffType, neoffPricePending, neoffGroup
} from './quote-products.js';
import { escapeHtml as e, fmtAmount, fmtCurrency, fmtDate, fmtMoney, fmtNumber } from './utils.js';

const ASSETS = 'assets/cotizacion/';
const label = (list, id) => list.find((x) => x.id === id)?.label || '';
const uf = (n) => Number(n || 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const joined = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);

/** Observaciones sin los datos internos que el CRM guarda en el mismo campo. */
export function quoteNotes(raw) {
  const text = String(raw || '');
  const match = text.match(/\[\[TF_EARLY:(.*?)\]\]/);
  let early = null;
  if (match) { try { early = JSON.parse(decodeURIComponent(match[1])); } catch { /* bloque antiguo dañado */ } }
  const parsed = readOptionalQuoteData(match ? text.replace(match[0], '') : text);
  return { notes: parsed.notes.trim(), optionalItems: parsed.items, early };
}

/** Agrupa la proyección mensual en tramos de igual valor. */
export function monthlyRanges(projection = []) {
  const out = [];
  for (const row of projection) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.total - Number(row.total)) < 0.005) last.to = row.month;
    else out.push({ from: row.month, to: row.month, total: Number(row.total) });
  }
  return out;
}

/* ---------- Defender: contenido compartido por PDF, pantalla y Word ---------- */

const HARDWARE_WORDS = { DEF_HW_TUNNEL: ['túnel RFID', 'túneles RFID'], DEF_HW_CONTROL: ['controlador', 'controladores'],
  DEF_HW_INDOOR: ['antena interior', 'antenas interiores'], DEF_HW_OUTDOOR: ['antena exterior', 'antenas exteriores'],
  DEF_HW_ALARM: ['kit de alarma', 'kits de alarma'], DEF_HW_BIOMETRIC: ['lector biométrico', 'lectores biométricos'],
  DEF_HW_PORTABLE: ['lector portátil', 'lectores portátiles'], DEF_HW_PRINTER: ['impresora RFID', 'impresoras RFID'],
  DEF_HW_UPS: ['UPS', 'UPS'], DEF_HW_ROUTER: ['router de respaldo', 'routers de respaldo'] };

/** Aviso opcional sobre los precios. Con un descuento aplicado no se muestra, porque dejaría de ser cierto. */
export const LIST_NOTICE = ['Marco de referencia', 'Esta cotización considera precios de lista, sin descuentos aplicados.'];
export const hasListNotice = (doc) => doc?.productConfig?.listNotice === true && !['monthly', 'setup'].some((k) => Number(doc.totals?.[k]?.discount) > 0);
const listNotice = (doc) => (hasListNotice(doc) ? `<p class="d-obj d-aviso"><b>${LIST_NOTICE[0]}</b>${LIST_NOTICE[1]}</p>` : '');

export const isDefenderDoc = (doc) => (doc?.lines || []).some((x) => isDefenderCode(x.code));

export function defenderDocModel(doc) {
  const lines = doc.lines || [];
  const months = Number(doc.contractMonths) || 12;
  const c = defenderConfigOf({ items: lines, productConfig: doc.productConfig, notes: quoteNotes(doc.notes).notes });
  // Sin forma de pago, el documento muestra solo el valor del contrato: ni cuotas ni pago único.
  const pesos = doc.currency === 'CLP';
  const unit = pesos ? 'CLP' : 'UF';
  const num = pesos ? (n) => fmtMoney(n) : uf;
  const money = pesos ? num : (n) => `UF ${uf(n)}`;
  const hidden = c.payment === 'hide';
  const single = hidden || c.billing === 'unico';
  const rows = lines.map((x) => ({ code: x.code, name: x.name, quantity: Number(x.quantity) || 0, base: defenderLineBase(x, months) }));
  const totals = defenderTotals(rows, months);
  const known = rows.filter((x) => defenderGroupOf(x.code));
  const groups = totals.groups.filter((g) => g.lines.length).map((g, i) => ({ ...g, letter: 'ABCDE'[i] }));
  const others = totals.lines.filter((x) => !defenderGroupOf(x.code));
  if (others.length) {
    const total = others.reduce((n, x) => n + x.total, 0);
    groups.push({ key: 'OTRO', name: 'Otros servicios', head: 'Servicio', subtotal: 'Subtotal otros servicios', lines: others, total, monthly: total / months, letter: 'ABCDE'[groups.length] });
  }
  // Los montos finales son siempre los del servidor.
  const t = doc.totals || {};
  const net = Number(t.contract?.net || 0);
  const has = (code) => known.some((x) => x.code === code && x.quantity > 0);
  const company = String(doc.client?.company || 'la institución');
  const short = company.split(' · ')[0];
  const municipal = /municipal/i.test(company);
  const person = municipal ? 'inspector' : 'funcionario';
  const saas = c.deployment === 'saas';
  const tagged = defenderTagged(c.qty);
  const target = (/^(ilustre )?municipalidad/i.test(short) ? 'la ' : '') + short;

  const steps = [];
  if (has('DEF_HW_TUNNEL')) steps.push(
    ['Identificación', `El ${person} se identifica con su huella digital o código QR en el túnel RFID.`],
    ['Lectura', `El túnel lee todo el equipamiento en menos de un segundo y lo asocia al ${person}.`]);
  if (has('DEF_HW_ALARM')) steps.push(['Control de salida', 'Las antenas de salida verifican que el equipamiento que sale de la base esté registrado. Si no lo está, se activa una alerta con sirena y baliza.']);
  else if (has('DEF_HW_INDOOR') || has('DEF_HW_OUTDOOR')) steps.push(['Puntos de control', 'Las antenas seleccionadas leen el equipamiento en los puntos de control. Su operación requiere infraestructura compatible.']);
  steps.push(['Seguimiento', `La jefatura ve el estado del equipamiento en tiempo real en la plataforma web, y cada ${person} ve lo que tiene asignado en la aplicación móvil.`]);

  const benefits = [
    ...(has('DEF_HW_TUNNEL') ? [['Cambio de turno más rápido', 'La entrega y la recepción del equipamiento pasan de una revisión elemento por elemento a una lectura automática.']] : []),
    ...(has('DEF_HW_ALARM') ? [['Control del equipamiento', 'Alertas inmediatas si un chaleco, un casco, una radio o una cámara corporal sale de la base sin registro.']] : []),
    ['Responsabilidad individual', `Cada elemento queda asociado a un ${person} identificado, con fecha y hora.`],
    [`Protección del patrimonio${municipal ? ' municipal' : ''}`, 'Menos pérdidas, extravíos y daños sin reportar.'],
    ...(municipal ? [['Rendición de cuentas', 'Registro digital disponible para la Contraloría y el Concejo Municipal.']] : []),
    ['Menos carga administrativa', 'Se eliminan los libros y las planillas manuales.'],
    ['Información para decidir', 'Inventario, tiempos y actividad de la base en un solo panel, preparado para sumar nuevas bases.']
  ];

  const standardKit = municipal && Object.entries(DEFENDER_PER_USER).every(([code, n]) => c.qty[code] === n * c.users)
    ? ': 1 chaleco antibalas, 1 casco, 1 bastón, 1 par de esposas, 1 radio y 1 cámara corporal por funcionario' : '';
  const hardware = capital(joined(known.filter((x) => HARDWARE_WORDS[x.code] && x.quantity).map((x) => `${fmtNumber(x.quantity)} ${HARDWARE_WORDS[x.code][x.quantity > 1 ? 1 : 0]}`)));
  const tunnels = c.qty.DEF_HW_TUNNEL || 0;
  const savedRate = Number(doc.ufValue || 0);
  const ufValue = Number.isFinite(savedRate) && savedRate > 0 ? savedRate : 0;
  const rate = ufValue ? ` Se calcularon con la UF${doc.ufDate ? ` del ${fmtDate(doc.ufDate)}` : ''} (${fmtCurrency2(ufValue)}).` : '';
  const servers = municipal ? 'municipales' : 'del cliente';
  const assumptions = [
    ['Usuarios', `${fmtNumber(c.users)} funcionarios activos, con acceso a la plataforma web o a la aplicación móvil.`],
    ['Locales', `${fmtNumber(c.sites)} ${c.sites > 1 ? 'instalaciones' : 'instalación'}${tunnels ? `, con ${tunnels} ${HARDWARE_WORDS.DEF_HW_TUNNEL[tunnels > 1 ? 1 : 0]}` : ''}.`],
    ...(tagged ? [['Equipamiento a controlar', `${fmtNumber(tagged)} elementos${standardKit}.`]] : []),
    ...(hardware ? [['Hardware', hardware + '.']] : []),
    ['Plazo', hidden ? `Contrato de ${months} meses.` : single ? `Contrato de ${months} meses, en un pago único.` : `Contrato de ${months} meses, en cuotas mensuales y sin pago inicial.`],
    ...(hardware ? [['Modalidad del hardware', 'Arriendo. Los equipos son de propiedad de 4R Labs e incluyen mantención y garantía durante el contrato.']] : []),
    ['Modalidad de instalación', saas ? `SaaS: la plataforma la opera 4R Labs en la nube. No requiere servidores ${servers}.` : 'On-premise: la plataforma se instala en la infraestructura del cliente.'],
    [municipal ? 'Aporte del municipio' : 'Aporte del cliente', 'Espacio físico, energía eléctrica y conexión a internet en la base; nómina de funcionarios y listado del equipamiento.'],
    ['Soporte', 'Soporte en horario hábil (8×5), incluido en el servicio.'],
    ['Moneda', pesos ? `Valores netos en pesos chilenos; no incluyen IVA.${rate}` : `Valores netos en UF; no incluyen IVA.${ufValue ? ` Los montos en pesos son referenciales, con la UF${doc.ufDate ? ` del ${fmtDate(doc.ufDate)}` : ''} (${fmtCurrency2(ufValue)}).` : ''}`]
  ];

  const validity = Math.round((Date.parse(doc.validUntil) - Date.parse(doc.quoteDate)) / 864e5);
  const notes = quoteNotes(doc.notes).notes;
  const extra = notes ? notes.replace(/([.;])\s+(?=[A-ZÁÉÍÓÚÑ0-9])/g, '$1\n').split(/\n+/).map((x) => x.trim()).filter(Boolean) : [];
  const conditions = c.conditions === 'notes' && extra.length ? extra : [
    'Todos los valores de esta cotización son netos y no incluyen IVA.',
    pesos ? `Los valores están expresados en pesos chilenos.${rate}` : 'Los valores están expresados en UF y se facturan en pesos al valor de la UF del día de emisión de la factura.',
    ...(validity > 0 ? [`Validez de la oferta: ${validity} días desde su emisión.`] : []),
    hidden ? `Contrato de ${months} meses.` : single ? `Contrato de ${months} meses en un pago único.` : `Contrato de ${months} meses en cuotas mensuales, sin pago inicial.`,
    ...(single ? [] : ['Software: cobro mensual por usuario activo (web o aplicación móvil). El valor por usuario corresponde al tramo del total de usuarios.']),
    'Usuario activo: persona enrolada y habilitada en la plataforma durante el mes.',
    'Incluye soporte 8×5.',
    ...(hardware ? ['Hardware en arriendo durante el contrato, con mantención y garantía incluidas. El hardware es de propiedad de 4R Labs.'] : []),
    ...(single ? [] : ['Término anticipado: se pagan las cuotas pendientes de etiquetas, implementación y hardware.']),
    c.delivery ? `Plazo de entrega e instalación: ${c.delivery.replace(/[.\s]+$/, '')} desde la orden de compra.` : 'Plazo de entrega e instalación por acordar.',
    saas ? `Modalidad SaaS: la plataforma la opera 4R Labs en la nube; no requiere servidores ${servers}.` : 'Modalidad on-premise: la plataforma se instala en la infraestructura del cliente.',
    'No incluye obras civiles, cableado estructurado, red ni servidores del cliente.',
    ...extra
  ];

  return { config: c, hidden, single, months, groups, municipal, person, saas, tagged, target, steps, benefits, assumptions, conditions, unit, num, money, ufValue: pesos ? 0 : ufValue,
    reference: pesos ? '' : ufValue ? `Equivalencia en pesos (CLP) referencial según UF${doc.ufDate ? ` del ${fmtDate(doc.ufDate)}` : ''}: ${fmtCurrency2(ufValue)}. Facturación al valor de la UF del día de emisión.` : 'Equivalencia en pesos no disponible: falta el valor UF de referencia.',
    clp: (n) => !pesos && ufValue ? fmtCurrency(Math.round(n * ufValue), 'CLP') : '',
    net, monthly: single ? 0 : Number(t.monthly?.net || 0), monthlyIva: Number(t.monthly?.iva || 0), monthlyVat: Number(t.monthly?.total || 0),
    iva: Number(t.contract?.iva || 0), total: Number(t.contract?.total || 0),
    intro: hidden ? `Valores netos en ${pesos ? 'pesos' : 'UF'} por todo el contrato, más IVA.` : single ? `El servicio se paga en un pago único por todo el contrato. Valores netos en ${pesos ? 'pesos' : 'UF'}, más IVA.`
      : `El servicio se paga en ${months} cuotas mensuales iguales, sin pago inicial. El hardware, las etiquetas y la implementación se reparten en las cuotas del contrato; el software se cobra por usuario activo al mes.`,
    title: `TaskFlow Defender ${saas ? 'SaaS' : 'on-premise'} · Control y trazabilidad del equipamiento de seguridad${municipal ? ' municipal' : ''}`,
    about: ['4R Labs es una empresa chilena de tecnología que diseña y desarrolla software y hardware para la gestión operacional. Somos los creadores de TaskFlow, una plataforma web y móvil para el control de inventarios, activos y trazabilidad de procesos.',
      'Al desarrollar tanto el software como el hardware, entregamos una solución completa, con un solo responsable de la instalación, la operación y el soporte.'],
    what: 'TaskFlow Defender es una solución que integra tecnología RFID y software para controlar la entrega y la devolución del equipamiento de seguridad en cada turno. Cada chaleco antibalas, casco, bastón, par de esposas, radio o cámara corporal lleva una etiqueta RFID, y el sistema registra automáticamente quién lo recibe, cuándo lo recibe y cuándo lo devuelve.',
    goal: `Que ${municipal ? 'la Municipalidad' : 'la institución'} sepa en todo momento qué equipamiento tiene cada ${person}, con un registro digital confiable y sin procesos manuales.` };
}
function fmtCurrency2(value) {
  return '$' + Number(value).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Resúmenes económicos de los importes guardados: UF contractual y CLP solo referencial. */
export function defenderSummaryTables(m) {
  const head = ['Concepto', m.unit, ...(m.ufValue ? ['CLP referencial'] : [])];
  const row = (label, value) => [label, m.money(value), ...(m.ufValue ? [m.clp(value)] : [])];
  const summary = (title, net, iva, total) => ({
    title, head, rows: [row('Valor neto', net), row('IVA 19%', iva)],
    subtotal: row('Total con IVA', total)
  });
  return [
    ...(!m.single ? [summary('Cuota mensual', m.monthly, m.monthlyIva, m.monthlyVat)] : []),
    summary('Total del contrato de ' + m.months + ' meses', m.net, m.iva, m.total)
  ];
}

/** Tabla de un grupo Defender: encabezados, filas y subtotal, listos para PDF, Word y Excel. */
export function defenderGroupTable(group, model, tiers = []) {
  const { single, months, unit, num } = model;
  if (group.key === 'SW') {
    const own = group.lines[0];
    const list = !single && tiers.length ? tiers : [{ code: own.code, name: own.name, price: own.base }];
    const tier = (name) => capital(String(name).split(' · ').pop());
    return {
      head: ['Tramo', single ? `${unit} por usuario, ${months} meses` : `${unit} por usuario al mes`, 'Usuarios', single ? `Total ${unit}` : `Total mensual ${unit}`],
      rows: list.map((x) => {
        const mine = x.code === own.code;
        const price = mine ? own.base : x.price;
        return [tier(x.name), num(single ? price * months : price), mine ? fmtNumber(own.quantity) : '0', num(mine ? (single ? own.total : own.monthly) : 0)];
      }),
      subtotal: [single ? 'Subtotal software, incluye soporte 8×5' : group.subtotal, '', '', num(single ? group.total : group.monthly)]
    };
  }
  const quota = (n) => (single ? [] : [num(n)]);
  return {
    head: [group.head, 'Cantidad', `Valor unit. ${unit}`, `Total ${unit}`, ...(single ? [] : [`Cuota mensual ${unit}`])],
    rows: group.lines.map((x) => [x.name, fmtNumber(x.quantity), num(x.base), num(x.total), ...quota(x.monthly)]),
    subtotal: [group.subtotal, '', '', num(group.total), ...quota(group.monthly)]
  };
}

/* ---------- Piezas de marca ---------- */

const logo = (_doc, tone) => `<img src="${ASSETS}logo_${tone}.png" alt="TaskFlow by 4R Labs">`;

function cover(doc, title, amount) {
  const client = doc.client || {};
  const data = [
    ['Fecha', fmtDate(doc.quoteDate)], ['Vence', fmtDate(doc.validUntil)],
    ...(amount.hidePayment ? [] : [['Forma de pago', label(PAYMENT_METHODS, doc.paymentMethod)], ['Condición', label(PAYMENT_TERMS, doc.paymentTerms)]]), ['Vendedor', doc.owner],
    ['Contacto', [client.contact, client.role].filter(Boolean).join(', ')], ['RUT cliente', client.rut], ...(amount.data || [])
  ].filter((x) => x[1]);
  return `<div class="d-portada" data-cover>
    <header class="d-tapa"><div class="d-marca">${logo(doc, 'blanco')}<p>Cotización<b>${e(doc.number || 'Número al guardar')}${doc.version > 1 ? ` · versión ${e(doc.version)}` : ''}</b></p></div>
      <p class="d-tit">${e(title)}</p><h1>${e(client.company || 'Cliente')}</h1></header>
    <div class="d-datos"><div class="d-valor"><span>${e(amount.label)}</span><b>${e(amount.main)}</b><span>${e(amount.detail)}</span></div>
      <dl>${data.map(([k, v]) => `<div><dt>${e(k)}</dt><dd>${e(v)}</dd></div>`).join('')}</dl></div></div>`;
}

function closing(doc, phrase, brand) {
  const c = doc.sellerContact || {};
  const issuer = doc.issuer || {};
  return `<section class="d-cierre" data-closing>${logo(doc, 'blanco')}<div>${phrase ? `<p class="d-adios">${e(phrase)}</p>` : ''}
    <p><b>${e(doc.owner || '')}</b></p>${c.email || c.phone ? `<p class="d-con">${e([c.email, c.phone].filter(Boolean).join(' · '))}</p>` : ''}
    <p>4R Labs · ${e(brand)}</p>${issuer.rut ? `<p class="d-legal">${e([issuer.legalName, `RUT ${issuer.rut}`].filter(Boolean).join(' · '))}</p>` : ''}</div></section>`;
}

/** Sección del documento. `keep`: intenta no partirla; `page`: parte en una hoja nueva. */
const section = (title, body, { number = '', keep = false, page = false, cls = '' } = {}) =>
  `<section class="d-sec ${cls}" data-title="${e(title)}" data-number="${number}"${keep ? ' data-keep' : ''}${page ? ' data-page' : ''}>
    <h2>${number ? `<i>${number}</i>` : ''}${e(title)}</h2>${body}</section>`;
const checks = (xs, cls = 'd-dos') => `<ul class="d-ok ${cls}" data-split>${xs.map((x) => (Array.isArray(x)
  ? `<li><b>${e(x[0])}</b>${e(x[1])}</li>` : `<li>${e(x)}</li>`)).join('')}</ul>`;
const tableHtml = (head, rows, { cls = '', foot = '' } = {}) => `<table class="${cls}" data-split><thead><tr>${head.map((h) => `<th>${e(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.join('')}${foot}</tbody></table>`;
const cells = (row) => `<tr>${row.map((x) => `<td>${e(x)}</td>`).join('')}</tr>`;

/* ---------- Documento Defender ---------- */

function defenderDoc(doc) {
  const m = defenderDocModel(doc);
  const clp = (n) => fmtCurrency(Math.round(n * m.ufValue), 'CLP');
  const money = m.ufValue > 0;
  const table = (g) => {
    const t = defenderGroupTable(g, m, doc.softwareTiers);
    const span = t.subtotal.findIndex((x, i) => i > 0 && x !== '');
    return `<div class="d-g"><h3>${g.letter}. ${e(g.name)}</h3>${tableHtml(t.head, t.rows.map(cells), { cls: 'd-def',
      foot: `<tr class="d-gr"><td colspan="${span}">${e(t.subtotal[0])}</td>${t.subtotal.slice(span).map((x) => `<td>${x}</td>`).join('')}</tr>` })}</div>`;
  };
  const monthlyDetail = m.single ? '' : `<div class="d-g"><h3>Detalle de la cuota mensual</h3>
    ${tableHtml(['Concepto', `Total ${m.unit}`, `Cuota mensual ${m.unit}`, ...(money ? ['Cuota mensual CLP referencial'] : [])],
      m.groups.map((g) => cells([`${g.letter}. ${g.name}`, g.key === 'SW' ? 'Mensual' : m.num(g.total), m.num(g.monthly), ...(money ? [clp(g.monthly)] : [])])), { cls: 'd-def d-sum' })}</div>`;
  const summary = monthlyDetail + defenderSummaryTables(m).map((t, i, all) => `<div class="d-g d-def-summary"><h3>${e(t.title)}</h3>
    ${tableHtml(t.head, t.rows.map(cells), { cls: 'd-def d-sum', foot: `<tr class="d-gr">${t.subtotal.map((x) => `<td>${e(x)}</td>`).join('')}</tr>` })}
    ${i === all.length - 1 && m.reference ? `<p class="d-nota d-iva">${e(m.reference)}</p>` : ''}</div>`).join('');
  const photos = m.config.qty.DEF_HW_TUNNEL > 0 ? `<div class="d-fotos">
    <figure><div class="d-foto" style="background-image:url('${ASSETS}tunel.jpg')" role="img" aria-label="Túnel RFID Defender con casco y chaleco"></div><figcaption><b>Túnel RFID Defender</b>Lee todo el equipamiento en menos de un segundo.</figcaption></figure>
    <figure><div class="d-foto" style="background-image:url('${ASSETS}panel.jpg')" role="img" aria-label="Panel de la plataforma"></div><figcaption><b>Dashboard de la plataforma</b>Equipamiento asignado, devoluciones y alertas en tiempo real.</figcaption></figure></div>` : '';
  const extras = optionalSection(doc, m.hidden);
  return [
    cover(doc, m.title, {
      label: m.single ? 'Valor neto del contrato' : 'Cuota mensual, valor neto', main: `${m.money(m.single ? m.net : m.monthly)}`,
      hidePayment: m.hidden, detail: (money ? `${clp(m.single ? m.net : m.monthly)} CLP referencial. ` : '') + (m.single ? `${m.hidden ? 'Más IVA' : 'Pago único, más IVA'}. Contrato de ${m.months} meses. Con IVA, ${m.money(m.total)}.` : `Al mes, más IVA. Contrato ${m.money(m.net)} neto, ${m.months} meses. Con IVA, ${m.money(m.monthlyVat)} al mes.`),
      data: [['Usuarios', fmtNumber(m.config.users)], ['Locales', fmtNumber(m.config.sites)]]
    }),
    section('Quiénes somos', m.about.map((x) => `<p class="d-p">${e(x)}</p>`).join(''), { number: 1 }),
    section('Qué es TaskFlow Defender', `<p class="d-p">${e(m.what)}</p><p class="d-obj"><b>Objetivo</b>${e(m.goal)}</p>
      <div class="d-g"><h3>Cómo funciona</h3><ol class="d-pasos">${m.steps.map(([a, b], i) => `<li><span>${i + 1}</span><b>${e(a)}</b>${e(b)}</li>`).join('')}</ol></div>${photos}`, { number: 2 }),
    section(`Beneficios para ${m.target}`, checks(m.benefits, 'd-dos d-ben'), { number: 3, page: true }),
    section('Supuestos de la cotización', `<p class="d-p">Esta cotización se preparó con los siguientes supuestos. Si alguno cambia, los valores se ajustan.</p>
      <table class="d-def d-sup" data-split><tbody>${m.assumptions.map(([a, b]) => `<tr><td><b>${e(a)}</b></td><td>${e(b)}</td></tr>`).join('')}</tbody></table>`, { number: 4 }),
    section('Cotización', `${listNotice(doc)}<p class="d-p">${e(m.intro)}</p>${m.groups.map(table).join('')}${summary}`, { number: 5, page: true, cls: 'd-junto' }),
    extras,
    section('Condiciones comerciales', checks(m.conditions, 'd-lista'), { number: 6 }),
    closing(doc, 'Quedamos a disposición para resolver dudas, ajustar los supuestos o coordinar una demostración de TaskFlow Defender.', 'TaskFlow Defender')
  ];
}

/* ---------- Documento OTS y Neoff ---------- */

function contractTotals(doc) {
  const t = doc.totals?.contract || {};
  const cur = doc.currency || 'UF';
  return `<div class="d-tot">${doc.absorbIva ? '' : `<p><span>Neto del contrato</span><b>${fmtAmount(t.net, cur)}</b></p><p><span>IVA 19%</span><b>${fmtAmount(t.iva, cur)}</b></p>`}
    <p class="d-fin"><span>Valor total del contrato, IVA incluido</span><b>${fmtCurrency(t.total, cur)}</b></p></div>`;
}

function optionalSection(doc, hidePayment = false) {
  const items = Array.isArray(doc.optionalItems) ? doc.optionalItems : quoteNotes(doc.notes).optionalItems;
  if (!items.length) return '';
  const cur = doc.currency || 'UF';
  return section('Complementos opcionales', `<p class="d-nota">Valores informativos. No forman parte de la solución contratada ni se suman al total.</p>
    ${tableHtml(['Complemento', 'Cant.', `Valor unit. ${cur}`, `IVA incluido ${cur}`], items.map((x) => `<tr class="d-opcional"><td><b>${e(catalogServiceName(x))}</b><small>${e(scopeText(x))}</small></td>
      <td>${fmtNumber(x.quantity)}</td><td>${fmtAmount(x.unitPrice, cur)}<small>${x.includesIva ? 'IVA incluido' : 'neto'}, ${x.periodicity !== 'unico' ? 'mensual' : hidePayment ? 'valor total' : 'pago único'}</small></td><td>${fmtAmount(x.total, cur)}</td></tr>`), { cls: 'd-ots' })}`);
}
const scopeText = (item) => clientServiceScope(item).split(/\r?\n/).map((x) => x.replace(/^[-•]\s*/, '').trim().replace(/\.$/, '')).filter(Boolean).join(' · ');

function servicesDoc(doc) {
  const cur = doc.currency || 'UF';
  const t = doc.totals || {};
  const lines = doc.lines || [];
  const tax = doc.absorbIva ? 'IVA incluido' : 'neto';
  const months = Number(doc.contractMonths) || 0;
  const monthly = lines.filter((x) => x.periodicity !== 'unico');
  const setup = lines.filter((x) => x.periodicity === 'unico');
  const discounted = lines.some((x) => Number(x.discount) > 0);
  const { notes, early: savedEarly } = quoteNotes(doc.notes);
  const early = doc.early || savedEarly;
  const ranges = monthlyRanges(t.projection);
  const brand = doc.product === 'neoff' ? 'NEOFF' : 'TaskFlow';

  const group = (title, rows) => (rows.length ? `<tr class="d-gr" data-group><td colspan="${discounted ? 5 : 4}">${title}</td></tr>` + rows.map((x) => `<tr class="d-linea"><td><b>${e(clientServiceName(x))}</b><small>${e(scopeText(x))}</small></td>
    <td>${fmtNumber(x.quantity)}</td><td>${fmtAmount(x.unitPrice, cur)}</td>${discounted ? `<td>${fmtAmount(x.discount, cur)}</td>` : ''}<td>${fmtAmount(x.total, cur)}</td></tr>`).join('') : '');
  const table = `<table class="d-ots" data-split><thead><tr><th>Solución</th><th>Cant.</th><th>Valor unit. ${cur}</th>${discounted ? `<th>Descuento ${cur}</th>` : ''}<th>${doc.absorbIva ? 'Total' : 'Neto'} ${cur}</th></tr></thead>
    <tbody>${group(`Servicios mensuales${doc.absorbIva ? ', IVA incluido' : ''}`, monthly)}${group(`Puesta en marcha, pago único${doc.absorbIva ? ', IVA incluido' : ''}`, setup)}</tbody></table>`;

  const row = (title, detail, totals) => {
    const p = quoteDiscountComparison(totals, { absorbIva: doc.absorbIva === true });
    const off = Number(totals?.discount) > 0;
    return `<div class="d-res"><p><b>${title}</b><span>${detail}</span></p>${off ? `<p><span>Precio de lista, IVA incluido</span><s>${fmtCurrency(p.listWithVat, cur)}</s></p><p><span>Descuento</span><b>${quoteDiscountPercent(p.discountPercent)}</b></p>` : ''}
      <p class="d-fuerte"><span>${off ? 'Con descuento, IVA incluido' : 'IVA incluido'}</span><b>${fmtCurrency(p.finalWithVat, cur)}</b></p></div>`;
  };
  const byMonth = ranges.length > 1 ? `<div class="d-g d-meses"><h3>Valor de cada mes, IVA incluido</h3><ul>${ranges.map((r) => `<li><span>${r.from === r.to ? `Mes ${r.from}` : `Meses ${r.from} a ${r.to}`}</span><b>${fmtCurrency(r.total, cur)}</b></li>`).join('')}</ul></div>` : '';
  const values = section('Resumen de valores', `${monthly.length ? row('Total mensual', ranges.length > 1 ? 'Primer mes de suscripción' : 'Suscripción mensual', t.monthly) : ''}${setup.length ? row('Puesta en marcha', 'Pago único', t.setup) : ''}${byMonth}${contractTotals(doc)}`, { keep: true });
  const total = fmtCurrency(t.contract?.total, cur);

  return [
    cover(doc, `Propuesta de soluciones ${brand}`, monthly.length
      ? { label: 'Total mensual', main: fmtCurrency(t.monthly?.total, cur), detail: `Al mes, IVA incluido. Contrato ${total}, ${months} meses.` }
      : { label: 'Valor total del contrato', main: total, detail: `Pago único, IVA incluido. Contrato de ${months} meses.` }),
    early ? section('Acceso Anticipado TaskFlow', `<p class="d-p">Piloto de ${e(early.days)} días, con un precio de ${fmtCurrency(early.pilotPrice, cur)}. Los precios siguientes corresponden a la contratación posterior, que es opcional.</p>
      ${checks([['Alcance', early.scope], ['Condiciones', early.conditions], ['Beneficio posterior', early.benefit === '40x6' ? '40% por seis meses' : early.benefit === 'preferential12' ? 'Tarifa preferencial por doce meses' : 'Sin descuento']].filter((x) => x[1]), 'd-dos d-ben')}`, { keep: true }) : '',
    section('Propuesta económica', lines.length ? listNotice(doc) + table : '<p>No se han seleccionado servicios.</p>'),
    values,
    doc.commercialInfo?.length ? section('Incluidos', checks(doc.commercialInfo.filter(Boolean)), { keep: true }) : '',
    optionalSection(doc),
    notes ? section('Observaciones', notes.split(/\n+/).filter((x) => x.trim()).map((x) => `<p class="d-p">${e(x.trim())}</p>`).join('')) : '',
    doc.product === 'neoff' ? '' : section('Próximos pasos: de la contratación a la operación', `<ol class="d-etapas" data-split>${QUOTE_IMPLEMENTATION_STEPS.map((x) => `<li><p><b>${e(x.period)}</b><span>${e(x.title)}</span></p><p>${e(x.body)}</p></li>`).join('')}</ol>`, { keep: true }),
    closing(doc, '', brand)
  ];
}

/** NEOFF tiene dos propuestas: evaluación preliminar y servicio definido. */
export function neoffDocModel(doc) {
  const demo = neoffType(doc) === 'levantamiento';
  const cfg = doc.productConfig?.neoff || {};
  const pending = neoffPricePending(doc);
  const cur = doc.currency || 'CLP';
  const money = n => fmtCurrency(n, cur);
  const lines = (doc.lines || []).filter(x => Number(x.quantity) > 0);
  const order = ['Levantamiento y evaluación', 'Hardware y dispositivos', 'Instalación y puesta en marcha', 'Licencia y monitoreo'];
  const groups = [...new Set(lines.map(neoffGroup))].sort((a,b)=>(order.indexOf(a)<0?99:order.indexOf(a))-(order.indexOf(b)<0?99:order.indexOf(b)))
    .map(name => ({ name: demo && name === 'Hardware y dispositivos' ? 'Equipos y componentes de referencia' : name, lines: lines.filter(x=>neoffGroup(x)===name) }));
  const t = doc.totals || {};
  const termPending = demo || cfg.contractTermPending;
  const title = demo ? 'NEOFF · Levantamiento y demostración' : 'NEOFF · Propuesta de servicio IoT';
  const scope = String(cfg.scopeText || '').trim() || (demo ? 'Evaluar la necesidad de monitoreo, las condiciones de instalación y la factibilidad técnica de una solución NEOFF.' : 'Monitoreo remoto y trazabilidad de los activos seleccionados mediante NEOFF.');
  const conditions = demo ? [
    'Alcance preliminar, sujeto a revisión de antecedentes y validación en terreno.',
    'La tecnología, cantidades definitivas, instalación, conectividad y licencia se precisarán después del levantamiento.',
    'No constituye una contratación del servicio definitivo.'
  ] : [
    'La selección y cantidad de equipos están sujetas a las condiciones técnicas acordadas.',
    'Modalidad: ' + (cfg.billing === 'unico' ? 'pago único' : 'hardware y habilitación más licencia mensual') + '.',
    termPending ? 'Plazo del contrato por definir.' : 'Contrato de ' + Number(doc.contractMonths || 0) + ' meses.'
  ];
  const notes = quoteNotes(doc.notes).notes;
  const amount = pending || (!demo && termPending) ? 'Por definir' : money(t.contract?.total);
  return { demo,cfg,pending,cur,money,lines,groups,t,termPending,title,scope,conditions,notes,amount,absorbIva:Boolean(doc.absorbIva) };
}
/** Matriz económica compartida por la vista previa, el PDF y Word.
 * El levantamiento mantiene los nombres y cantidades, sin fichas técnicas.
 * El costo interno nunca se usa como precio de venta.
 */
export function neoffGroupTable(group, m) {
  const basis = m.absorbIva ? 'IVA incluido' : 'neto';
  const period = x => x.periodicity === 'mensual' ? 'al mes' : 'pago único';
  const priced = x => Number(x.unitPrice) > 0;
  const rows = group.lines.map(x => ({
    name: clientServiceName(x), description: m.demo ? '' : scopeText(x),
    quantity: fmtNumber(x.quantity), unit: priced(x) ? m.money(x.unitPrice) : 'Por definir',
    total: priced(x) ? m.money(x.total) : 'Por definir', period: period(x)
  }));
  const subtotals = [...new Set(group.lines.map(period))].map(p => {
    const lines = group.lines.filter(x=>period(x)===p);
    return { label: 'Subtotal ' + basis + (p === 'al mes' ? ' mensual' : ''),
      amount: lines.every(priced) ? m.money(lines.reduce((n,x)=>n+Number(x.total||0),0)) : 'Por definir' };
  });
  return { head: ['Producto o servicio','Cant.', 'Valor unit. '+basis+' '+m.cur, 'Total '+basis+' '+m.cur], rows, subtotals };
}

export function neoffDemoTotals(m) {
  const t = m.t.contract || {};
  const value = n => m.pending ? 'Por definir' : m.money(n);
  return [
    ...(!m.absorbIva ? [['Valor neto',value(t.net)],['IVA 19%',value(t.iva)]] : []),
    ['Total del levantamiento, IVA incluido',value(t.total)]
  ];
}

function neoffDoc(doc) {
  const m=neoffDocModel(doc), {demo,pending,money,t}=m;
  const heading = pending ? 'Valorización pendiente' : demo ? 'Valor del levantamiento' : m.termPending ? 'Plazo pendiente' : 'Valor total';
  const parts=[cover(doc,m.title,{label:heading,main:m.amount,detail:pending ? 'Documento preliminar · valores comerciales por definir.' : !demo && m.termPending ? 'El valor total se confirma al definir el plazo.' : demo ? 'IVA incluido. Alcance preliminar.' : 'IVA incluido.',hidePayment:demo || pending})];
  parts.push(section(demo ? 'Objetivo del levantamiento' : 'Alcance del servicio', '<p class="d-p">'+e(m.scope)+'</p>'));
  if (m.groups.length) {
    for (const [index, group] of m.groups.entries()) {
      const table = neoffGroupTable(group,m);
      const rows = table.rows.map(x=>'<tr class="d-linea"><td><b>'+e(x.name)+'</b>'+(x.description ? '<small>'+e(x.description)+'</small>' : '')+'</td><td>'+e(x.quantity)+'</td><td>'+e(x.unit)+'</td><td>'+e(x.total)+(x.period==='al mes' ? '<small>al mes</small>' : '')+'</td></tr>');
      const subtotal = table.subtotals.map(x=>'<tr class="d-gr"><td colspan="3">'+e(x.label)+'</td><td>'+e(x.amount)+'</td></tr>').join('');
      const intro = demo && index === 0 ? '<p class="d-nota">Ítems considerados para la evaluación y demostración; equipos y cantidades referenciales, sujetos al levantamiento.</p>' : '';
      parts.push(section(group.name,intro+tableHtml(table.head,rows,{cls:'d-def',foot:subtotal})));
    }
  }
  if (demo) {
    const totals = neoffDemoTotals(m);
    parts.push(section('Resumen de valores','<div class="d-tot">'+totals.map(([label,v],i)=>'<p'+(i===totals.length-1?' class="d-fin"':'')+'><span>'+e(label)+'</span><b>'+e(v)+'</b></p>').join('')+'</div>'+(pending?'<p class="d-nota">Los valores por definir no implican gratuidad.</p>':''),{keep:true}));
  } else {
    if (pending) parts.push(section('Valorización','<p class="d-p">Uno o más conceptos están pendientes de precio. El total se determinará cuando se confirme la propuesta comercial.</p>'));
    else {
      let summary='';
      if (m.lines.some(x=>x.periodicity==='mensual')) summary+='<p class="d-p">Licencia mensual con IVA: <b>'+e(money(t.monthly?.total))+'</b></p>';
      if (m.lines.some(x=>x.periodicity==='unico')) summary+='<p class="d-p">Pago único con IVA: <b>'+e(money(t.setup?.total))+'</b></p>';
      parts.push(section('Resumen de valores',summary+(m.termPending ? '<p class="d-nota">El total del contrato se determina al confirmar el plazo.</p>' : contractTotals(doc)),{keep:true}));
    }
    if (!pending) parts.push(optionalSection(doc));
  }
  parts.push(section(demo ? 'Consideraciones' : 'Condiciones comerciales',checks(m.conditions,'')+(m.notes ? m.notes.split(/\n+/).filter(Boolean).map(x=>'<p class="d-p">'+e(x)+'</p>').join('') : '')));
  parts.push(closing(doc,'','NEOFF'));
  return parts;
}

/** Documento sin paginar. Se ve completo aunque el navegador no alcance a medir las hojas. */
export function quoteDocHtml(doc) {
  const parts = doc.product === 'neoff' ? neoffDoc(doc) : isDefenderDoc(doc) ? defenderDoc(doc) : servicesDoc(doc);
  return `<div class="quote-doc${doc.product === 'neoff' ? ' d-neoff' : ''}" data-number="${e(doc.number || '')}">${parts.filter(Boolean).join('\n')}</div>`;
}

/* ---------- Paginación ---------- */

export const A4 = { width: 794, height: 1123 };

/**
 * Reparte el documento en hojas A4. Mide en el navegador: agrega bloques hasta
 * llenar la hoja y solo parte tablas y listas entre filas completas.
 */
export function paginateQuoteDoc(root) {
  if (!root || root.dataset.paged) return [...(root?.querySelectorAll('.hoja') || [])];
  const make = (tag, cls = '') => { const x = document.createElement(tag); if (cls) x.className = cls; return x; };
  const blocks = [...root.children];
  root.textContent = '';
  root.dataset.paged = '1';
  root.classList.add('d-paginado');
  const pages = [];
  let page;
  let main;

  const head = (sec, continued) => {
    const cab = make('div', 'd-cab');
    const h = make('h2');
    if (sec?.dataset.number) { const i = make('i'); i.textContent = sec.dataset.number; h.append(i); }
    h.append(sec?.dataset.title || '');
    if (continued) { const s = make('small'); s.textContent = 'continuación'; h.append(' ', s); }
    const logoBox = make('div', 'd-cab-logo');
    logoBox.innerHTML = `<img src="${ASSETS}logo_azul.png" alt="TaskFlow by 4R Labs">`;
    cab.append(h, logoBox);
    return cab;
  };
  const open = (top) => {
    page = make('article', 'hoja');
    main = make('main');
    if (top) page.append(top);
    const foot = make('footer', 'd-pie');
    foot.innerHTML = '<span>&nbsp;</span>'; // reserva su alto desde el principio
    page.append(main, foot);
    root.append(page);
    pages.push(page);
  };
  // Alturas exactas, y en la escala de la hoja aunque la pantalla la muestre reducida.
  const used = () => [...page.children].reduce((n, x) => n + x.getBoundingClientRect().height, 0) * (page.offsetWidth / page.getBoundingClientRect().width || 1);
  const fits = () => used() <= A4.height + 0.5;
  const isEmpty = (node) => ![...node.children].some((x) => x.tagName !== 'H2');

  /** Pasa filas de `node` a una copia dentro de `target` mientras quepan. Devuelve si pasó alguna. */
  const fill = (node, target) => {
    const from = node.tagName === 'TABLE' ? node.tBodies[0] : node;
    const copy = node.cloneNode(false);
    if (node.tagName === 'TABLE' && node.tHead) copy.append(node.tHead.cloneNode(true));
    const to = node.tagName === 'TABLE' ? copy.appendChild(make('tbody')) : copy;
    target.append(copy);
    while (from.firstElementChild) {
      const row = from.firstElementChild;
      to.append(row);
      if (!fits()) { from.prepend(row); break; }
    }
    // Un título de grupo no queda solo al final de la hoja, ni un subtotal solo en la siguiente.
    while (to.lastElementChild?.hasAttribute('data-group')) from.prepend(to.lastElementChild);
    if (from.children.length === 1 && from.firstElementChild.classList.contains('d-gr') && to.children.length > 1) from.prepend(to.lastElementChild);
    // Tampoco pasa una sola fila a la hoja siguiente.
    if (from.children.length === 1 && to.children.length > 2 && !to.lastElementChild.previousElementSibling?.hasAttribute('data-group')) from.prepend(to.lastElementChild);
    if (!to.children.length) { copy.remove(); return false; }
    return true;
  };

  const place = (sec) => {
    const whole = [...sec.children];
    let started = false;
    const shell = () => { const x = sec.cloneNode(false); main.append(x); return x; };
    const fresh = () => { open(head(sec, started)); return shell(); };
    const atTop = () => pages.length > 1 && !main.children.length;
    // Parte en hoja nueva, salvo que la actual esté casi vacía.
    if (sec.hasAttribute('data-page') && (pages.length === 1 || (main.children.length && used() > A4.height * 0.45))) open(head(sec, false));
    else if (sec.hasAttribute('data-keep') && main.children.length) {
      main.append(sec);
      if (fits()) return;
      sec.remove();
      open(head(sec, false));
    }
    if (atTop() && !page.querySelector('.d-cab')) page.prepend(head(sec, false));
    let target;
    const titled = pages.length > 1 && page.firstElementChild.classList.contains('d-cab') && !main.children.length;
    target = shell();
    for (const node of whole) {
      if (node.tagName === 'H2' && titled) continue; // el título ya está en la cabecera de la hoja
      target.append(node);
      if (fits()) { if (node.tagName !== 'H2') started = true; continue; }
      node.remove();
      // Si el título no cupo, la hoja nueva ya lo lleva en su cabecera: no se repite.
      if (node.tagName === 'H2') { target.remove(); target = fresh(); continue; }
      for (let guard = 0; guard < 60; guard++) {
        const split = node.hasAttribute('data-split') ? node : null;
        if (split) {
          const moved = fill(split, target);
          if (moved) started = true;
          const rest = split.tagName === 'TABLE' ? split.tBodies[0].children.length : split.children.length;
          if (!rest) break;
          if (!moved && isEmpty(target) && atPageStart(target)) { target.append(split); break; }
        } else if (isEmpty(target) && atPageStart(target)) { target.append(node); started = true; break; }
        if (isEmpty(target)) target.remove();
        target = fresh();
        if (!split) { target.append(node); if (fits()) { started = true; break; } node.remove(); }
      }
    }
  };
  const atPageStart = (target) => main.children.length === 1 && main.firstElementChild === target && pages.length > 1;

  for (const block of blocks) {
    if (block.hasAttribute('data-cover')) { open(block); continue; }
    if (!page) open(null);
    if (block.hasAttribute('data-closing')) {
      page.insertBefore(block, page.lastElementChild);
      if (!fits()) {
        open(null);
        main.remove();
        page.classList.add('d-contratapa');
        page.insertBefore(block, page.lastElementChild);
      }
      continue;
    }
    place(block);
  }
  pages.forEach((x, i) => {
    x.lastElementChild.innerHTML = `<span>4R Labs | Propuesta comercial</span><span>${e(root.dataset.number || '')}</span><span>Página ${i + 1} de ${pages.length}</span>`;
  });
  return pages;
}

/** Ajusta el documento al ancho disponible, sin cambiar la composición de las hojas. */
export function fitQuoteDoc(root) {
  const box = root?.parentElement;
  if (!box?.clientWidth) return;
  root.style.zoom = String(Math.min(1, box.clientWidth / A4.width));
}
