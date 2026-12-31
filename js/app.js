import {
  ACTIVITY_TYPES,
  BUY_TRIGGERS,
  CURRENT_MANAGEMENT,
  DEFAULT_BOTTOM_NAV,
  DEFAULT_PROBABILITY,
  DEFAULT_TEMPLATES,
  INDUSTRIES,
  LOSS_REASONS,
  MODULES,
  REMARKETING_REASONS,
  SOURCES,
  STAGE_TEMPLATE,
  STAGES,
  TASK_TYPES,
  TEMPLATE_CHANNELS,
  TEMPLATE_PRESET_PACKS,
  USER_MODULES,
  USER_ROLES
} from './catalog.js';
import {
  addActivityConfirmed,
  addContact,
  addTemplate,
  clearLocal,
  canEditLeadLocally,
  canEditTemplate,
  contactsOf,
  deleteActivity,
  deleteAllVisibleLeads,
  deleteContact,
  updateContact,
  deleteLead,
  completeTask,
  completeTaskAtomic,
  deleteTemplate,
  findContact,
  taskOf,
  updateActivity,
  findDuplicate,
  getActivity,
  getDiscovery,
  getLead,
  hydrate,
  metrics,
  openTasks,
  onChange,
  ownerNames,
  replaceState,
  recordActivityWithFollowupAtomic,
  saveDiscovery,
  saveProfile,
  saveTemplate,
  setStage,
  startRealtime,
  state,
  stopRealtime,
  updateLead,
  updateUser,
  upsertLeadConfirmed
} from './store.js';
import {
  buildQuoteEmail,
  clearLocal as quotesClearLocal,
  deletePriceList,
  deletePriceListItem,
  deleteQuote,
  deleteQuoteAll,
  getPriceList,
  getPriceListItem,
  getQuote,
  hydrate as quotesHydrate,
  importPriceList,
  onChange as onQuotesChange,
  savePriceListItem,
  productOfQuote,
  registerQuoteAcceptance,
  setQuoteStatus,
  startRealtime as quotesStartRealtime,
  state as quoteState,
  stopRealtime as quotesStopRealtime,
  updatePriceList,
  updatePriceListPrices,
  uploadPriceListLogo,
  versionsOf
} from './quotes.js';
import { defenderBasePrice, defenderListPrice, isDefenderCode } from './quote-products.js';
import {
  askQuote, canManageQuote, mountQuoteDialogs, quoteCompany, quoteViewHtml, quoteViewSubtitle, renderQuotes, sellerContact, softwareTiers
} from './quote-ui.js';
import { quoteDocHtml } from './quote-document.js';
import { ensurePriceItemDescription } from './quote-form-compat.js';
import { initQuoteEditor, openQuoteEditor, quoteEditorActions, showQuotePages } from './quote-editor.js';
import { downloadQuotePdf } from './quote-pdf.js';
import { downloadQuoteWord } from './quote-word-export.js';
import { downloadDefenderXlsx } from './quote-defender-excel.js';
import { downloadPriceListCsv, downloadPriceListXlsx } from './price-list-export.js';
import { isAdmin, isReadOnly, isSuper, onAuthChange, resetPassword, session, signIn, signOut, signUp } from './auth.js';
import { canAccessView, firstAccessibleView } from './access.js';
import { supabase } from './supabase.js';
import { initSpanishDates } from './spanish-dates.js';
import {
  clearLocal as hyperFocusClearLocal,
  hydrate as hyperFocusHydrate,
  initUI as initHyperFocusUI,
  ensureXlsx,
  onChange as onHyperFocusChange,
  parseUploadedFile,
  renderHyperFocus,
  startRealtime as hyperFocusStartRealtime,
  stopRealtime as hyperFocusStopRealtime
} from './hyperfocus.js';
import {
  chilecompraState,
  clearChileCompra,
  hydrateChileCompra,
  restoreChileCompraLocation,
  mountChileCompraView,
  onChileCompraChange,
  renderChileCompra
} from './chilecompra.js';
import { lobbyState, hydrateLobby, clearLobby, renderLobby, mountLobbyView, onLobbyChange } from './lobby.js';
import {
  clearTutorials,
  hydrateTutorials,
  initTutorialRuntime,
  maybeOfferAssignedTutorial,
  onTutorialChange,
  renderHelp
} from './tutorials.js';
import {
  fillTemplate,
  filterPipeline,
  quoteDocFromSaved,
  renderDashboard,
  renderImplementation,
  renderLeadDetail,
  renderLeads,
  renderPipeline,
  renderProfile,
  renderRemarketing,
  renderSettings,
  renderTemplates,
  templatePreviewHtml
} from './views.js';
import {
  $,
  $$,
  addDaysISO,
  copyText,
  escapeHtml,
  fmtAmount,
  fmtCurrency,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  localDateTimeInput,
  nowISO,
  openExternal,
  todayISO,
  toast
} from './utils.js';
import { callSetup, clearCalls, createCallToken, disableCallToken, initCalls, refreshCallSetup, scheduleCallCheck, trackCall } from './calls.js';

const CFG = window.CRM_PERSONAL_CONFIG;

let deferredPwaInstallPrompt = null;
let pwaInstalled =
  window.matchMedia?.('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

function isAppleMobile() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}

async function installPwa() {
  if (pwaInstalled) {
    toast('CRM ya está abierto como aplicación.');
    return;
  }

  if (!deferredPwaInstallPrompt) {
    if (isAppleMobile()) {
      toast('En iPhone o iPad: Compartir → Añadir a pantalla de inicio.');
    } else {
      toast('La instalación aún no está disponible. Revisa el menú del navegador o vuelve a intentarlo en unos segundos.');
    }
    return;
  }

  const promptEvent = deferredPwaInstallPrompt;
  deferredPwaInstallPrompt = null;
  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;

  if (choice?.outcome === 'accepted') {
    toast('Instalando CRM…');
  }
}

function initPwa() {
  window.addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    deferredPwaInstallPrompt = ev;
    if (ui?.view === 'profile' || (ui?.view === 'settings' && ui?.settingsSection === 'account')) render();
  });

  window.addEventListener('appinstalled', () => {
    pwaInstalled = true;
    deferredPwaInstallPrompt = null;
    if (ui?.view === 'profile' || (ui?.view === 'settings' && ui?.settingsSection === 'account')) render();
    toast('CRM quedó instalado.');
  });

  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker
    .register('./service-worker.js', { scope: './', updateViaCache: 'none' })
    .then((registration) => {
      registration.update().catch(() => {});
    })
    .catch((err) => {
      console.error('No se pudo registrar la PWA', err);
    });
}

const ui = {
  view: 'dashboard',
  taskTab: 'overdue',
  chartA: 'stage',
  chartB: 'industry',
  leadFilters: { query: '', owner: '', sort: 'updated' },
  pipelineView: 'kanban',
  pipelineFilters: { query: '', stage: '', owner: '' },
  pipelineSort: { key: 'company', dir: 'asc' },
  templateLead: '',
  templateChannel: '',
  templateOpen: '',
  quoteProduct: 'ots',
  quotesView: 'list',
  quoteFilters: { status: '', query: '' },
  priceListId: '',
  priceEdit: '',
  auditFilters: { query: '', entity: '', action: '' },
  settingsSection: 'home'
};


/* ---------- Restaurar la ubicación tras recargar (por usuario y pestaña) ---------- */
const NAVIGATION_STORAGE_KEY = 'taskflow-crm-location-v1';
let navigationRestoreActive = false;
let pendingSavedNavigation = null;
let navigationInteractionVersion = 0;
let navigationSaveTimer = null;

function navigationSnapshot() {
  return {
    version: 1,
    userId: session.user?.id || '',
    savedAt: Date.now(),
    view: ui.view,
    scrollY: Math.max(0, window.scrollY || document.scrollingElement?.scrollTop || 0),
    viewScroll: Math.max(0, $('viewRoot')?.scrollTop || 0),
    mainScroll: Math.max(0, document.querySelector('.main')?.scrollTop || 0),
    ui: {
      taskTab: ui.taskTab, pipelineView: ui.pipelineView,
      pipelineSort: ui.pipelineSort, pipelineFilters: ui.pipelineFilters,
      leadFilters: ui.leadFilters, quotesView: ui.quotesView, quoteProduct: ui.quoteProduct,
      quoteFilters: ui.quoteFilters, settingsSection: ui.settingsSection,
      templateChannel: ui.templateChannel, templateOpen: ui.templateOpen,
      templateLead: ui.templateLead
    },
    chilecompra: ui.view === 'chilecompra' ? {
      tab: chilecompraState.tab,
      query: chilecompraState.query,
      sort: chilecompraState.sort,
      selectedCampaignId: chilecompraState.selectedCampaignId,
      selectedId: chilecompraState.selectedId,
      selectedCode: [...chilecompraState.results, ...chilecompraState.opportunities]
        .find(o => o.id === chilecompraState.selectedId)?.external_code || '',
      detailTab: chilecompraState.detailTab,
      cmSelectedCode: chilecompraState.cmSelectedCode,
      cmView: chilecompraState.cmView,
      cmDays: chilecompraState.cmDays,
      cmQuery: chilecompraState.cmQuery,
      cmCampaignId: chilecompraState.cmCampaignId,
      onuQuery: chilecompraState.onuQuery,
      onuSegment: chilecompraState.onuSegment,
      analyticsUniverse: chilecompraState.analyticsUniverse,
      analyticsMetric: chilecompraState.analyticsMetric,
      analyticsGroupBy: chilecompraState.analyticsGroupBy
    } : null,
    detailLeadId: $('detailDialog')?.open && detailLeadId ? detailLeadId : ''
  };
}

function saveNavigationLocation() {
  if (navigationRestoreActive || session.status !== 'signed-in' || !activeDataUserId || !session.user?.id) return;
  try { sessionStorage.setItem(NAVIGATION_STORAGE_KEY, JSON.stringify(navigationSnapshot())); }
  catch (err) { console.warn('No se pudo guardar la posición del CRM', err); }
}

function readNavigationLocation(userId) {
  if (!userId) return null;
  try {
    const saved = JSON.parse(sessionStorage.getItem(NAVIGATION_STORAGE_KEY) || 'null');
    if (!saved || saved.version !== 1 || saved.userId !== userId ||
        Date.now() - Number(saved.savedAt || 0) > 7 * 86400000 ||
        !Object.prototype.hasOwnProperty.call(VIEWS, saved.view)) return null;
    return saved;
  } catch { return null; }
}

function applySavedNavigation(saved) {
  if (!saved) return;
  if (canAccessView(saved.view)) ui.view = saved.view;
  const savedUi = saved.ui && typeof saved.ui === 'object' ? saved.ui : {};
  for (const key of ['taskTab','pipelineView','pipelineSort','pipelineFilters','leadFilters',
    'quotesView','quoteProduct','quoteFilters','settingsSection','templateChannel','templateOpen','templateLead']) {
    if (savedUi[key] !== undefined && savedUi[key] !== null &&
        typeof savedUi[key] === typeof ui[key]) ui[key] = savedUi[key];
  }
  document.querySelectorAll('.nav-item').forEach(button =>
    button.classList.toggle('active', button.dataset.view === ui.view));
}

// Se espera a que el módulo recupere su contenido, nunca se intenta
// desplazar la pantalla de inicio mientras los resultados todavía no existen.
async function restoreSavedLocation(saved, chilecompraLoad, generation, navigationVersion) {
  const stillCurrent = () => generation === authSyncGeneration &&
    navigationInteractionVersion === navigationVersion &&
    session.status === 'signed-in' && session.user?.id === saved.userId && ui.view === saved.view;
  try {
    if (saved.view === 'chilecompra') {
      try { await chilecompraLoad; }
      catch (err) { console.warn('ChileCompra no completó la carga antes de restaurar', err); }
      if (!stillCurrent()) return;
      await restoreChileCompraLocation(saved.chilecompra);
    }
    if (!stillCurrent()) return;
    if (saved.detailLeadId && getLead(saved.detailLeadId) && !$('detailDialog')?.open) {
      openDetail(saved.detailLeadId);
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (!stillCurrent()) return;
    const scrollY = Math.max(0, Math.min(Number(saved.scrollY) || 0, 1000000));
    const viewScroll = Math.max(0, Number(saved.viewScroll) || 0);
    const mainScroll = Math.max(0, Number(saved.mainScroll) || 0);
    // Algunos módulos se terminan de dibujar tras la primera hidratación.
    for (let attempt = 0; attempt < 20 && stillCurrent(); attempt++) {
      const root = $('viewRoot');
      const main = document.querySelector('.main');
      if (root && viewScroll) root.scrollTop = viewScroll;
      if (main && mainScroll) main.scrollTop = mainScroll;
      window.scrollTo(0, scrollY);
      const atPosition = Math.abs((window.scrollY || 0) - Math.min(scrollY,
        Math.max(0, document.documentElement.scrollHeight - window.innerHeight))) < 3;
      if (atPosition && attempt > 2) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  } catch (err) {
    console.warn('No se pudo restaurar toda la ubicación anterior', err);
  } finally {
    if (pendingSavedNavigation === saved) pendingSavedNavigation = null;
    navigationRestoreActive = false;
    saveNavigationLocation();
  }
}

function bindNavigationMemory() {
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; }
  catch { /* El navegador sigue con su comportamiento predeterminado. */ }
  window.addEventListener('pagehide', saveNavigationLocation);
  document.addEventListener('pointerdown', () => {
    if (!navigationRestoreActive) return;
    // La interacción del usuario siempre gana frente a una restauración tardía.
    navigationInteractionVersion++;
    navigationRestoreActive = false;
    pendingSavedNavigation = null;
  }, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNavigationLocation();
  });
  window.addEventListener('scroll', () => {
    if (navigationRestoreActive) return;
    if (navigationSaveTimer) return;
    navigationSaveTimer = window.setTimeout(() => {
      navigationSaveTimer = null;
      saveNavigationLocation();
    }, 160);
  }, { passive: true });
  document.addEventListener('click', () => {
    if (navigationRestoreActive) return;
    // Los manejadores de navegación internos ejecutan cambios sincrónicos.
    queueMicrotask(saveNavigationLocation);
  });
  document.addEventListener('change', () => {
    if (!navigationRestoreActive) queueMicrotask(saveNavigationLocation);
  });
}

const VIEWS = {
  dashboard: ['Resumen', 'Gestión comercial y seguimiento de oportunidades.', renderDashboard],
  leads: ['Leads', 'Empresas por calificar antes de sumarse al pipeline.', renderLeads],
  hyperfocus: ['Híper Foco', 'Gestiona bases grandes una empresa a la vez, sin llenar el CRM de registros fríos.', renderHyperFocus],
  pipeline: ['Embudo Comercial', 'Prospectos calificados, desde el primer contacto hasta el cierre.', renderPipeline],
  remarketing: ['Remarketing', 'Prospectos con un "no" temporal — retomar en el momento indicado.', renderRemarketing],
  chilecompra: ['ChileCompra', 'Busca y monitorea oportunidades de Mercado Público.', renderChileCompra],
  lobby: ['Ley de Lobby', 'Solicitudes municipales, reuniones, agenda y seguimientos.', renderLobby],
  implementation: ['Implementación', 'Oportunidades ganadas que pasan a puesta en marcha.', renderImplementation],
  templates: ['Plantillas', 'Mensajes comerciales con variables por empresa.', renderTemplates],
  quotes: ['Cotizaciones', 'Listas de precios y cotizaciones para tus clientes.', renderQuotes],
  audit: ['Auditoría', 'Trazabilidad de cambios, responsables y registros modificados.', renderAudit],
  help: ['Ayuda y tutoriales', 'Capacitaciones guiadas sobre la interfaz real del CRM.', renderHelp],
  profile: ['Mi cuenta', 'Tus datos personales, contraseña y preferencias.', renderProfile],
  settings: ['Configuración', 'Preferencias y administración.', renderSettings]
};


/* ---------- Historial de navegación (Atrás de Android / navegador) ---------- */
const CRM_HISTORY_KEY = 'taskflowNavigation';
let crmHistoryToken = '';
let crmHistoryUser = '';
let crmHistoryEntry = null;
let crmHistoryRestoring = false;
let crmHistoryGuard = false;

function crmHistorySnapshot() {
  const saved = navigationSnapshot();
  saved.detailLeadId = ''; // Los diálogos usan el cierre nativo.
  saved.ui.priceListId = ui.priceListId;
  saved.lobbyTab = ui.view === 'lobby' ? lobbyState.tab : '';
  return saved;
}

function crmHistoryRoute(saved) {
  const u = saved.ui;
  const cc = saved.chilecompra;
  return JSON.stringify([
    saved.view,
    saved.view === 'settings' ? u.settingsSection : '',
    saved.view === 'quotes' ? [u.quoteProduct, u.quotesView, u.quotesView === 'lists' ? u.priceListId : ''] : '',
    saved.view === 'dashboard' ? u.taskTab : '',
    saved.view === 'pipeline' ? u.pipelineView : '',
    saved.lobbyTab,
    cc ? [cc.tab, cc.selectedCampaignId, cc.selectedId, cc.selectedId ? cc.detailTab : ''] : ''
  ]);
}

function crmHistoryWrite(saved, { push = false, guard = false } = {}) {
  const entry = { token: crmHistoryToken, snapshot: saved, guard };
  try {
    const next = { ...(history.state || {}), [CRM_HISTORY_KEY]: entry };
    if (push) history.pushState(next, '');
    else history.replaceState(next, '');
    crmHistoryEntry = entry;
    return true;
  } catch (err) {
    console.warn('No se pudo actualizar el historial del CRM', err);
    return false;
  }
}

function crmHistoryReady() {
  if (session.status !== 'signed-in' || !session.user?.id ||
      $('appShell')?.dataset.ready !== 'true') return false;
  if (crmHistoryUser !== session.user.id || !crmHistoryEntry) {
    crmHistoryUser = session.user.id;
    crmHistoryToken = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    crmHistoryGuard = false;
    return crmHistoryWrite(crmHistorySnapshot());
  }
  return true;
}

function crmHistorySync(refresh = false) {
  if (crmHistoryRestoring || navigationRestoreActive || !crmHistoryReady()) return;
  const saved = crmHistorySnapshot();
  const changed = crmHistoryRoute(saved) !== crmHistoryRoute(crmHistoryEntry.snapshot);
  if (changed || refresh) crmHistoryWrite(saved, { push: changed });
}

function crmHistoryBeforeInteraction(ev) {
  if (!ev.isTrusted || crmHistoryRestoring || !crmHistoryReady()) return;
  if (!navigationRestoreActive) crmHistorySync(true);
  // En modo instalado, proteger la pantalla inicial. Crear el punto de retorno
  // durante una interacción real evita depender de entradas sin activación.
  if (pwaInstalled && !crmHistoryGuard) {
    const saved = crmHistorySnapshot();
    if (crmHistoryWrite(saved, { guard: true })) {
      crmHistoryGuard = crmHistoryWrite(saved, { push: true });
      if (!crmHistoryGuard) crmHistoryWrite(saved);
    }
  }
}

function crmHistoryApply(saved) {
  if (saved.userId !== session.user?.id || !canAccessView(saved.view)) {
    saved = crmHistorySnapshot();
    saved.view = firstAccessibleView();
    saved.ui.settingsSection = 'home';
  }
  navigationInteractionVersion++;
  navigationRestoreActive = false;
  pendingSavedNavigation = null;
  applySavedNavigation(saved);
  if (saved.ui.priceListId !== undefined) ui.priceListId = saved.ui.priceListId;
  if (saved.view === 'lobby' && saved.lobbyTab) lobbyState.tab = saved.lobbyTab;
  if (saved.view === 'chilecompra' && saved.chilecompra) {
    const cc = saved.chilecompra;
    // Restaurar la ruta con datos ya cargados, sin repetir búsquedas asíncronas.
    chilecompraState.tab = cc.tab;
    chilecompraState.selectedCampaignId = cc.selectedCampaignId || '';
    const row = [...chilecompraState.results, ...chilecompraState.opportunities]
      .find(o => o.id === cc.selectedId);
    chilecompraState.selectedId = row?.id || '';
    chilecompraState.detailTab = cc.detailTab || 'resumen';
    chilecompraState.detailLoading = false;
    chilecompraState.detailError = '';
  }
  ensureAccessibleView();
  render();
  if (ui.view === 'audit' && isAdmin()) hydrateAudit();
  const version = navigationInteractionVersion;
  requestAnimationFrame(() => {
    if (version !== navigationInteractionVersion) return;
    const root = $('viewRoot');
    const main = document.querySelector('.main');
    if (root) root.scrollTop = saved.viewScroll || 0;
    if (main) main.scrollTop = saved.mainScroll || 0;
    window.scrollTo(0, saved.scrollY || 0);
    saveNavigationLocation();
  });
}

function bindCrmHistory() {
  document.addEventListener('click', crmHistoryBeforeInteraction, { capture: true });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || ev.key === ' ') crmHistoryBeforeInteraction(ev);
  }, { capture: true });
  // ChileCompra y Lobby también cambian de sección sin llamar al render central.
  document.addEventListener('click', () => queueMicrotask(() => crmHistorySync()));
  document.addEventListener('change', () => queueMicrotask(() => crmHistorySync()));
  window.addEventListener('popstate', ev => {
    if (session.status !== 'signed-in' || !crmHistoryEntry) return;
    const target = ev.state?.[CRM_HISTORY_KEY];
    const current = crmHistoryEntry;
    crmHistoryRestoring = true;
    try {
      const dialogs = Array.from(document.querySelectorAll('dialog[open]'));
      const dialog = document.activeElement?.closest?.('dialog[open]') || dialogs.at(-1);
      if (dialog) {
        // Alternativa para navegadores que envían popstate antes del cierre nativo.
        if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
        crmHistoryWrite(current.snapshot, { push: true });
        return;
      }
      if (!target || target.token !== crmHistoryToken) {
        if (pwaInstalled) crmHistoryWrite(current.snapshot, { push: true });
        return;
      }
      crmHistoryEntry = target;
      crmHistoryApply(target.snapshot);
      if (target.guard && pwaInstalled) {
        crmHistoryWrite(target.snapshot, { push: true });
        toast('Ya estás en la primera pantalla del CRM.');
      }
    } finally {
      crmHistoryRestoring = false;
    }
  });
}

/* ---------- Render ---------- */

