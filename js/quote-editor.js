/**
 * Editor de cotizaciones. Un solo formulario para crear, editar la misma
 * versión, crear una versión o una alternativa: cambia `mode`, no la pantalla.
 * Los montos los calcula siempre el servidor (quote_preview_v2).
 */
import { canEditLeadLocally, getLead, state } from './store.js';
import { isAdmin, isReadOnly, session } from './auth.js';
import {
  buildQuoteOptionalItems, getPriceList, getPriceListItem, getQuote, itemsOfPriceList, previewQuote, productOfQuote, saveQuote,
  state as quoteState, versionsOf
} from './quotes.js';
import {
  DEFENDER_GROUPS, OTS_BASE_OF, INVENTORY_PLANS, PRODUCTS, PRODUCT_IDS, defenderBasePrice, defenderConfigOf, defenderLineBase,
  defenderQuantity, defenderTotals, isDefenderCode, newDefenderConfig, productOfList, resizeDefender, setSimpleDiscount, isSimpleDiscount, sortOtsCodes, neoffType, neoffTankConflict
} from './quote-products.js';
import {
  askQuote, defenderCells, defenderDetailHtml, defenderScopeHtml, lineByCode, quoteCatalogServiceInfoHtml,
  quoteDiscountFieldsHtml, quoteNeedsHtml, neoffScopeHtml, quoteOptionalsHtml, quoteOtherDiscountsHtml, quoteSummaryHtml, sellerContact, defenderInCurrency, softwareTiers
} from './quote-ui.js';
import { fitQuoteDoc, paginateQuoteDoc, quoteDocHtml, quoteNotes } from './quote-document.js';
import { writeOptionalQuoteData } from './quote-optionals.js';
import { fetchQuoteRate, formatQuoteRate, parseQuoteRate } from './quote-rates.js';
import { PAYMENT_METHODS, PAYMENT_TERMS } from './catalog.js';
import { addDaysISO, escapeHtml, fmtDate, toast, todayISO, uid } from './utils.js';

const $ = (id) => document.getElementById(id);
const newRef = () => uid().slice(0, 8);
const EXTERNAL = '__external__';
const decimal = (text) => {
  const s = String(text ?? '').trim();
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

let b = null; // cotización que se está editando
let savedCallback = () => {};
let timer = null;
let redrawTimer = null;
let sequence = 0;

const isDefender = () => b?.product === 'defender';
const listsOf = (product) => quoteState.priceLists.filter((l) => l.status === 'vigente' && productOfList(l) === product);
const listItem = (it) => getPriceListItem(it?.priceListItemId);

/* ---------- Abrir ---------- */

export async function openQuoteEditor({ mode = 'new', quoteId = '', leadId = '', product = '' } = {}) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const source = quoteId ? getQuote(quoteId) : null;
  if (mode !== 'new' && !source) return toast('La cotización ya no está disponible.', 'error');
  if (source) {
    if (!source.isCurrent) return toast('Las versiones anteriores son historial. Trabaja sobre la versión vigente.', 'error');
    if (!isAdmin() && source.ownerId !== session.user?.id) return toast('Solo quien creó esta cotización puede modificarla.', 'error');
    product = productOfQuote(source);
    leadId = source.leadId;
  }
  if (leadId && !canEditLeadLocally(leadId)) return toast('Solo puedes cotizar oportunidades asignadas a ti.', 'error');

  if (mode === 'edit' && source.status !== 'borrador') {
    const next = Math.max(...versionsOf(source.rootId).map((v) => v.version)) + 1;
    const accepted = source.status === 'aceptada';
    const choice = await askQuote(accepted ? {
      title: 'Esta cotización está aceptada',
      body: [`Lo que el cliente aceptó no se modifica. Para cambiar algo, crea la versión ${next} y pide una nueva aceptación.`],
      options: [['version', `Crear versión ${next}`, 'primary-btn'], ['', 'Cancelar']]
    } : {
      title: 'El cliente ya recibió esta cotización',
      body: [`Si cambian los valores, conviene crear la versión ${next}: así queda guardado lo que recibió el cliente.`, 'Corregir la misma versión sirve para un dato menor, como el contacto.'],
      options: [['version', `Crear versión ${next}`, 'primary-btn'], ['edit', `Corregir la versión ${source.version}`], ['', 'Cancelar']]
    });
    if (!choice) return;
    mode = choice;
  }
  if (!product) {
    const available = PRODUCT_IDS.filter((id) => listsOf(id).length);
    product = available.length < 2 ? available[0] || 'ots' : await askQuote({
      title: '¿Qué vas a cotizar?', body: [], options: [...available.map((id) => [id, PRODUCTS[id].name, 'primary-btn']), ['', 'Cancelar']]
    });
    if (!product) return;
  }
  const lists = listsOf(product);
  if (!lists.length) return toast(isAdmin() ? `Primero carga una lista de precios ${PRODUCTS[product].name}.` : `No hay una lista de precios ${PRODUCTS[product].name} vigente. Pide a un administrador que la cargue.`, 'error');

  b = draftFrom({ mode, source, leadId, product, lists });
  fillEditor(source, lists);
  if (!$('quoteDialog').open) $('quoteDialog').showModal();
  document.querySelector('#quoteDialog .qz-body').scrollTop = 0;
  loadRates();
}

