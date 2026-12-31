/**
 * Pantallas del cotizador: pestañas por producto, listado, ficha y editor.
 * Solo arma HTML; las acciones y el cálculo viven en app.js y quotes.js.
 */
import { DISCOUNT_KINDS, PAYMENT_METHODS, PAYMENT_TERMS, QUOTE_STATUS_LABEL } from './catalog.js';
import { canEditLeadLocally, getLead } from './store.js';
import { isAdmin, isReadOnly, session } from './auth.js';
import { clientServiceName, clientServiceScope } from './quote-client-copy.js';
import { hasListNotice } from './quote-document.js';
import {
  getPriceList, itemsOfPriceList, productOfQuote, quoteFamilyKey, quoteGroupsOf, state as quoteState, versionsOf
} from './quotes.js';
import {
  DEFENDER_GROUPS, INVENTORY_PLANS, OTS_BASE_OF, OTS_GUIDED, PRODUCTS, PRODUCT_IDS, defenderBasePrice, defenderGroupOf, defenderQuantity,
  isDefenderCode, isDefenderSoftware, isSimpleDiscount, productOfList, quoteAmount, simpleDiscount, neoffType, neoffTypeLabel, neoffPricePending, neoffGroup, neoffTermsPending
} from './quote-products.js';
import { escapeHtml as e, fmtAmount, fmtCurrency, fmtDate, fmtDateTime, fmtNumber, todayISO } from './utils.js';