function render() {
  ensureAccessibleView();
  const [title, subtitle, view] = VIEWS[ui.view];
  $('viewTitle').textContent = title;
  $('viewSubtitle').textContent = subtitle;

  const active = document.activeElement;
  const activeId = active && active.closest?.('#viewRoot') ? active.id : null;
  const caret = activeId && 'selectionStart' in active ? active.selectionStart : null;

  $('viewRoot').innerHTML = view(ui);

  if (activeId) {
    const el = $(activeId);
    if (el) {
      el.focus();
      if (caret != null && 'setSelectionRange' in el) el.setSelectionRange(caret, caret);
    }
  }
  if (ui.view === 'pipeline') bindKanbanDrag();
  if (ui.view === 'templates') bindTemplateAccordion();
  if (ui.view === 'chilecompra') mountChileCompraView();
  if (ui.view === 'lobby') mountLobbyView();
  if (ui.view === 'profile' || (ui.view === 'settings' && ui.settingsSection === 'account')) {
    void refreshCallSetup().then((changed) => changed && render());
  }
  crmHistorySync();
}

// Evitar perder el borrador del resultado por sincronizaciones o actualizaciones de cotizaciones.
const fichaTaskSaving = new Set();
function refreshDetailIfOpen() {
  if (!$('detailDialog').open || !detailLeadId || fichaTaskSaving.has(detailLeadId)) return;
  const body = $('detailBody');
  const previous = body.querySelector('[data-task-flow="ficha"]');
  const draft = previous && $('fichaResult') ? {
    signature: previous.dataset.taskSignature,
    result: $('fichaResult').value,
    actualType: $('fichaActualType')?.value || '',
    nextAction: $('fichaNextAction')?.value || '',
    nextDate: $('fichaNextDate')?.value || '',
    nextType: taskTypeValue('ficha'),
    step: previous.querySelector('[data-flow-step="2"]')?.hidden === false ? 2 : 1,
    focus: document.activeElement?.id || '',
    selection: document.activeElement?.tagName === 'TEXTAREA' ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null
  } : null;
  body.innerHTML = renderLeadDetail(detailLeadId);
  buildTaskTypeGroups(body);
  const current = body.querySelector('[data-task-flow="ficha"]');
  if (draft && current?.dataset.taskSignature === draft.signature && $('fichaResult')) {
    $('fichaResult').value = draft.result;
    if ($('fichaActualType')) $('fichaActualType').value = draft.actualType;
    $('fichaNextAction').value = draft.nextAction;
    $('fichaNextDate').value = draft.nextDate;
    setTaskType('ficha', draft.nextType);
    setFichaTaskStep(draft.step);
    if (['fichaResult','fichaActualType','fichaNextAction','fichaNextDate'].includes(draft.focus)) {
      const field = $(draft.focus);
      field?.focus({ preventScroll: true });
      if (draft.selection && field?.tagName === 'TEXTAREA') field.setSelectionRange(...draft.selection);
    }
  }
}

/* ---------- Selects ---------- */

const options = (list, selected = '') =>
  list.map((v) => `<option ${v === selected ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('');

function fillStaticSelects() {
  $('industry').innerHTML = options(INDUSTRIES);
  $('source').innerHTML = options(SOURCES);
  $('stage').innerHTML = options(STAGES);
  $('lossReason').innerHTML = `<option value="">Sin especificar</option>${options(LOSS_REASONS)}`;
  $('stageLossReason').innerHTML = `<option value="">Sin especificar</option>${options(LOSS_REASONS)}`;
  $('stageRemarketingReason').innerHTML = `<option value="">Sin especificar</option>${options(REMARKETING_REASONS)}`;
  $('buyTrigger').innerHTML = options(BUY_TRIGGERS);
  $('currentManagement').innerHTML = options(CURRENT_MANAGEMENT);
  $('activityType').innerHTML = options(ACTIVITY_TYPES);
  $('manageType').innerHTML = options(ACTIVITY_TYPES);
  $('moduleChecks').innerHTML = MODULES.map(
    (v) => `<label><input type="checkbox" value="${escapeHtml(v)}"> ${escapeHtml(v)}</label>`
  ).join('');
}

function fillOwnerSelect(selectedName = '', selectedId = '') {
  const active = state.team.filter((u) => u.active && u.name);
  const duplicateNames = new Map();
  active.forEach((u) => duplicateNames.set(u.name, (duplicateNames.get(u.name) || 0) + 1));

  const options = active.map((u) => {
    const selected = selectedId ? u.id === selectedId : (!selectedId && u.name === selectedName);
    const label = duplicateNames.get(u.name) > 1 && u.email ? `${u.name} · ${u.email}` : u.name;
    return `<option value="${escapeHtml(u.name)}" data-owner-id="${u.id}" ${selected ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  });

  // Un responsable histórico inactivo sigue visible al editar su oportunidad,
  // pero no aparece como opción para nuevas asignaciones.
  if (selectedName && !active.some((u) => selectedId ? u.id === selectedId : u.name === selectedName)) {
    const historical = state.team.find((u) => selectedId ? u.id === selectedId : u.name === selectedName);
    options.push(`<option value="${escapeHtml(selectedName)}" data-owner-id="${historical?.id || selectedId || ''}" selected>${escapeHtml(selectedName)} · inactivo</option>`);
  }

  $('owner').innerHTML = `<option value="">Sin asignar</option>${options.join('')}`;
}

const leadOptions = (selected = '', placeholder = 'Selecciona una empresa') =>
  `<option value="">${placeholder}</option>` +
  state.leads
    .map((l) => `<option value="${l.id}" ${l.id === selected ? 'selected' : ''}>${escapeHtml(l.company)}</option>`)
    .join('');

/* ---------- Diálogo: lead ---------- */

const LEAD_FIELDS = [
  'company', 'rut', 'industry', 'source', 'contact', 'role', 'email', 'phone', 'stage', 'priority',
  'value', 'probability', 'expectedCloseDate', 'owner', 'nextType', 'nextAction', 'nextDate', 'lossReason', 'notes'
];

const OWNED_ELSEWHERE = ['stage', 'lossReason', 'nextAction', 'nextDate', 'nextType'];

function openLead(id) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const l = getLead(id) || {};
  if (id && !canEditLeadLocally(l)) return toast('Solo puedes editar oportunidades asignadas a ti.', 'error');
  const editing = Boolean(id);
  $('leadDialogTitle').textContent = editing ? 'Editar datos de la empresa' : 'Nuevo prospecto';
  $('leadId').value = l.id || '';
  fillOwnerSelect(l.owner || session.profile?.name || '', l.ownerId || (!l.id ? session.user?.id || '' : ''));
  LEAD_FIELDS.forEach((k) => {
    const el = $(k);
    if (!el) return;
    const fallback = k === 'stage' ? 'Lead' : k === 'priority' ? 'Media' : k === 'probability' ? DEFAULT_PROBABILITY.Lead : '';
    el.value = l[k] ?? fallback;
  });
  $('isPrivate').checked = Boolean(l.isPrivate);
  toggleLossField();
  setTaskType('lead', l.nextType || '');
  OWNED_ELSEWHERE.forEach((k) => {
    const field = $(k)?.closest('label');
    if (field) field.hidden = editing;
  });
  $('leadTaskTypeRow').hidden = editing;
  if (editing) $('lossReasonField').hidden = true;
  $('leadDialog').showModal();
  setTimeout(() => $('company').focus(), 50);
}

function toggleLossField() {
  $('lossReasonField').hidden = $('stage').value !== 'Perdido';
}

async function submitLead(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const company = $('company').value.trim();
  if (!company) return toast('La empresa es obligatoria.', 'error');

  const id = $('leadId').value;
  const dup = findDuplicate(company, id);
  if (dup && !confirm(`Ya existe "${dup.company}". ¿Guardar de todos modos?`)) return;

  const payload = { id: id || undefined };
  const fields = id ? LEAD_FIELDS.filter((k) => !OWNED_ELSEWHERE.includes(k)) : LEAD_FIELDS;
  fields.forEach((k) => (payload[k] = $(k).value.trim ? $(k).value.trim() : $(k).value));
  payload.isPrivate = $('isPrivate').checked;
  if (!id && !payload.owner) payload.owner = session.profile?.name || '';
  const ownerOption = $('owner').selectedOptions?.[0];
  payload.ownerId = ownerOption?.dataset.ownerId || (payload.owner === session.profile?.name ? session.user?.id || '' : '');
  try {
    const saved = await upsertLeadConfirmed(payload);
    if (!saved) return;
    $('leadDialog').close();
    toast(id ? 'Datos actualizados.' : 'Lead creado.');
  } catch {
    // upsertLeadConfirmed ya restaura el estado local e informa el error.
  }
}

/* ---------- Diálogo: levantamiento ---------- */

const DISCOVERY_FIELDS = ['pain', 'currentManagement', 'technicians', 'locations', 'buyTrigger', 'integrations', 'successCriteria', 'technicalNotes'];

function openDiscovery(id) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const lead = getLead(id);
  if (!lead) return;
  if (!canEditLeadLocally(lead)) return toast('Solo puedes gestionar oportunidades asignadas a ti.', 'error');
  const d = getDiscovery(id) || {};
  $('discoveryLeadId').value = id;
  $('discoverySubtitle').textContent = `${lead.company} · ${lead.stage}`;
  DISCOVERY_FIELDS.forEach((k) => ($(k).value = d[k] ?? ''));
  $$('#moduleChecks input').forEach((c) => (c.checked = (d.modules || []).includes(c.value)));
  $('discoveryDialog').showModal();
}

async function submitDiscovery(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const id = $('discoveryLeadId').value;
  if (!canEditLeadLocally(id)) return toast('Solo puedes gestionar oportunidades asignadas a ti.', 'error');
  const payload = Object.fromEntries(DISCOVERY_FIELDS.map((k) => [k, $(k).value.trim ? $(k).value.trim() : $(k).value]));
  payload.modules = $$('#moduleChecks input:checked').map((x) => x.value);
  if (!(await saveDiscovery(id, payload))) return;
  $('discoveryDialog').close();
  toast('Levantamiento guardado.');
}

/* ---------- Diálogo: actividad ---------- */

function markActivityDatePreset(value) {
  $$('[data-action="activity-date-preset"]').forEach((btn) => {
    btn.classList.toggle('active-view', btn.dataset.value === value);
  });
}

function setActivityDatePreset(value) {
  const input = $('activityDate');
  if (!input) return;

  if (value === 'now') {
    input.value = localDateTimeInput();
  } else if (value === 'yesterday') {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    input.value = localDateTimeInput(date);
  } else {
    markActivityDatePreset('custom');
    input.focus();
    if (typeof input.showPicker === 'function') {
      try { input.showPicker(); } catch {}
    }
    return;
  }

  markActivityDatePreset(value);
}

function syncActivityFollowupFields() {
  const mode = $('activityFollowupMode')?.value || 'preserve';
  const next = $('activityNextFields');
  if (next) next.hidden = mode !== 'replace';

  const lead = getLead($('activityLeadId')?.value);
  const task = taskOf(lead);
  const hint = $('activityFollowupHint');
  if (!hint) return;

  if (mode === 'resolve') {
    hint.textContent = task
      ? `Se cerrará la tarea pendiente: ${task.title}${task.date ? ` · ${fmtDate(task.date)}` : ''}.`
      : 'No hay una tarea pendiente que cerrar.';
  } else if (mode === 'replace') {
    hint.textContent = task
      ? `Esta actividad cerrará “${task.title}” y dejará el nuevo seguimiento indicado abajo.`
      : 'La actividad quedará registrada y se creará el próximo seguimiento.';
  } else {
    hint.textContent = task
      ? `La tarea pendiente se conservará sin cambios: ${task.title}${task.date ? ` · ${fmtDate(task.date)}` : ''}.`
      : 'La actividad se agregará al historial sin crear una tarea nueva.';
  }
}

function syncActivityFollowup(leadId, editing = false) {
  const controls = $('activityFollowupControls');
  if (!controls) return;
  controls.hidden = editing;
  if (editing) return;

  const task = taskOf(getLead(leadId));
  $('activityFollowupMode').innerHTML = [
    '<option value="preserve">Solo registrar la actividad</option>',
    task ? '<option value="resolve">Registrar y cerrar la tarea pendiente</option>' : '',
    '<option value="replace">Registrar y dejar una próxima tarea</option>'
  ].join('');
  $('activityFollowupMode').value = 'preserve';
  $('activityNextAction').value = '';
  $('activityNextDate').value = '';
  setTaskType('activity', '');
  syncActivityFollowupFields();
}

function openActivity(leadId = '') {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  if (leadId && !canEditLeadLocally(leadId)) return toast('Solo puedes registrar actividad en oportunidades asignadas a ti.', 'error');
  if (!state.leads.length) return toast('Primero registra una empresa.', 'error');

  $('activityId').value = '';
  $('activityDialogTitle').textContent = 'Registrar actividad';
  $('activitySubmitBtn').textContent = 'Guardar actividad';
  $('activityLeadId').innerHTML = leadOptions(leadId);
  fillActivityContacts(leadId);
  $('activityType').value = ACTIVITY_TYPES[0];
  $('activityOwner').value = getLead(leadId)?.owner || session.profile?.name || '';
  $('activityDetail').value = '';
  setActivityDatePreset('now');
  syncActivityFollowup(leadId, false);
  $('activityDialog').showModal();
}

/** Formulario de actividad listo para registrar una llamada que ya ocurrió. */
function openCallActivity({ leadId, contactKey, at }) {
  openActivity(leadId);
  if (!$('activityDialog').open) return;
  $('activityContactId').value = contactKey || '';
  $('activityType').value = 'Llamada';
  $('activityDate').value = localDateTimeInput(new Date(at));
  markActivityDatePreset('custom');
  $('activityDetail').focus();
}

function editActivity(id) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const act = getActivity(id);
  if (!act) return;
  if (act.leadId && !canEditLeadLocally(act.leadId)) return toast('Solo puedes editar actividad de oportunidades asignadas a ti.', 'error');

  $('activityId').value = id;
  $('activityDialogTitle').textContent = 'Editar actividad';
  $('activitySubmitBtn').textContent = 'Guardar cambios';
  $('activityLeadId').innerHTML = leadOptions(act.leadId);
  fillActivityContacts(act.leadId);
  $('activityContactId').value = act.contactId || '';
  $('activityType').value = act.type || ACTIVITY_TYPES[0];
  $('activityDate').value = act.date ? localDateTimeInput(new Date(act.date)) : localDateTimeInput();
  $('activityOwner').value = act.owner || '';
  $('activityDetail').value = act.detail || '';
  markActivityDatePreset('custom');
  syncActivityFollowup(act.leadId, true);
  $('activityDialog').showModal();
}

function fillActivityContacts(leadId) {
  const contacts = contactsOf(getLead(leadId));
  $('activityContactId').innerHTML =
    '<option value="">Sin especificar</option>' +
    contacts
      .map((contact) => `<option value="${contact.key}">${escapeHtml(contact.name || 'Sin nombre')}${contact.role ? ' · ' + escapeHtml(contact.role) : ''}</option>`)
      .join('');
}

async function submitActivity(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');

  const id = $('activityId').value;
  const leadId = $('activityLeadId').value;
  if (!leadId) return toast('Selecciona una empresa.', 'error');
  if (!canEditLeadLocally(leadId)) return toast('Solo puedes registrar actividad en oportunidades asignadas a ti.', 'error');

  const detail = $('activityDetail').value.trim();
  if (!detail) return toast('Escribe el detalle de la actividad.', 'error');

  const dateValue = $('activityDate').value;
  if (!dateValue) return toast('Indica cuándo ocurrió la actividad.', 'error');

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return toast('La fecha de la actividad no es válida.', 'error');
  if (!id && date.getTime() > Date.now() + 5 * 60 * 1000) {
    return toast('Una actividad realizada no puede quedar registrada en el futuro. Usa una tarea para programar lo que viene.', 'error');
  }

  const payload = {
    leadId,
    contactId: $('activityContactId').value,
    type: $('activityType').value,
    date: date.toISOString(),
    owner: $('activityOwner').value.trim(),
    detail
  };

  if (id) {
    if (!(await updateActivity(id, payload))) return;
    $('activityDialog').close();
    toast('Actividad actualizada.');
    return;
  }

  const mode = $('activityFollowupMode').value || 'preserve';
  const pendingTask = taskOf(getLead(leadId));
  const setFollowup = mode === 'replace';
  const resolveCurrentTask = mode === 'resolve' || (setFollowup && Boolean(pendingTask));
  const nextType = setFollowup ? taskTypeValue('activity') : '';
  const nextAction = setFollowup ? $('activityNextAction').value.trim() : '';
  const nextDate = setFollowup ? $('activityNextDate').value : '';

  if (setFollowup && !nextType && !nextAction) {
    return toast('Elige el tipo de la próxima tarea o escribe su objetivo.', 'error');
  }
  if (setFollowup && !nextDate) {
    return toast('Elige la fecha de la próxima tarea.', 'error');
  }

  const saved = await recordActivityWithFollowupAtomic(payload, {
    resolveCurrentTask,
    setFollowup,
    nextType,
    nextAction,
    nextDate
  });
  if (!saved) return;

  $('activityDialog').close();
  toast(
    setFollowup
      ? 'Actividad registrada y próximo seguimiento agendado.'
      : resolveCurrentTask
        ? 'Actividad registrada y tarea pendiente cerrada.'
        : 'Actividad registrada.'
  );
}

/* ---------- Diálogo: contacto ---------- */

function openContact(leadId, key = '') {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const lead = getLead(leadId);
  if (!lead) return;
  if (!canEditLeadLocally(lead)) return toast('Solo puedes gestionar contactos de oportunidades asignadas a ti.', 'error');
  const contact = key ? findContact(lead, key) : null;

  $('contactLeadId').value = leadId;
  $('contactKey').value = key;
  $('contactDialogTitle').textContent = contact ? 'Editar contacto' : 'Nuevo contacto';
  $('contactDialogSubtitle').textContent = contact
    ? `${contact.primary ? 'Contacto principal' : 'Contacto'} de ${lead.company}`
    : `Otra persona de contacto en ${lead.company}.`;
  $('contactSubmitBtn').textContent = contact ? 'Guardar cambios' : 'Guardar contacto';
  $('contactName').value = contact?.name || '';
  $('contactRole').value = contact?.role || '';
  $('contactPhone').value = contact?.phone || '';
  $('contactEmail').value = contact?.email || '';
  $('contactDialog').showModal();
  setTimeout(() => $('contactName').focus(), 50);
}

async function submitContact(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const leadId = $('contactLeadId').value;
  if (!canEditLeadLocally(leadId)) return toast('Solo puedes gestionar contactos de oportunidades asignadas a ti.', 'error');
  const key = $('contactKey').value;
  const name = $('contactName').value.trim();
  if (!name) return toast('El nombre es obligatorio.', 'error');

  const payload = {
    name,
    role: $('contactRole').value.trim(),
    phone: $('contactPhone').value.trim(),
    email: $('contactEmail').value.trim()
  };
  const saved = key ? await updateContact(leadId, key, payload) : await addContact(leadId, payload);
  if (!saved) return;

  $('contactDialog').close();
  toast(key ? 'Contacto actualizado.' : 'Contacto agregado.');
}

/* ---------- Diálogo: comunicación ---------- */

function openComm(leadId, contactKey, channel, preferredTemplateId) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const lead = getLead(leadId);
  if (lead && !canEditLeadLocally(lead)) return toast('Solo puedes contactar desde oportunidades asignadas a ti.', 'error');
  const contact = findContact(lead, contactKey);
  if (!lead || !contact || !state.templates.length) return;

  $('commLeadId').value = leadId;
  $('commContactKey').value = contactKey;
  $('commChannel').value = channel;
  $('commDialogTitle').textContent = channel === 'whatsapp' ? 'Escribir WhatsApp' : 'Escribir correo';
  $('commDialogSubtitle').textContent = `${contact.name || 'Sin nombre'} · ${lead.company}`;
  $('commSubjectField').hidden = channel === 'whatsapp';
  $('commSendBtn').textContent = channel === 'whatsapp' ? 'Abrir WhatsApp' : 'Abrir correo';

  const defaultId = preferredTemplateId || STAGE_TEMPLATE[lead.stage] || state.templates[0].id;
  $('commTemplate').innerHTML = state.templates
    .map((t) => `<option value="${t.id}" ${t.id === defaultId ? 'selected' : ''}>${escapeHtml(t.name)}</option>`)
    .join('');

  fillCommFields();
  $('commDialog').showModal();
}

function fillCommFields() {
  const leadId = $('commLeadId').value;
  const contact = findContact(getLead(leadId), $('commContactKey').value);
  const t = state.templates.find((x) => x.id === $('commTemplate').value) || state.templates[0];
  if (!t) return;
  $('commSubject').value = fillTemplate(t.subject, leadId, contact);
  $('commBody').value = fillTemplate(t.body, leadId, contact);
}

async function copyComm() {
  const channel = $('commChannel').value;
  const text = channel === 'whatsapp' ? $('commBody').value : `${$('commSubject').value}\n\n${$('commBody').value}`;
  const ok = await copyText(text);
  toast(ok ? 'Copiado al portapapeles.' : 'No se pudo copiar.', ok ? 'info' : 'error');
}

async function submitComm(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const leadId = $('commLeadId').value;
  const lead = getLead(leadId);
  if (!canEditLeadLocally(lead)) return toast('Solo puedes contactar desde oportunidades asignadas a ti.', 'error');
  const contactKey = $('commContactKey').value;
  const contact = findContact(lead, contactKey);
  const channel = $('commChannel').value;
  const body = $('commBody').value;
  const templateName = state.templates.find((x) => x.id === $('commTemplate').value)?.name || 'Personalizado';

  if (channel === 'whatsapp') {
    if (!contact?.phone) return toast('Ese contacto no tiene teléfono.', 'error');
    const digits = contact.phone.replace(/\D/g, '');
    if (!digits) return toast('El teléfono no es válido.', 'error');
    if (!(await addActivityConfirmed({ leadId, contactId: contactKey, type: 'WhatsApp', date: localDateTimeInput(), owner: lead.owner || '', detail: `WhatsApp preparado con plantilla "${templateName}" para ${contact.name || contact.phone}.` }))) return;
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
  } else {
    if (!contact?.email) return toast('Ese contacto no tiene correo electrónico.', 'error');
    if (!(await addActivityConfirmed({ leadId, contactId: contactKey, type: 'Correo', date: localDateTimeInput(), owner: lead.owner || '', detail: `Correo preparado con plantilla "${templateName}" para ${contact.name || contact.email}.` }))) return;
    openExternal(`mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent($('commSubject').value)}&body=${encodeURIComponent(body)}`);
  }
  $('commDialog').close();
  toast(channel === 'whatsapp' ? 'WhatsApp abierto.' : 'Correo abierto.');
}

/* ---------- Gestionar pendientes, una por una ---------- */

let manageQueue = [];
let manageIndex = 0;