function draftFrom({ mode, source, leadId, product, lists }) {
  const editing = mode === 'edit';
  const today = todayISO();
  const meta = quoteNotes(source?.notes);
  const refs = new Map();
  const items = (source?.items || []).map((it) => {
    const ref = newRef();
    refs.set(it.id, ref);
    return { ref, priceListItemId: it.priceListItemId, quantity: it.quantity, keepItemId: it.id };
  });
  const list = lists.find((l) => l.id === source?.priceListId) || lists.find((l) => l.isDefault) || lists[0];
  const defender = product === 'defender';
  const draft = {
    mode, product, sourceId: source?.id || '', source,
    expectedUpdatedAt: source?.updatedAt || '',
    number: mode === 'edit' || mode === 'version' ? source.number : '',
    version: mode === 'version' ? Math.max(...versionsOf(source.rootId).map((v) => v.version)) + 1 : editing ? source.version : 1,
    leadId: getLead(leadId)?.id || '',
    client: { ...(source?.client || {}) },
    sellerName: source?.sellerName || source?.owner || session.profile?.name || '',
    priceListId: list.id,
    currency: source?.currency || (defender ? 'UF' : list.currency || 'UF'),
    absorbIva: source?.absorbIva === true,
    ufValue: editing ? source.ufValue : null, ufDate: editing ? source.ufDate : '',
    usdValue: editing ? source.usdValue : null, usdDate: editing ? source.usdDate : '',
    quoteDate: editing ? source.quoteDate || today : today,
    validUntil: editing ? source.validUntil || '' : addDaysISO(today, PRODUCTS[product].validity),
    contractMonths: source?.contractMonths || 12,
    paymentMethod: source?.paymentMethod || PAYMENT_METHODS[0].id,
    paymentTerms: source?.paymentTerms || (defender ? '30_dias' : PAYMENT_TERMS[0].id),
    notes: meta.notes, early: meta.early,
    productConfig: { ...(source?.productConfig || {}) },
    items: items.filter((it) => getPriceListItem(it.priceListItemId)),
    optionalItems: (source?.optionalItems || []).map((it) => ({ ...it })),
    discounts: (source?.discounts || []).filter((d) => d.scope !== 'line' || refs.has(d.quoteItemId))
      .map((d) => ({ scope: d.scope, itemRef: d.scope === 'line' ? refs.get(d.quoteItemId) : '', kind: d.kind, value: d.value, months: d.months })),
    dropKept: false, calc: null, calcError: '', touched: false
  };
  if (product === 'neoff') draft.productConfig.neoff = { type: source ? 'servicio' : 'levantamiento', billing: 'mensual', contractTermPending: !source, scopeText: '', ...(draft.productConfig.neoff || {}) };
  if (defender) draft.def = source ? defenderConfigOf(source) : newDefenderConfig();
  // Precios guardados por línea, para mostrarlos y volver a ellos al ajustar cantidades.
  draft.kept = new Map((source?.items || []).map((it) => [it.priceListItemId, {
    itemId: it.id, price: isDefenderCode(it.code) ? defenderLineBase(it, source.contractMonths) : it.unitPrice
  }]));
  const converted = (getPriceList(source?.priceListId)?.currency || draft.currency) !== draft.currency;
  // En otra moneda los precios dependen del valor del día: una versión nueva se recalcula.
  if (source && (source.priceListId !== list.id || source.absorbIva || (converted && !editing))) draft.dropKept = true;
  return draft;
}