const uf2 = (n) => Number(n || 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const label = (list, id) => list.find((x) => x.id === id)?.label || '';
const btn = (action, text, { id = '', cls = 'ghost-btn', attrs = '' } = {}) =>
  `<button type="button" class="${cls}" data-action="${action}"${id !== '' ? ` data-id="${e(id)}"` : ''} ${attrs}>${text}</button>`;
/** Un número entero que se cambia con + y −, o escribiendo. */
const stepper = (kind, code, name, value) => `<span class="qz-step">
  <button type="button" data-action="quote-step" data-kind="${kind}" data-id="${e(code)}" data-step="-1" aria-label="Quitar uno: ${e(name)}" ${value <= 0 ? 'disabled' : ''}>−</button>
  <input inputmode="numeric" data-step-kind="${kind}" data-code="${e(code)}" aria-label="Cantidad: ${e(name)}" value="${e(value)}">
  <button type="button" data-action="quote-step" data-kind="${kind}" data-id="${e(code)}" data-step="1" aria-label="Agregar uno: ${e(name)}">+</button></span>`;
const segment = (field, legend, value, options) => `<fieldset class="qz-seg"><legend>${e(legend)}</legend><div>${options.map(([v, text]) =>
  `<button type="button" data-action="quote-config" data-id="${field}" data-value="${v}" aria-pressed="${String(value) === String(v)}">${e(text)}</button>`).join('')}</div></fieldset>`;

/* ---------- Permisos y textos ---------- */

export const canManageQuote = (q) => Boolean(q && !isReadOnly() && (isAdmin() || q.ownerId === session.user?.id) && (!q.leadId || canEditLeadLocally(q.leadId)));
export const quoteCompany = (q) => getLead(q?.leadId)?.company || q?.client?.company || 'Cliente sin nombre';
export const quoteMoney = (q) => (n) => (q.currency === 'UF' || !q.currency ? `UF ${uf2(n)}` : fmtCurrency(n, q.currency));
const amountOf = (q) => quoteAmount(q, productOfQuote(q), quoteMoney(q));
const statusChip = (status) => `<span class="qz-chip is-${e(status)}">${e(QUOTE_STATUS_LABEL[status] || status)}</span>`;
function validity(q) {
  if (q.status === 'aceptada') return q.acceptedDate ? `Aceptada el ${e(fmtDate(q.acceptedDate))}` : 'Aceptada';
  if (!q.validUntil) return 'Sin vencimiento';
  return q.validUntil < todayISO() ? `<span class="qz-malo">Venció el ${e(fmtDate(q.validUntil))}</span>` : `Vence el ${e(fmtDate(q.validUntil))}`;
}

/* ---------- Listado ---------- */

const normal = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Recordar los bloques abiertos durante filtros, actualizaciones y navegación.
const openedQuoteCompanies = new Set();
let companyToggleBound = false;
function trackQuoteCompanies() {
  if (companyToggleBound || typeof document === 'undefined') return;
  document.addEventListener('toggle', (event) => {
    const el = event.target;
    if (!el.matches?.('details[data-quote-company]')) return;
    if (el.open) openedQuoteCompanies.add(el.dataset.quoteCompany);
    else openedQuoteCompanies.delete(el.dataset.quoteCompany);
  }, true);
  companyToggleBound = true;
}

function quoteRow(q, { product = false } = {}) {
  const m = amountOf(q);
  const versions = versionsOf(q.rootId);
  const next = versions.find((v) => v.version > q.version && !versions.some((x) => x.version > q.version && x.version < v.version));
  const name = productOfQuote(q) === 'neoff' ? neoffTypeLabel(q) + (q.productConfig?.neoff?.billing === 'mensual' && neoffType(q) === 'servicio' ? ' · mensual' : q.productConfig?.neoff?.billing === 'unico' && neoffType(q) === 'servicio' ? ' · pago único' : '') + (q.alternativeOfRootId ? ' · alternativa' : '') + ` · v${q.version || 1}` : q.alternativeOfRootId ? `Alternativa${versions.length > 1 ? ` · versión ${q.version}` : ''}` : `Versión ${q.version}`;
  return `<li><button type="button" class="qz-row${q.isCurrent ? '' : ' is-old'}" data-action="view-quote" data-id="${e(q.id)}" data-quote-id="${e(q.id)}">
    <span class="qz-r-name"><b>${e(name)}</b><small>${e(q.number || 'Sin número')}${product ? ` · ${e(PRODUCTS[productOfQuote(q)].name)}` : ''}</small></span>
    <span class="qz-r-amount"><b>${e(m.main)}</b><small>${e(m.unit)}</small></span>
    <span class="qz-r-status">${q.isCurrent ? `${statusChip(q.status)}<small>${validity(q)}</small>` : `<small>Reemplazada por la versión ${e(next?.version || '')}</small>`}</span>
    <span class="qz-r-seller">${e(q.sellerName || q.owner || '')}</span></button></li>`;
}
/** Original primero, luego sus alternativas; de cada una, la versión más nueva primero. */
const familyRows = (options, opts) => options.flatMap((q) => versionsOf(q.rootId)).map((q) => quoteRow(q, opts)).join('');

/** Un bloque plegable por cliente; todas sus versiones y alternativas al abrirlo. */
export function quoteClientsHtml(product, { status = '', query = '' } = {}) {
  const text = normal(query).trim();
  const groups = quoteGroupsOf(quoteState.quotes.filter((q) => productOfQuote(q) === product), { status })
    .filter((g) => !text || g.options.some((q) => normal([quoteCompany(q), q.client?.contact, q.number, q.sellerName].join(' ')).includes(text)));
  if (!groups.length) return '';
  const clients = new Map();
  for (const g of groups) {
    const name = quoteCompany(g.options[0]);
    const key = g.options[0].leadId || normal(name).trim();
    if (!clients.has(key)) clients.set(key, { name, groups: [] });
    clients.get(key).groups.push(g);
  }
  return [...clients.entries()].map(([key, c]) => {
    const companyKey = product + ':' + key;
    const options = c.groups.flatMap((g) => g.options);
    const rows = options.reduce((n, q) => n + versionsOf(q.rootId).length, 0);
    const count = options.length + (options.length === 1 ? ' cotización' : ' cotizaciones');
    const detail = rows > options.length ? ' · ' + rows + ' versiones' : '';
    return `<li class="qz-client"><details class="qz-company" data-quote-company="${e(companyKey)}"${openedQuoteCompanies.has(companyKey) ? ' open' : ''}>
      <summary><span class="qz-company-name">${e(c.name)}</span><small>${e(count + detail)}</small></summary>
      <ul>${c.groups.map((g) => familyRows(g.options)).join('')}</ul></details></li>`;
  }).join('');
}

/** Cotizaciones de una empresa, para su ficha. */
export function renderQuotesSection(leadId) {
  const groups = quoteGroupsOf(quoteState.quotes.filter((q) => q.leadId === leadId));
  return groups.length ? `<ul class="qz-list qz-list-lead">${groups.map((g) => familyRows(g.options, { product: true })).join('')}</ul>`
    : '<p class="muted">Sin cotizaciones para esta empresa.</p>';
}

export function renderQuotes(ui) {
  trackQuoteCompanies();
  const product = PRODUCTS[ui.quoteProduct] ? ui.quoteProduct : 'ots';
  const p = PRODUCTS[product];
  const lists = ui.quotesView === 'lists';
  const priceLists = quoteState.priceLists.filter((l) => productOfList(l) === product);
  const count = (id) => quoteGroupsOf(quoteState.quotes.filter((q) => productOfQuote(q) === id)).reduce((n, g) => n + g.options.length, 0);
  const { status = '', query = '' } = ui.quoteFilters || {};
  const rows = lists || !priceLists.length ? '' : quoteClientsHtml(product, { status, query });
  const filtered = Boolean(status || query);
  const body = !priceLists.length ? noPriceList(product)
    : lists ? priceListHtml(ui, product, priceLists)
      : `<div class="qz-filters"><input id="quoteQuery" type="search" aria-label="Buscar cotización" placeholder="Buscar empresa, contacto o número" value="${e(query)}">
          <div class="qz-chips" role="group" aria-label="Estado">${[['', 'Todas'], ['borrador', 'Borradores'], ['enviada', 'Enviadas'], ['aceptada', 'Aceptadas'], ['rechazada', 'Rechazadas']]
            .filter(([id]) => id !== 'rechazada' || status === id || quoteState.quotes.some((q) => q.isCurrent && q.status === 'rechazada' && productOfQuote(q) === product))
            .map(([id, text]) => `<button type="button" data-action="quote-filter" data-id="${id}" aria-pressed="${status === id}">${text}</button>`).join('')}</div></div>
        ${rows ? `<ul class="qz-list">${rows}</ul>` : `<p class="qz-none">${filtered ? 'Ninguna cotización coincide. Prueba con otra empresa o estado.' : `Aún no hay cotizaciones ${e(p.name)}.`}</p>`}`;
  return `<div class="qz" data-quote-product="${e(product)}">
    <div class="qz-products" role="tablist" aria-label="Producto">${PRODUCT_IDS.map((id) => `<button type="button" role="tab" data-action="quote-product" data-id="${id}" aria-selected="${id === product}">
      <b>${e(PRODUCTS[id].name)}<i>${count(id)}</i></b><span>${e(PRODUCTS[id].hint)}</span></button>`).join('')}</div>
    <section class="qz-box">
      <div class="qz-bar"><div class="qz-subs" role="tablist" aria-label="${e(p.name)}">
          <button type="button" role="tab" data-action="quotes-view-list" aria-selected="${!lists}">Cotizaciones<span> ${e(p.name)}</span></button>
          <button type="button" role="tab" data-action="quotes-view-lists" aria-selected="${lists}">Listas de precios</button></div>
        ${priceLists.length && !isReadOnly() ? btn('new-quote', `Nueva cotización ${e(p.name)}`, { cls: 'primary-btn', attrs: `data-product="${product}"` }) : ''}</div>
      ${body}</section></div>`;
}

const noPriceList = (product) => `<div class="qz-empty">${product === 'neoff' ? '<span class="qz-plate"><img src="assets/cotizacion/logo_neoff.png" alt="NEOFF"></span>' : ''}
  <h3>Aún no hay una lista de precios ${e(PRODUCTS[product].name)}</h3>
  <p>${isAdmin() ? 'Carga la planilla con los precios para empezar a cotizar. Sus cotizaciones y precios quedan separados del resto.' : 'Pide a un administrador que cargue la lista de precios para empezar a cotizar.'}</p>
  ${isAdmin() ? btn('import-price-list', `Cargar lista de precios ${e(PRODUCTS[product].name)}`, { cls: 'primary-btn' }) : ''}</div>`;

/* ---------- Listas de precios ---------- */

function priceUnit(item) {
  if (isDefenderSoftware(item.code)) return 'por usuario al mes';
  if (item.code === 'DEF_SETUP_SITE') return 'por local';
  if (item.code === 'DEF_SETUP_ONPREM') return 'por hora';
  if (item.code === 'DEF_SETUP_TAGGED') return 'por elemento';
  if (isDefenderCode(item.code)) return 'por unidad';
  return item.periodicity === 'unico' ? 'pago único' : 'al mes';
}

function priceListHtml(ui, product, lists) {
  const list = lists.find((l) => l.id === ui.priceListId) || lists.find((l) => l.isDefault) || lists.find((l) => l.status === 'vigente') || lists[0];
  const admin = isAdmin();
  const editing = admin && ui.priceEdit === list.id;
  const items = itemsOfPriceList(list.id);
  const groupName = (it) => (product === 'defender' ? DEFENDER_GROUPS.find((g) => g.key === defenderGroupOf(it.code))?.name : '') || it.category || 'Otros servicios';
  const groups = [...new Set(items.map(groupName))];
  const row = (it) => {
    const price = defenderBasePrice(it);
    return `<li class="${it.active ? '' : 'is-off'}"><span>${e(it.name)}${it.active ? '' : ' <small>Inactivo</small>'}${product === 'neoff' && it.costEstimateClp != null ? ' <small>Costo interno: ' + e(fmtCurrency(it.costEstimateClp,'CLP')) + '</small>' : ''}</span>
      ${editing ? `<span class="qz-price-edit"><input inputmode="decimal" data-price-item="${e(it.id)}" data-price-was="${price}" aria-label="Precio de ${e(it.name)}" value="${e(String(price).replace('.', ','))}">
          ${btn('edit-price-item', 'Detalle', { id: it.id, cls: 'small-btn' })}</span>`
        : `<b>${e(product === 'neoff' && !price ? 'Por definir' : fmtCurrency(price, list.currency))} <small>${priceUnit(it)}</small></b>`}</li>`;
  };
  return `<div class="qz-prices">
    ${lists.length > 1 ? `<div class="qz-chips" role="group" aria-label="Lista de precios">${lists.map((l) => `<button type="button" data-action="view-price-list" data-id="${e(l.id)}" aria-pressed="${l.id === list.id}">${e(l.name)}${l.status === 'archivada' ? ' · archivada' : ''}</button>`).join('')}</div>` : ''}
    <div class="qz-prices-head"><div><h3>${e(list.name)}</h3>
        <p>${list.status === 'archivada' ? 'Archivada: no se usa en cotizaciones nuevas.' : list.isDefault || lists.length === 1 ? 'Se usa en las cotizaciones nuevas.' : 'Disponible para cotizar.'} Valores netos en ${e(list.currency)}. Cambiar un precio no altera las cotizaciones guardadas.</p></div>
      <div class="qz-actions">${editing ? btn('save-price-list', 'Guardar precios', { id: list.id, cls: 'primary-btn' }) + btn('cancel-price-list', 'Cancelar')
        : (admin ? btn('edit-price-list', 'Editar precios', { id: list.id }) : '') + menu('Más', [
          ['download-price-list-xlsx', 'Descargar en Excel'], ['download-price-list-csv', 'Descargar en CSV'],
          ...(admin ? [['new-price-item', 'Agregar un servicio'], ['edit-price-brand', 'Datos de la empresa emisora'],
            ...(list.isDefault || list.status !== 'vigente' ? [] : [['set-default-price-list', 'Usar por defecto', 'En cotizaciones nuevas de este producto']]),
            ['import-price-list', 'Importar otra lista'], ['toggle-price-list', list.status === 'vigente' ? 'Archivar esta lista' : 'Reactivar esta lista'],
            ['delete-price-list', 'Eliminar esta lista', '', 'is-danger']] : [])], list.id)}</div></div>
    ${items.length ? groups.map((g) => `<h4>${e(g)}</h4><ul class="qz-price-list">${items.filter((it) => groupName(it) === g).map(row).join('')}</ul>`).join('')
      : '<p class="qz-none">Esta lista no tiene servicios.</p>'}</div>`;
}

const menu = (title, options, id, kind = '') => `<details class="qz-menu${kind ? ' qz-menu-' + e(kind) : ''}"${kind ? ' name="quote-view-actions"' : ''}><summary class="ghost-btn">${e(title)}</summary><div class="qz-menu-list">${options.map(([action, text, hint = '', cls = '']) =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${e(id)}">${e(text)}${hint ? `<small>${e(hint)}</small>` : ''}</button>`).join('')}</div></details>`;

/* ---------- Cotización abierta ---------- */

const ACCEPTANCE = { email: 'Correo electrónico', whatsapp: 'WhatsApp', verbal: 'Confirmación verbal', oc: 'Orden de compra del cliente', signed: 'Cotización firmada' };

export function quoteViewHtml(q, documentHtml) {
  const versions = versionsOf(q.rootId);
  const current = versions.find((v) => v.isCurrent) || q;
  const product = productOfQuote(q);
  const m = amountOf(q);
  const mine = canManageQuote(q);
  const last = Math.max(...versions.map((v) => v.version));
  const others = quoteGroupsOf().find((g) => g.key === quoteFamilyKey(q))?.options.filter((x) => x.rootId !== q.rootId) || [];
  const defender = product === 'defender';
  const pending = product === 'neoff' && (neoffPricePending(q) || neoffTermsPending(q));
  const more = [
    ...(mine && q.isCurrent ? [
      ['quote-new-version', `Crear versión ${last + 1}`, `Reemplaza a la versión ${q.version}`],
      ['new-quote-alternative', 'Crear alternativa', 'Otra opción para el cliente. Ambas siguen vigentes'],
      ...(q.status === 'enviada' ? [['quote-reject', 'Marcar como rechazada']] : []),
      ...(['enviada', 'rechazada'].includes(q.status) ? [['quote-back-draft', 'Volver a borrador']] : [])] : []),
    ['quote-price-list', 'Descargar la lista de precios'],
    ...(mine && versions.length > 1 ? [['delete-quote', 'Eliminar esta versión', '', 'is-danger']] : []),
    ...(mine ? [['delete-quote-all', versions.length > 1 ? `Eliminar la cotización y sus ${versions.length} versiones` : 'Eliminar cotización', '', 'is-danger']] : [])
  ];
  const next = !mine || !q.isCurrent || pending ? '' : q.status === 'borrador' ? btn('quote-mark-sent', 'Marcar como enviada', { id: q.id })
    : q.status !== 'aceptada' || !q.acceptedDate ? btn('accept-quote', 'Registrar aceptación', { id: q.id }) : '';
  const months = Number(q.contractMonths) || 0;
  const pesos = defender && q.ufValue && q.currency === 'CLP' ? `Con la UF del ${fmtDate(q.ufDate)}` : defender && q.ufValue ? `${fmtCurrency(Math.round(Number(q.totals?.monthly?.net || q.subtotalNeto) * q.ufValue), 'CLP')}${Number(q.totals?.monthly?.net) ? ' al mes' : ''}, con la UF del ${fmtDate(q.ufDate)}` : '';
  const data = [
    ['Vigencia', validity(q)],
    ['Contacto', e(q.client?.contact || '') || '<span class="qz-malo">Falta agregarlo</span>'],
    ['Vendedor', e(q.sellerName || q.owner || '')],
    ...(defender && q.productConfig?.payment === 'hide' ? [['Forma de pago', 'No se incluye en el documento']]
      : [['Forma de pago', e(label(PAYMENT_METHODS, q.paymentMethod))], ['Condición', e(label(PAYMENT_TERMS, q.paymentTerms))]]),
    ...(hasListNotice(q) ? [['Aviso en el documento', 'Precios de lista, sin descuentos']] : []),
    ...(defender ? [['Plazo de entrega', e(q.productConfig?.delivery || '') || (q.productConfig?.billing ? '<span class="qz-malo">Falta definirlo</span>' : '')]] : []),
    ...(q.status === 'aceptada' ? [['Medio de aceptación', e(ACCEPTANCE[q.acceptanceMethod] || '')], ['Nota de aceptación', e(q.acceptanceNotes || '')]] : []),
    ['Actualizada', e(fmtDateTime(q.updatedAt))]
  ].filter((x) => x[1]);
  return `<div class="qz-actions qz-view-actions">
      ${q.isCurrent ? `${mine ? btn('edit-quote', 'Editar', { id: q.id, cls: 'primary-btn' }) : ''}${isReadOnly() || pending ? '' : btn('send-quote', 'Preparar correo', { id: q.id })}`
        : btn('view-quote', 'Ver la versión vigente', { id: current.id, cls: 'primary-btn' })}
      ${menu('Descargar', [['quote-pdf', 'PDF'], ['quote-word', 'Word'], ...(defender ? [['quote-excel', 'Excel', 'Con sus parámetros y fórmulas']] : [])], q.id, 'download')}
      ${menu('Más', more, q.id, 'more')}</div>
    ${pending ? '<p class="qz-note">Propuesta preliminar. Completa la valorización y el plazo aplicable antes de marcarla como enviada.</p>' : ''}
    ${q.isCurrent ? '' : `<p class="qz-note">Estás viendo la versión ${q.version}. Es historial y no se edita. La vigente es la ${current.version}.</p>`}
    <div class="qz-two"><aside class="qz-side">
        <div class="qz-amount"><b>${e(m.main)}</b><span>${e(m.unit)}</span><span>${e(m.contract)}</span>${m.extra ? `<span>${e(m.extra)}</span>` : ''}${pesos ? `<span>${e(pesos)}</span>` : ''}</div>${next}
        <dl>${data.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
        <h4>Versiones</h4><ul class="qz-versions">${versions.map((v) => `<li><button type="button" data-action="view-quote" data-id="${e(v.id)}" aria-current="${v.id === q.id}">
          <b>Versión ${v.version}${v.isCurrent ? ' · vigente' : ''}</b><small>${e(fmtDate(v.quoteDate))} · ${e(amountOf(v).main)}</small></button></li>`).join('')}</ul>
        ${others.length ? `<h4>Alternativas para este cliente</h4><ul class="qz-versions">${others.map((v) => `<li><button type="button" data-action="view-quote" data-id="${e(v.id)}">
          <b>${e(v.number)}</b><small>${e(amountOf(v).main)} · ${e(QUOTE_STATUS_LABEL[v.status] || v.status)}</small></button></li>`).join('')}</ul>` : ''}</aside>
      <div class="qz-paper" aria-label="Documento de la cotización">${documentHtml}</div></div>`;
}
export const quoteViewSubtitle = (q) => `${e(q.number || 'Sin número')} · versión ${q.version} ${statusChip(q.status)} <span class="qz-tag">${e(PRODUCTS[productOfQuote(q)].name)}</span>`;

/* ---------- Editor ---------- */

/** Línea del borrador por código de servicio. */
export const lineByCode = (b, code) => b.items.find((it) => quoteState.priceListItems.find((x) => x.id === it.priceListItemId)?.code === code);
const listItem = (it) => quoteState.priceListItems.find((x) => x.id === it.priceListItemId);

/** Paso 2 de OTS y Neoff: qué necesita el cliente, en palabras del cliente. */
export function neoffScopeHtml(b) {
  const type = neoffType(b);
  const cfg = b.productConfig.neoff || {};
  const catalog = itemsOfPriceList(b.priceListId).filter((x) => x.active || lineByCode(b, x.code));
  const visible = catalog.filter((x) => type === 'servicio' || !/^NEOFF_SW_|^NEOFF_SETUP_/.test(x.code) || lineByCode(b, x.code));
  const groups = [...new Set(visible.map(neoffGroup))];
  const cur = getPriceList(b.priceListId)?.currency || 'CLP';
  const qty = (x) => Number(lineByCode(b, x.code)?.quantity || 0);
  const price = (x) => Number(x.price) > 0 ? fmtCurrency(x.price, cur) + (x.periodicity === 'mensual' ? ' / mes' : '') : 'Precio por definir';
  const costs = visible.filter(x=>qty(x)>0 && x.costEstimateClp != null);
  const knownCost = costs.reduce((n,x)=>n+x.costEstimateClp*qty(x),0);
  return `<h3><i>2</i>Tipo de cotización y alcance</h3>
    ${segment('neoffType', 'Tipo', type, [['levantamiento','Levantamiento / demo'],['servicio','Servicio']])}
    <label>Alcance de la propuesta<textarea id="quoteNeoffScope" rows="3" placeholder="Qué se necesita evaluar o monitorear">${e(cfg.scopeText || '')}</textarea></label>
    <p class="qz-hint">${type === 'levantamiento' ? 'Documento breve con los ítems, cantidades y valores cotizados, sin especificaciones definitivas. Selecciona el levantamiento y, si corresponde, equipos de referencia. Usa el medidor completo o su desglose de componentes, no ambos.' : 'Selecciona productos, cantidades, implementación y licencia según el alcance confirmado. Usa el medidor completo o sus componentes por separado para evitar duplicarlos.'}</p>
    ${type === 'servicio' ? segment('neoffBilling','Modalidad de la licencia', cfg.billing || 'mensual', [['mensual','Mensual'],['unico','Pago único']]) : ''}
    ${groups.map(g => `<h4>${e(g)}</h4>${visible.filter(x=>neoffGroup(x)===g && (type !== 'servicio' || !/^NEOFF_SW_TANK_(MONTHLY|PREPAID)$/.test(x.code) || (cfg.billing === 'unico' ? x.periodicity === 'unico' : x.periodicity === 'mensual') || qty(x)>0)).map(x=>`<div class="qz-need"><span><b>${e(x.name)}</b><small>${e(price(x))}${x.costEstimateClp != null ? ' · Costo interno: '+e(fmtCurrency(x.costEstimateClp,'CLP')) : ''}</small></span>${stepper('service',x.code,x.name,qty(x))}</div>`).join('')}`).join('')}
    ${costs.length ? '<p class="qz-note">Costo interno referencial de los productos seleccionados: <b>'+e(fmtCurrency(knownCost,'CLP'))+'</b>. No se muestra al cliente.</p>' : ''}
    ${keptNote(b)}`;
}

export function quoteNeedsHtml(b) {
  const list = getPriceList(b.priceListId);
  const cur = list?.currency || 'UF';
  const catalog = itemsOfPriceList(b.priceListId).filter((x) => x.active);
  const exists = (code) => catalog.some((x) => x.code === code) || Boolean(lineByCode(b, code));
  const qty = (code) => Number(lineByCode(b, code)?.quantity || 0);
  const guided = productOfList(list) === 'ots' ? OTS_GUIDED.filter(exists) : [];
  const step = (code, title, hint) => (guided.includes(code) ? `<div class="qz-need"><span><b>${e(title)}</b>${hint ? `<small>${e(hint)}</small>` : ''}</span>${stepper('service', code, title, qty(code))}</div>` : '');
  const plans = INVENTORY_PLANS.filter(([code]) => !code || guided.includes(code));
  const plan = plans.find(([code]) => code && qty(code) > 0)?.[0] || '';
  const hiddenBases = Object.entries(OTS_BASE_OF).filter(([user]) => qty(user) > 0).map(([, base]) => base);
  const others = b.items.filter((it) => {
    const code = listItem(it)?.code;
    return !guided.includes(code) || (Object.values(OTS_BASE_OF).includes(code) && !hiddenBases.includes(code)) || lineByCode(b, code) !== it;
  });
  const free = catalog.filter((x) => !guided.includes(x.code) && !lineByCode(b, x.code));
  const categories = [...new Set(free.map((x) => x.category || 'Otros servicios'))];
  const price = (x) => `${fmtCurrency(x.price, cur)} ${x.periodicity === 'unico' ? 'pago único' : 'al mes'}`;
  return `<h3><i>2</i>${guided.length ? 'Qué necesita' : 'Servicios'}</h3>
    ${step('GE_APP', 'Personas en terreno con la app', 'El plan base de Gestión Externa se agrega solo')}
    ${step('GI_WEB', 'Técnicos de taller o laboratorio en la web', 'El plan base de Gestión Interna se agrega solo')}
    ${plans.length > 1 ? `<fieldset class="qz-plans"><legend>Inventario</legend><div>${plans.map(([code, name, hint]) => `<button type="button" data-action="quote-plan" data-id="${code}" aria-pressed="${plan === code}">
      <b>${e(name)}</b><small>${e(hint)}</small>${code ? `<span>${e(price(catalog.find((x) => x.code === code) || { price: 0 }))}</span>` : ''}</button>`).join('')}</div></fieldset>` : ''}
    ${plan || qty('INV_USER_ADD') ? step('INV_USER_ADD', 'Usuarios adicionales de inventario', '') : ''}
    ${step('SETUP', 'Horas de habilitación', 'Pago único')}
    ${others.map((it) => { const x = listItem(it); return x ? `<div class="qz-need"><span><b>${e(clientServiceName(x))}</b><small>${e(price(x))}</small></span>${stepper('line', it.ref, x.name, it.quantity)}</div>` : ''; }).join('')}
    ${free.length ? `<div class="qz-add"><label for="quoteAddService">Agregar ${guided.length ? 'otro' : 'un'} servicio de la lista</label><div class="qz-join"><select id="quoteAddService"><option value="">Elegir servicio</option>
      ${categories.map((c) => `<optgroup label="${e(c)}">${free.filter((x) => (x.category || 'Otros servicios') === c).map((x) => `<option value="${e(x.id)}">${e(x.name)} · ${e(price(x))}</option>`).join('')}</optgroup>`).join('')}</select>
      ${btn('add-quote-line', 'Agregar')}</div><p id="quoteServiceInfo" class="qz-hint" aria-live="polite"></p></div>` : ''}
    ${keptNote(b)}`;
}

/** Qué incluye el servicio elegido, antes de agregarlo. */
export function quoteCatalogServiceInfoHtml(itemId) {
  const item = quoteState.priceListItems.find((x) => x.id === itemId);
  return item ? e(clientServiceScope(item).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).join(' · ')) : '';
}

const keptNote = (b) => (b.hasOldPrices ? `<p class="qz-note">Esta cotización conserva los precios con que se guardó. ${btn('quote-current-prices', 'Usar los precios de la lista vigente', { cls: 'qz-link' })}</p>` : '');

export function quoteDiscountFieldsHtml(b) {
  const field = (scope, id, text) => `<label>${text}<input id="${id}" inputmode="decimal" autocomplete="off" value="${e(String(simpleDiscount(b.discounts, scope, b.contractMonths)).replace('.', ','))}"></label>`;
  return `<h3><i>3</i>Descuento</h3><div class="qz-grid">${field('monthly_total', 'quoteDiscMonthlyPct', 'Mensual, %')}${field('setup_total', 'quoteDiscSetupPct', 'Puesta en marcha, %')}</div>`;
}

/** Pasos 2 y 3 de Defender: alcance y detalle, con las mismas columnas de la planilla. */
export function defenderScopeHtml(b) {
  const c = b.def;
  return `<h3><i>2</i>Alcance y cobro</h3>
    <div class="qz-need"><span><b>Usuarios activos</b><small>Define el tramo del software y sugiere las etiquetas</small></span>${stepper('size', 'users', 'Usuarios activos', c.users)}</div>
    <div class="qz-need"><span><b>Locales</b><small>Sugiere el hardware de cada instalación</small></span>${stepper('size', 'sites', 'Locales', c.sites)}</div>
    <div class="qz-grid">${segment('billing', 'Cobro', c.billing, [['mensual', 'Cuota mensual'], ['unico', 'Pago único']])}
      ${segment('currency', 'Moneda', b.currency, [['UF', 'UF'], ['CLP', 'Pesos']])}
      ${segment('payment', 'Forma de pago en el documento', c.payment, [['show', 'Incluir'], ['hide', 'No incluir']])}
      ${segment('deployment', 'Modalidad', c.deployment, [['saas', 'SaaS'], ['onprem', 'On-premise']])}
      ${segment('install', 'Instalación y etiquetado', c.install ? '1' : '0', [['1', 'Incluir'], ['0', 'No incluir']])}</div>`;
}

export function defenderDetailHtml(b) {
  const c = b.def;
  const single = c.billing === 'unico';
  const pesos = b.currency === 'CLP';
  const items = itemsOfPriceList(b.priceListId).filter((x) => isDefenderCode(x.code) && (x.active || defenderQuantity(c, x.code)));
  const cell = (key) => `<b data-def="${key}"></b>`;
  const quantity = (x) => (/^DEF_(HW|TAG)_/.test(x.code) ? stepper('qty', x.code, x.name, Number(c.qty[x.code] || 0))
    : x.code === 'DEF_SETUP_ONPREM' && c.deployment === 'onprem' ? stepper('size', 'hours', x.name, c.hours) : cell(`n:${x.code}`));
  const table = (g, i) => {
    const rows = items.filter((x) => defenderGroupOf(x.code) === g.key);
    if (!rows.length) return '';
    const sw = g.key === 'SW';
    const h = [sw ? 'Usuarios' : 'Cantidad', sw ? `${pesos ? 'Pesos' : 'UF'} por usuario` : 'Valor unit.', sw && !single ? 'Total contrato' : 'Total', sw ? 'Total mensual' : 'Cuota mensual'];
    return `<table class="${single ? 'is-single' : ''}"><thead><tr><th scope="col">${'ABCD'[i]} · ${e(g.name)}</th>${h.slice(0, single ? 3 : 4).map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((x) => `<tr><th scope="row">${e(x.name)}</th><td data-l="${h[0]}">${quantity(x)}</td><td data-l="${h[1]}">${cell(`u:${x.code}`)}</td><td data-l="${h[2]}">${cell(`t:${x.code}`)}</td>${single ? '' : `<td data-l="${h[3]}">${cell(`m:${x.code}`)}</td>`}</tr>`).join('')}
      <tr class="is-sub"><th scope="row" colspan="3">${e(g.subtotal)}</th><td data-l="${h[2]}">${cell(`T:${g.key}`)}</td>${single ? '' : `<td data-l="${h[3]}">${cell(`M:${g.key}`)}</td>`}</tr></tbody></table>`;
  };
  return `<h3><i>3</i>Detalle</h3><p class="qz-hint">Valores netos en ${pesos ? 'pesos' : 'UF'}. ${single ? 'Pago único por todo el contrato.' : `La cuota reparte el total en ${e(b.contractMonths)} meses.`}</p>
    ${DEFENDER_GROUPS.map(table).join('')}
    <table class="is-summary"><thead><tr><th scope="col">${single ? 'Resumen del contrato' : 'Resumen mensual'}, valores netos</th>${pesos ? '' : `<th scope="col">${single ? 'UF' : 'UF al mes'}</th>`}<th scope="col">${single ? 'CLP' : 'CLP al mes'}</th></tr></thead><tbody>
      ${DEFENDER_GROUPS.map((g, i) => `<tr><th scope="row">${'ABCD'[i]} · ${e(g.name)}</th><td data-l="${pesos ? 'CLP' : 'UF'}">${cell(`R:${g.key}`)}</td>${pesos ? '' : `<td data-l="CLP">${cell(`P:${g.key}`)}</td>`}</tr>`).join('')}
      <tr class="is-sub"><th scope="row">Total ${single ? '' : 'mensual '}TaskFlow Defender</th><td data-l="${pesos ? 'CLP' : 'UF'}">${cell('R:all')}</td>${pesos ? '' : `<td data-l="CLP">${cell('P:all')}</td>`}</tr>
      ${single ? '' : `<tr class="is-sub"><th scope="row">Total del contrato, ${e(b.contractMonths)} meses</th><td data-l="${pesos ? 'CLP' : 'UF'}">${cell('R:net')}</td>${pesos ? '' : `<td data-l="CLP">${cell('P:net')}</td>`}</tr>`}</tbody></table>
    ${keptNote(b)}`;
}

/** Valores de la tabla Defender; se escriben sobre las celdas sin volver a dibujar los campos. */
export function defenderCells(b, totals, bases) {
  const out = {};
  const single = b.def.billing === 'unico';
  const num = b.currency === 'CLP' ? (n) => fmtCurrency(n, 'CLP') : uf2;
  const pesos = (n) => (b.ufValue > 0 ? fmtCurrency(Math.round(n * b.ufValue), 'CLP') : '—');
  for (const x of totals.lines) {
    out[`n:${x.code}`] = fmtNumber(x.quantity);
    out[`t:${x.code}`] = num(x.total);
    out[`m:${x.code}`] = num(x.monthly);
  }
  for (const [code, base] of Object.entries(bases)) out[`u:${code}`] = num(base);
  for (const g of totals.groups) {
    const shown = single ? g.total : g.monthly;
    Object.assign(out, { [`T:${g.key}`]: num(g.total), [`M:${g.key}`]: num(g.monthly), [`R:${g.key}`]: num(shown), [`P:${g.key}`]: pesos(shown) });
  }
  const shown = single ? totals.net : totals.monthly;
  return Object.assign(out, { 'R:all': num(shown), 'P:all': pesos(shown), 'R:net': num(totals.net), 'P:net': pesos(totals.net) });
}

/** Resumen lateral con el cálculo del servidor. */
export function quoteSummaryHtml(b, product, defTotals = null) {
  if (product === 'neoff' && b.calc && neoffPricePending({items:b.calc.items,productConfig:b.productConfig})) return '<h3>Resumen</h3><p class="qz-note">Uno o más conceptos aún no tienen precio de venta.</p><div class="qz-amount"><b>Por definir</b><span>Borrador preliminar</span></div>';
  const calc = b.calc;
  if (!calc) return `<h3>Resumen</h3><p class="qz-none">${b.calcError ? '' : b.items.length ? 'Calculando…' : 'Aún no hay servicios.'}</p>`;
  const money = quoteMoney(b);
  const m = quoteAmount({ totals: calc, productConfig:b.productConfig, items:calc.items, contractMonths: b.contractMonths, total: calc.contract?.total, subtotalNeto: calc.contract?.net }, product, money);
  const single = b.def?.billing === 'unico';
  const rows = defTotals
    ? defTotals.groups.filter((g) => g.lines.length).map((g, i) => [`${'ABCD'[i]}. ${g.name}`, b.currency === 'CLP' ? fmtCurrency(single ? g.total : g.monthly, 'CLP') : uf2(single ? g.total : g.monthly)])
    : (calc.items || []).map((x) => [`${fmtNumber(x.quantity)} × ${x.name}`, fmtAmount(calc.lines.find((l) => l.ref === x.ref)?.subtotal, b.currency)]);
  const discount = Number(calc.monthly?.discount || 0) + Number(calc.setup?.discount || 0);
  const net = Number(single ? calc.contract?.net : calc.monthly?.net || 0);
  return `<h3>Resumen</h3><small>${defTotals && !single ? `Cuota mensual, valores netos en ${b.currency === 'CLP' ? 'pesos' : 'UF'}` : `Valores ${b.absorbIva ? 'con IVA incluido' : 'netos'} en ${e(b.currency)}`}</small>
    <ul>${rows.map(([k, v]) => `<li><span>${e(k)}</span><b>${e(v)}</b></li>`).join('')}</ul>
    ${discount > 0 ? `<p class="qz-sum"><span>Descuento</span><b>−${e(fmtAmount(discount, b.currency))}</b></p>` : ''}
    ${!defTotals && Number(calc.monthly?.total) > 0 && Number(calc.setup?.subtotal) > 0 ? `<p class="qz-sum"><span>Puesta en marcha, IVA incluido</span><b>${e(money(calc.setup.total))}</b></p>` : ''}
    ${defTotals && b.currency !== 'CLP' && b.ufValue > 0 ? `<p class="qz-sum"><span>En pesos, neto</span><b>${e(fmtCurrency(Math.round(net * b.ufValue), 'CLP'))}</b></p>` : ''}
    <div class="qz-amount"><b>${e(m.main)}</b><span>${e(m.unit)}</span><span>${e(m.contract)}</span>${m.extra ? `<span>${e(m.extra)}</span>` : ''}</div>`;
}

/** Descuentos que no son un porcentaje simple: por línea, temporales, montos y gratis. */
export function quoteOtherDiscountsHtml(b) {
  const target = (d) => (d.scope === 'monthly_total' ? 'Total mensual' : d.scope === 'setup_total' ? 'Puesta en marcha' : listItem(b.items.find((x) => x.ref === d.itemRef) || {})?.name || 'Servicio');
  const value = (d) => (d.kind === 'free' ? 'Gratis' : d.kind === 'percent' ? `${fmtNumber(d.value)}%` : `${label(DISCOUNT_KINDS, d.kind)}: ${fmtCurrency(d.value, b.currency)}`);
  const list = b.discounts.map((d, i) => ({ d, i })).filter(({ d }) => !isSimpleDiscount(d, 'monthly_total', b.contractMonths) && !isSimpleDiscount(d, 'setup_total', b.contractMonths));
  return `${list.length ? `<ul class="qz-other">${list.map(({ d, i }) => `<li><span><b>${e(target(d))}</b><small>${e(value(d))}${d.months ? `, primeros ${d.months} meses` : ''}</small></span>${btn('remove-quote-discount', 'Quitar', { id: i, cls: 'small-btn' })}</li>`).join('')}</ul>` : ''}
    <div class="qz-grid qz-grid-4"><label>Aplica a<select id="quoteDiscTarget"><option value="monthly_total">Total mensual</option><option value="setup_total">Puesta en marcha</option>
        ${b.items.map((it) => { const x = listItem(it); return x ? `<option value="line:${e(it.ref)}">${e(x.name)}</option>` : ''; }).join('')}</select></label>
      <label>Tipo<select id="quoteDiscKind">${DISCOUNT_KINDS.map((k) => `<option value="${k.id}">${e(k.label)}</option>`).join('')}</select></label>
      <label>Valor<input id="quoteDiscValue" type="number" min="0" step="any" inputmode="decimal"></label>
      <label>Meses<input id="quoteDiscMonths" type="number" min="1" step="1" placeholder="Todos"></label></div>
    ${btn('add-quote-discount', 'Agregar descuento')}`;
}

export function quoteOptionalsHtml(b, priced) {
  const catalog = itemsOfPriceList(b.priceListId).filter((x) => x.active && !b.optionalItems.some((o) => o.priceListItemId === x.id));
  return `${b.optionalItems.length ? `<ul class="qz-other">${b.optionalItems.map((it, i) => `<li><span><b>${e(it.name)}</b><small>${priced[i] ? `${e(fmtCurrency(priced[i].total, b.currency))}, IVA incluido` : 'Falta el tipo de cambio'}</small></span>
      <input type="number" min="1" step="1" data-quote-optional-qty="${i}" value="${e(it.quantity)}" aria-label="Cantidad de ${e(it.name)}">${btn('remove-quote-optional', 'Quitar', { id: i, cls: 'small-btn' })}</li>`).join('')}</ul>` : ''}
    <div class="qz-join"><select id="quoteOptionalService" aria-label="Complemento opcional"><option value="">Elegir complemento</option>${catalog.map((x) => `<option value="${e(x.id)}">${e(x.name)}</option>`).join('')}</select>
      ${btn('add-quote-optional', 'Agregar')}</div>`;
}

/* ---------- Diálogos ---------- */

const EDITOR = `<form id="quoteForm" class="modal-card wide" novalidate>
  <div class="modal-head"><div><h2 id="quoteDialogTitle">Nueva cotización</h2><p id="quoteDialogSubtitle"></p></div>
    <button type="button" class="icon-btn" data-action="quote-editor-close" aria-label="Cerrar">×</button></div>
  <div class="qz-body"><div class="qz-form">
    <section class="qz-card"><h3><i>1</i>Cliente</h3><div class="qz-grid">
      <label><span id="quoteLeadLabel">Empresa</span><select id="quoteLeadId"></select></label>
      <label id="quoteClientCompanyField">Nombre de la empresa<input id="quoteClientCompany" autocomplete="off" maxlength="200"></label>
      <label>Contacto<input id="quoteContactName" autocomplete="off"></label>
      <label>Correo del contacto<input id="quoteContactEmail" type="email" autocomplete="off"></label></div>
      <details class="qz-more"><summary>Cargo, teléfono y RUT</summary><div class="qz-grid qz-grid-3">
        <label>Cargo<input id="quoteContactRole"></label><label>Teléfono<input id="quoteContactPhone"></label><label>RUT de la empresa<input id="quoteClientRut"></label></div></details></section>
    <section class="qz-card" id="quoteNeedRoot"></section>
    <section class="qz-card" id="quoteDetailRoot"></section>
    <section class="qz-card"><details id="quoteConditions"><summary><h3><i>4</i>Condiciones</h3><span id="quoteConditionsSummary"></span></summary>
      <div class="qz-grid">
        <div id="quoteTermField"><label>Plazo del contrato, meses<input id="quoteContractMonths" type="number" min="1" max="120" step="1"></label>
          <div class="qz-quick">${[12, 24, 36].map((n) => `<button type="button" data-action="quote-months" data-id="${n}">${n} meses</button>`).join('')}</div></div>
        <label id="quotePriceListField">Lista de precios<select id="quotePriceList"></select></label>
        <label>Forma de pago<select id="quotePaymentMethod">${PAYMENT_METHODS.map((x) => `<option value="${x.id}">${e(x.label)}</option>`).join('')}</select></label>
        <label>Condición de pago<select id="quotePaymentTerms">${PAYMENT_TERMS.map((x) => `<option value="${x.id}">${e(x.label)}</option>`).join('')}</select></label>
        <label>Fecha de la cotización<input id="quoteDate" type="date"></label>
        <label>Vence el<input id="quoteValidUntil" type="date"></label>
        <label id="quoteDeliveryField">Plazo de entrega e instalación<input id="quoteDelivery" autocomplete="off" placeholder="Por ejemplo, 45 días"></label>
        <div id="quoteUfField"><label for="quoteUfValue">Valor UF en pesos <small id="quoteUfHint"></small></label><div class="qz-join"><input id="quoteUfValue" inputmode="decimal" autocomplete="off" placeholder="Ej. 41.258,26"><button type="button" class="ghost-btn" data-action="refresh-uf">Actualizar</button></div></div>
        <label>Vendedor<input id="quoteSellerName" list="quoteSellerOptions" autocomplete="off" maxlength="120"><datalist id="quoteSellerOptions"></datalist></label>
        <label>Correo del vendedor en el documento<input id="quoteSellerEmail" type="email" autocomplete="off" placeholder="Correo de trabajo"></label></div>
      <label class="qz-wide"><span id="quoteNotesLabel">Observaciones para el cliente</span><textarea id="quoteNotes" rows="3"></textarea></label></details></section>
    <section class="qz-card" id="quoteExtrasCard"><details id="quoteExtras"><summary><h3>Más opciones</h3><span>Moneda, otros descuentos, complementos y acceso anticipado</span></summary>
      <h4>Moneda</h4><div class="qz-grid">
        <label>Moneda<select id="quoteCurrency"><option value="UF">UF</option><option value="CLP">CLP</option><option value="USD">USD, dólares</option></select></label>
        <div id="quoteUsdField" hidden><label for="quoteUsdValue">Dólar observado en pesos <small id="quoteUsdHint"></small></label><div class="qz-join"><input id="quoteUsdValue" inputmode="decimal" autocomplete="off" placeholder="Ej. 992,66"><button type="button" class="ghost-btn" data-action="refresh-usd">Actualizar</button></div></div>
        <div id="quoteAbsorbIvaField" class="qz-check" hidden><label><input id="quoteAbsorbIva" type="checkbox"> Incluir el IVA dentro de los precios en dólares</label><small>El total final no cambia y el cliente no ve el IVA por separado.</small></div></div>
      <h4>Otros descuentos</h4><div id="quoteDiscountsRoot"></div>
      <h4>Complementos opcionales</h4><p class="qz-hint">Se muestran con su precio en el documento y no se suman al contrato.</p><div id="quoteOptionalLinesRoot"></div>
      <h4>Acceso anticipado</h4><label class="qz-check"><input id="quoteEarlyOn" type="checkbox"> Incluir un piloto antes de la contratación</label>
      <div id="quoteEarlyFields" class="qz-grid" hidden><label>Días del piloto<input id="quoteEarlyDays" type="number" min="0"></label><label>Precio del piloto<input id="quoteEarlyPilotPrice" type="number" min="0" step="any"></label>
        <label>Beneficio posterior<select id="quoteEarlyBenefit"><option value="40x6">40% por seis meses</option><option value="preferential12">Tarifa preferencial por doce meses</option><option value="none">Sin descuento</option></select></label>
        <label>Alcance<textarea id="quoteEarlyScope" rows="2"></textarea></label><label>Condiciones<textarea id="quoteEarlyConditions" rows="2"></textarea></label></div></details></section>
  </div><aside class="qz-summary"><div id="quoteSummaryRoot"></div>
    <label class="qz-check qz-aviso"><input id="quoteListNotice" type="checkbox"><span>Avisar que son precios de lista, sin descuentos<small id="quoteListNoticeHint"></small></span></label><p id="quoteFormError" class="qz-malo" role="status"></p>
    <button type="submit" class="primary-btn" id="quoteSubmitBtn">Guardar</button>
    <button type="button" class="ghost-btn" data-action="quote-builder-preview">Vista previa</button>
    <button type="button" class="ghost-btn" data-action="quote-editor-close">Cancelar</button></aside></div></form>`;

const VIEW = `<div class="modal-card wide"><div class="modal-head"><div><h2 id="quoteViewTitle">Cotización</h2><p id="quoteViewSubtitle"></p></div>
  <button type="button" class="icon-btn" data-close-dialog="quoteViewDialog" aria-label="Cerrar">×</button></div><div id="quoteViewBody" class="qz-view"></div></div>`;

const PREVIEW = `<div class="modal-card wide"><div class="modal-head"><div><h2>Vista previa</h2><p>Así se verá el documento. Aún no se guarda.</p></div>
  <button type="button" class="icon-btn" data-close-dialog="quotePreviewDialog" aria-label="Cerrar">×</button></div><div class="qz-view"><div id="quoteBuilderPreviewBody" class="qz-paper"></div></div>
  <div class="modal-actions"><button type="button" class="primary-btn" data-close-dialog="quotePreviewDialog">Volver a editar</button></div></div>`;

/** Los formularios viven aquí junto a su lógica: index.html solo tiene los diálogos vacíos. */
export function mountQuoteDialogs(root = document) {
  for (const [id, html] of [['quoteDialog', EDITOR], ['quoteViewDialog', VIEW], ['quotePreviewDialog', PREVIEW]]) {
    const dialog = root.getElementById(id);
    dialog.className = 'modal qz-dialog';
    dialog.innerHTML = html;
  }
  // El editor no se cierra al tocar fuera: se perdería lo escrito.
  root.getElementById('quoteDialog').dataset.keepOpen = 'true';
  // Un solo menú abierto a la vez, y se cierra al elegir o tocar fuera.
  root.addEventListener('click', (ev) => {
    const inside = ev.target.closest?.('.qz-menu');
    const keep = inside && ev.target.closest('summary') ? inside : null;
    root.querySelectorAll('.qz-menu[open]').forEach((x) => { if (x !== keep) x.open = false; });
  });
  root.addEventListener('keydown', (ev) => {
    const open = ev.key === 'Escape' && root.querySelector('.qz-menu[open]');
    if (!open) return;
    ev.preventDefault();
    open.open = false;
    open.querySelector('summary').focus();
  }, true);
}

/** Pregunta con botones. Devuelve el valor elegido, o '' si se cierra. */
export function askQuote({ title, body, options }) {
  let dialog = document.getElementById('quoteAskDialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'quoteAskDialog';
    dialog.className = 'modal qz-ask';
    document.body.append(dialog);
  }
  dialog.innerHTML = `<form method="dialog" class="modal-card narrow"><h2>${e(title)}</h2>${body.map((x) => `<p>${e(x)}</p>`).join('')}
    <div class="qz-ask-options">${options.map(([value, text, cls = 'ghost-btn']) => `<button value="${e(value)}" class="${cls}">${e(text)}</button>`).join('')}</div></form>`;
  dialog.returnValue = '';
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue || ''), { once: true });
    dialog.showModal();
  });
}

/** Documento con datos que salen de otras partes del CRM: contacto del vendedor y tramos de software. */
const PUBLIC_MAIL = /@(gmail|hotmail|outlook|live|yahoo|icloud)\./i;
export function sellerContact(name, team = [], config = {}) {
  const member = team.find((x) => x.name === name);
  // Una cuenta personal del equipo no se imprime en un documento para clientes.
  const profileMail = member?.email && !PUBLIC_MAIL.test(member.email) ? member.email : '';
  const used = quoteState.quotes.find((q) => q.sellerName === name && q.productConfig?.sellerEmail)?.productConfig.sellerEmail;
  return { email: config.sellerEmail || used || profileMail || '', phone: member?.phone || '' };
}
/** Valor de la lista en la moneda de la cotización: en pesos se redondea por unidad, igual que el servidor. */
export const defenderInCurrency = (value, listId, currency, ufValue) =>
  (currency === 'CLP' && getPriceList(listId)?.currency !== 'CLP' ? Math.round(value * Number(ufValue || 0)) : value);
export const softwareTiers = (listId, currency = 'UF', ufValue = 0) => itemsOfPriceList(listId).filter((x) => isDefenderSoftware(x.code) && x.active).map((x) => ({ code: x.code, name: x.name, price: defenderInCurrency(x.price, listId, currency, ufValue) }));