function tasksForTab() {
  const today = todayISO();
  const all = openTasks();
  if (ui.taskTab === 'today') return all.filter((t) => t.date === today);
  if (ui.taskTab === 'upcoming') return all.filter((t) => t.date && t.date > today);
  return all.filter((t) => !t.date || t.date < today);
}

function openManage() {
  manageQueue = tasksForTab().map((t) => t.key);
  if (!manageQueue.length) return toast('No hay tareas en esta pestaña.', 'info');
  manageIndex = 0;
  renderManage();
  $('manageDialog').showModal();
}

const currentTask = () => openTasks().find((t) => t.key === manageQueue[manageIndex]) || null;

function setManageTaskStep(step) {
  const first = step === 1;
  $('manageStep1').hidden = !first;
  $('manageStep2').hidden = first;
  $('manageStep1').classList.toggle('is-active', first);
  $('manageStep2').classList.toggle('is-active', !first);
  $$('[data-manage-indicator]').forEach((node) => {
    const n = Number(node.dataset.manageIndicator);
    node.classList.toggle('is-active', n === step);
    node.classList.toggle('is-done', n < step);
  });
}

function renderManage() {
  const task = currentTask();
  if (!task) {
    manageQueue.splice(manageIndex, 1);
    if (!manageQueue.length) return $('manageDialog').close();
    manageIndex = Math.min(manageIndex, manageQueue.length - 1);
    return renderManage();
  }
  const lead = task.lead;
  const contact = contactsOf(lead)[0] || null;

  $('manageCounter').textContent = `${manageIndex + 1} / ${manageQueue.length} gestiones`;
  $('manageCompany').textContent = lead.company;
  $('manageStage').textContent = lead.stage;
  $('manageContact').textContent = contact
    ? [contact.name, contact.phone, contact.email].filter(Boolean).join(' · ')
    : 'Sin contacto registrado';
  $('manageCurrentAction').textContent = task.title || 'Sin detalle';
  $('manageCurrentDate').textContent = task.date ? fmtDate(task.date) : 'Sin fecha';
  $('manageCurrentDate').classList.toggle('danger', !task.date || task.date < todayISO());
  $('manageType').value = task.type || ACTIVITY_TYPES[0];
  $('manageDate').value = localDateTimeInput();
  $('manageResult').value = '';
  $('manageNextAction').value = '';
  $('manageNextDate').value = '';
  $('manageNextCompany').textContent = lead.company;
  setTaskType('manage', '');
  setManageTaskStep(1);

  $('managePrevBtn').disabled = manageIndex === 0;
  $('manageNextBtn').disabled = manageIndex === manageQueue.length - 1;

  const manageChannels = [
    [$('manageCallBtn'), Boolean(contact?.phone), 'Sin teléfono registrado'],
    [$('manageWhatsappBtn'), Boolean(contact?.phone), 'Sin teléfono registrado'],
    [$('manageEmailBtn'), Boolean(contact?.email), 'Sin correo registrado']
  ];
  manageChannels.forEach(([btn, available, unavailableTitle]) => {
    btn.hidden = false;
    btn.disabled = !available;
    btn.title = available ? '' : unavailableTitle;
    btn.dataset.id = lead.id;
    if (contact?.key) btn.dataset.contact = contact.key;
    else delete btn.dataset.contact;
  });
  $('manageOpenFichaBtn').dataset.id = lead.id;
}

function manageStep(delta) {
  manageIndex = Math.min(Math.max(manageIndex + delta, 0), manageQueue.length - 1);
  renderManage();
}

function continueManage() {
  const result = $('manageResult').value.trim();
  if (!result) return toast('Cuenta cómo resultó la gestión.', 'error');
  setManageTaskStep(2);
  setTimeout(() => $('manageNextAction')?.focus(), 60);
}

function finishManage({ withoutNext = false } = {}) {
  const task = currentTask();
  if (!task) return;
  const result = $('manageResult').value.trim();
  if (!result) return toast('Cuenta cómo resultó la gestión.', 'error');

  const nextType = withoutNext ? '' : taskTypeValue('manage');
  const nextAction = withoutNext ? '' : $('manageNextAction').value.trim();
  const nextDate = withoutNext ? '' : $('manageNextDate').value;

  if (!withoutNext && !nextType && !nextAction) return toast('Define la siguiente acción o usa “Cerrar sin próxima acción”.', 'error');
  if (!withoutNext && !nextDate) return toast('Elige la fecha de la siguiente acción.', 'error');

  completeTask(task.lead.id, {
    type: $('manageType').value || task.type || 'Actividad',
    date: $('manageDate').value || localDateTimeInput(),
    result,
    nextType,
    nextAction,
    nextDate
  });

  manageQueue.splice(manageIndex, 1);
  if (!manageQueue.length) {
    $('manageDialog').close();
    return toast(withoutNext ? 'Gestión cerrada. Terminaste la lista.' : 'Gestión cerrada y siguiente acción agendada. Terminaste la lista.');
  }
  manageIndex = Math.min(manageIndex, manageQueue.length - 1);
  renderManage();
  toast(withoutNext ? 'Gestión cerrada sin próxima acción.' : 'Gestión cerrada y siguiente acción agendada.');
}

function submitManage(e) {
  e.preventDefault();
  finishManage();
}

/* ---------- Cerrar tarea: resultado + siguiente tarea ---------- */

function setCompleteTaskStep(step) {
  const first = step === 1;
  $('completeStep1').hidden = !first;
  $('completeStep2').hidden = first;
  $('completeStep1').classList.toggle('is-active', first);
  $('completeStep2').classList.toggle('is-active', !first);
  $$('[data-complete-indicator]').forEach((node) => {
    const n = Number(node.dataset.completeIndicator);
    node.classList.toggle('is-active', n === step);
    node.classList.toggle('is-done', n < step);
  });
}

function openComplete(leadId) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const lead = getLead(leadId);
  if (lead && !canEditLeadLocally(lead)) return toast('Solo puedes cerrar gestiones de oportunidades asignadas a ti.', 'error');
  const task = taskOf(lead);
  if (!task) return toast('Este prospecto no tiene una gestión pendiente.', 'error');
  $('completeLeadId').value = leadId;
  $('completeSubtitle').textContent = `${task.title} · ${lead.company}`;
  $('completeResult').value = '';
  $('completeNextAction').value = '';
  $('completeNextDate').value = '';

  const contact = contactsOf(lead)[0] || null;
  const completeChannels = [
    [$('completeCallBtn'), Boolean(contact?.phone), 'Sin teléfono registrado'],
    [$('completeWhatsappBtn'), Boolean(contact?.phone), 'Sin teléfono registrado'],
    [$('completeEmailBtn'), Boolean(contact?.email), 'Sin correo registrado']
  ];
  completeChannels.forEach(([btn, available, unavailableTitle]) => {
    btn.disabled = !available;
    btn.title = available ? '' : unavailableTitle;
    btn.dataset.id = lead.id;
    if (contact?.key) btn.dataset.contact = contact.key;
    else delete btn.dataset.contact;
  });
  $('completeOpenFichaBtn').dataset.id = lead.id;

  setTaskType('complete', '');
  setCompleteTaskStep(1);
  $('completeDialog').showModal();
  setTimeout(() => $('completeResult').focus(), 50);
}

function continueComplete() {
  const result = $('completeResult').value.trim();
  if (!result) return toast('Cuenta cómo resultó la gestión.', 'error');
  setCompleteTaskStep(2);
  setTimeout(() => $('completeNextAction')?.focus(), 60);
}

async function finishComplete({ withoutNext = false } = {}) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const leadId = $('completeLeadId').value;
  if (!canEditLeadLocally(leadId)) return toast('Solo puedes cerrar gestiones de oportunidades asignadas a ti.', 'error');
  const result = $('completeResult').value.trim();
  if (!result) return toast('Cuenta cómo resultó la gestión.', 'error');

  const nextType = withoutNext ? '' : taskTypeValue('complete');
  const nextAction = withoutNext ? '' : $('completeNextAction').value.trim();
  const nextDate = withoutNext ? '' : $('completeNextDate').value;
  if (!withoutNext && !nextType && !nextAction) return toast('Define la siguiente acción o usa “Cerrar sin próxima acción”.', 'error');
  if (!withoutNext && !nextDate) return toast('Elige la fecha de la siguiente acción.', 'error');

  const task = taskOf(getLead(leadId));
  const closed = await completeTaskAtomic(leadId, {
    type: task?.type || 'Actividad',
    date: localDateTimeInput(),
    result,
    nextType,
    nextAction,
    nextDate
  });
  if (!closed) return;

  $('completeDialog').close();
  toast(withoutNext ? 'Gestión cerrada sin próxima acción.' : 'Gestión cerrada y siguiente acción agendada.');
}

async function submitComplete(e) {
  e.preventDefault();
  await finishComplete();
}

/* ---------- Agendar / reagendar la tarea ---------- */

function openTask(leadId) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const lead = getLead(leadId);
  if (lead && !canEditLeadLocally(lead)) return toast('Solo puedes reagendar tareas de oportunidades asignadas a ti.', 'error');
  if (!lead) return;
  const task = taskOf(lead);
  $('taskLeadId').value = leadId;
  $('taskDialogTitle').textContent = task ? 'Reagendar tarea' : 'Agendar tarea';
  $('taskSubtitle').textContent = lead.company;
  $('taskAction').value = task?.note || '';
  $('taskDate').value = task?.date || '';
  setTaskType('task', task?.type || '');
  $('taskDialog').showModal();
}

async function submitTask(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const leadId = $('taskLeadId').value;
  if (!canEditLeadLocally(leadId)) return toast('Solo puedes reagendar tareas de oportunidades asignadas a ti.', 'error');
  const nextType = taskTypeValue('task');
  const note = $('taskAction').value.trim();
  if (!nextType && !note) return toast('Elige el tipo de tarea o escribe una nota.', 'error');
  const date = $('taskDate').value;
  if (!date) return toast('Elige la fecha de la tarea.', 'error');
  if (!(await updateLead(leadId, { nextType, nextAction: note, nextDate: date }))) return;
  $('taskDialog').close();
  toast('Tarea agendada.');
}

/* ---------- Diálogo: mover de etapa ---------- */

function openStage(id) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const lead = getLead(id);
  if (!lead) return;
  if (!canEditLeadLocally(lead)) return toast('Solo puedes mover oportunidades asignadas a ti.', 'error');
  $('stageLeadId').value = id;
  $('stageDialogLead').textContent = `${lead.company} · actualmente en ${lead.stage}`;
  $('stageOptions').innerHTML = STAGES.map(
    (s) => `<label class="stage-option ${s === lead.stage ? 'current' : ''}">
      <input type="radio" name="stageChoice" value="${escapeHtml(s)}" ${s === lead.stage ? 'checked' : ''}> ${escapeHtml(s)}
    </label>`
  ).join('');
  $('stageLossReason').value = lead.lossReason || '';
  $('stageRemarketingReason').value = lead.remarketingReason || '';
  updateStageFields();
  $('stageDialog').showModal();
}

const selectedStage = () => document.querySelector('input[name="stageChoice"]:checked')?.value || '';
function updateStageFields() {
  const stage = selectedStage();
  $('stageLossField').hidden = stage !== 'Perdido';
  $('stageRemarketingField').hidden = stage !== 'Remarketing';
}

async function submitStage(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const id = $('stageLeadId').value;
  if (!canEditLeadLocally(id)) return toast('Solo puedes mover oportunidades asignadas a ti.', 'error');
  const stage = selectedStage();
  if (!stage) return;
  if (!(await setStage(id, stage, { lossReason: $('stageLossReason').value, remarketingReason: $('stageRemarketingReason').value }))) return;
  $('stageDialog').close();
  toast(`Movida a ${stage}.`);
}

/* ---------- Ficha ---------- */

let detailLeadId = '';
function openDetail(id) {
  const lead = getLead(id);
  if (!lead) return;
  detailLeadId = id;
  $('detailTitle').textContent = lead.company;
  $('detailSubtitle').textContent = `${lead.stage} · actualizada ${fmtDateTime(lead.updatedAt)}`;
  $('detailBody').innerHTML = renderLeadDetail(id);
  buildTaskTypeGroups($('detailBody'));
  $('detailDialog').showModal();
}

/* ---------- Kanban ---------- */

function bindKanbanDrag() {
  let draggedId = null;
  $$('.deal-card[draggable="true"]').forEach((card) => {
    card.addEventListener('dragstart', (ev) => {
      draggedId = card.dataset.id;
      ev.dataTransfer.effectAllowed = 'move';
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
  });
  $$('.kanban-list[data-stage]').forEach((list) => {
    list.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      list.classList.add('drop-target');
    });
    list.addEventListener('dragleave', () => list.classList.remove('drop-target'));
    list.addEventListener('drop', async (ev) => {
      ev.preventDefault();
      if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
      list.classList.remove('drop-target');
      const target = list.dataset.stage;
      const lead = getLead(draggedId);
      if (!lead || lead.stage === target) return;
      if (!canEditLeadLocally(lead)) return toast('Solo puedes mover oportunidades asignadas a ti.', 'error');
      // Soltar una tarjeta confirma el cambio de etapa, incluido «Perdido».
      // El diálogo permanece para la acción explícita «Mover» (botón).

      if (await setStage(lead.id, target)) toast(`${lead.company} → ${target}`);
    });
  });
}

/* ---------- Tipo de tarea ---------- */

function buildTaskTypeGroups(root = document) {
  $$('[data-task-type-group]', root).forEach((group) => {
    const prefix = group.dataset.taskTypeGroup;
    if (group.querySelector('.task-type')) return;
    const label = group.querySelector('.task-type-label');
    const chips = TASK_TYPES.map(
      (t) =>
        `<button type="button" class="small-btn task-type" data-action="set-task-type" data-task-type="${prefix}" data-value="${escapeHtml(t.value)}">${escapeHtml(t.label)}</button>`
    ).join('');
    label.insertAdjacentHTML('afterend', chips);
  });
}

function setTaskType(prefix, value) {
  const input = $(prefix === 'lead' ? 'nextType' : `${prefix}NextType`);
  if (input) input.value = value;
  $$(`[data-task-type="${prefix}"]`).forEach((btn) => btn.classList.toggle('active-view', btn.dataset.value === value));
}

const taskTypeValue = (prefix) => $(prefix === 'lead' ? 'nextType' : `${prefix}NextType`)?.value || '';

/* ---------- Plantillas ---------- */

function bindTemplateAccordion() {
  $$('#viewRoot .template-item').forEach((item) =>
    item.addEventListener('toggle', () => {
      if (item.open) ui.templateOpen = item.dataset.id;
      else if (ui.templateOpen === item.dataset.id) ui.templateOpen = '';
    })
  );
}

function templateDraft(id) {
  const t = state.templates.find((x) => x.id === id);
  if (!t) return null;
  const val = (attr, fallback) => document.querySelector(`[${attr}="${id}"]`)?.value ?? fallback;
  return {
    name: val('data-template-name', t.name),
    channel: val('data-template-channel', t.channel),
    subject: val('data-template-subject', t.subject),
    body: val('data-template-body', t.body)
  };
}

function updateTemplatePreview(id) {
  const box = document.querySelector(`[data-template-preview="${id}"]`);
  const draft = templateDraft(id);
  if (box && draft) box.innerHTML = templatePreviewHtml(draft, ui.templateLead);
}

function onTemplateEdit(id, el) {
  const item = document.querySelector(`.template-item[data-id="${id}"]`);
  if (item) {
    item.classList.add('dirty');
    if (el.dataset.templateName) {
      const title = item.querySelector('.template-title');
      if (title) title.textContent = el.value || 'Sin nombre';
    }
    if (el.dataset.templateChannel) {
      const subjectField = item.querySelector('.template-subject-field');
      if (subjectField) subjectField.hidden = el.value === 'whatsapp';
    }
  }
  updateTemplatePreview(id);
}

let lastTemplateField = null;
function insertVariable(id, variable) {
  if (!canEditTemplate(state.templates.find(t => t.id === id))) return;
  const item = document.querySelector(`.template-item[data-id="${id}"]`);
  const field =
    lastTemplateField && item?.contains(lastTemplateField) ? lastTemplateField : item?.querySelector(`[data-template-body="${id}"]`);
  if (!field) return;
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? field.value.length;
  field.value = field.value.slice(0, start) + variable + field.value.slice(end);
  field.focus();
  field.setSelectionRange(start + variable.length, start + variable.length);
  onTemplateEdit(id, field);
}

const normalizeTemplateName = (value) =>
  String(value || '').trim().toLocaleLowerCase('es');

function templateSeedsForPackages(packageIds = []) {
  const seeds = [];
  const unique = [...new Set(packageIds)];
  unique.forEach((id) => {
    if (id === 'general') {
      seeds.push(...DEFAULT_TEMPLATES.map(({ id: _id, ...template }) => ({ ...template })));
      return;
    }
    const pack = TEMPLATE_PRESET_PACKS[id];
    if (pack) seeds.push(...pack.map((template) => ({ ...template })));
  });
  return seeds;
}

async function installTemplatePackages(packageIds = []) {
  if (!isSuper()) throw new Error('Solo el Súper administrador puede cargar paquetes de plantillas.');
  const seeds = templateSeedsForPackages(packageIds);
  const existing = new Set(state.templates.map((template) => normalizeTemplateName(template.name)));
  let created = 0;
  let skipped = 0;

  for (const seed of seeds) {
    const key = normalizeTemplateName(seed.name);
    if (!key || existing.has(key)) {
      skipped += 1;
      continue;
    }
    const record = await addTemplate(seed);
    if (!record) throw new Error(`No se pudo crear la plantilla "${seed.name}".`);
    existing.add(key);
    created += 1;
  }

  return { created, skipped };
}

function openTemplateCreate(personal = false) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const form = $('templateCreateForm');
  form.reset();
  form.dataset.personal = personal || !isAdmin() ? 'true' : 'false';
  form.querySelector('h2').textContent = form.dataset.personal === 'true' ? 'Nueva plantilla personal' : 'Nueva plantilla corporativa';
  $('templateCreateChannel').innerHTML = TEMPLATE_CHANNELS
    .map((channel) => `<option value="${channel.id}">${escapeHtml(channel.label)}</option>`)
    .join('');
  $('templateCreateChannel').value = ui.templateChannel || 'both';
  $('templateCreateStarter').innerHTML = [
    '<option value="">En blanco</option>',
    ...DEFAULT_TEMPLATES.map((template) => `<option value="${template.id}">${escapeHtml(template.name)}</option>`)
  ].join('');
  $('templateCreateDialog').showModal();
  queueMicrotask(() => $('templateCreateName')?.focus());
}

async function submitTemplateCreate(ev) {
  ev.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');

  const name = $('templateCreateName').value.trim();
  if (!name) return toast('Escribe un nombre para la plantilla.', 'error');

  const starter = DEFAULT_TEMPLATES.find((template) => template.id === $('templateCreateStarter').value);
  const submit = $('templateCreateSubmit');
  submit.disabled = true;
  submit.textContent = 'Creando…';

  try {
    const record = await addTemplate({
      name,
      personal: $('templateCreateForm').dataset.personal === 'true' || !isAdmin(),
      channel: $('templateCreateChannel').value || starter?.channel || 'both',
      subject: starter?.subject || '',
      body: starter?.body || ''
    });
    if (!record) return;
    $('templateCreateDialog').close();
    ui.templateOpen = record.id;
    render();
    toast('Plantilla creada. Ya puedes editarla y guardarla.');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Crear plantilla';
  }
}

function openTemplatePackDialog() {
  if (!isSuper()) return toast('Solo el Súper administrador puede cargar paquetes.', 'error');
  $('templatePackForm').reset();
  $('templatePackDialog').showModal();
}