function fillEditor(source, lists) {
  const lead = getLead(b.leadId);
  const defender = isDefender();
  const name = PRODUCTS[b.product].name;
  const last = source?.version;
  $('quoteDialogTitle').textContent = { new: `Nueva cotización ${name}`, edit: `Editar ${b.number || 'cotización'}`,
    version: `Versión ${b.version} de ${b.number}`, alternative: `Alternativa de ${source?.number}` }[b.mode];
  $('quoteDialogSubtitle').textContent = { new: 'Se guarda como borrador.', edit: `Los cambios quedan en la misma versión ${b.version}.`,
    version: `Al guardar se crea la versión ${b.version}. La versión ${last} queda en el historial.`,
    alternative: `Al guardar se crea otra cotización para el mismo cliente. ${source?.number} no cambia.` }[b.mode];
  $('quoteSubmitBtn').textContent = { new: 'Crear cotización', edit: 'Guardar cambios', version: `Guardar como versión ${b.version}`, alternative: 'Crear alternativa' }[b.mode];

  $('quoteLeadLabel').textContent = defender ? 'Institución' : 'Empresa';
  $('quoteLeadId').innerHTML = `<option value="${EXTERNAL}">Empresa que no está en el CRM</option>` + [...state.leads]
    .sort((x, y) => String(x.company).localeCompare(String(y.company), 'es')).map((l) => `<option value="${l.id}">${escapeHtml(l.company)}</option>`).join('');
  $('quoteLeadId').value = b.leadId || EXTERNAL;
  $('quoteLeadId').disabled = Boolean(source || lead);
  fillClient(lead, source ? b.client : null);
  $('quoteClientCompany').readOnly = b.mode === 'alternative';

  $('quotePriceList').innerHTML = lists.map((l) => `<option value="${l.id}">${escapeHtml(l.name)}</option>`).join('');
  $('quotePriceList').value = b.priceListId;
  $('quotePriceListField').hidden = lists.length < 2;
  $('quoteContractMonths').value = b.contractMonths;
  $('quotePaymentMethod').value = b.paymentMethod;
  $('quotePaymentTerms').value = b.paymentTerms;
  $('quoteDate').value = b.quoteDate;
  $('quoteValidUntil').value = b.validUntil;
  $('quoteDeliveryField').hidden = !defender;
  $('quoteDelivery').value = b.def?.delivery || '';
  $('quoteSellerOptions').innerHTML = [...new Set(state.team.filter((x) => x.active && x.name?.trim()).map((x) => x.name.trim()))]
    .sort((x, y) => x.localeCompare(y, 'es')).map((x) => `<option value="${escapeHtml(x)}"></option>`).join('');
  $('quoteSellerName').value = b.sellerName;
  $('quoteSellerEmail').value = sellerContact(b.sellerName, state.team, b.productConfig).email;
  $('quoteNotesLabel').textContent = defender && b.def.conditions === 'notes' ? 'Condiciones comerciales, tal como salen en el documento' : 'Observaciones para el cliente';
  $('quoteNotes').value = b.notes;
  $('quoteConditions').open = false;

  $('quoteCurrency').value = b.currency;
  $('quoteCurrency').disabled = defender;
  $('quoteAbsorbIva').checked = b.absorbIva;
  $('quoteListNotice').checked = b.productConfig.listNotice === true;
  $('quoteUfValue').value = b.ufValue ? formatQuoteRate(b.ufValue) : '';
  $('quoteUsdValue').value = b.usdValue ? formatQuoteRate(b.usdValue) : '';
  $('quoteUfHint').textContent = b.ufValue && b.ufDate ? `del ${fmtDate(b.ufDate)}` : '';
  $('quoteUsdHint').textContent = b.usdValue && b.usdDate ? `del ${fmtDate(b.usdDate)}` : '';
  $('quoteEarlyOn').checked = Boolean(b.early);
  $('quoteEarlyFields').hidden = !b.early;
  $('quoteEarlyDays').value = b.early?.days ?? 60;
  $('quoteEarlyPilotPrice').value = b.early?.pilotPrice ?? 0;
  $('quoteEarlyBenefit').value = b.early?.benefit || '40x6';
  $('quoteEarlyScope').value = b.early?.scope || '';
  $('quoteEarlyConditions').value = b.early?.conditions || '';
  const extra = b.currency !== 'UF' || b.optionalItems.length > 0 || Boolean(b.early) || hasOtherDiscounts();
  $('quoteExtrasCard').hidden = defender && !b.optionalItems.length && !b.discounts.length && !b.early;
  $('quoteExtras').open = extra;

  // La lista original pudo archivarse: cada servicio se busca por código en la vigente.
  if (source && source.priceListId !== b.priceListId) {
    const lost = remapItems(b.priceListId, source.priceListId);
    toast(`La lista de precios original ya no está vigente; se usó "${getPriceList(b.priceListId).name}".${lost ? ` ${lost} servicio(s) no existen en ella y se quitaron.` : ''}`, lost ? 'error' : 'info');
  }
  const gone = (source?.items.length || 0) - b.items.length;
  if (gone > 0 && source.priceListId === b.priceListId) toast(`${gone} servicio(s) ya no existen en la lista de precios y se quitaron.`, 'error');
  if (defender) syncDefender();
  drawProduct();
  showConditions();
}

function fillClient(lead, saved) {
  $('quoteClientCompanyField').hidden = Boolean(lead);
  $('quoteClientCompany').value = lead?.company || saved?.company || '';
  $('quoteClientRut').value = lead?.rut || saved?.rut || '';
  $('quoteClientRut').readOnly = Boolean(lead?.rut);
  const from = saved || lead || {};
  $('quoteContactName').value = from.contact || '';
  $('quoteContactRole').value = from.role || '';
  $('quoteContactPhone').value = from.phone || '';
  $('quoteContactEmail').value = from.email || '';
}

/* ---------- Dibujar ---------- */

const hasOtherDiscounts = () => b.discounts.some((d) => !isSimpleDiscount(d, 'monthly_total', b.contractMonths) && !isSimpleDiscount(d, 'setup_total', b.contractMonths));

/** Precio de lista de un servicio, comparable con el que se guardó en la cotización. */
function pricesChanged() {
  if (b.dropKept || !b.source || (getPriceList(b.priceListId)?.currency || 'UF') !== b.currency) return false;
  return b.items.some((it) => {
    const kept = b.kept.get(it.priceListItemId);
    const item = listItem(it);
    return kept && item && Math.abs(kept.price - defenderBasePrice(item)) > 0.00001;
  });
}

/** Al escribir una cantidad se espera antes de dibujar: rehacer el botón que se está tocando perdería el clic. */
function drawLater() {
  const draft = b;
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => { if (b === draft && b) drawProduct(); }, 450);
}
function drawProduct() {
  clearTimeout(redrawTimer);
  b.hasOldPrices = pricesChanged();
  const focused = document.activeElement;
  const back = focused?.closest?.('#quoteNeedRoot, #quoteDetailRoot') && focused.matches('[data-action="quote-step"],[data-action="quote-plan"],[data-action="quote-config"],[data-step-kind]')
    ? focused.dataset.stepKind ? `[data-step-kind="${focused.dataset.stepKind}"][data-code="${focused.dataset.code}"]` : `[data-action="${focused.dataset.action}"][data-id="${focused.dataset.id}"]${focused.dataset.step ? `[data-step="${focused.dataset.step}"]` : ''}${focused.dataset.value ? `[data-value="${focused.dataset.value}"]` : ''}` : '';
  $('quoteNeedRoot').innerHTML = isDefender() ? defenderScopeHtml(b) : b.product === 'neoff' ? neoffScopeHtml(b) : quoteNeedsHtml(b);
  $('quoteDetailRoot').innerHTML = isDefender() ? defenderDetailHtml(b) : quoteDiscountFieldsHtml(b);
  $('quoteDetailRoot').classList.toggle('qz-detail', isDefender());
  drawExtras();
  drawNumbers();
  if (back) {
    const again = document.querySelector(`#quoteNeedRoot ${back}, #quoteDetailRoot ${back}`);
    (again?.disabled ? again.parentElement.querySelector('input') : again)?.focus({ preventScroll: true });
  }
}
function drawExtras() {
  $('quoteDiscountsRoot').innerHTML = quoteOtherDiscountsHtml(b);
  $('quoteOptionalLinesRoot').innerHTML = quoteOptionalsHtml(b, b.optionalItems.map((it) => buildQuoteOptionalItems({ ...b, optionalItems: [it] })[0]));
  syncDiscountInputs();
}