async function submitTemplatePack(ev) {
  ev.preventDefault();
  if (!isSuper()) return toast('Solo el Súper administrador puede cargar paquetes.', 'error');
  const packages = [
    $('templatePackGeneral').checked ? 'general' : '',
    $('templatePackNeoff').checked ? 'neoff' : ''
  ].filter(Boolean);
  if (!packages.length) return toast('Selecciona al menos un paquete.', 'error');

  const submit = $('templatePackSubmit');
  submit.disabled = true;
  submit.textContent = 'Cargando…';
  try {
    const result = await installTemplatePackages(packages);
    $('templatePackDialog').close();
    await hydrate();
    if (ui.view === 'templates') render();
    const detail = result.skipped ? ` ${result.skipped} ya existían.` : '';
    toast(`Se agregaron ${result.created} plantilla(s).${detail}`);
  } catch (err) {
    toast(err.message || 'No se pudieron cargar las plantillas.', 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Cargar seleccionadas';
  }
}

/* ---------- Cotizador ---------- */

const DEFAULT_QUOTE_COMMERCIAL_INFO = [
  'Implementación guiada por 1 mes',
  'Marketing conjunto incluido (opcional)'
];

const commercialInfoLines = (value) =>
  String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

function issuerProfileFromFields(prefix) {
  const value = (name) => $(`${prefix}${name}`)?.value.trim() || '';
  return {
    commercialName: value('CommercialName'),
    legalName: value('LegalName'),
    rut: value('Rut'),
    address: value('Address'),
    phone: value('Phone'),
    email: value('Email'),
    website: value('Website')
  };
}

const ACCEPTANCE_METHODS = {email:'Correo electrónico',whatsapp:'WhatsApp',verbal:'Confirmación verbal',oc:'Orden de compra del cliente',signed:'Cotización firmada'};
function canRegisterAcceptance(q) {
  return Boolean(q?.isCurrent && !isReadOnly() && (isAdmin() || q.ownerId===session.user?.id) && (!q.leadId || canEditLeadLocally(q.leadId)) && !(q.status==='aceptada' && q.acceptedDate));
}
function openQuoteAcceptance(id) {
  const q=getQuote(id);
  if (!canRegisterAcceptance(q)) return toast('No puedes registrar la aceptación de esta versión.', 'error');
  let dialog=$('quoteAcceptanceDialog');
  if (!dialog) {
    dialog=document.createElement('dialog');
    dialog.id='quoteAcceptanceDialog'; dialog.className='modal'; dialog.dataset.keepOpen='true';
    dialog.innerHTML=`<form id="quoteAcceptanceForm" class="modal-card">
      <div class="modal-head"><div><h2>Registrar aceptación</h2><p id="quoteAcceptanceSubtitle"></p></div></div>
      <div class="form-grid">
        <label class="span-2">Fecha de aceptación<input id="quoteAcceptanceDate" type="date" required /></label>
        <label class="span-2">Medio de aceptación<select id="quoteAcceptanceMethod" required><option value="">Seleccionar</option>${Object.entries(ACCEPTANCE_METHODS).map(([value,label])=>`<option value="${value}">${escapeHtml(label)}</option>`).join('')}</select></label>
        <label class="span-2">Observaciones (opcional)<textarea id="quoteAcceptanceNotes" rows="3" maxlength="4000" placeholder="Quién aceptó y condiciones acordadas"></textarea></label>
      </div><p class="muted">Se conserva la versión de la cotización. La oportunidad no pasa automáticamente a Ganado.</p>
      <div class="modal-actions"><button type="button" class="ghost-btn" id="quoteAcceptanceCancel">Cancelar</button><button type="submit" class="primary-btn" id="quoteAcceptanceSubmit">Confirmar aceptación</button></div></form>`;
    document.body.append(dialog);
    $('quoteAcceptanceCancel').addEventListener('click',()=>{if ($('quoteAcceptanceForm').dataset.submitting!=='1') dialog.close();});
    dialog.addEventListener('cancel',ev=>{if ($('quoteAcceptanceForm').dataset.submitting==='1') ev.preventDefault();});
    bindSubmitOnce('quoteAcceptanceForm',submitQuoteAcceptance);
  }
  dialog.dataset.quoteId=id;
  $('quoteAcceptanceSubtitle').textContent=(q.number || 'Cotización')+' · v'+q.version+' · '+(getLead(q.leadId)?.company || q.client?.company || '');
  $('quoteAcceptanceDate').max=todayISO(); $('quoteAcceptanceDate').value=todayISO();
  $('quoteAcceptanceMethod').value=''; $('quoteAcceptanceNotes').value='';
  if (!dialog.open) dialog.showModal();
}
async function submitQuoteAcceptance(ev) {
  ev.preventDefault();
  const dialog=$('quoteAcceptanceDialog'), id=dialog.dataset.quoteId, q=getQuote(id);
  if (!canRegisterAcceptance(q)) return toast('No puedes registrar la aceptación de esta versión.', 'error');
  const date=$('quoteAcceptanceDate').value, method=$('quoteAcceptanceMethod').value, notes=$('quoteAcceptanceNotes').value.trim();
  if (!date || date>todayISO() || !ACCEPTANCE_METHODS[method]) return toast('Selecciona una fecha válida y el medio de aceptación.', 'error');
  const result=await registerQuoteAcceptance(id,date,method,notes);
  if (!result) return;
  dialog.close();
  await hydrate();
  render();
  refreshQuoteView();
  toast(result.already_registered?'La aceptación ya estaba registrada.':result.task_created?'Aceptación registrada. Tarea de formalización creada.':'Aceptación registrada. Se conservan las tareas existentes.');
}
/** Datos del documento que no están en la cotización: contacto del vendedor y tramos de software. */
function quoteDocument(q) {
  const list = getPriceList(q.priceListId);
  const doc = quoteDocFromSaved(q);
  const issuer = doc.issuer?.rut ? doc.issuer : { ...doc.issuer, ...(list?.issuerProfile?.rut ? list.issuerProfile : quoteState.priceLists.find((l) => l.issuerProfile?.rut)?.issuerProfile || {}) };
  return { ...doc, issuer, product: productOfQuote(q), productConfig: q.productConfig,
    sellerContact: sellerContact(doc.owner, state.team, q.productConfig), softwareTiers: softwareTiers(q.priceListId, q.currency, q.ufValue) };
}

function openQuoteView(id) {
  const q = getQuote(id);
  if (!q) return;
  const dialog = $('quoteViewDialog');
  dialog.dataset.quoteId = id;
  $('quoteViewTitle').textContent = quoteCompany(q);
  $('quoteViewSubtitle').innerHTML = quoteViewSubtitle(q);
  $('quoteViewBody').innerHTML = quoteViewHtml(q, quoteDocHtml(quoteDocument(q)));
  if (!dialog.open) dialog.showModal();
  $('quoteViewBody').scrollTop = 0;
  showQuotePages($('quoteViewBody').querySelector('.quote-doc'));
}

/** Tras guardar o cambiar el estado, la ficha abierta muestra lo nuevo sin perder el lugar. */
function refreshQuoteView() {
  const dialog = $('quoteViewDialog');
  if (!dialog.open) return;
  if (getQuote(dialog.dataset.quoteId)) openQuoteView(dialog.dataset.quoteId);
  else dialog.close();
}

async function changeQuoteStatus(id, status, message) {
  if (!canManageQuote(getQuote(id))) return toast('No tienes permiso para cambiar esta cotización.', 'error');
  if (!(await setQuoteStatus(id, status))) return;
  refreshQuoteView();
  toast(message);
}

function openQuoteSend(id) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const q = getQuote(id);
  if (!q) return;
  if (q.leadId && !canEditLeadLocally(q.leadId)) return toast('Solo puedes preparar cotizaciones de oportunidades asignadas a ti.', 'error');
  if (!q.leadId && !isAdmin() && q.ownerId !== session.user?.id) return toast('No tienes permiso para enviar esta cotización.', 'error');
  const lead = getLead(q.leadId);
  const email = lead?.email || q.client?.email;
  if (!email) return toast('La cotización no tiene correo de contacto. Edítala para agregarlo.', 'error');
  const { subject, body } = buildQuoteEmail(q, lead);
  $('quoteSendId').value = id;
  $('quoteSendSubtitle').textContent = `Para ${lead?.contact || q.client?.contact || lead?.company || q.client?.company} · ${email}`;
  $('quoteSendSubject').value = subject;
  $('quoteSendBody').value = body;
  $('quoteSendDialog').showModal();
}

async function submitQuoteSend(e) {
  e.preventDefault();
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  const id = $('quoteSendId').value;
  const q = getQuote(id);
  const lead = getLead(q?.leadId);
  if (!q) return;
  if (q.leadId && !canEditLeadLocally(q.leadId)) return toast('Solo puedes preparar cotizaciones de oportunidades asignadas a ti.', 'error');
  if (!q.leadId && !isAdmin() && q.ownerId !== session.user?.id) return toast('No tienes permiso para enviar esta cotización.', 'error');
  const email = lead?.email || q.client?.email;
  if (!email) return toast('La cotización no tiene correo de contacto.', 'error');
  if (lead && !(await addActivityConfirmed({
    leadId: lead.id,
    type: 'Correo',
    date: localDateTimeInput(),
    owner: lead.owner || session.profile?.name || '',
    detail: `Correo preparado con cotización v${q.version} para ${lead.contact || email}.`
  }))) return;
  openExternal(`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent($('quoteSendSubject').value)}&body=${encodeURIComponent($('quoteSendBody').value)}`);
  $('quoteSendDialog').close();
  toast('Correo abierto en tu aplicación.');
  // El CRM no sabe si el correo salió: se pregunta, y desde ahí protege lo que recibió el cliente.
  if (q.status === 'borrador' && q.isCurrent && canManageQuote(q)) {
    const sent = await askQuote({ title: '¿Enviaste la cotización?', body: ['Al marcarla como enviada, el CRM guarda lo que recibió el cliente. Editar te ofrecerá crear una versión.'],
      options: [['si', 'Sí, marcar como enviada', 'primary-btn'], ['', 'Todavía no']] });
    if (sent) await changeQuoteStatus(q.id, 'enviada', 'Marcada como enviada.');
  }
}

/* ---------- Listas de precios ---------- */

const ADMIN_ONLY_LISTS = 'Solo un administrador puede modificar las listas de precios.';

const normalizeHeader = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9$ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Encabezados aceptados por columna (ya normalizados: sin tildes y en minúscula).
/**
 * Descarga datos frescos desde Supabase, con paginación explícita.
 * No exportar solo el estado local: hydrate puede estar limitado a 1000 filas.
 * La RLS existente determina qué listas y servicios puede leer cada usuario.
 */
async function getExportPriceListItems(listId) {
  const all = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from('price_list_items')
      .select('code,name,price,periodicity,category,active,position')
      .eq('price_list_id', listId)
      .order('position', { ascending: true })
      .order('code', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const page = data || [];
    all.push(...page);
    if (page.length < pageSize) return all;
  }
}

async function exportSinglePriceList(id, format) {
  const list = getPriceList(id);
  if (!list) throw new Error('La lista de precios ya no está disponible.');
  const items = await getExportPriceListItems(list.id);
  if (format === 'csv') downloadPriceListCsv(list, items);
  else await downloadPriceListXlsx(list, items, ensureXlsx);
  toast('Descarga de la lista de precios iniciada.');
}

const PRICE_IMPORT_COLUMNS = {
  code: ['codigo', 'cod', 'code', 'sku'],
  name: ['nombre', 'servicio', 'nombre servicio', 'descripcion', 'name', 'item'],
  description: ['alcance comercial', 'capacidades', 'detalle comercial', 'descripcion del servicio', 'detalles incluidos', 'description'], 
  price: ['precio', 'valor', 'precio neto', 'price'],
  periodicity: ['periodicidad', 'periodo', 'frecuencia', 'cobro', 'tipo de cobro'],
  category: ['categoria', 'category', 'familia', 'grupo'],
  active: ['activo', 'estado', 'active', 'vigente']
};

const PRICE_IMPORT_LABEL = {
  code: 'Código',
  name: 'Nombre',
  description: 'Alcance comercial',
  price: 'Precio',
  periodicity: 'Periodicidad',
  category: 'Categoría',
  active: 'Activo'
};

const priceImport = { filename: '', headers: [], rows: [], mapping: {}, items: [], errors: [] };

function detectPriceColumns(headers) {
  const normalized = headers.map(normalizeHeader);
  const mapping = {};
  Object.entries(PRICE_IMPORT_COLUMNS).forEach(([field, names]) => {
    let index = normalized.findIndex((h) => names.includes(h));
    // "Precio UF", "Precio CLP", "Valor neto": basta con que empiece igual.
    if (index < 0) index = normalized.findIndex((h) => names.some((n) => h.startsWith(`${n} `)));
    if (index >= 0 && !Object.values(mapping).includes(index)) mapping[field] = index;
  });
  return mapping;
}

function detectPriceCurrency(headers, mapping) {
  const header = normalizeHeader(headers[mapping.price]);
  if (/\busd\b|\bdolar(es)?\b|\bus\b/.test(header)) return 'USD';
  if (/\bclp\b|\$|peso/.test(header)) return 'CLP';
  if (/\buf\b/.test(header)) return 'UF';
  return '';
}

/** Devuelve el precio como texto decimal con punto ("0.70") o null si no es válido. */
function parseImportPrice(raw, currency) {
  let s = String(raw ?? '').replace(/usd|us\$|d[oó]lares?|uf|clp|\$|\s/gi, '');
  if (!s) return null;
  if (s.includes('.') && s.includes(',')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = (s.match(/,/g) || []).length > 1 ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (currency === 'CLP' && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  return /^\d+(\.\d+)?$/.test(s) ? s : null;
}

function parseImportPeriodicity(raw) {
  const v = normalizeHeader(raw);
  if (['unico', 'unica', 'pago unico', 'una vez', 'one time'].includes(v)) return 'unico';
  if (['mensual', 'mes', 'monthly', 'recurrente'].includes(v)) return 'mensual';
  return null;
}

function parseImportActive(raw) {
  const v = normalizeHeader(raw);
  if (!v || ['si', 's', 'yes', 'y', 'true', '1', 'activo', 'x', 'vigente'].includes(v)) return true;
  if (['no', 'n', 'false', '0', 'inactivo'].includes(v)) return false;
  return null;
}

function buildPriceImportItems() {
  const currency = $('priceImportCurrency').value;
  const { rows, mapping } = priceImport;
  const cell = (row, field) => (mapping[field] == null ? '' : String(row[mapping[field]] ?? '').trim());
  const seen = new Map();
  priceImport.errors = [];
  priceImport.items = rows.map((row, i) => {
    const problems = [];
    const code = cell(row, 'code');
    const name = cell(row, 'name');
    const price = parseImportPrice(cell(row, 'price'), currency);
    const periodicity = parseImportPeriodicity(cell(row, 'periodicity'));
    const active = parseImportActive(cell(row, 'active'));
    if (!code) problems.push('falta el código');
    else if (seen.has(code)) problems.push(`código repetido (fila ${seen.get(code)})`);
    else seen.set(code, i + 1);
    if (!name) problems.push('falta el nombre');
    if (price == null) problems.push('precio no válido');
    if (!periodicity) problems.push('periodicidad debe ser Único o Mensual');
    if (active == null) problems.push('activo debe ser Sí o No');
    if (problems.length) priceImport.errors.push({ row: i + 1, problems });
    return { code, name, description: cell(row, 'description'), price, periodicity, category: cell(row, 'category'), active, problems };
  });
}

function renderPriceImportPreview() {
  const root = $('priceImportPreview');
  const submit = $('priceImportSubmit');
  submit.disabled = true;
  if (!priceImport.rows.length) {
    root.innerHTML = priceImport.filename ? '<p class="muted">El archivo no trae filas con datos.</p>' : '';
    return;
  }
  const missing = ['code', 'name', 'price', 'periodicity'].filter((f) => priceImport.mapping[f] == null);
  if (missing.length) {
    root.innerHTML = `<p class="import-error">No encontré las columnas: <strong>${missing.map((f) => PRICE_IMPORT_LABEL[f]).join(', ')}</strong>. Encabezados del archivo: ${priceImport.headers.map((h) => escapeHtml(h)).join(', ')}.</p>`;
    return;
  }
  buildPriceImportItems();
  const currency = $('priceImportCurrency').value;
  const items = priceImport.items;
  const detected = Object.entries(priceImport.mapping)
    .map(([f, idx]) => `${PRICE_IMPORT_LABEL[f]} ← "${escapeHtml(priceImport.headers[idx])}"`)
    .join(' · ');
  const errors = priceImport.errors.length;
  root.innerHTML = `
    <p class="muted">Columnas detectadas: ${detected}</p>
    <p><strong>${items.length} servicio(s)</strong> · ${items.filter((it) => it.active === true).length} activos · ${items.filter((it) => it.periodicity === 'unico').length} de pago único · ${
      errors ? `<span class="badge danger">${errors} fila(s) con error</span>` : '<span class="badge success">Sin errores</span>'
    }</p>
    <div class="table-wrap price-import-table"><table class="data-table">
      <thead><tr><th>#</th><th>Código</th><th>Nombre</th><th>Alcance comercial</th><th class="num">Precio ${escapeHtml(currency)}</th><th>Periodicidad</th><th>Categoría</th><th>Activo</th></tr></thead>
      <tbody>${items
        .map(
          (it, i) => `<tr class="${it.problems.length ? 'import-row-error' : ''}">
            <td>${i + 1}</td>
            <td>${escapeHtml(it.code)}</td>
            <td>${escapeHtml(it.name)}${it.problems.length ? `<div class="import-error">${escapeHtml(it.problems.join('; '))}</div>` : ''}</td>
            <td>${escapeHtml(it.description || '—')}</td>
            <td class="num">${it.price == null ? '—' : fmtAmount(it.price, currency)}</td>
            <td>${it.periodicity === 'unico' ? 'Único' : it.periodicity === 'mensual' ? 'Mensual' : '—'}</td>
            <td>${escapeHtml(it.category || '—')}</td>
            <td>${it.active == null ? '—' : it.active ? 'Sí' : 'No'}</td>
          </tr>`
        )
        .join('')}</tbody>
    </table></div>`;
  submit.disabled = errors > 0 || !$('priceImportName').value.trim();
}

function openPriceImport() {
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  Object.assign(priceImport, { filename: '', headers: [], rows: [], mapping: {}, items: [], errors: [] });
  $('priceImportFile').value = '';
  $('priceImportName').value = '';
  $('priceImportCurrency').value = 'UF';
  $('priceImportLogo').value = '';
  ['CommercialName','LegalName','Rut','Phone','Email','Website','Address'].forEach((field) => {
    $(`priceImport${field}`).value = '';
  });
  $('priceImportCommercialInfo').value = DEFAULT_QUOTE_COMMERCIAL_INFO.join('\n');
  renderPriceImportPreview();
  $('priceImportDialog').showModal();
}

async function handlePriceImportFile() {
  const file = $('priceImportFile').files?.[0];
  if (!file) return;
  $('priceImportPreview').innerHTML = '<p class="muted">Leyendo archivo…</p>';
  try {
    const parsed = await parseUploadedFile(file);
    Object.assign(priceImport, { filename: file.name, headers: parsed.headers, rows: parsed.rows });
    priceImport.mapping = detectPriceColumns(parsed.headers);
    const currency = detectPriceCurrency(parsed.headers, priceImport.mapping);
    if (currency) $('priceImportCurrency').value = currency;
    if (!$('priceImportName').value.trim()) $('priceImportName').value = file.name.replace(/\.[^.]+$/, '');
  } catch (err) {
    Object.assign(priceImport, { filename: file.name, headers: [], rows: [], mapping: {} });
    $('priceImportPreview').innerHTML = `<p class="import-error">${escapeHtml(err.message || 'No se pudo leer el archivo.')}</p>`;
    $('priceImportSubmit').disabled = true;
    return;
  }
  renderPriceImportPreview();
}

async function submitPriceImport(e) {
  e.preventDefault();
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  const name = $('priceImportName').value.trim();
  if (!name) return toast('Ponle un nombre a la lista.', 'error');
  buildPriceImportItems();
  if (!priceImport.items.length || priceImport.errors.length) return toast('Corrige las filas con error antes de importar.', 'error');

  const id = await importPriceList({
    name,
    currency: $('priceImportCurrency').value,
    sourceFile: priceImport.filename,
    items: priceImport.items.map(({ problems, ...it }) => it)
  });
  if (!id) return;
  // Clasificar antes que nada: si falla la identidad, la lista igual queda en su pestaña.
  if (!(await updatePriceList(id, { product: ui.quoteProduct }))) return;

  const issuerProfile = issuerProfileFromFields('priceImport');
  const commercialInfo = commercialInfoLines($('priceImportCommercialInfo').value);
  try {
    const logo = $('priceImportLogo').files?.[0];
    if (logo) issuerProfile.logoUrl = await uploadPriceListLogo(id, logo);
    await updatePriceList(id, { issuerProfile, commercialInfo });
  } catch (err) {
    console.error('No se pudo completar la identidad de la lista', err);
    toast('La lista se importó, pero no se pudo guardar toda la identidad de la empresa.', 'error');
  }

  $('priceImportDialog').close();
  ui.quotesView = 'lists';
  ui.priceListId = id;
  render();
  toast(`Lista "${name}" importada con ${priceImport.items.length} servicios.`);
}

function renderPriceBrandLogo(url = '') {
  const root = $('priceBrandLogoPreview');
  if (!root) return;
  root.innerHTML = url
    ? `<img src="${escapeHtml(url)}" alt="Logo de la empresa" />`
    : '<span>LOGO</span>';
}

function openPriceBrand(id) {
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  const list = getPriceList(id);
  if (!list) return;
  const issuer = list.issuerProfile || {};
  $('priceBrandListId').value = list.id;
  $('priceBrandSubtitle').textContent = `Lista “${list.name}” · identidad que aparecerá en sus cotizaciones.`;
  $('priceBrandLogo').value = '';
  $('priceBrandCommercialName').value = issuer.commercialName || '';
  $('priceBrandLegalName').value = issuer.legalName || '';
  $('priceBrandRut').value = issuer.rut || '';
  $('priceBrandPhone').value = issuer.phone || '';
  $('priceBrandEmail').value = issuer.email || '';
  $('priceBrandWebsite').value = issuer.website || '';
  $('priceBrandAddress').value = issuer.address || '';
  $('priceBrandCommercialInfo').value = (list.commercialInfo?.length ? list.commercialInfo : DEFAULT_QUOTE_COMMERCIAL_INFO).join('\n');
  renderPriceBrandLogo(issuer.logoUrl || '');
  $('priceBrandDialog').showModal();
}

async function submitPriceBrand(e) {
  e.preventDefault();
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  const id = $('priceBrandListId').value;
  const list = getPriceList(id);
  if (!list) return;
  const submit = e.submitter;
  if (submit) submit.disabled = true;
  try {
    const issuerProfile = issuerProfileFromFields('priceBrand');
    issuerProfile.logoUrl = list.issuerProfile?.logoUrl || '';
    const logo = $('priceBrandLogo').files?.[0];
    if (logo) issuerProfile.logoUrl = await uploadPriceListLogo(id, logo);
    const commercialInfo = commercialInfoLines($('priceBrandCommercialInfo').value);
    if (!(await updatePriceList(id, { issuerProfile, commercialInfo }))) return;
    $('priceBrandDialog').close();
    render();
    toast('Empresa emisora actualizada.');
  } catch (err) {
    toast(err.message || 'No se pudo guardar la empresa emisora.', 'error');
  } finally {
    if (submit?.isConnected) submit.disabled = false;
  }
}

function handlePriceBrandLogoChange() {
  const file = $('priceBrandLogo').files?.[0];
  if (!file) {
    const list = getPriceList($('priceBrandListId').value);
    renderPriceBrandLogo(list?.issuerProfile?.logoUrl || '');
    return;
  }
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
    $('priceBrandLogo').value = '';
    return toast('El logo debe ser PNG, JPG o WEBP.', 'error');
  }
  if (file.size > 2 * 1024 * 1024) {
    $('priceBrandLogo').value = '';
    return toast('El logo no puede superar 2 MB.', 'error');
  }
  const url = URL.createObjectURL(file);
  renderPriceBrandLogo(url);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function openPriceItem(listId, itemId = '') {
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  ensurePriceItemDescription();
  const item = itemId ? getPriceListItem(itemId) : null;
  const list = getPriceList(item?.priceListId || listId);
  if (!list) return;
  $('priceItemDialogTitle').textContent = item ? 'Editar servicio' : 'Nuevo servicio';
  $('priceItemDialogSubtitle').textContent = `Lista "${list.name}"`;
  $('priceItemPriceLabel').textContent = isDefenderCode(item?.code) ? 'Valor en UF, por todo el contrato' : `Precio ${list.currency}`;
  $('priceItemId').value = item?.id || '';
  $('priceItemListId').value = list.id;
  $('priceItemCode').value = item?.code || '';
  $('priceItemName').value = item?.name || '';
  $('priceItemDescription').value = item?.description || '';
  $('priceItemPrice').value = item ? defenderBasePrice(item) : '';
  $('priceItemCostField').hidden = list.product !== 'neoff';
  $('priceItemCost').value = item?.costEstimateClp ?? '';
  if (list.product === 'neoff') $('priceItemPriceLabel').textContent = 'Precio de venta ' + list.currency + ' (0 = pendiente)';
  // El código identifica el concepto en el cálculo de Defender.
  $('priceItemCode').readOnly = isDefenderCode(item?.code);
  $('priceItemPeriodicity').value = item?.periodicity || 'mensual';
  $('priceItemCategory').value = item?.category || '';
  $('priceItemActive').checked = item ? item.active : true;
  $('priceItemDialog').showModal();
}

async function savePriceListPrices() {
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  const changes = [];
  for (const input of document.querySelectorAll('[data-price-item]')) {
    const text = input.value.trim();
    const base = Number(text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text);
    if (!text || !Number.isFinite(base) || base < 0) { input.focus(); return toast('Hay un precio que no es válido.', 'error'); }
    if (Math.abs(base - Number(input.dataset.priceWas)) > 0.0000001) changes.push({ id: input.dataset.priceItem, base });
  }
  if (changes.length && !(await updatePriceListPrices(changes))) return;
  ui.priceEdit = '';
  render();
  toast(changes.length ? `${changes.length === 1 ? 'Precio guardado' : `${changes.length} precios guardados`}. Las cotizaciones existentes no cambian.` : 'No cambiaste ningún precio.');
}

async function submitPriceItem(e) {
  e.preventDefault();
  if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
  ensurePriceItemDescription();
  const code = $('priceItemCode').value.trim();
  const name = $('priceItemName').value.trim();
  const price = $('priceItemPrice').value;
  const cost = $('priceItemCost').value.trim();
  if (!$('priceItemCostField').hidden && cost !== '' && (!Number.isFinite(Number(cost)) || Number(cost)<0)) return toast('Ingresa un costo interno válido.', 'error');
  if (!code || !name) return toast('Código y nombre son obligatorios.', 'error');
  if (price === '' || Number(price) < 0) return toast('Ingresa un precio válido.', 'error');
  const saved = await savePriceListItem({
    id: $('priceItemId').value || undefined,
    priceListId: $('priceItemListId').value,
    code,
    name,
    description: $('priceItemDescription').value.trim(),
    price: defenderListPrice(code, Number(price)),
    ...($('priceItemCostField').hidden ? {} : {costEstimateClp:cost === '' ? null : Number(cost)}),
    periodicity: $('priceItemPeriodicity').value,
    category: $('priceItemCategory').value.trim(),
    active: $('priceItemActive').checked
  });
  if (!saved) return;
  $('priceItemDialog').close();
  toast('Servicio guardado.');
}

/* ---------- Acceso ---------- */

let authMode = 'signin';

function renderAuthMode() {
  // Con el registro cerrado, las cuentas las crea un administrador: se esconde la
  // opción de crear cuenta en vez de dejar un botón que terminaría en error.
  const signup = CFG.allowSignup !== false && authMode === 'signup';
  $('authToggleMode').hidden = CFG.allowSignup === false;
  $('authTitle').textContent = signup ? 'Crear cuenta' : 'Iniciar sesión';
  $('authSubtitle').textContent = signup ? 'Regístrate con tu correo.' : 'Entra con tu correo y contraseña.';
  $('authNameField').hidden = !signup;
  $('authSubmitBtn').textContent = signup ? 'Crear cuenta' : 'Entrar';
  $('authToggleMode').textContent = signup ? '¿Ya tienes cuenta? Inicia sesión' : '¿No tienes cuenta? Crear una';
  $('authError').hidden = true;
}

async function submitAuth(e) {
  e.preventDefault();
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  $('authError').hidden = true;
  $('authSubmitBtn').disabled = true;
  try {
    if (authMode === 'signup') {
      await signUp(email, password, $('authName').value.trim());
      toast('Cuenta creada. Un súper administrador debe activarla antes de usar el CRM.');
    } else {
      await signIn(email, password);
    }
  } catch (err) {
    $('authError').textContent = err.message || 'No se pudo completar la operación.';
    $('authError').hidden = false;
  } finally {
    $('authSubmitBtn').disabled = false;
  }
}

function bindPasswordRecovery() {
  const trigger = $('authForgot');
  if (!trigger || $('forgotPasswordDialog')) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'forgotPasswordDialog';
  dialog.className = 'modal';
  dialog.dataset.keepOpen = 'true';
  dialog.setAttribute('aria-labelledby', 'forgotPasswordTitle');
  dialog.innerHTML = `
    <form id="forgotPasswordForm" class="modal-card narrow" novalidate>
      <div class="modal-head"><div>
        <h2 id="forgotPasswordTitle">Recuperar contraseña</h2>
        <p>Ingresa el correo de tu cuenta del CRM. Te enviaremos un enlace para crear una nueva contraseña.</p>
      </div></div>
      <div class="form-grid">
        <label class="span-2">Correo electrónico
          <input id="forgotPasswordEmail" type="email" autocomplete="email" required />
        </label>
        <p id="forgotPasswordError" class="auth-error span-2" role="alert" hidden></p>
        <p id="forgotPasswordStatus" class="muted span-2" role="status" aria-live="polite" hidden></p>
      </div>
      <div class="modal-actions">
        <button id="forgotPasswordBack" type="button" class="secondary-btn">Volver</button>
        <button id="forgotPasswordSend" type="submit" class="primary-btn">Enviar enlace</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const form = $('forgotPasswordForm');
  const email = $('forgotPasswordEmail');
  const errorBox = $('forgotPasswordError');
  const status = $('forgotPasswordStatus');
  const send = $('forgotPasswordSend');
  const back = $('forgotPasswordBack');
  let busy = false;
  let completed = false;
  function clearMessages() {
    errorBox.hidden = true;
    errorBox.textContent = '';
    status.hidden = true;
    status.textContent = '';
  }
  function showError(message) {
    status.hidden = true;
    errorBox.textContent = message;
    errorBox.hidden = false;
  }
  trigger.addEventListener('click', () => {
    if (dialog.open) return;
    completed = false;
    clearMessages();
    email.value = $('authEmail').value.trim();
    email.disabled = false;
    send.disabled = false;
    send.hidden = false;
    send.textContent = 'Enviar enlace';
    back.textContent = 'Volver';
    dialog.showModal();
    email.focus();
  });
  back.addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', ev => { if (busy) ev.preventDefault(); });
  dialog.addEventListener('close', () => trigger.focus());
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (busy || completed) return;
    clearMessages();
    email.value = email.value.trim();
    if (!email.validity.valid) {
      showError('Ingresa un correo electrónico válido.');
      email.focus();
      return;
    }
    busy = true;
    send.disabled = true;
    back.disabled = true;
    email.disabled = true;
    send.textContent = 'Enviando…';
    status.textContent = 'Procesando solicitud de recuperación…';
    status.hidden = false;
    try {
      await resetPassword(email.value);
      completed = true;
      $('authEmail').value = email.value;
      status.textContent = 'Solicitud recibida. Si el correo está asociado a una cuenta, recibirás un enlace para restablecer tu contraseña. Revisa también correo no deseado.';
      send.hidden = true;
      back.textContent = 'Volver al inicio de sesión';
      back.focus();
    } catch (err) {
      const code = String(err?.code || '');
      const message = String(err?.message || '');
      if (err?.status === 429 || /rate.limit|over_email_send_rate_limit|security purposes|too many requests/i.test(code + ' ' + message)) {
        showError('Se alcanzó el límite de envíos. Espera unos minutos antes de volver a solicitar un enlace.');
      } else if (/redirect|redirect_to/i.test(code + ' ' + message)) {
        showError('No se pudo generar el enlace de recuperación. Contacta al administrador del CRM.');
      } else {
        showError('No se pudo procesar la solicitud. Verifica tu conexión e inténtalo nuevamente. Si el problema continúa, contacta al administrador.');
      }
    } finally {
      busy = false;
      back.disabled = false;
      email.disabled = completed;
      send.disabled = completed;
      send.textContent = 'Enviar enlace';
      if (completed) back.focus();
    }
  });
}

async function submitAccessPassword(ev) {
  ev.preventDefault();
  const pass = $('accessPassword').value;
  const confirmPass = $('accessPasswordConfirm').value;
  if (pass.length < 6) return toast('La contraseña debe tener al menos 6 caracteres.', 'error');
  if (pass !== confirmPass) return toast('Las contraseñas no coinciden.', 'error');

  const btn = $('accessPasswordSubmit');
  btn.disabled = true;
  btn.textContent = 'Guardando…';
  try {
    const { error } = await supabase.auth.updateUser({ password: pass });
    if (error) throw error;
    session.recovery = false;
    $('accessPasswordDialog').close();
    $('accessPasswordForm').reset();
    toast('Contraseña definida. Tu acceso está listo.');
  } catch (err) {
    toast(err.message || 'No se pudo guardar la contraseña.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar contraseña';
  }
}

/* ---------- Acciones delegadas ---------- */

function setFichaTaskStep(step) {
  const flow = document.querySelector('[data-task-flow="ficha"]');
  if (!flow) return;
  flow.querySelectorAll('[data-flow-step]').forEach((panel) => {
    const active = Number(panel.dataset.flowStep) === step;
    panel.hidden = !active;
    panel.classList.toggle('is-active', active);
  });
  flow.querySelectorAll('[data-flow-indicator]').forEach((node) => {
    const n = Number(node.dataset.flowIndicator);
    node.classList.toggle('is-active', n === step);
    node.classList.toggle('is-done', n < step);
  });
}

function continueFichaTask() {
  if (fichaTaskSaving.has(detailLeadId)) return;
  setFichaTaskStep(2);
  setTimeout(() => $('fichaNextAction')?.focus(), 60);
}

async function finishFichaTask(id, { withoutNext = false } = {}) {
  if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
  if (!canEditLeadLocally(id)) return toast('Solo puedes cerrar gestiones de oportunidades asignadas a ti.', 'error');
  if (fichaTaskSaving.has(id)) return;
  const task = taskOf(getLead(id));
  const flow = document.querySelector('[data-task-flow="ficha"]');
  if (!task || detailLeadId !== id || !flow || flow.dataset.taskSignature !== JSON.stringify([id, task.type, task.note, task.date])) {
    refreshDetailIfOpen();
    return toast('La tarea pendiente cambió. Revisa la ficha actualizada.', 'error');
  }

  const result = $('fichaResult')?.value.trim() || 'Gestión marcada como realizada.';
  const actualType = $('fichaActualType')?.value || task.type || 'Actividad';
  const nextType = withoutNext ? '' : taskTypeValue('ficha');
  const nextAction = withoutNext ? '' : ($('fichaNextAction')?.value.trim() || '');
  const nextDate = withoutNext ? '' : ($('fichaNextDate')?.value || '');

  if (!withoutNext && !nextType && !nextAction) return toast('Define la siguiente acción o selecciona “Solo marcar como realizada”.', 'error');
  if (!withoutNext && !nextDate) return toast('Elige la fecha de la siguiente acción.', 'error');

  fichaTaskSaving.add(id);
  const controls = [...flow.querySelectorAll('button, textarea, input, select')].filter(el => !el.disabled);
  controls.forEach(el => { el.disabled = true; });
  flow.setAttribute('aria-busy', 'true');
  let closed;
  try {
    closed = await completeTaskAtomic(id, {
      type: actualType,
      date: localDateTimeInput(),
      result,
      nextType,
      nextAction,
      nextDate
    });
  } finally {
    fichaTaskSaving.delete(id);
    controls.forEach(el => { el.disabled = false; });
    flow.removeAttribute('aria-busy');
  }
  if (!closed) return;
  refreshDetailIfOpen();
  toast(withoutNext ? 'Tarea realizada. Registrada en Actividad.' : 'Tarea realizada y siguiente acción agendada.');
}

function teamRedirectTo() {
  return CFG.publicUrl || `${window.location.origin}${window.location.pathname}`;
}

async function teamRequest(body) {
  const { data, error } = await supabase.functions.invoke('team', {
    body: { ...body, redirectTo: body.redirectTo || teamRedirectTo() }
  });
  if (error) {
    let message = error.message || 'No se pudo completar la operación.';
    try {
      const payload = await error.context?.json?.();
      message = payload?.message || payload?.error || message;
    } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.message || data.error);
  return data || {};
}

function teamRoleDescription(role) {
  return USER_ROLES.find((r) => r.id === role)?.detail || '';
}

function refreshTeamRoleDetail() {
  const role = $('teamRole')?.value || 'comercial';
  const detail = $('teamRoleDetail');
  if (!detail) return;
  detail.innerHTML = `<strong>${escapeHtml(USER_ROLES.find((r) => r.id === role)?.label || role)}</strong><span>${escapeHtml(teamRoleDescription(role))}</span>`;
}

function renderTeamModuleChecks(selected = USER_MODULES.map((module) => module.id)) {
  const host = $('teamModuleChecks');
  if (!host) return;
  const active = new Set(selected);
  host.innerHTML = USER_MODULES.map((module) => `
    <label class="team-module-option">
      <input type="checkbox" value="${module.id}" ${active.has(module.id) ? 'checked' : ''}>
      <span>
        <strong>${escapeHtml(module.label)}</strong>
        <small>${escapeHtml(module.detail)}</small>
      </span>
    </label>`).join('');
}

function selectedTeamModules() {
  return [...document.querySelectorAll('#teamModuleChecks input:checked')].map((input) => input.value);
}

function refreshTeamTemplateSetup() {
  const setup = $('teamTemplateSetup');
  if (!setup) return;
  setup.hidden = !isSuper();
  const brands = $('teamTemplateBrands');
  if (brands) brands.hidden = $('teamTemplateMode')?.value !== 'specific';
}

function openTeamAdd() {
  if (!isAdmin()) return toast('No tienes permiso para administrar el equipo.', 'error');
  $('teamAddForm').reset();
  const allowed = USER_ROLES.filter((r) => isSuper() || ['comercial', 'visita'].includes(r.id));
  $('teamRole').innerHTML = allowed
    .map((r) => `<option value="${r.id}" ${r.id === 'comercial' ? 'selected' : ''}>${escapeHtml(r.label)}</option>`)
    .join('');
  if ($('teamTemplateMode')) $('teamTemplateMode').value = 'none';
  if ($('teamTemplateNeoff')) $('teamTemplateNeoff').checked = false;
  renderTeamModuleChecks();
  refreshTeamRoleDetail();
  refreshTeamTemplateSetup();
  $('teamAddDialog').showModal();
}

function showTeamAccessResult(data, { name = '', email = '', resend = false, templateSummary = null } = {}) {
  $('teamAccessTitle').textContent = 'Acceso listo';
  $('teamAccessSubtitle').textContent = [name, email].filter(Boolean).join(' · ');
  const fallback = $('teamAccessFallback');
  const status = $('teamAccessStatus');
  const link = String(data?.access_link || '');
  const emailError = String(data?.email_error || '');
  const rateLimited = /rate limit|too many requests|429/i.test(emailError);

  if (data?.email_sent) {
    status.className = 'notice success-notice';
    status.innerHTML = '<strong>Correo enviado.</strong><span>La persona recibirá el enlace para definir su contraseña.</span>';
    fallback.hidden = true;
    $('teamAccessLink').value = '';
  } else if (link) {
    status.className = 'notice warning-notice';
    status.innerHTML = rateLimited
      ? '<strong>El correo no pudo enviarse en este momento.</strong><span>La cuenta ya está creada. Comparte el enlace de acceso de un solo uso.</span>'
      : '<strong>El correo no pudo enviarse.</strong><span>La cuenta ya está creada. Comparte el enlace de acceso de un solo uso.</span>';
    $('teamAccessLink').value = link;
    fallback.hidden = false;
  } else {
    status.className = 'notice warning-notice';
    status.innerHTML = '<strong>La cuenta fue creada, pero falta entregar el acceso.</strong><span>Vuelve a intentar desde Usuarios y permisos.</span>';
    fallback.hidden = true;
  }

  const templateStatus = $('teamAccessTemplateStatus');
  if (templateStatus) {
    if (templateSummary?.error) {
      templateStatus.hidden = false;
      templateStatus.className = 'notice warning-notice team-access-template-status';
      templateStatus.innerHTML = '<strong>Las plantillas no pudieron completarse.</strong><span>La cuenta de usuario sí quedó creada.</span>';
    } else if (Number(templateSummary?.created || 0) > 0) {
      templateStatus.hidden = false;
      templateStatus.className = 'notice success-notice team-access-template-status';
      templateStatus.innerHTML = `<strong>Plantillas listas.</strong><span>Se agregaron ${Number(templateSummary.created)} nuevas.</span>`;
    } else {
      templateStatus.hidden = true;
      templateStatus.innerHTML = '';
    }
  }

  if ($('teamAccessDialog').open) $('teamAccessDialog').close();
  $('teamAccessDialog').showModal();
}

async function submitTeamAdd(ev) {
  ev.preventDefault();
  if (!isAdmin()) return toast('No tienes permiso para administrar el equipo.', 'error');
  const name = $('teamName').value.trim();
  const email = $('teamEmail').value.trim();
  const phone = $('teamPhone').value.trim();
  const role = $('teamRole').value;
  const modules = selectedTeamModules();

  if (!name) return toast('Escribe el nombre.', 'error');
  if (!email.includes('@')) return toast('Escribe un correo válido.', 'error');

  let templatePackages = [];
  if (isSuper()) {
    const mode = $('teamTemplateMode')?.value || 'none';
    if (mode === 'general') templatePackages = ['general'];
    if (mode === 'specific') {
      templatePackages = [
        $('teamTemplateNeoff')?.checked ? 'neoff' : ''
      ].filter(Boolean);
      if (!templatePackages.length) return toast('Selecciona NEOFF.', 'error');
    }
  }

  const submit = $('teamAddSubmit');
  submit.disabled = true;
  submit.textContent = 'Creando…';
  try {
    const data = await teamRequest({ action: 'create', name, email, phone, role, modules });
    let templateSummary = null;
    if (templatePackages.length) {
      submit.textContent = 'Cargando plantillas…';
      try {
        templateSummary = await installTemplatePackages(templatePackages);
      } catch (templateError) {
        templateSummary = {
          created: 0,
          skipped: 0,
          error: templateError?.message || 'No se pudieron cargar las plantillas.'
        };
      }
    }
    $('teamAddDialog').close();
    await hydrate();
    if (ui.view === 'settings') render();
    showTeamAccessResult(data, { name, email, templateSummary });
  } catch (err) {
    toast(err.message || 'No se pudo crear la persona.', 'error');
  } finally {
    submit.disabled = false;
    submit.textContent = 'Crear e invitar';
  }
}

const ACTIONS = {
  'new-lead': () => openLead(),
  'edit-lead': (id) => openLead(id),
  'open-detail': (id) => openDetail(id),
  'open-discovery': (id) => openDiscovery(id),
  'new-activity': (id) => openActivity(id),
  'activity-date-preset': (id, btn) => setActivityDatePreset(btn.dataset.value),
  'edit-activity': (id) => {
    const act = getActivity(id);
    if (act?.task || act?.system) return toast('Los movimientos del historial no se pueden editar.', 'error');
    editActivity(id);
  },
  'move-stage': (id) => openStage(id),
  'pipeline-owner': async (id) => {
    ui.pipelineFilters.owner = id;
    ui.pipelineFilters.query = '';
    ui.pipelineFilters.stage = '';
    render();
    saveNavigationLocation();
    if (!isAdmin() && id !== session.user?.id) await hydrate();
  },
  'pipeline-view-kanban': () => {
    ui.pipelineView = 'kanban';
    render();
  },
  'pipeline-view-list': () => {
    ui.pipelineView = 'list';
    render();
  },
  'export-pipeline-csv': () => {
    if (!isAdmin() && ui.pipelineFilters.owner !== session.user?.id) return toast('El embudo compartido es solo de consulta.', 'error');
    exportPipelineCsv();
  },
  'tasks-tab': (id, btn) => {
    ui.taskTab = btn.dataset.tab;
    render();
  },
  'complete-task': (id) => openComplete(id),
  'ficha-task-continue': () => continueFichaTask(),
  'ficha-task-back': () => setFichaTaskStep(1),
  'ficha-task-close-no-next': (id) => finishFichaTask(id, { withoutNext: true }),
  'complete-task-inline': (id) => finishFichaTask(id),
  'reschedule-task': (id) => openTask(id),
  'set-task-type': (id, btn) => {
    const prefix = btn.dataset.taskType;
    setTaskType(prefix, taskTypeValue(prefix) === btn.dataset.value ? '' : btn.dataset.value);
  },
  'pipeline-sort': (id, btn) => {
    const key = btn.dataset.key;
    ui.pipelineSort = { key, dir: ui.pipelineSort.key === key && ui.pipelineSort.dir === 'asc' ? 'desc' : 'asc' };
    render();
  },
  'open-manage': () => openManage(),
  'open-chilecompra': async (id, btn) => {
    if (!canAccessView('chilecompra')) return toast('Este módulo no está habilitado para tu perfil.', 'error');
    const mod = await import('./chilecompra.js');
    ui.view = 'chilecompra';
    const { chilecompraState } = mod;
    const query = String(btn?.dataset.query || '').trim();
    chilecompraState.query = query;
    chilecompraState.results = [];
    chilecompraState.selectedId = '';
    chilecompraState.selectedCampaignId = btn?.dataset.campaign || '';
    chilecompraState.tab = btn?.dataset.campaign ? 'coincidencias' : (query ? 'buscar' : (btn?.dataset.ccTab || 'resumen'));
    navigationInteractionVersion++;
    render();
    document.querySelectorAll('.nav-item').forEach((x) => x.classList.toggle('active', x.dataset.view === 'chilecompra'));
    if (query) await mod.runTraditionalSearch(query);
  },
  'qualify-lead': async (id) => {
    if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
    const lead = getLead(id);
    if (lead && !canEditLeadLocally(lead)) return toast('Solo puedes calificar oportunidades asignadas a ti.', 'error');
    if (!lead) return;
    if (await setStage(id, 'Contactado')) toast(`${lead.company} calificado → Contactado.`);
  },
  'add-contact': (id) => openContact(id),
  'edit-contact': (id, btn) => openContact(id, btn.dataset.contact),
  'delete-contact': async (id, btn) => {
    if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
    if (!canEditLeadLocally(id)) return toast('Solo puedes gestionar contactos de oportunidades asignadas a ti.', 'error');
    if (confirm('¿Eliminar este contacto?') && await deleteContact(id, btn.dataset.contact)) toast('Contacto eliminado.');
  },
  'call-contact': (id, btn) => {
    const lead = getLead(id);
    const contact = findContact(lead, btn.dataset.contact);
    if (!contact?.phone) return toast('Ese contacto no tiene teléfono.', 'error');
    trackCall(id, btn.dataset.contact || '');
    openExternal(`tel:${contact.phone.replace(/[^\d+]/g, '')}`);
  },
  'call-token-create': async () => {
    if (callSetup().info?.active && !confirm('La llave actual dejará de funcionar y habrá que pegar la nueva en el teléfono. ¿Continuar?')) return;
    if (await createCallToken()) render();
  },
  'call-token-disable': async () => {
    if (!confirm('¿Dejar de recibir avisos de llamadas desde tu teléfono?')) return;
    if (await disableCallToken()) render();
  },
  'copy-call-config': async (id) => {
    const setup = callSetup();
    try {
      await navigator.clipboard.writeText(id === 'body' ? setup.body : setup.url);
      toast('Copiado.');
    } catch {
      toast('No se pudo copiar. Mantén presionado el texto para copiarlo.', 'error');
    }
  },
  'open-whatsapp': (id, btn) => openComm(id, btn.dataset.contact, 'whatsapp'),
  'open-email': (id, btn) => openComm(id, btn.dataset.contact, 'email'),
  'remarketing-email': (id, btn) => openComm(id, 'primary', 'email', btn.dataset.template),
  'delete-activity': async (id) => {
    if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
    const act = getActivity(id);
    if (act?.task || act?.system) return toast('Los movimientos del historial no se pueden eliminar.', 'error');
    if (act?.leadId && !canEditLeadLocally(act.leadId)) return toast('Solo puedes eliminar actividad de oportunidades asignadas a ti.', 'error');
    if (confirm('¿Eliminar esta actividad?')) {
      if (await deleteActivity(id)) toast('Actividad eliminada.');
    }
  },
  'delete-lead': async (id) => {
    if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
    if (!canEditLeadLocally(id)) return toast('Solo puedes eliminar oportunidades asignadas a ti.', 'error');
    const lead = getLead(id);
    if (!lead) return;
    if (confirm(`¿Eliminar "${lead.company}" con su levantamiento, actividades y cotizaciones?`)) {
      if (!(await deleteLead(id))) return;
      if ($('detailDialog').open) $('detailDialog').close();
      toast('Oportunidad eliminada.');
    }
  },
  'new-template': (_id, btn) => openTemplateCreate(btn?.dataset.personal === 'true'),
  'duplicate-personal-template': async (id) => {
    if (isReadOnly()) return;
    const t = state.templates.find(x => x.id === id);
    if (!t || t.ownerId) return;
    const record = await addTemplate({ name: t.name + ' (personal)', channel: t.channel, subject: t.subject, body: t.body, personal: true });
    if (record) { ui.templateOpen = record.id; render(); toast('Plantilla personal creada.'); }
  },
  'template-packages': () => openTemplatePackDialog(),
  'save-template': async (id) => {
    if (!canEditTemplate(state.templates.find(t => t.id === id))) return toast('Esta plantilla es de solo lectura.', 'error');
    const draft = templateDraft(id);
    if (!draft) return;
    if (!draft.name.trim()) return toast('El nombre de la plantilla es obligatorio.', 'error');
    const saved = await saveTemplate(id, {
      name: draft.name.trim(),
      channel: draft.channel || 'both',
      subject: draft.subject.trim(),
      body: draft.body
    });
    if (saved) toast('Plantilla guardada.');
  },
  'delete-template': async (id) => {
    if (!canEditTemplate(state.templates.find(t => t.id === id))) return toast('Esta plantilla es de solo lectura.', 'error');
    if (!confirm('¿Eliminar esta plantilla?')) return;
    if (await deleteTemplate(id)) toast('Plantilla eliminada.');
  },
  'insert-var': (id, btn) => insertVariable(id, btn.dataset.var),
  'back-to-pipeline': async (id) => {
    if (isReadOnly()) return toast('Tu perfil es de solo lectura.', 'error');
    const lead = getLead(id);
    if (!lead) return;
    if (!canEditLeadLocally(lead)) return toast('Solo puedes gestionar oportunidades asignadas a ti.', 'error');
    if (await setStage(id, 'Contactado')) toast(`${lead.company} volvió al embudo comercial.`);
  },
  'save-profile': async () => {
    if (await saveProfile({ name: $('profileName').value.trim(), phone: $('profilePhone').value.trim() })) toast('Datos guardados.');
  },
  'save-mobile-navigation': async () => {
    const mode = document.querySelector('[name="mobileNavMode"]:checked')?.value === 'bottom' ? 'bottom' : 'drawer';
    const position = $('mobileMenuPosition')?.value === 'right' ? 'right' : 'left';
    const favorites = [...document.querySelectorAll('[data-mobile-nav-favorite]')].map((select) => select.value).filter(Boolean);

    if (mode === 'bottom') {
      if (favorites.length !== 4) return toast('Selecciona cuatro accesos rápidos.', 'error');
      if (new Set(favorites).size !== favorites.length) return toast('No repitas un módulo en la barra inferior.', 'error');
      const allowed = new Set(Array.isArray(state.me?.moduleAccess) && state.me.moduleAccess.length
        ? state.me.moduleAccess
        : USER_MODULES.map((module) => module.id));
      if (favorites.some((id) => !allowed.has(id))) return toast('Uno de los accesos no está habilitado para tu usuario.', 'error');
    }

    const patch = { mobileNavMode: mode, mobileMenuPosition: position };
    if (favorites.length) patch.bottomNav = favorites.slice(0, 4);
    if (await saveProfile(patch)) {
      render();
      toast(mode === 'bottom' ? 'Barra inferior activada.' : 'Menú hamburguesa activado.');
    }
  },
  'save-bottom-nav': async () => {
    const selects = [...document.querySelectorAll('[data-bottom-nav-select]')];
    const values = selects.map((select) => select.value).filter(Boolean);
    if (!values.length) return toast('Selecciona al menos un acceso para la barra inferior.', 'error');
    if (new Set(values).size !== values.length) return toast('No repitas un módulo en la barra inferior.', 'error');

    const allowed = new Set(Array.isArray(state.me?.moduleAccess)
      ? state.me.moduleAccess
      : USER_MODULES.map((module) => module.id));
    if (values.some((id) => !allowed.has(id))) return toast('Uno de los módulos seleccionados no está habilitado para tu usuario.', 'error');

    if (await saveProfile({ bottomNav: values.slice(0, 4) })) {
      render();
      toast('Barra inferior actualizada.');
    }
  },
  'reset-bottom-nav': async () => {
    const allowed = new Set(Array.isArray(state.me?.moduleAccess)
      ? state.me.moduleAccess
      : USER_MODULES.map((module) => module.id));
    const values = DEFAULT_BOTTOM_NAV.filter((id) => allowed.has(id));
    USER_MODULES.forEach((module) => {
      if (values.length < 4 && allowed.has(module.id) && !values.includes(module.id)) values.push(module.id);
    });
    if (await saveProfile({ bottomNav: values.slice(0, 4) })) {
      render();
      toast('Se restauró la barra inferior predeterminada.');
    }
  },
  'settings-open': (id) => {
    ui.settingsSection = id || 'home';
    render();
  },
  'settings-home': () => {
    ui.settingsSection = 'home';
    render();
  },
  'open-help': () => document.querySelector('.nav-item[data-view="help"]')?.click(),
  'team-add': () => openTeamAdd(),
  'team-save-modules': async (id, btn) => {
    if (!isAdmin()) return toast('No tienes permiso para administrar accesos.', 'error');
    const card = btn.closest('.team-member-card');
    const modules = [...card.querySelectorAll('[data-team-module-profile]:checked')].map((input) => input.value);
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      await teamRequest({ action: 'set_modules', id, modules });
      await hydrate();
      applyNavigationAccess();
      ensureAccessibleView();
      if (ui.view === 'settings') render();
      toast('Módulos actualizados.');
    } catch (err) {
      toast(err.message || 'No se pudieron guardar los módulos.', 'error');
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = original;
      }
    }
  },
  'team-resend': async (id) => {
    if (!isAdmin()) return toast('No tienes permiso para administrar el equipo.', 'error');
    const person = state.team.find((u) => u.id === id);
    if (!person) return;
    const data = await teamRequest({ action: 'resend', id });
    showTeamAccessResult(data, { name: person.name, email: person.email, resend: true });
  },
  'team-toggle-active': async (id, btn) => {
    if (!isAdmin()) return toast('No tienes permiso para administrar el equipo.', 'error');
    const person = state.team.find((u) => u.id === id);
    if (!person) return;
    const active = btn.dataset.active === 'true';
    if (!active && !confirm(`¿Dar de baja a ${person.name || person.email}? Conservará todo su historial, pero dejará de tener acceso al CRM.`)) return;
    await teamRequest({ action: 'set_active', id, active });
    await hydrate();
    if (ui.view === 'settings') render();
    toast(active ? `${person.name} puede volver a entrar.` : `${person.name} quedó dado de baja.`);
  },
  'team-copy-link': async () => {
    const link = $('teamAccessLink')?.value || '';
    if (!link) return;
    if (await copyText(link)) toast('Enlace copiado.');
  },
  'install-pwa': () => installPwa(),
  'refresh-audit': () => hydrateAudit(),
  'change-password': async () => {
    const pass = $('newPassword').value;
    if (pass.length < 6) return toast('La contraseña debe tener al menos 6 caracteres.', 'error');
    const { supabase } = await import('./supabase.js');
    const { error } = await supabase.auth.updateUser({ password: pass });
    if (error) return toast(error.message, 'error');
    $('newPassword').value = '';
    toast('Contraseña actualizada.');
  },
  'sign-out': async () => {
    try {
      await signOut();
      try { sessionStorage.removeItem(NAVIGATION_STORAGE_KEY); } catch { /* sin almacenamiento */ }
      pendingSavedNavigation = null;
    } catch (err) {
      toast(`No se pudo cerrar la sesión: ${err.message}`, 'error');
    }
  },
  'load-demo': () => seedExample(),
  'clear-demo': () => resetAll(),
  'copy-template': async (id) => {
    const draft = templateDraft(id);
    if (!draft) return;
    const subject = fillTemplate(draft.subject, ui.templateLead);
    const body = fillTemplate(draft.body, ui.templateLead);
    const text = draft.channel === 'whatsapp' || !subject ? body : `${subject}\n\n${body}`;
    const ok = await copyText(text);
    toast(ok ? 'Mensaje copiado con los datos resueltos.' : 'No se pudo copiar.', ok ? 'info' : 'error');
  },
  'quote-product': (id) => {
    ui.quoteProduct = id;
    ui.quotesView = 'list';
    ui.quoteFilters = { status: '', query: '' };
    Object.assign(ui, { priceListId: '', priceEdit: '' });
    render();
  },
  'quote-filter': (status) => { ui.quoteFilters.status = status; render(); },
  'quotes-view-list': () => {
    Object.assign(ui, { quotesView: 'list', priceEdit: '' });
    render();
  },
  'quotes-view-lists': () => {
    ui.quotesView = 'lists';
    render();
  },
  'edit-price-list': (id) => { ui.priceEdit = id; render(); },
  'cancel-price-list': () => { ui.priceEdit = ''; render(); },
  'save-price-list': () => savePriceListPrices(),
  'view-price-list': (id) => {
    Object.assign(ui, { priceListId: id, priceEdit: '' });
    render();
  },
  'import-price-list': () => openPriceImport(),
  'download-price-list-xlsx': (id) => exportSinglePriceList(id, 'xlsx'),
  'download-price-list-csv': (id) => exportSinglePriceList(id, 'csv'),
  'edit-price-brand': (id) => openPriceBrand(id),
  'toggle-price-list': async (id) => {
    if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
    const list = getPriceList(id);
    if (!list) return;
    const archive = list.status === 'vigente';
    if (archive && !confirm(`¿Archivar "${list.name}"? No se podrá usar en cotizaciones nuevas; las existentes no cambian.`)) return;
    if (await updatePriceList(id, { status: archive ? 'archivada' : 'vigente' })) toast(archive ? 'Lista archivada.' : 'Lista reactivada.');
  },
  'set-default-price-list': async (id) => {
    if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
    const list = getPriceList(id);
    if (!list) return;
    if (await updatePriceList(id, { isDefault: true })) toast(`"${list.name}" es ahora la lista predefinida.`);
  },
  'delete-price-list': async (id) => {
    if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
    const list = getPriceList(id);
    if (!list) return;
    if (!confirm(`¿Eliminar la lista "${list.name}" con todos sus servicios?`)) return;
    if (await deletePriceList(id)) {
      if (ui.priceListId === id) ui.priceListId = '';
      toast('Lista eliminada.');
    }
  },
  'new-price-item': (id) => openPriceItem(id),
  'edit-price-item': (id) => openPriceItem('', id),
  'delete-price-item': async (id) => {
    if (!isAdmin()) return toast(ADMIN_ONLY_LISTS, 'error');
    const item = getPriceListItem(id);
    if (!item) return;
    if (!confirm(`¿Eliminar "${item.code} · ${item.name}" de la lista?`)) return;
    if (await deletePriceListItem(id)) toast('Servicio eliminado.');
  },
  'new-quote': (id, btn) => openQuoteEditor({ leadId: id || '', product: btn?.dataset.product || '' }),
  'edit-quote': (id) => openQuoteEditor({ mode: 'edit', quoteId: id }),
  'quote-new-version': (id) => openQuoteEditor({ mode: 'version', quoteId: id }),
  'new-quote-alternative': (id) => openQuoteEditor({ mode: 'alternative', quoteId: id }),
  ...quoteEditorActions,
  'view-quote': (id) => openQuoteView(id),
  'accept-quote': (id) => openQuoteAcceptance(id),
  'send-quote': (id) => openQuoteSend(id),
  'quote-mark-sent': (id) => changeQuoteStatus(id, 'enviada', 'Marcada como enviada. Desde ahora, Editar te ofrece crear una versión.'),
  'quote-back-draft': (id) => changeQuoteStatus(id, 'borrador', 'Volvió a borrador.'),
  'quote-reject': (id) => changeQuoteStatus(id, 'rechazada', 'Marcada como rechazada.'),
  'delete-quote': async (id) => {
    const q = getQuote(id);
    if (!canManageQuote(q)) return toast('No tienes permiso para eliminar esta cotización.', 'error');
    const ok = await askQuote({ title: `Eliminar la versión ${q.version} de ${q.number}`,
      body: [q.isCurrent ? 'La versión anterior vuelve a ser la vigente. No se puede deshacer.' : 'Las demás versiones no cambian. No se puede deshacer.'],
      options: [['si', 'Eliminar esta versión', 'danger-btn'], ['', 'Cancelar']] });
    if (!ok || !(await deleteQuote(id))) return;
    const current = versionsOf(q.rootId).find((v) => v.isCurrent);
    if (current && $('quoteViewDialog').open) openQuoteView(current.id); else refreshQuoteView();
    toast(`Versión ${q.version} eliminada.`);
  },
  'delete-quote-all': async (id) => {
    const q = getQuote(id);
    if (!canManageQuote(q)) return toast('No tienes permiso para eliminar esta cotización.', 'error');
    const n = versionsOf(q.rootId).length;
    const ok = await askQuote({ title: `Eliminar ${q.number}`,
      body: [`Se elimina la cotización de ${quoteCompany(q)} con ${n === 1 ? 'su única versión' : `sus ${n} versiones`}. No se puede deshacer.`],
      options: [['si', 'Eliminar', 'danger-btn'], ['', 'Cancelar']] });
    if (!ok || !(await deleteQuoteAll(id))) return;
    if ($('quoteViewDialog').open) $('quoteViewDialog').close();
    toast(`${q.number} eliminada.`);
  },
  'quote-price-list': (id) => exportSinglePriceList(getQuote(id)?.priceListId, 'xlsx'),
  'quote-pdf': async (id) => { const q = getQuote(id); if (q) { toast('Preparando el PDF…'); await downloadQuotePdf(quoteDocument(q)); } },
  'quote-word': async (id) => { const q = getQuote(id); if (q) await downloadQuoteWord(quoteDocument(q)); },
  'quote-excel': async (id) => { const q = getQuote(id); if (q) await downloadDefenderXlsx(quoteDocument(q), await ensureXlsx()); }
};

function dispatchAction(btn) {
  const action = ACTIONS[btn?.dataset.action];
  if (!action || btn.dataset.actionBusy === '1') return;

  let result;
  try {
    result = action(btn.dataset.id, btn);
  } catch (err) {
    console.error('Acción no completada', err);
    toast(err.message || 'No se pudo completar la acción.', 'error');
    return;
  }

  if (!result || typeof result.then !== 'function') return;
  btn.dataset.actionBusy = '1';
  btn.setAttribute('aria-disabled', 'true');
  if ('disabled' in btn) btn.disabled = true;
  Promise.resolve(result)
    .catch((err) => {
      console.error('Acción asíncrona no completada', err);
      toast(err.message || 'No se pudo completar la acción.', 'error');
    })
    .finally(() => {
      if (!btn.isConnected) return;
      delete btn.dataset.actionBusy;
      btn.removeAttribute('aria-disabled');
      if ('disabled' in btn) btn.disabled = false;
    });
}

function handleClick(ev) {
  const btn = ev.target.closest?.('[data-action]');
  if (!btn) return;
  dispatchAction(btn);
}

function handleKeydown(ev) {
  if (ev.key !== 'Enter' && ev.key !== ' ') return;
  const el = ev.target.closest?.('[data-action][role="button"]');
  if (!el) return;
  ev.preventDefault();
  dispatchAction(el);
}

function applyNavigationAccess() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const view = btn.dataset.view;
    if (!view) return;
    if (view === 'profile') {
      btn.hidden = true;
      return;
    }
    btn.hidden = !canAccessView(view);
  });
}

function ensureAccessibleView() {
  if (canAccessView(ui.view)) return;
  ui.view = firstAccessibleView();
  document.querySelectorAll('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === ui.view));
}

/* ---------- Controles de vista ---------- */

async function handleViewInput(ev) {
  const el = ev.target;
  if (el.matches?.('[name="mobileNavMode"]')) {
    if (ev.type !== 'change') return;
    const mode = document.querySelector('[name="mobileNavMode"]:checked')?.value === 'bottom' ? 'bottom' : 'drawer';
    const drawerSettings = $('mobileDrawerSettings');
    const bottomSettings = $('mobileBottomSettings');
    if (drawerSettings) drawerSettings.hidden = mode !== 'drawer';
    if (bottomSettings) bottomSettings.hidden = mode !== 'bottom';
    return;
  }

  if (el.matches?.('[data-bottom-nav-select]')) {
    if (ev.type !== 'change') return;
    const selects = [...document.querySelectorAll('[data-bottom-nav-select]')];
    const values = selects.map((select) => select.value);
    const duplicateValues = values.filter((value, index) => value && values.indexOf(value) !== index);
    selects.forEach((select) => {
      select.setCustomValidity(duplicateValues.includes(select.value) ? 'Este módulo ya está seleccionado.' : '');
    });

    const preview = $('profileBottomNavPreview');
    if (preview) {
      preview.querySelectorAll('[data-preview-view]').forEach((item, index) => {
        const id = values[index] || '';
        const module = USER_MODULES.find((row) => row.id === id);
        item.dataset.previewView = id;
        const icon = item.querySelector('.profile-bottom-nav-logo, .profile-bottom-nav-symbol');
        if (icon) {
          icon.className = id === 'chilecompra'
            ? 'profile-bottom-nav-logo profile-bottom-nav-logo--chilecompra'
            : `profile-bottom-nav-symbol profile-bottom-nav-symbol--${id}`;
        }
        const label = item.querySelector('small');
        if (label) label.textContent = module?.label || id;
      });
    }
    return;
  }

  if (el.matches?.('[data-template-preview-lead]')) {
    if (ev.type !== 'change') return;
    ui.templateLead = el.value;
    render();
    return;
  }

  const tplId = el.dataset.templateName || el.dataset.templateChannel || el.dataset.templateSubject || el.dataset.templateBody;
  if (tplId) return onTemplateEdit(tplId, el);

  if (el.matches?.('[data-team-role]')) {
    if (ev.type !== 'change') return;
    if (!isAdmin()) return render();
    const id = el.dataset.id;
    try {
      await teamRequest({ action: 'set_role', id, role: el.value });
      await hydrate();
      if (ui.view === 'settings') render();
      toast('Permiso actualizado.');
    } catch (err) {
      toast(err.message || 'No se pudo cambiar el permiso.', 'error');
      render();
    }
    return;
  }

  if (el.dataset.userField) {
    if (ev.type !== 'change') return;
    if (!isSuper()) return render();
    const saved = await updateUser(el.dataset.id, { [el.dataset.userField]: el.type === 'checkbox' ? el.checked : el.value });
    if (!saved) render();
    return;
  }

  const id = el.id;
  const value = el.type === 'checkbox' ? el.checked : el.value;
  const map = {
    chartA: () => (ui.chartA = value),
    chartB: () => (ui.chartB = value),
    leadQuery: () => (ui.leadFilters.query = value),
    leadOwner: () => (ui.leadFilters.owner = value),
    leadSort: () => (ui.leadFilters.sort = value),
    pipelineQuery: () => (ui.pipelineFilters.query = value),
    pipelineStage: () => (ui.pipelineFilters.stage = value),
    pipelineOwner: () => (ui.pipelineFilters.owner = value),
    templateLead: () => (ui.templateLead = value),
    templateChannel: () => (ui.templateChannel = value),
    quoteQuery: () => (ui.quoteFilters.query = value),
    auditQuery: () => (ui.auditFilters.query = value),
    auditEntity: () => (ui.auditFilters.entity = value),
    auditAction: () => (ui.auditFilters.action = value)
  };
  if (!map[id]) return;
  map[id]();
  render();
}

/* ---------- Auditoría de cambios ---------- */

const auditState = {
  entries: [],
  loading: false,
  schemaReady: true,
  loaded: false
};

const AUDIT_ENTITY_LABEL = {
  leads: 'Oportunidad',
  activities: 'Actividad',
  discoveries: 'Levantamiento',
  quotes: 'Cotización',
  price_lists: 'Lista de precios',
  price_list_items: 'Servicio de lista',
  hyperfocus_campaigns: 'Campaña Híper Foco',
  profiles: 'Usuario'
};

const AUDIT_ACTION_LABEL = {
  insert: 'Creó',
  update: 'Modificó',
  delete: 'Eliminó'
};

function auditSchemaMissing(error) {
  const msg = `${error?.code || ''} ${error?.message || ''}`.toLowerCase();
  return msg.includes('42p01') || msg.includes('pgrst205') || msg.includes('audit_log');
}

async function hydrateAudit() {
  if (!isAdmin()) {
    auditState.entries = [];
    auditState.loaded = false;
    return;
  }

  auditState.loading = true;
  if (ui.view === 'audit') render();

  try {
    const { data, error } = await supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      if (auditSchemaMissing(error)) {
        auditState.schemaReady = false;
        auditState.entries = [];
        auditState.loaded = true;
        return;
      }
      console.error('No se pudo cargar la auditoría', error);
      toast('No se pudo cargar la auditoría.', 'error');
      return;
    }

    auditState.schemaReady = true;
    auditState.entries = data || [];
    auditState.loaded = true;
  } catch (err) {
    console.error('No se pudo cargar la auditoría', err);
    toast('No se pudo cargar la auditoría.', 'error');
  } finally {
    auditState.loading = false;
    if (ui.view === 'audit') render();
  }
}

function auditEntityName(row) {
  const after = row.after_data || {};
  const before = row.before_data || {};
  const data = Object.keys(after).length ? after : before;

  const leadId = row.lead_id || data.lead_id || before.lead_id || after.lead_id || '';
  if (leadId) {
    const lead = getLead(leadId);
    if (lead?.company) return lead.company;
  }

  return data.company || data.name || data.email || data.client_snapshot?.company || row.entity_id || '';
}

function auditValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') {
    const text = JSON.stringify(value);
    return text.length > 180 ? text.slice(0, 177) + '…' : text;
  }
  const text = String(value);
  return text.length > 180 ? text.slice(0, 177) + '…' : text;
}

function auditChangeSummary(row) {
  if (row.action === 'insert') return 'Registro creado';
  if (row.action === 'delete') return 'Registro eliminado';

  const fields = row.changed_fields || [];
  if (!fields.length) return 'Sin campos visibles';
  return fields.slice(0, 6).join(', ') + (fields.length > 6 ? ` +${fields.length - 6}` : '');
}

function auditChangeDetails(row) {
  const fields = row.changed_fields || [];
  if (row.action !== 'update' || !fields.length) {
    return `<span class="muted">${escapeHtml(auditChangeSummary(row))}</span>`;
  }

  const before = row.before_data || {};
  const after = row.after_data || {};

  return `
    <details class="audit-diff">
      <summary>${escapeHtml(auditChangeSummary(row))}</summary>
      <div class="audit-diff-list">
        ${fields.map((field) => `
          <div>
            <strong>${escapeHtml(field)}</strong>
            <span class="audit-before">${escapeHtml(auditValue(before[field]))}</span>
            <span aria-hidden="true">→</span>
            <span class="audit-after">${escapeHtml(auditValue(after[field]))}</span>
          </div>`).join('')}
      </div>
    </details>`;
}

function filteredAuditEntries() {
  const filters = ui.auditFilters;
  const query = normalizeGlobalSearch(filters.query);

  return auditState.entries.filter((row) => {
    if (filters.entity && row.entity_type !== filters.entity) return false;
    if (filters.action && row.action !== filters.action) return false;
    if (!query) return true;

    const searchable = normalizeGlobalSearch([
      row.actor_name,
      AUDIT_ENTITY_LABEL[row.entity_type] || row.entity_type,
      AUDIT_ACTION_LABEL[row.action] || row.action,
      auditEntityName(row),
      ...(row.changed_fields || []),
      JSON.stringify(row.before_data || {}),
      JSON.stringify(row.after_data || {})
    ].join(' '));

    return searchable.includes(query);
  });
}

function renderAudit() {
  if (!isAdmin()) {
    return '<div class="card"><div class="card-body"><div class="empty"><strong>Acceso restringido</strong><p>La auditoría está disponible para administradores.</p></div></div></div>';
  }

  if (!auditState.schemaReady) {
    return '<div class="card"><div class="card-body"><div class="notice warn">Falta aplicar la migración <strong>supabase/0027_audit_log.sql</strong>.</div></div></div>';
  }

  if (auditState.loading && !auditState.loaded) {
    return '<div class="card"><div class="card-body"><div class="empty"><strong>Cargando auditoría…</strong></div></div></div>';
  }

  const rows = filteredAuditEntries();
  const entityOptions = Object.entries(AUDIT_ENTITY_LABEL)
    .map(([value, label]) =>
      `<option value="${escapeHtml(value)}" ${ui.auditFilters.entity === value ? 'selected' : ''}>${escapeHtml(label)}</option>`
    )
    .join('');

  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>Auditoría de cambios</h3>
          <div class="muted">Quién cambió qué, cuándo y sobre qué registro.</div>
        </div>
        <button class="small-btn" data-action="refresh-audit">Actualizar</button>
      </div>
      <div class="card-body">
        <div class="toolbar">
          <input id="auditQuery" placeholder="Buscar empresa, usuario, campo o valor…" value="${escapeHtml(ui.auditFilters.query)}" />
          <select id="auditEntity"><option value="">Todas las entidades</option>${entityOptions}</select>
          <select id="auditAction">
            <option value="">Todas las acciones</option>
            <option value="insert" ${ui.auditFilters.action === 'insert' ? 'selected' : ''}>Creó</option>
            <option value="update" ${ui.auditFilters.action === 'update' ? 'selected' : ''}>Modificó</option>
            <option value="delete" ${ui.auditFilters.action === 'delete' ? 'selected' : ''}>Eliminó</option>
          </select>
          <span class="toolbar-summary">${rows.length} de ${auditState.entries.length}</span>
        </div>

        ${rows.length
          ? `<div class="table-wrap"><table class="data-table audit-table">
              <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th>Registro</th><th>Cambios</th></tr></thead>
              <tbody>
                ${rows.map((row) => `<tr>
                  <td>${escapeHtml(fmtDateTime(row.created_at))}</td>
                  <td>${escapeHtml(row.actor_name || 'Sistema')}</td>
                  <td><span class="badge ${row.action === 'delete' ? 'danger' : row.action === 'insert' ? 'success' : ''}">${escapeHtml(AUDIT_ACTION_LABEL[row.action] || row.action)}</span></td>
                  <td>${escapeHtml(AUDIT_ENTITY_LABEL[row.entity_type] || row.entity_type)}</td>
                  <td>${escapeHtml(auditEntityName(row) || '—')}</td>
                  <td>${auditChangeDetails(row)}</td>
                </tr>`).join('')}
              </tbody>
            </table></div>`
          : '<div class="empty"><strong>Sin resultados</strong><p>No hay movimientos que coincidan con los filtros.</p></div>'}
      </div>
    </div>`;
}

/* ---------- Buscador global ---------- */

let globalSearchGeneration = 0;
let globalSearchTimer = null;

function normalizeGlobalSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
}

function localGlobalSearch(term) {
  const needle = normalizeGlobalSearch(term);
  if (!needle) return [];

  const results = [];

  state.leads.forEach((lead) => {
    const contacts = [
      lead.contact, lead.role, lead.email, lead.phone,
      ...(lead.contacts || []).flatMap((contact) => [contact.name, contact.role, contact.email, contact.phone])
    ];

    const searchable = normalizeGlobalSearch([
      lead.company, lead.rut, lead.industry, lead.source, lead.stage, lead.owner,
      lead.notes, lead.nextAction, ...contacts
    ].join(' '));

    if (!searchable.includes(needle)) return;

    results.push({
      key: `lead:${lead.id}`,
      kind: 'Oportunidad',
      title: lead.company,
      meta: [lead.rut ? `RUT ${lead.rut}` : '', lead.stage, lead.owner].filter(Boolean).join(' · '),
      action: 'open-detail',
      id: lead.id
    });
  });

  state.activities.forEach((activity) => {
    if (!activity.leadId) return;
    const searchable = normalizeGlobalSearch([
      activity.company, activity.type, activity.detail, activity.task, activity.owner
    ].join(' '));
    if (!searchable.includes(needle)) return;

    results.push({
      key: `activity:${activity.id}`,
      kind: 'Actividad',
      title: activity.company || 'Actividad',
      meta: [activity.type, activity.detail].filter(Boolean).join(' · '),
      action: 'open-detail',
      id: activity.leadId
    });
  });

  quoteState.quotes.forEach((quote) => {
    const lead = getLead(quote.leadId);
    const client = quote.client || {};
    const searchable = normalizeGlobalSearch([
      lead?.company, lead?.rut, client.company, client.rut, client.email,
      client.phone, client.contact, quote.number, quote.notes, quote.status, quote.total
    ].join(' '));
    if (!searchable.includes(needle)) return;

    results.push({
      key: `quote:${quote.id}`,
      kind: 'Cotización',
      title: `${lead?.company || client.company || 'Cotización'} · ${quote.number || ''} v${quote.version}`,
      meta: `${quote.status || 'Sin estado'} · ${fmtCurrency(quote.total, quote.currency)}`,
      action: 'view-quote',
      id: quote.id
    });
  });

  return results.slice(0, 18);
}

async function hyperFocusGlobalSearch(term, generation) {
  const value = String(term || '').trim();
  if (value.length < 3) return [];

  try {
    const [companyR, rutR] = await Promise.all([
      supabase
        .from('hyperfocus_records')
        .select('id,company,rut,status,existing_lead_id')
        .ilike('company', `%${value}%`)
        .limit(6),
      supabase
        .from('hyperfocus_records')
        .select('id,company,rut,status,existing_lead_id')
        .ilike('rut', `%${value}%`)
        .limit(6)
    ]);

    if (generation !== globalSearchGeneration) return null;
    if (companyR.error && rutR.error) return [];

    const unique = new Map();
    [...(companyR.data || []), ...(rutR.data || [])].forEach((row) => unique.set(row.id, row));

    return [...unique.values()].slice(0, 8).map((row) => ({
      key: `hf:${row.id}`,
      kind: 'Híper Foco',
      title: row.company,
      meta: [row.rut ? `RUT ${row.rut}` : '', row.status].filter(Boolean).join(' · '),
      action: row.existing_lead_id ? 'open-detail' : '',
      id: row.existing_lead_id || '',
      view: row.existing_lead_id ? '' : 'hyperfocus'
    }));
  } catch (err) {
    console.error('Búsqueda Híper Foco no disponible', err);
    return generation === globalSearchGeneration ? [] : null;
  }
}

function renderGlobalSearchResults(localRows, remoteRows = [], { loading = false } = {}) {
  const root = $('globalSearchResults');
  if (!root) return;

  const rows = [...localRows, ...(remoteRows || [])];
  if (!rows.length && loading) {
    root.innerHTML = '<div class="empty"><strong>Buscando también en Híper Foco…</strong></div>';
    return;
  }

  if (!rows.length) {
    root.innerHTML = '<div class="empty"><strong>Sin resultados</strong><p>Prueba con empresa, RUT, teléfono, correo o contacto.</p></div>';
    return;
  }

  root.innerHTML = rows.map((row) => {
    const attrs = row.action
      ? `data-action="${escapeHtml(row.action)}" data-id="${escapeHtml(row.id)}"`
      : `data-search-view="${escapeHtml(row.view || '')}"`;

    return `<button type="button" class="global-search-result" ${attrs}>
      <span class="global-search-kind">${escapeHtml(row.kind)}</span>
      <strong>${escapeHtml(row.title)}</strong>
      <span>${escapeHtml(row.meta || '')}</span>
    </button>`;
  }).join('');
}

async function runGlobalSearch() {
  const input = $('globalSearchInput');
  if (!input) return;

  const term = input.value.trim();
  const generation = ++globalSearchGeneration;

  if (!term) {
    $('globalSearchResults').innerHTML =
      '<div class="empty"><strong>Busca en todo el CRM</strong><p>Empresa, RUT, contacto, teléfono, correo, actividad o cotización.</p></div>';
    return;
  }

  const localRows = localGlobalSearch(term);
  renderGlobalSearchResults(localRows, [], { loading: term.length >= 3 });

  if (term.length < 3) return;

  const remoteRows = await hyperFocusGlobalSearch(term, generation);
  if (remoteRows === null || generation !== globalSearchGeneration) return;
  renderGlobalSearchResults(localRows, remoteRows);
}

function openGlobalSearch() {
  const dialog = $('globalSearchDialog');
  if (!dialog) return;
  dialog.showModal();
  $('globalSearchInput').focus();
  runGlobalSearch();
}

function bindGlobalSearch() {
  const button = $('globalSearchBtn');
  const input = $('globalSearchInput');
  const dialog = $('globalSearchDialog');
  if (!button || !input || !dialog) return;

  button.addEventListener('click', openGlobalSearch);
  input.addEventListener('input', () => {
    clearTimeout(globalSearchTimer);
    globalSearchTimer = setTimeout(runGlobalSearch, 160);
  });

  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) {
      dialog.close();
      return;
    }

    const result = ev.target.closest?.('.global-search-result');
    if (!result) return;

    if (result.dataset.searchView) {
      document.querySelector(`.nav-item[data-view="${result.dataset.searchView}"]`)?.click();
    }
    dialog.close();
  });

  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLocaleLowerCase() === 'k') {
      ev.preventDefault();
      openGlobalSearch();
    }
  });
}