const defenderBase = (item) => (!b.dropKept && b.kept.get(item.id)?.price) || defenderInCurrency(defenderBasePrice(item), b.priceListId, b.currency, b.ufValue);
function defenderNumbers() {
  const bases = {};
  const rows = itemsOfPriceList(b.priceListId).filter((x) => isDefenderCode(x.code)).map((x) => {
    bases[x.code] = defenderBase(x);
    return { code: x.code, name: x.name, quantity: defenderQuantity(b.def, x.code), base: bases[x.code] };
  });
  return { bases, totals: defenderTotals(rows, b.contractMonths) };
}
/** Montos y resumen, sin volver a dibujar los campos que se están escribiendo. */
function drawNumbers() {
  let totals = null;
  if (isDefender()) {
    const n = defenderNumbers();
    totals = n.totals;
    const cells = defenderCells(b, totals, n.bases);
    document.querySelectorAll('#quoteDetailRoot [data-def]').forEach((x) => { x.textContent = cells[x.dataset.def] ?? ''; });
  }
  document.querySelectorAll('#quoteDialog [data-step-kind]').forEach((x) => {
    const value = currentQuantity(x.dataset.stepKind, x.dataset.code);
    if (x !== document.activeElement) x.value = value;
    x.previousElementSibling.disabled = value <= (x.dataset.stepKind === 'size' ? 1 : 0);
  });
  $('quoteSummaryRoot').innerHTML = quoteSummaryHtml(b, b.product, totals);
  $('quoteListNotice').disabled = b.discounts.length > 0;
  $('quoteListNoticeHint').textContent = b.discounts.length ? 'No se muestra, porque hay un descuento.' : 'Sale sobre los precios del documento.';
  showError();
}
function missing() {
  if (!b.leadId && !$('quoteClientCompany').value.trim()) return isDefender() ? 'Escribe el nombre de la institución.' : 'Escribe el nombre de la empresa.';
  if (!b.items.length) return 'Agrega al menos un servicio.';
  if (b.product === 'neoff' && neoffTankConflict(b.items.map(it=>listItem(it)?.code))) return 'El medidor completo ya contiene sus componentes. Cotiza el kit o el desglose, no ambos.';
  if (needs().uf && !(b.ufValue >= 1000)) return 'Falta el valor de la UF en pesos, en Condiciones.';
  if (needs().usd && !(b.usdValue > 0)) return 'Falta el dólar observado, en Más opciones.';
  return '';
}
function showError() {
  const text = missing() || b.calcError || '';
  $('quoteFormError').textContent = text;
  $('quoteSubmitBtn').disabled = Boolean(text);
}
function showConditions() {
  const text = (list, id) => list.find((x) => x.id === id)?.label || '';
  const demo = b.product === 'neoff' && neoffType(b) === 'levantamiento';
  $('quoteTermField').hidden = demo;
  const hidden = demo || b.def?.payment === 'hide';
  for (const id of ['quotePaymentMethod', 'quotePaymentTerms']) $(id).closest('label').hidden = hidden;
  $('quoteConditionsSummary').textContent = [`${demo || (b.product === 'neoff' && b.productConfig.neoff?.contractTermPending) ? 'Plazo por definir' : b.contractMonths + ' meses'}`, ...(hidden ? ['sin forma de pago'] : [text(PAYMENT_METHODS, b.paymentMethod), text(PAYMENT_TERMS, b.paymentTerms)]),
    b.validUntil && `vence el ${fmtDate(b.validUntil)}`, needs().uf && b.ufValue && `UF $${formatQuoteRate(b.ufValue)}`].filter(Boolean).join(' · ');
  document.querySelectorAll('[data-action="quote-months"]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.id) === Number(b.contractMonths))));
}

/* ---------- Cambios ---------- */

function changed({ redraw = false } = {}) {
  b.touched = true;
  if (isDefender()) syncDefender();
  if (redraw) drawProduct(); else drawNumbers();
  schedulePreview();
}

/** Traduce el alcance Defender a líneas de la cotización. */
function syncDefender() {
  const own = [];
  for (const item of itemsOfPriceList(b.priceListId)) {
    if (!isDefenderCode(item.code)) continue;
    const quantity = defenderQuantity(b.def, item.code);
    if (!quantity) continue;
    const before = b.items.find((it) => it.priceListItemId === item.id);
    own.push({ ref: before?.ref || newRef(), priceListItemId: item.id, quantity, keepItemId: b.kept.get(item.id)?.itemId || '' });
  }
  const order = (it) => DEFENDER_GROUPS.findIndex((g) => listItem(it).code.startsWith(`DEF_${g.key}_`));
  own.sort((x, y) => order(x) - order(y));
  b.items = [...own, ...b.items.filter((it) => !isDefenderCode(listItem(it)?.code))];
  dropOrphanDiscounts();
}
const dropOrphanDiscounts = () => { b.discounts = b.discounts.filter((d) => d.scope !== 'line' || b.items.some((it) => it.ref === d.itemRef)); };

function setLine(line, quantity) {
  if (quantity > 0) line.quantity = quantity;
  else { b.items = b.items.filter((x) => x !== line); dropOrphanDiscounts(); }
}
function setService(code, quantity) {
  const line = lineByCode(b, code);
  if (line) return setLine(line, quantity);
  if (!quantity) return;
  if (b.product === 'neoff' && neoffTankConflict([...b.items.map(it=>listItem(it)?.code),code])) return toast('El medidor completo ya incluye sus componentes. Elige el kit o el desglose.', 'error');
  const item = itemsOfPriceList(b.priceListId).find((x) => x.code === code && x.active);
  if (!item) return toast('Ese servicio no está activo en la lista de precios.', 'error');
  b.items.push({ ref: newRef(), priceListItemId: item.id, quantity, keepItemId: b.kept.get(item.id)?.itemId || '' });
  b.items.sort((x, y) => sortOtsCodes(listItem(x)?.code, listItem(y)?.code));
}

/** Cambia una cantidad desde + / − o escribiendo. */
function setQuantity(kind, code, value) {
  const n = Math.min(100000, Math.max(0, Math.round(Number(value) || 0)));
  if (kind === 'service') {
    const before = Number(lineByCode(b, code)?.quantity || 0);
    setService(code, n);
    const base = OTS_BASE_OF[code];
    // El plan base entra y sale con sus usuarios; con usuarios ya cotizados no se toca.
    if (base && !before !== !n) setService(base, n ? 1 : 0);
    return !before !== !n;
  }
  if (kind === 'line') {
    const line = b.items.find((x) => x.ref === code);
    if (line) setLine(line, n);
    return !n;
  }
  if (kind === 'qty') b.def.qty[code] = n;
  else if (code === 'hours') b.def.hours = Math.max(1, n);
  else resizeDefender(b.def, code, n);
  return false;
}
function currentQuantity(kind, code) {
  if (kind === 'service') return Number(lineByCode(b, code)?.quantity || 0);
  if (kind === 'line') return Number(b.items.find((x) => x.ref === code)?.quantity || 0);
  return Number(kind === 'qty' ? b.def.qty[code] || 0 : b.def[code]);
}

function addService() {
  const item = getPriceListItem($('quoteAddService')?.value);
  if (!item) return toast('Elige un servicio de la lista.', 'error');
  if (b.product === 'neoff' && neoffTankConflict([...b.items.map(it=>listItem(it)?.code),item.code])) return toast('El medidor completo ya incluye sus componentes. Elige el kit o el desglose.', 'error');
  b.items.push({ ref: newRef(), priceListItemId: item.id, quantity: 1, keepItemId: b.kept.get(item.id)?.itemId || '' });
  changed({ redraw: true });
}
function addOptional() {
  const item = getPriceListItem($('quoteOptionalService')?.value);
  if (!item) return toast('Elige un complemento de la lista.', 'error');
  b.optionalItems.push({ priceListItemId: item.id, code: item.code, name: item.name, periodicity: item.periodicity, quantity: 1 });
  drawExtras();
}
function syncDiscountInputs() {
  const target = $('quoteDiscTarget')?.value;
  if (!target) return;
  const line = target.startsWith('line:') && b.items.find((x) => x.ref === target.slice(5));
  const once = target === 'setup_total' || listItem(line)?.periodicity === 'unico';
  $('quoteDiscMonths').disabled = once;
  $('quoteDiscValue').disabled = $('quoteDiscKind').value === 'free';
}
function addDiscount() {
  const target = $('quoteDiscTarget').value;
  const kind = $('quoteDiscKind').value;
  const scope = target.startsWith('line:') ? 'line' : target;
  const months = $('quoteDiscMonths').disabled || !$('quoteDiscMonths').value ? null : Math.round(Number($('quoteDiscMonths').value));
  const value = kind === 'free' ? 0 : Number($('quoteDiscValue').value);
  if (kind !== 'free' && !(value > 0)) return toast('Ingresa un valor mayor que cero.', 'error');
  if (kind === 'percent' && value > 100) return toast('Un porcentaje no puede superar 100.', 'error');
  if (months != null && (months < 1 || months > b.contractMonths)) return toast(`Los meses deben estar entre 1 y ${b.contractMonths}.`, 'error');
  b.discounts.push({ scope, itemRef: scope === 'line' ? target.slice(5) : '', kind, value, months });
  changed({ redraw: true });
}

/** Al cambiar de lista, cada servicio se busca por código en la nueva. */
function remapItems(listId) {
  const target = itemsOfPriceList(listId).filter((x) => x.active);
  const find = (it) => target.find((x) => x.code === (listItem(it)?.code || it.code));
  const total = b.items.length + b.optionalItems.length;
  const swap = (it) => { const x = find(it); if (x) it.priceListItemId = x.id; return Boolean(x); };
  b.items = b.items.filter(swap);
  b.optionalItems = b.optionalItems.filter(swap);
  dropOrphanDiscounts();
  return total - b.items.length - b.optionalItems.length;
}

export const quoteEditorActions = {
  'quote-step': (code, btn) => changed({ redraw: setQuantity(btn.dataset.kind, code, currentQuantity(btn.dataset.kind, code) + Number(btn.dataset.step)) || !isDefender() }),
  'quote-plan': (code) => {
    const extra = lineByCode(b, 'INV_USER_ADD');
    for (const [other] of INVENTORY_PLANS) if (other && other !== code) setService(other, 0);
    if (code && !lineByCode(b, code)) setService(code, 1);
    if (!code && extra) setLine(extra, 0);
    changed({ redraw: true });
  },
  'quote-config': (field, btn) => {
    if (field === 'currency') { $('quoteCurrency').value = btn.dataset.value; return void setCurrency(btn.dataset.value); }
    if (b.product === 'neoff' && (field === 'neoffType' || field === 'neoffBilling')) {
      const n = b.productConfig.neoff;
      if (field === 'neoffType') {
        n.type = btn.dataset.value;
        if (n.type === 'levantamiento') {
          b.items = b.items.filter(it => !/^NEOFF_SW_|^NEOFF_SETUP_/.test(listItem(it)?.code || ''));
          n.contractTermPending = true;
        }
      } else {
        n.billing = btn.dataset.value;
        b.items = b.items.filter(it => !/^NEOFF_SW_TANK_(MONTHLY|PREPAID)$/.test(listItem(it)?.code || '') ||
          listItem(it)?.periodicity === (n.billing === 'unico' ? 'unico' : 'mensual'));
      }
      dropOrphanDiscounts(); showConditions(); return changed({redraw:true});
    }
    b.def[field] = field === 'install' ? btn.dataset.value === '1' : btn.dataset.value; showConditions(); changed({ redraw: true });
  },
  'quote-months': (n) => { $('quoteContractMonths').value = n; setMonths(Number(n)); },
  'quote-current-prices': () => { b.dropKept = true; changed({ redraw: true }); },
  'add-quote-line': addService,
  'add-quote-optional': addOptional,
  'add-quote-discount': addDiscount,
  'remove-quote-optional': (i) => { b.optionalItems.splice(Number(i), 1); drawExtras(); },
  'remove-quote-discount': (i) => { b.discounts.splice(Number(i), 1); changed({ redraw: true }); },
  'refresh-uf': () => loadRate('uf', { force: true }),
  'refresh-usd': () => loadRate('usd', { force: true }),
  'quote-builder-preview': showPreview,
  'quote-editor-close': closeEditor
};

function setCurrency(currency) {
  if (currency === b.currency) return;
  b.currency = currency;
  b.dropKept = true;
  if (b.currency !== 'USD') { b.absorbIva = false; $('quoteAbsorbIva').checked = false; }
  changed({ redraw: true });
  loadRates();
}
function setMonths(n) {
  const months = Math.min(120, Math.max(1, Math.round(n) || 1));
  // Un descuento que duraba todo el contrato sigue durando todo el contrato.
  b.discounts.forEach((d) => { if (d.scope === 'monthly_total' && d.kind === 'percent' && d.months >= b.contractMonths) d.months = null; });
  b.discounts.forEach((d) => { if (d.months > months) d.months = months; });
  b.contractMonths = months;
  if (b.product === 'neoff') b.productConfig.neoff.contractTermPending = false;
  showConditions();
  changed({ redraw: isDefender() });
}

export function handleQuoteInput(ev) {
  const el = ev.target;
  if (!b || !el) return;
  const commit = ev.type === 'change';
  b.touched = true;
  if (el.dataset.stepKind) {
    if (!commit && el.value.trim() === '') return;
    const redraw = setQuantity(el.dataset.stepKind, el.dataset.code, el.value);
    if (commit) el.value = currentQuantity(el.dataset.stepKind, el.dataset.code);
    if (redraw || (commit && !isDefender())) drawLater();
    return changed();
  }
  if (el.dataset.quoteOptionalQty !== undefined) {
    if (!commit) return;
    b.optionalItems[Number(el.dataset.quoteOptionalQty)].quantity = Math.max(1, Math.round(Number(el.value)) || 1);
    return drawExtras();
  }
  switch (el.id) {
    case 'quoteLeadId':
      if (!commit) return;
      b.leadId = el.value === EXTERNAL ? '' : el.value;
      fillClient(getLead(b.leadId), null);
      return showError();
    case 'quoteClientCompany': return showError();
    case 'quoteAddService': $('quoteServiceInfo').innerHTML = quoteCatalogServiceInfoHtml(el.value); return;
    case 'quoteDiscMonthlyPct':
    case 'quoteDiscSetupPct':
      setSimpleDiscount(b.discounts, el.id === 'quoteDiscMonthlyPct' ? 'monthly_total' : 'setup_total', b.contractMonths, decimal(el.value));
      return changed();
    case 'quoteDiscTarget':
    case 'quoteDiscKind': return syncDiscountInputs();
    case 'quoteContractMonths':
      if (commit) { el.value = Math.min(120, Math.max(1, Math.round(Number(el.value)) || 12)); setMonths(Number(el.value)); }
      return;
    case 'quotePaymentMethod': b.paymentMethod = el.value; return showConditions();
    case 'quotePaymentTerms': b.paymentTerms = el.value; return showConditions();
    case 'quoteValidUntil': b.validUntil = el.value; return showConditions();
    case 'quoteDate':
      if (!commit || !el.value || el.value === b.quoteDate) return;
      if (b.validUntil) {
        const days = Math.round((Date.parse(b.validUntil) - Date.parse(b.quoteDate)) / 864e5);
        b.validUntil = addDaysISO(el.value, Math.max(0, days));
        $('quoteValidUntil').value = b.validUntil;
      }
      b.quoteDate = el.value;
      showConditions();
      return loadRates({ force: true });
    case 'quoteDelivery': b.def.delivery = el.value.trim(); return;
    case 'quoteSellerName':
      b.sellerName = el.value.trim();
      if (commit) $('quoteSellerEmail').value = sellerContact(b.sellerName, state.team).email;
      return;
    case 'quoteNeoffScope': b.productConfig.neoff.scopeText = el.value; return;
    case 'quoteNotes': b.notes = el.value.trim(); return;
    case 'quoteUfValue':
    case 'quoteUsdValue': {
      const key = el.id === 'quoteUfValue' ? 'uf' : 'usd';
      const value = parseQuoteRate(el.value);
      b[`${key}Value`] = value;
      b[`${key}Date`] = b.quoteDate;
      b[`${key}Manual`] = true;
      $(key === 'uf' ? 'quoteUfHint' : 'quoteUsdHint').textContent = 'valor manual';
      if (commit && value) el.value = formatQuoteRate(value);
      if (converts()) b.dropKept = true;
      showConditions();
      if (commit) drawExtras();
      return changed();
    }
    case 'quotePriceList': {
      if (!commit) return;
      const lost = remapItems(el.value);
      b.priceListId = el.value;
      b.dropKept = true;
      if (lost) toast(`${lost} servicio(s) no existen en la lista nueva y se quitaron.`, 'error');
      changed({ redraw: true });
      return loadRates();
    }
    case 'quoteCurrency':
      if (!commit) return;
      return setCurrency(el.value);
    case 'quoteAbsorbIva': b.absorbIva = el.checked; b.dropKept = true; return changed({ redraw: true });
    case 'quoteListNotice': if (el.checked) b.productConfig.listNotice = true; else delete b.productConfig.listNotice; b.touched = true; return;
    case 'quoteEarlyOn': $('quoteEarlyFields').hidden = !el.checked; return;
    default:
  }
}

/* ---------- Valor de la UF y del dólar ---------- */

const converts = () => { const from = getPriceList(b.priceListId)?.currency; return Boolean(from && from !== b.currency); };
function needs() {
  const from = getPriceList(b.priceListId)?.currency;
  return { uf: isDefender() || (converts() && (from === 'UF' || b.currency === 'UF')), usd: converts() && (from === 'USD' || b.currency === 'USD') };
}
function loadRates({ force = false } = {}) {
  const need = needs();
  $('quoteUfField').hidden = !need.uf;
  $('quoteUsdField').hidden = !need.usd;
  $('quoteAbsorbIvaField').hidden = b.currency !== 'USD';
  if (need.uf && (force || !b.ufValue)) loadRate('uf', { force });
  if (need.usd && (force || !b.usdValue)) loadRate('usd', { force });
  schedulePreview();
}
async function loadRate(key, { force = false } = {}) {
  const draft = b;
  const input = $(key === 'uf' ? 'quoteUfValue' : 'quoteUsdValue');
  const hint = $(key === 'uf' ? 'quoteUfHint' : 'quoteUsdHint');
  if (!draft || (draft[`${key}Manual`] && !force)) return;
  const before = input.value;
  const date = draft.quoteDate || todayISO();
  hint.textContent = 'consultando…';
  const rate = await fetchQuoteRate(key === 'uf' ? 'uf' : 'dolar', date);
  // No pisar lo que la persona escribió mientras se consultaba.
  if (b !== draft || input.value !== before || draft.quoteDate !== date) return;
  if (rate) {
    if (converts() && draft[`${key}Value`] && draft[`${key}Value`] !== rate.value) draft.dropKept = true;
    Object.assign(draft, { [`${key}Value`]: rate.value, [`${key}Date`]: rate.date, [`${key}Manual`]: false });
    input.value = formatQuoteRate(rate.value);
    hint.textContent = `del ${fmtDate(rate.date)}`;
  } else hint.textContent = draft[`${key}Value`] ? 'sin respuesta, se mantiene el valor' : 'sin respuesta, escríbelo a mano';
  showConditions();
  drawExtras();
  drawNumbers();
  schedulePreview();
}

/* ---------- Cálculo ---------- */

function schedulePreview() {
  clearTimeout(timer);
  timer = setTimeout(runPreview, 250);
}
async function runPreview() {
  const draft = b;
  if (!draft || !$('quoteDialog').open) return false;
  const seq = ++sequence;
  if (!draft.items.length || (needs().uf && !(draft.ufValue >= 1000)) || (needs().usd && !(draft.usdValue > 0))) {
    Object.assign(draft, { calc: null, calcError: '' });
    drawNumbers();
    return false;
  }
  let result;
  try { result = { calc: await previewQuote(payload()), calcError: '' }; }
  catch (err) { result = { calc: null, calcError: err.message || 'No se pudo calcular la cotización.' }; }
  if (seq !== sequence || b !== draft) return false;
  Object.assign(draft, result);
  drawNumbers();
  return Boolean(draft.calc);
}

function payload() {
  const lead = getLead(b.leadId);
  const value = (id) => $(id).value.trim();
  const early = $('quoteEarlyOn').checked ? { days: Math.max(0, Number(value('quoteEarlyDays')) || 0), pilotPrice: Math.max(0, Number(value('quoteEarlyPilotPrice')) || 0),
    benefit: value('quoteEarlyBenefit'), scope: value('quoteEarlyScope'), conditions: value('quoteEarlyConditions') } : null;
  const priced = buildQuoteOptionalItems(b);
  const sellerEmail = value('quoteSellerEmail');
  const config = { ...b.productConfig };
  if (b.product === 'neoff') config.pricingPending = b.items.some(it => Number(!b.dropKept && b.kept.has(it.priceListItemId) ? b.kept.get(it.priceListItemId).price : listItem(it)?.price || 0) <= 0);
  if (sellerEmail) config.sellerEmail = sellerEmail; else delete config.sellerEmail;
  if (b.def) {
    const { users, sites, billing, payment, deployment, install, hours, delivery, conditions } = b.def;
    Object.assign(config, { users, sites, billing, payment, deployment, install, hours, delivery, conditions });
  }
  return { ...b, early, optionalPriced: priced, productConfig: config,
    notes: writeOptionalQuoteData(early ? `${b.notes}\n[[TF_EARLY:${encodeURIComponent(JSON.stringify(early))}]]` : b.notes, priced),
    client: { company: lead?.company || value('quoteClientCompany'), rut: value('quoteClientRut'), contact: value('quoteContactName'),
      role: value('quoteContactRole'), phone: value('quoteContactPhone'), email: value('quoteContactEmail') } };
}

/** El documento del borrador, con la misma forma que el de una cotización guardada. */
function draftDocument() {
  const p = payload();
  const list = getPriceList(p.priceListId);
  const sameList = p.source?.priceListId === p.priceListId;
  return {
    number: p.number, version: p.version, product: p.product, productConfig: p.productConfig, owner: p.sellerName,
    sellerContact: sellerContact(p.sellerName, state.team, p.productConfig), currency: p.currency, absorbIva: p.absorbIva,
    ufValue: p.ufValue, ufDate: p.ufDate, quoteDate: p.quoteDate, validUntil: p.validUntil, contractMonths: p.contractMonths,
    paymentMethod: p.paymentMethod, paymentTerms: p.paymentTerms, notes: p.notes, optionalItems: p.optionalPriced, client: p.client,
    issuer: (sameList && p.source.issuer?.rut && p.source.issuer) || list?.issuerProfile || {}, commercialInfo: (sameList && p.source.commercialInfo?.length && p.source.commercialInfo) || list?.commercialInfo || [],
    softwareTiers: softwareTiers(p.priceListId, p.currency, p.ufValue),
    lines: (p.calc.items || []).map((x) => {
      const line = p.calc.lines.find((l) => l.ref === x.ref) || {};
      return { code: x.code, name: x.name, description: x.description || getPriceListItem(x.price_list_item_id)?.description || '', category: getPriceListItem(x.price_list_item_id)?.category || '',
        periodicity: x.periodicity, quantity: Number(x.quantity), unitPrice: Number(x.unit_price), subtotal: line.subtotal, discount: line.discount, total: line.total };
    }),
    totals: p.calc
  };
}
async function showPreview() {
  clearTimeout(timer);
  if (!(await runPreview())) return toast(missing() || b?.calcError || 'Completa la cotización para ver el documento.', 'error');
  $('quoteBuilderPreviewBody').innerHTML = quoteDocHtml(draftDocument());
  $('quotePreviewDialog').showModal();
  await showQuotePages($('quoteBuilderPreviewBody').firstElementChild);
}
/** Pagina el documento cuando las fuentes ya están disponibles y lo ajusta al ancho. */
export async function showQuotePages(root) {
  try { await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 12px Poppins`))); } catch { /* sigue con la fuente de respaldo */ }
  if (!root?.isConnected) return;
  paginateQuoteDoc(root);
  fitQuoteDoc(root);
}

/* ---------- Guardar ---------- */

async function closeEditor() {
  if (b?.touched) {
    const choice = await askQuote({ title: '¿Salir sin guardar?', body: ['Se pierden los cambios que hiciste en esta cotización.'],
      options: [['stay', 'Seguir editando', 'primary-btn'], ['leave', 'Salir sin guardar']] });
    if (choice !== 'leave') return;
  }
  b = null;
  $('quoteDialog').close();
}

async function submit() {
  if (!b) return;
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  if (b.leadId && !canEditLeadLocally(b.leadId)) return toast('Solo puedes cotizar oportunidades asignadas a ti.', 'error');
  if (missing()) return showError();
  if (!b.sellerName) { $('quoteConditions').open = true; $('quoteSellerName').focus(); return toast('Escribe quién vende.', 'error'); }
  if (b.validUntil && b.validUntil < b.quoteDate) { $('quoteConditions').open = true; $('quoteValidUntil').focus(); return toast('El vencimiento no puede ser anterior a la fecha de la cotización.', 'error'); }
  const draft = payload();
  if (draft.optionalPriced.length !== b.optionalItems.length) return toast('Revisa la moneda y el tipo de cambio de los complementos opcionales.', 'error');
  clearTimeout(timer);
  const saved = await saveQuote(draft);
  if (!saved) return;
  const { mode, version } = b;
  b = null;
  $('quoteDialog').close();
  toast({ new: `${saved.number} creada como borrador.`, alternative: `Alternativa ${saved.number} creada. La original no cambió.`,
    edit: `Cambios guardados en la versión ${version}. No se creó otra cotización.`, version: `Versión ${saved.version} creada. La anterior quedó en el historial.` }[mode]);
  savedCallback(saved.id);
}

export function initQuoteEditor({ bindSubmit, onSaved }) {
  savedCallback = onSaved;
  bindSubmit('quoteForm', submit);
  const form = $('quoteForm');
  form.addEventListener('input', handleQuoteInput);
  form.addEventListener('change', handleQuoteInput);
  // Enter confirma el campo; guardar es solo con el botón.
  form.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || !ev.target.matches('input, select')) return;
    ev.preventDefault();
    ev.target.dispatchEvent(new Event('change', { bubbles: true }));
  });
  $('quoteDialog').addEventListener('cancel', (ev) => { ev.preventDefault(); closeEditor(); });
  window.addEventListener('resize', () => document.querySelectorAll('.quote-doc.d-paginado').forEach(fitQuoteDoc));
}