/* ---------- Notificaciones internas ---------- */

function latestActivityByLead() {
  const map = new Map();
  state.activities.forEach((activity) => {
    if (!activity.leadId || !activity.date) return;
    const current = map.get(activity.leadId);
    if (!current || String(activity.date) > String(current)) map.set(activity.leadId, activity.date);
  });
  return map;
}

function notificationItems() {
  const today = todayISO();
  const soon = addDaysISO(today, 3);
  const tasks = openTasks();
  const open = metrics().open;
  const lastActivity = latestActivityByLead();
  const items = [];

  tasks.filter((task) => !task.date || task.date < today).forEach((task) => {
    items.push({
      priority: 1,
      type: 'Vencida',
      title: task.lead.company,
      detail: task.title + (task.date ? ` · ${fmtDate(task.date)}` : ' · sin fecha'),
      action: 'open-detail',
      id: task.lead.id
    });
  });

  tasks.filter((task) => task.date === today).forEach((task) => {
    items.push({
      priority: 2,
      type: 'Hoy',
      title: task.lead.company,
      detail: task.title,
      action: 'open-detail',
      id: task.lead.id
    });
  });

  open.filter((lead) => !taskOf(lead)).forEach((lead) => {
    items.push({
      priority: 3,
      type: 'Sin próxima acción',
      title: lead.company,
      detail: [lead.stage, lead.owner].filter(Boolean).join(' · '),
      action: 'open-detail',
      id: lead.id
    });
  });

  open.forEach((lead) => {
    const last = lastActivity.get(lead.id) || lead.updatedAt || lead.createdAt;
    const timestamp = new Date(last).getTime();
    const days = Number.isFinite(timestamp) ? Math.floor((Date.now() - timestamp) / 86400000) : 0;
    if (days <= 14) return;

    items.push({
      priority: 4,
      type: 'Estancada',
      title: lead.company,
      detail: `${days} días sin movimiento`,
      action: 'open-detail',
      id: lead.id
    });
  });

  quoteState.quotes
    .filter((quote) => quote.isCurrent && quote.validUntil && !['aceptada', 'rechazada'].includes(quote.status))
    .filter((quote) => quote.validUntil <= soon)
    .forEach((quote) => {
      const lead = getLead(quote.leadId);
      items.push({
        priority: quote.validUntil < today ? 1 : 3,
        type: quote.validUntil < today ? 'Cotización vencida' : 'Cotización por vencer',
        title: lead?.company || quote.client?.company || 'Cotización',
        detail: `${quote.number || ''} v${quote.version} · ${fmtCurrency(quote.total, quote.currency)} · válida hasta ${fmtDate(quote.validUntil)}`,
        action: 'view-quote',
        id: quote.id
      });
    });

  const unique = new Map();
  items.forEach((item) => {
    const key = [item.type, item.id, item.detail].join('|');
    if (!unique.has(key)) unique.set(key, item);
  });

  return [...unique.values()].sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title, 'es'));
}

function renderNotifications() {
  const root = $('notificationBody');
  if (!root) return;

  const items = notificationItems();
  if (!items.length) {
    root.innerHTML = '<div class="empty"><strong>Todo al día</strong><p>No hay seguimientos que requieran atención.</p></div>';
    return;
  }

  root.innerHTML = `
    <div class="notification-summary">${items.length.toLocaleString('es-CL')} pendiente${items.length === 1 ? '' : 's'}</div>
    <div class="notification-list">
      ${items.slice(0, 40).map((item) => `
        <button type="button" class="notification-item" data-action="${escapeHtml(item.action)}" data-id="${escapeHtml(item.id)}">
          <span class="badge ${item.priority === 1 ? 'danger' : item.priority === 2 ? 'warning' : ''}">${escapeHtml(item.type)}</span>
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.detail)}</span>
        </button>`).join('')}
    </div>
    ${items.length > 40 ? '<p class="muted notification-more">Se muestran los 40 pendientes más prioritarios.</p>' : ''}`;
}

function refreshNotificationBadge() {
  const badge = $('notificationBadge');
  if (!badge) return;
  const count = notificationItems().length;
  badge.textContent = count > 99 ? '99+' : String(count);
  badge.hidden = count === 0;
  if ($('notificationDialog')?.open) renderNotifications();
}

function openNotifications() {
  renderNotifications();
  $('notificationDialog')?.showModal();
}

function bindNotifications() {
  const button = $('notificationBtn');
  const dialog = $('notificationDialog');
  if (!button || !dialog) return;

  button.addEventListener('click', openNotifications);
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) {
      dialog.close();
      return;
    }
    if (ev.target.closest?.('.notification-item')) dialog.close();
  });

  refreshNotificationBadge();
}

/* ---------- Datos y respaldo ---------- */

function exportJson() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `crm-personal-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function downloadCsv(filename, cols, rows) {
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((row) => cols.map((c) => escape(row[c])).join(','))].join('\n');
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportCsv() {
  const cols = ['company', 'rut', 'industry', 'source', 'contact', 'role', 'email', 'phone', 'stage', 'lossReason', 'value', 'probability', 'expectedCloseDate', 'nextAction', 'nextDate', 'owner'];
  downloadCsv(`crm-personal-leads-${todayISO()}.csv`, cols, state.leads);
}

function exportPipelineCsv() {
  const cols = ['company', 'contact', 'email', 'phone', 'stage', 'value', 'probability', 'owner', 'nextAction', 'nextDate'];
  const rows = filterPipeline(ui.pipelineFilters);
  if (!rows.length) return toast('No hay filas para exportar con estos filtros.', 'error');
  const selected = ui.pipelineFilters.owner;
  const label = selected === '__all__' ? 'consolidado' : selected === '__unassigned__' ? 'sin-asignar' :
    state.team.find(t => t.id === selected)?.name || rows[0]?.owner || 'mi-embudo';
  const slug = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  downloadCsv(`crm-personal-embudo-${slug || 'ejecutivo'}-${todayISO()}.csv`, cols, rows);
}

function importJson(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!Array.isArray(imported.leads)) throw new Error('El archivo no tiene una lista de leads.');
      if (!confirm(`Se crearán ${imported.leads.length} lead(s) a partir del archivo. ¿Continuar?`)) return;
      const result = await replaceState(imported);
      const importedCount = result.leads + result.discoveries + result.activities;
      if (result.failed) {
        toast(`Importación parcial: ${importedCount} registro(s) confirmados y ${result.failed} rechazado(s).`, 'error');
      } else {
        toast(`Importación completada: ${result.leads} lead(s), ${result.discoveries} levantamiento(s) y ${result.activities} actividad(es).`);
      }
    } catch (err) {
      toast(`No se pudo importar: ${err.message}`, 'error');
    } finally {
      ev.target.value = '';
    }
  };
  reader.readAsText(file);
}

async function resetAll() {
  if (!isAdmin()) return toast('Solo un administrador puede ejecutar el borrado masivo.', 'error');
  if (!confirm('Se borrarán todas las oportunidades que puedes ver (según tu permiso). Esta acción no se puede deshacer. ¿Continuar?')) return;
  const result = await deleteAllVisibleLeads();
  if (!result.failed) return toast(`${result.deleted} oportunidad(es) eliminada(s).`);
  toast(`Borrado parcial: ${result.deleted} eliminada(s) y ${result.failed} no eliminada(s).`, 'error');
}

async function seedExample() {
  if (!isAdmin()) return toast('Solo un administrador puede cargar datos de demostración.', 'error');
  if (state.leads.length && !confirm('Ya existen datos. ¿Agregar ejemplos igualmente?')) return;
  const ownerName = session.profile?.name || '';
  const base = [
    { company: 'Refrigeración Austral', industry: 'HVAC / Climatización', contact: 'Marcela Fuentes', role: 'Administradora', email: 'marcela@ejemplo.cl', phone: '+56 9 5555 1010', stage: 'Lead', priority: 'Media', value: 420000, probability: 5, nextAction: 'Primer contacto telefónico', source: 'Web' },
    { company: 'Montajes del Maipo', industry: 'Construcción / Instalaciones', contact: 'Javier Núñez', role: 'Jefe de Obra', email: 'javier@ejemplo.cl', phone: '+56 9 5555 1011', stage: 'Lead', priority: 'Baja', value: 350000, probability: 5, nextAction: 'Validar tamaño de cuadrilla', source: 'Google Ads' },
    { company: 'PowerGen Chile', industry: 'Grupos electrógenos', contact: 'Carolina Díaz', role: 'Jefa de Servicio Técnico', email: 'carolina@ejemplo.cl', phone: '+56 9 5555 1003', stage: 'Contactado', priority: 'Media', value: 690000, probability: 15, nextAction: 'Coordinar reunión de descubrimiento', source: 'LinkedIn' },
    { company: 'ClimaSur Servicios', industry: 'HVAC / Climatización', contact: 'Paula Rojas', role: 'Jefa de Mantenimiento', email: 'paula@ejemplo.cl', phone: '+56 9 5555 1001', stage: 'Reunión / Demo', priority: 'Alta', value: 890000, probability: 35, nextAction: 'Demo enfocada en preventivos e inventario', source: 'Prospección en frío' },
    { company: 'VerticalTech', industry: 'Ascensores / Transporte vertical', contact: 'Andrés Silva', role: 'Gerente de Operaciones', email: 'andres@ejemplo.cl', phone: '+56 9 5555 1002', stage: 'Propuesta', priority: 'Alta', value: 1250000, probability: 55, nextAction: 'Seguimiento propuesta y alcance de certificación', source: 'Referido' },
    { company: 'Hidráulica Centro', industry: 'Arriendo de maquinaria', contact: 'Ignacio Bravo', role: 'Gerente Comercial', email: 'ignacio@ejemplo.cl', phone: '+56 9 5555 1012', stage: 'Negociación', priority: 'Alta', value: 1680000, probability: 75, nextAction: 'Cerrar condiciones de licencia anual', source: 'Referido' },
    { company: 'Ascensores del Sur', industry: 'Ascensores / Transporte vertical', contact: 'Daniela Vera', role: 'Gerente de Operaciones', email: 'daniela@ejemplo.cl', phone: '+56 9 5555 1013', stage: 'Remarketing', priority: 'Media', value: 780000, probability: 10, remarketingReason: 'Revisar el próximo año', nextAction: 'Retomar en enero', source: 'Evento / Feria' },
    { company: 'Servicios Bío Bío', industry: 'Facility Management', contact: 'Cristián Soto', role: 'Jefe de Contratos', email: 'cristian@ejemplo.cl', phone: '+56 9 5555 1014', stage: 'Remarketing', priority: 'Baja', value: 460000, probability: 10, remarketingReason: 'Sin presupuesto por ahora', nextAction: 'Reconsultar tras cierre de presupuesto', source: 'Base de datos' },
    { company: 'TecnoFrío Ltda.', industry: 'HVAC / Climatización', contact: 'Loreto Cáceres', role: 'Gerente de Servicio', email: 'loreto@ejemplo.cl', phone: '+56 9 5555 1015', stage: 'Ganado', priority: 'Alta', value: 1420000, probability: 100, nextAction: 'Coordinar kick-off e implementación', source: 'Referido' },
    { company: 'Electro Andina', industry: 'Grupos electrógenos', contact: 'Felipe Ortiz', role: 'Subgerente Técnico', email: 'felipe@ejemplo.cl', phone: '+56 9 5555 1016', stage: 'Ganado', priority: 'Media', value: 980000, probability: 100, nextAction: 'Capacitar a técnicos en terreno', source: 'Cliente existente' },
    { company: 'Andes Facility', industry: 'Facility Management', contact: 'Rodrigo Pérez', role: 'Subgerente', email: 'rodrigo@ejemplo.cl', phone: '+56 9 5555 1004', stage: 'Perdido', priority: 'Baja', value: 540000, probability: 0, lossReason: 'Eligió a un competidor', nextAction: '', source: 'Web' }
  ];

  const created = {};
  try {
    for (const x of base) {
      const lead = await upsertLeadConfirmed({ rut: '', notes: '', owner: ownerName, nextDate: todayISO(), expectedCloseDate: '', ...x });
      created[x.company] = lead;
    }
  } catch {
    toast('La carga demo quedó incompleta. Revisa los registros creados antes de reintentar.', 'error');
    return;
  }

  const discoveryA = await saveDiscovery(created['ClimaSur Servicios'].id, {
    pain: 'Preventivos vencidos, historial incompleto y poca visibilidad de repuestos.',
    currentManagement: 'Excel / formularios',
    technicians: '18',
    locations: '3',
    buyTrigger: 'Crecimiento de cuadrillas',
    modules: ['Órdenes de trabajo', 'Técnicos en terreno', 'Inventario / Bodegas', 'Trazabilidad / Reportes'],
    integrations: 'Power BI',
    successCriteria: 'Controlar cumplimiento preventivo y trazabilidad por equipo.',
    technicalNotes: ''
  });
  const discoveryB = await saveDiscovery(created['TecnoFrío Ltda.'].id, {
    pain: 'Sin trazabilidad de las visitas ni respaldo fotográfico ante reclamos.',
    currentManagement: 'WhatsApp / papel',
    technicians: '26',
    locations: '5',
    buyTrigger: 'Auditoría o certificación',
    modules: ['Órdenes de trabajo', 'Checklists / Formularios', 'Fotografías / Firmas', 'Geolocalización'],
    integrations: 'ERP propio',
    successCriteria: 'Evidencia firmada por visita y reportes mensuales automáticos.',
    technicalNotes: ''
  });
  if (!discoveryA || !discoveryB) {
    toast('La carga demo quedó incompleta al guardar los levantamientos. Revisa los datos antes de reintentar.', 'error');
    return;
  }

  const tasks = [
    ['ClimaSur Servicios', 'Correo', 'Enviar agenda de demo con casos de preventivos', addDaysISO(todayISO(), -3)],
    ['VerticalTech', 'Llamada', 'Revisar observaciones de la propuesta', addDaysISO(todayISO(), -1)],
    ['Hidráulica Centro', 'Llamada', 'Confirmar condiciones comerciales', todayISO()],
    ['PowerGen Chile', 'WhatsApp', 'Coordinar reunión de descubrimiento', addDaysISO(todayISO(), 1)],
    ['Refrigeración Austral', 'Llamada', 'Primer contacto', addDaysISO(todayISO(), 4)],
    ['Montajes del Maipo', 'Correo', 'Validar tamaño de cuadrilla', addDaysISO(todayISO(), 9)]
  ];
  for (const [name, type, action, date] of tasks) {
    if (!(await updateLead(created[name].id, { nextType: type, nextAction: action, nextDate: date }))) {
      toast('La carga demo quedó incompleta al programar tareas. Revisa los datos antes de reintentar.', 'error');
      return;
    }
  }

  if (!(await addActivityConfirmed({
    leadId: created['ClimaSur Servicios'].id,
    type: 'Reunión',
    date: localDateTimeInput(new Date(Date.now() - 4 * 86400000)),
    owner: ownerName,
    detail: 'Levantamiento inicial con jefatura de mantenimiento.'
  }))) return toast('La carga demo quedó incompleta al registrar actividades.', 'error');
  if (!(await addActivityConfirmed({
    leadId: created['TecnoFrío Ltda.'].id,
    type: 'Demo',
    date: localDateTimeInput(new Date(Date.now() - 2 * 86400000)),
    owner: ownerName,
    detail: 'Mostraron interés en checklists y firma digital. Aprueban avanzar.',
    task: 'Presentar demo de checklists al equipo técnico'
  }))) return toast('La carga demo quedó incompleta al registrar actividades.', 'error');

  await hydrate();
  toast('Datos demo cargados en leads, embudo, remarketing e implementación.');
}

/* ---------- Sincronización ---------- */

function paintSync(status) {
  const pill = $('syncStatus');
  pill.dataset.state = status.state;
  $('syncStatusText').textContent = status.message;
}

function openDataDialog() {
  const { leads, activities, meta } = state;
  $('dataSummary').textContent = `${leads.length} leads · ${activities.length} actividades`;
  $('syncHint').textContent = `Datos en Supabase. Última actualización: ${meta.lastSyncAt ? fmtDateTime(meta.lastSyncAt) : 'nunca'}.`;
  $('dataDialog').showModal();
}

/* ---------- Arranque ---------- */

function bindSubmitOnce(formId, handler) {
  const form = $(formId);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (form.dataset.submitting === '1') return;
    form.dataset.submitting = '1';
    const btn = ev.submitter || form.querySelector('[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await handler(ev);
    } catch (err) {
      console.error(`No se pudo completar ${formId}`, err);
      toast(err.message || 'No se pudo completar la operación.', 'error');
    } finally {
      delete form.dataset.submitting;
      if (btn?.isConnected) btn.disabled = false;
    }
  });
}

function bindEvents() {
  $$('.nav-item').forEach((btn) =>
    btn.addEventListener('click', () => {
      const nextView = btn.dataset.view;
      if (!canAccessView(nextView)) return toast('Este módulo no está habilitado para tu perfil.', 'error');
      navigationInteractionVersion++;
      ui.view = nextView;
      if (nextView === 'settings') ui.settingsSection = 'home';
      document.querySelectorAll('.nav-item').forEach((x) => x.classList.toggle('active', x === btn));
      render();
      if (ui.view === 'audit' && isAdmin()) hydrateAudit();
    })
  );

  $('dataBtn').addEventListener('click', openDataDialog);
  $('syncStatus').addEventListener('click', openDataDialog);
  bindGlobalSearch();
  bindNotifications();

  $('themeToggle').addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = dark ? '' : 'dark';
    localStorage.setItem('crm-personal-theme', dark ? 'light' : 'dark');
  });
  if (localStorage.getItem('crm-personal-theme') === 'dark') document.documentElement.dataset.theme = 'dark';

  $$('[data-close-dialog]').forEach((b) => b.addEventListener('click', () => $(b.dataset.closeDialog).close()));
  // Cerrar al pinchar fuera, salvo en los diálogos que marcan lo contrario: ahí un
  // clic perdido significaba botar un formulario largo ya llenado.
  $$('dialog.modal').forEach((dlg) => dlg.addEventListener('click', (ev) => {
    if (dlg.dataset.keepOpen === 'true') return;
    if (ev.target === dlg) dlg.close();
  }));

  bindSubmitOnce('leadForm', submitLead);
  $('stage').addEventListener('change', toggleLossField);
  bindSubmitOnce('discoveryForm', submitDiscovery);
  bindSubmitOnce('activityForm', submitActivity);
  $('activityLeadId').addEventListener('change', (ev) => {
    fillActivityContacts(ev.target.value);
    $('activityOwner').value = getLead(ev.target.value)?.owner || session.profile?.name || '';
    syncActivityFollowup(ev.target.value, Boolean($('activityId').value));
  });
  $('activityFollowupMode').addEventListener('change', syncActivityFollowupFields);
  $('activityDate').addEventListener('input', () => markActivityDatePreset('custom'));
  bindSubmitOnce('contactForm', submitContact);
  bindSubmitOnce('commForm', submitComm);
  $('commTemplate').addEventListener('change', fillCommFields);
  $('commCopyBtn').addEventListener('click', copyComm);
  bindSubmitOnce('completeForm', submitComplete);
  $('completeContinueBtn').addEventListener('click', continueComplete);
  $('completeBackBtn').addEventListener('click', () => setCompleteTaskStep(1));
  $('completeNoNextBtn').addEventListener('click', () => finishComplete({ withoutNext: true }));
  bindSubmitOnce('taskForm', submitTask);
  $('manageForm').addEventListener('submit', submitManage);
  $('manageContinueBtn').addEventListener('click', continueManage);
  $('manageBackBtn').addEventListener('click', () => setManageTaskStep(1));
  $('manageNoNextBtn').addEventListener('click', () => finishManage({ withoutNext: true }));
  $('managePrevBtn').addEventListener('click', () => manageStep(-1));
  $('manageNextBtn').addEventListener('click', () => manageStep(1));
  $('manageRescheduleBtn').addEventListener('click', () => {
    const task = currentTask();
    if (task) openTask(task.lead.id);
  });
  bindSubmitOnce('stageForm', submitStage);
  $('stageOptions').addEventListener('change', updateStageFields);
  $('exportBtn').addEventListener('click', exportJson);
  $('exportCsvBtn').addEventListener('click', exportCsv);
  $('importInput').addEventListener('change', importJson);
  $('resetBtn').addEventListener('click', resetAll);

  bindSubmitOnce('priceImportForm', submitPriceImport);
  $('priceImportFile').addEventListener('change', handlePriceImportFile);
  $('priceImportCurrency').addEventListener('change', renderPriceImportPreview);
  $('priceImportName').addEventListener('input', () => {
    $('priceImportSubmit').disabled = !priceImport.items.length || priceImport.errors.length > 0 || !$('priceImportName').value.trim();
  });
  bindSubmitOnce('priceItemForm', submitPriceItem);
  bindSubmitOnce('priceBrandForm', submitPriceBrand);
  $('priceBrandLogo').addEventListener('change', handlePriceBrandLogoChange);
  initQuoteEditor({ bindSubmit: bindSubmitOnce, onSaved: (id) => { render(); openQuoteView(id); } });
  bindSubmitOnce('quoteSendForm', submitQuoteSend);
  bindSubmitOnce('templateCreateForm', submitTemplateCreate);
  bindSubmitOnce('templatePackForm', submitTemplatePack);
  bindSubmitOnce('teamAddForm', submitTeamAdd);
  $('teamRole').addEventListener('change', refreshTeamRoleDetail);
  $('teamModulesAll')?.addEventListener('click', () => renderTeamModuleChecks());
  $('teamModulesNone')?.addEventListener('click', () => renderTeamModuleChecks([]));
  $('teamTemplateMode')?.addEventListener('change', refreshTeamTemplateSetup);
  $('templateCreateStarter')?.addEventListener('change', () => {
    const starter = DEFAULT_TEMPLATES.find((template) => template.id === $('templateCreateStarter').value);
    if (!starter) return;
    const name = $('templateCreateName');
    if (!name.value.trim()) name.value = starter.name;
  });

  $('authForm').addEventListener('submit', submitAuth);
  $('authToggleMode').addEventListener('click', () => {
    authMode = authMode === 'signup' ? 'signin' : 'signup';
    renderAuthMode();
  });
  bindSubmitOnce('accessPasswordForm', submitAccessPassword);

  document.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKeydown);
  $('viewRoot').addEventListener('input', handleViewInput);
  $('viewRoot').addEventListener('change', handleViewInput);
  $('viewRoot').addEventListener('focusin', (ev) => {
    if (ev.target.matches('[data-template-body], [data-template-subject]')) lastTemplateField = ev.target;
  });
}

let authSyncGeneration = 0;
let activeDataUserId = '';
let startupWatchdog = null;

function clearStartupWatchdog() {
  if (startupWatchdog) clearTimeout(startupWatchdog);
  startupWatchdog = null;
}

function showStartupScreen(message, { retry = false } = {}) {
  const root = $('viewRoot');
  if (!root) return;
  root.innerHTML = '<section class="empty" style="margin:24px auto;max-width:580px;padding:30px 22px;text-align:center">' +
    '<h2>CRM TaskFlow</h2><p id="crmStartupMessage"></p>' +
    (retry ? '<button type="button" class="primary-btn" id="crmRetryStartup">Reintentar carga</button>' : '') +
    '</section>';
  $('crmStartupMessage').textContent = message;
  $('crmRetryStartup')?.addEventListener('click', () => window.location.reload());
}

function markCrmReady() {
  $('appShell').dataset.ready = 'true';
  crmHistoryReady();
  document.dispatchEvent(new CustomEvent('crm-personal:app-ready'));
}

async function start() {
  initSpanishDates();
  document.title = String(CFG.appName || 'CRM');
  bindPasswordRecovery();
  initPwa();
  mountQuoteDialogs();
  fillStaticSelects();
  buildTaskTypeGroups();
  initHyperFocusUI();
  initTutorialRuntime();
  bindEvents();
  initCalls({ onRegister: openCallActivity });
  bindNavigationMemory();
  bindCrmHistory();
  renderAuthMode();

  onChange(() => {
    render();
    refreshDetailIfOpen();
    refreshNotificationBadge();
  });
  onQuotesChange(() => {
    if (ui.view === 'quotes') render();
    refreshDetailIfOpen();
    refreshNotificationBadge();
  });
  onHyperFocusChange(() => {
    if (ui.view === 'hyperfocus') render();
  });
  onChileCompraChange(() => {
    if (ui.view === 'dashboard') render();
  });
  onLobbyChange(() => {
    if (ui.view === 'lobby') render();
  });
  onTutorialChange(() => {
    if (ui.view === 'help' || ui.view === 'settings') render();
  });

  onAuthChange(async (s) => {
    const generation = ++authSyncGeneration;
    clearStartupWatchdog();
    $('appShell').dataset.ready = 'false';

    if (s.status === 'signed-in') {
      const nextUserId = s.user?.id || '';
      const userChanged = activeDataUserId !== nextUserId;
      if (userChanged) {
        ui.pipelineFilters = { query: '', stage: '', owner: '' };
        pendingSavedNavigation = readNavigationLocation(nextUserId);
        navigationRestoreActive = Boolean(pendingSavedNavigation);
      }
      const savedLocation = pendingSavedNavigation?.userId === nextUserId ? pendingSavedNavigation : null;
      // Mostrar el shell ANTES de limpiar datos, pues la limpieza emite eventos
      // que pueden disparar renders durante el cambio de sesión.
      $('authScreen').hidden = true;
      $('appShell').hidden = false;
      if (userChanged) showStartupScreen('Cargando datos comerciales y módulos…');
      if (s.recovery && !$('accessPasswordDialog').open) $('accessPasswordDialog').showModal();
      if (userChanged) {
        try {
          stopRealtime();
          quotesStopRealtime();
          hyperFocusStopRealtime();
          clearLocal();
          quotesClearLocal();
          hyperFocusClearLocal();
          clearChileCompra();
          clearLobby();
          clearTutorials();
          clearCalls();
          activeDataUserId = nextUserId;
        } catch (err) {
          console.error('No se pudo preparar el cambio de sesión', err);
          showStartupScreen('No se pudo preparar la sesión. Pulsa «Reintentar carga».', { retry: true });
          paintSync({ state: 'error', message: 'Error de sesión' });
          return;
        }
      }

      // Ningún módulo opcional puede impedir mostrar la interfaz principal.
      paintSync({ state: 'syncing', message: 'Cargando datos…' });

      startupWatchdog = window.setTimeout(() => {
        if (generation !== authSyncGeneration || session.status !== 'signed-in') return;
        if ($('appShell').dataset.ready === 'true') return;
        $('appShell').hidden = false;
        showStartupScreen('La carga está tardando más de lo esperado. Revisa tu conexión y pulsa «Reintentar carga».', { retry: true });
        paintSync({ state: 'error', message: 'Carga demorada' });
      }, 15000);

      try {
        const loads = [
          ['CRM', hydrate()],
          ['Cotizaciones', quotesHydrate()],
          ['Híper Foco', hyperFocusHydrate()],
          ['ChileCompra', hydrateChileCompra()],
          ['Tutoriales', hydrateTutorials()],
          ['Ley de Lobby', hydrateLobby()]
        ];
        // El núcleo CRM es prioritario: ChileCompra, cotizador y tutoriales
        // siguen cargando sin bloquear la pantalla principal.
        const otherModules = Promise.allSettled(loads.slice(1).map(([, task]) => task));
        const core = await Promise.allSettled([loads[0][1]]);
        if (generation !== authSyncGeneration || session.status !== 'signed-in') {
          stopRealtime();
          quotesStopRealtime();
          hyperFocusStopRealtime();
          clearLocal();
          quotesClearLocal();
          hyperFocusClearLocal();
          clearChileCompra();
          clearLobby();
          clearTutorials();
          clearCalls();
          return;
        }
        if (core[0].status === 'rejected') {
          throw new Error('No se pudieron cargar los datos principales: ' + (core[0].reason?.message || 'error de conexión'));
        }

        startRealtime();
        quotesStartRealtime();
        hyperFocusStartRealtime();
        applyNavigationAccess();
        if (savedLocation) {
          navigationRestoreActive = true;
          applySavedNavigation(savedLocation);
        }
        ensureAccessibleView();
        refreshNotificationBadge();
        render();
        $('appShell').hidden = false;
        paintSync({ state: 'syncing', message: 'CRM listo · sincronizando módulos' });
        markCrmReady();
        scheduleCallCheck(1200);
        if (savedLocation && ui.view === savedLocation.view) {
          void restoreSavedLocation(savedLocation, loads[3][1], generation, navigationInteractionVersion);
        } else {
          navigationRestoreActive = false;
          pendingSavedNavigation = null;
          saveNavigationLocation();
        }

        if (s.recovery && !$('accessPasswordDialog').open) {
          $('accessPasswordDialog').showModal();
        }

        // Si un módulo secundario falla o se demora, el CRM sigue usable.
        otherModules.then((settled) => {
          if (generation !== authSyncGeneration || session.status !== 'signed-in') return;
          const failures = settled.flatMap((result, index) => {
            if (result.status !== 'rejected') return [];
            console.error('Error al cargar ' + loads[index + 1][0], result.reason);
            return [loads[index + 1][0]];
          });
          paintSync({
            state: failures.length ? 'error' : 'ok',
            message: failures.length ? 'Carga parcial: ' + failures.join(', ') : 'Conectado'
          });
          if (failures.length) {
            toast('No cargaron: ' + failures.join(', ') + '. El resto del CRM sigue disponible.', 'error');
          }
          if (!s.recovery) maybeOfferAssignedTutorial();
        }).catch((err) => console.error('Error al sincronizar módulos secundarios', err));
      } catch (err) {
        if (generation !== authSyncGeneration) return;
        console.error('No se pudo preparar el CRM', err);
        $('appShell').hidden = false;
        showStartupScreen('No pudimos completar el inicio: ' + (err?.message || 'error inesperado') + '. Pulsa «Reintentar carga».', { retry: true });
        paintSync({ state: 'error', message: 'Error de inicio' });
      } finally {
        if (generation === authSyncGeneration) clearStartupWatchdog();
      }
    } else if (s.status === 'profile-error') {
      navigationRestoreActive = false;
      pendingSavedNavigation = null;
      activeDataUserId = '';
      crmHistoryEntry = null;
      crmHistoryUser = '';
      stopRealtime();
      quotesStopRealtime();
      hyperFocusStopRealtime();
      clearLocal();
      quotesClearLocal();
      hyperFocusClearLocal();
      clearChileCompra();
          clearLobby();
      clearTutorials();
      clearCalls();
      $('appShell').hidden = true;
      $('authScreen').hidden = false;
      authMode = 'signin';
      renderAuthMode();
      $('authError').textContent = s.error?.message || 'No se pudo cargar tu perfil. Revisa la conexión e intenta entrar nuevamente.';
      $('authError').hidden = false;
    } else if (s.status === 'signed-out') {
      navigationRestoreActive = false;
      pendingSavedNavigation = null;
      activeDataUserId = '';
      crmHistoryEntry = null;
      crmHistoryUser = '';
      stopRealtime();
      quotesStopRealtime();
      hyperFocusStopRealtime();
      clearLocal();
      quotesClearLocal();
      hyperFocusClearLocal();
      clearChileCompra();
          clearLobby();
      clearTutorials();
      clearCalls();
      $('appShell').hidden = true;
      $('authScreen').hidden = false;
      authMode = 'signin';
      renderAuthMode();
    }
  });

  const { initAuth } = await import('./auth.js');
  try {
    await initAuth();
  } catch (err) {
    // Un fallo de getSession no debe dejar la aplicación detenida en el estado
    // inicial sin ninguna explicación ni posibilidad de volver a autenticarse.
    $('appShell').hidden = true;
    $('authScreen').hidden = false;
    authMode = 'signin';
    renderAuthMode();
    toast(`No se pudo comprobar la sesión: ${err.message}`, 'error');
  }
}

start().catch((err) => {
  // Un fallo anterior a initAuth tampoco debe dejar una pantalla en blanco.
  console.error('Fallo inesperado al iniciar el CRM', err);
  clearStartupWatchdog();
  if (session.status === 'signed-in') {
    $('authScreen').hidden = true;
    $('appShell').hidden = false;
    showStartupScreen('No se pudo iniciar el CRM: ' + (err?.message || 'error inesperado') + '. Pulsa «Reintentar carga».', { retry: true });
  } else {
    $('appShell').hidden = true;
    $('authScreen').hidden = false;
    const error = $('authError');
    if (error) {
      error.textContent = 'No se pudo iniciar el CRM. Actualiza la página e inténtalo nuevamente.';
      error.hidden = false;
    }
  }
});
