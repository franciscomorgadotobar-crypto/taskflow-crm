import {
  ACTIVITY_TYPES,
  CHART_DIMENSIONS,
  DEFAULT_BOTTOM_NAV,
  DISCOUNT_KINDS,
  PAYMENT_METHODS,
  PAYMENT_TERMS,
  PIPELINE_STAGES,
  QUOTE_ISSUER,
  QUOTE_STATUSES,
  QUOTE_STATUS_LABEL,
  TEMPLATE_CHANNELS,
  TEMPLATE_VARIABLES,
  USER_MODULES,
  USER_ROLES
} from './catalog.js';
import {
  activitiesOf,
  canEditLeadLocally,
  isChileCompraLead,
  commercialLeads,
  canEditTemplate,
  contactsOf,
  findContact,
  getDiscovery,
  getLead,
  groupLeads,
  metrics,
  openTasks,
  ownerNames,
  state,
  taskOf
} from './store.js';
import { buildQuoteOptionalItems, itemsOfPriceList, quoteGroupsOf, quotePlanLabel, quotesOf, state as quoteState, versionsOf } from './quotes.js';
import { readOptionalQuoteData } from './quote-optionals.js';
import { QUOTE_IMPLEMENTATION_STEPS } from './quote-implementation.js';
import { quoteDiscountComparison, quoteDiscountPercent } from './quote-commercial-pricing.js';
import { DEFENDER_DEFAULT, DEFENDER_HARDWARE, DEFENDER_TAGS, DEFENDER_PROFILES, calculateDefender, defenderDocumentSummary, defenderProposalSections } from './defender-pricing.js';
import { clientServiceName, clientServiceScope, clientServiceQuantity, clientServiceModule, catalogServiceName, isInternalRepairService } from './quote-client-copy.js';
import { isAdmin, isReadOnly, isSuper, session } from './auth.js';
import { availableTutorialsForRole, teamTutorialStatus } from './tutorials.js';
import { callSetup } from './calls.js';
import {
  addDaysISO,
  daysBetween,
  escapeHtml as e,
  fmtAmount,
  fmtCurrency,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  fmtNumber,
  localDateTimeInput,
  todayISO
} from './utils.js';

const stageBadge = (stage) =>
  `<span class="badge ${stage === 'Ganado' ? 'success' : stage === 'Perdido' ? 'danger' : stage === 'Remarketing' ? 'warning' : ''}">${e(stage)}</span>`;

const kpi = (label, value, sub, tone = '') =>
  `<div class="kpi ${tone}"><div class="label">${e(label)}</div><div class="value">${e(value)}</div><div class="sub">${e(sub)}</div></div>`;

const empty = (title, hint) => `<div class="empty"><strong>${e(title)}</strong><p>${e(hint)}</p></div>`;

/**
 * Un movimiento se puede editar/borrar solo si lo registró el usuario a mano.
 * El cierre de una tarea y los eventos del sistema son historia: quedan fijos.
 */
const editableActivity = (a) => !a.task && !a.system;

/** Semáforo de la tarea del prospecto, para verlo sin abrir la ficha. */
function taskDot(lead) {
  const task = taskOf(lead);
  if (!task) return `<span class="task-dot none" title="Sin tarea agendada"></span>`;
  const overdue = !task.date || task.date < todayISO();
  const soon = task.date && task.date <= addDaysISO(todayISO(), 1);
  const tone = overdue ? 'overdue' : soon ? 'soon' : 'ok';
  const label = overdue ? `Tarea vencida: ${task.title}` : `${task.title} · ${fmtDate(task.date)}`;
  return `<span class="task-dot ${tone}" title="${e(label)}"></span>`;
}

/* ---------------- Gráficos ---------------- */

/**
 * Barras verticales de una sola serie: la altura lleva la magnitud y el eje X la
 * identidad, así que todas las barras van del mismo tono (colorear por valor sería
 * repetir lo que la altura ya dice). El valor va sobre cada barra en vez de rejilla.
 */
function barChart(rows) {
  if (!rows.length) return `<p class="muted chart-empty">Sin datos para esta vista.</p>`;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const PLOT = 132;

  return `
    <div class="chart">
      <div class="chart-bars">
        ${rows
          .map((r) => {
            const h = r.value ? Math.max(3, Math.round((r.value / max) * PLOT)) : 0;
            return `<div class="chart-col" title="${e(r.label)}: ${r.value}">
              <span class="chart-value">${r.value}</span>
              <div class="chart-bar" style="height:${h}px"></div>
            </div>`;
          })
          .join('')}
      </div>
      <div class="chart-labels">
        ${rows.map((r) => `<span class="chart-label" title="${e(r.label)}">${e(r.label)}</span>`).join('')}
      </div>
    </div>`;
}

/** Tarjeta de gráfico con su selector de dimensión. */
function chartCard(selectId, dimension) {
  const dim = CHART_DIMENSIONS.find((d) => d.id === dimension) || CHART_DIMENSIONS[0];
  return `
    <div class="card">
      <div class="card-head">
        <h3>${e(dim.title)}</h3>
        <select id="${selectId}" class="chart-select" aria-label="Cambiar datos del gráfico">
          ${CHART_DIMENSIONS.map((d) => `<option value="${d.id}" ${d.id === dim.id ? 'selected' : ''}>${e(d.label)}</option>`).join('')}
        </select>
      </div>
      <div class="card-body">${barChart(groupLeads(dim.id))}</div>
    </div>`;
}

/* ---------------- Resumen ---------------- */

export function renderDashboard(ui) {
  const m = metrics();
  const tasks = openTasks();
  const overdueCount = tasks.filter((t) => !t.date || t.date < todayISO()).length;

  return `
    <div class="kpi-grid">
      ${kpi('Oportunidades abiertas', fmtNumber(m.open.length), 'Sin ganadas ni perdidas')}
      ${kpi('Pipeline', fmtMoney(m.pipelineValue), `Ponderado ${fmtMoney(m.weighted)}`)}
      ${kpi('Tasa de cierre', `${m.winRate.toFixed(0)}%`, `${m.won.length} ganadas · ${m.lost.length} perdidas`)}
      ${kpi('Ticket promedio', fmtMoney(m.avgTicket), m.avgCycleDays ? `Ciclo ${m.avgCycleDays} días` : 'Sin cierres aún')}
      ${kpi('Tareas vencidas', fmtNumber(overdueCount), overdueCount ? 'Requieren acción hoy' : 'Al día', overdueCount ? 'alert' : '')}
    </div>

    ${renderCommercialCenter(ui, tasks, m.open)}

    <div class="chart-grid">
      ${chartCard('chartA', ui?.chartA || 'stage')}
      ${chartCard('chartB', ui?.chartB || 'industry')}
    </div>

    ${
      m.lost.length
        ? `<div class="card" style="margin-top:16px">
            <div class="card-head"><h3>Motivos de pérdida</h3></div>
            <div class="card-body"><div class="chips">${m.lossReasons
              .map(([reason, n]) => `<span class="chip">${e(reason)} · <strong>${n}</strong></span>`)
              .join('')}</div></div>
          </div>`
        : ''
    }

    ${renderRecentActivities()}`;
}

/** Las acciones de una tarea son siempre las mismas, esté donde esté. */
export function taskActions(leadId, { includeFicha = true } = {}) {
  return `
    <button class="small-btn" data-action="complete-task" data-id="${leadId}">Marcar realizada</button>
    <button class="small-btn" data-action="reschedule-task" data-id="${leadId}">Reagendar</button>
    ${includeFicha ? `<button class="small-btn" data-action="open-detail" data-id="${leadId}">Ver ficha</button>` : ''}`;
}

function commercialTaskIcon(type = '') {
  const key = String(type || '').toLocaleLowerCase('es');
  if (key.includes('correo') || key.includes('email')) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17z"/><path d="m4.5 7.5 7.5 5.8 7.5-5.8"/></svg>';
  }
  if (key.includes('reun') || key.includes('demo')) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v12H9l-5 3v-15z"/><path d="M8 9h8M8 13h5"/></svg>';
  }
  if (key.includes('whatsapp')) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5a8 8 0 0 0-6.9 12l-1.1 4 4.1-1.1A8 8 0 1 0 12 3.5z"/><path d="M9 8.5c.5 2.9 2 4.5 5 5.5"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 4.5 10 8l-2 2.2c1.4 2.8 3.1 4.5 5.9 5.9l2.2-2 3.4 2.6-.8 2.5c-.3.9-1.2 1.4-2.1 1.3C9.2 19.5 4.5 14.8 3.5 7.4c-.1-.9.4-1.8 1.3-2.1z"/></svg>';
}

function commercialTaskTone(type = '') {
  const key = String(type || '').toLocaleLowerCase('es');
  if (key.includes('correo') || key.includes('email')) return 'mail';
  if (key.includes('reun') || key.includes('demo')) return 'meeting';
  if (key.includes('whatsapp')) return 'whatsapp';
  return 'call';
}

function commercialTaskIconAction(type = '', contact = null) {
  const tone = commercialTaskTone(type);
  if (tone === 'mail') {
    return {
      action: 'open-email',
      available: Boolean(contact?.email),
      label: 'Enviar correo',
      unavailable: 'Sin correo registrado'
    };
  }
  if (tone === 'whatsapp') {
    return {
      action: 'open-whatsapp',
      available: Boolean(contact?.phone),
      label: 'Abrir WhatsApp',
      unavailable: 'Sin teléfono registrado'
    };
  }
  if (tone === 'call') {
    return {
      action: 'call-contact',
      available: Boolean(contact?.phone),
      label: 'Llamar',
      unavailable: 'Sin teléfono registrado'
    };
  }
  return null;
}

function taskDateCopy(t, isOverdue) {
  if (!t.date) return 'Sin fecha';
  const today = todayISO();
  if (isOverdue || t.date < today) {
    const days = Math.max(1, daysBetween(t.date, today));
    return `Vencido hace ${days} ${days === 1 ? 'día' : 'días'}`;
  }
  if (t.date === today) return 'Hoy';
  if (t.date === addDaysISO(today, 1)) return 'Mañana';
  return fmtDate(t.date);
}

/** Una tarea en el resumen: visualmente replica la tarjeta de gestión del dashboard móvil. */
function taskRow(t, isOverdue) {
  const contact = contactsOf(t.lead)[0] || null;
  const tone = commercialTaskTone(t.type);
  const iconAction = commercialTaskIconAction(t.type, contact);
  const iconControl = iconAction
    ? `<button
        type="button"
        class="commercial-task-icon commercial-task-icon--action ${tone}"
        data-action="${iconAction.action}"
        data-id="${t.lead.id}"
        data-contact="${e(contact?.key || '')}"
        aria-label="${e(iconAction.available ? iconAction.label : iconAction.unavailable)}"
        title="${e(iconAction.available ? iconAction.label : iconAction.unavailable)}"
        ${iconAction.available ? '' : 'disabled'}
      >${commercialTaskIcon(t.type)}</button>`
    : `<div class="commercial-task-icon ${tone}" aria-hidden="true">${commercialTaskIcon(t.type)}</div>`;
  const due = taskDateCopy(t, isOverdue);
  return `<div class="list-item commercial-task-row ${isOverdue ? 'is-overdue' : ''}">
    ${iconControl}
    <div class="commercial-task-main">
      <button class="link-btn commercial-task-title" data-action="open-detail" data-id="${t.lead.id}"><strong>${e(t.title)}</strong></button>
      <div class="commercial-task-company">${e(t.lead.company)}</div>
      <div class="commercial-task-meta">
        <span class="badge commercial-stage-badge">${e(t.lead.stage)}</span>
        ${t.lead.owner ? `<span class="commercial-meta-dot">•</span><span class="commercial-owner-icon" aria-hidden="true">♙</span><span>${e(t.lead.owner)}</span>` : ''}
      </div>
      <div class="commercial-task-due ${isOverdue ? 'danger' : ''}">
        <span class="commercial-calendar-icon" aria-hidden="true">▣</span><span>${e(due)}</span>
      </div>
    </div>
    <div class="commercial-task-actions">
      <button class="primary-btn commercial-manage-btn" data-action="complete-task" data-id="${t.lead.id}">
        <span aria-hidden="true">✓</span><span>Gestionar</span>
      </button>
    </div>
    <button class="commercial-task-chevron" data-action="open-detail" data-id="${t.lead.id}" aria-label="Ver ficha">›</button>
  </div>`;
}

/**
 * Próximas tareas: junta los compromisos de actividades y las próximas acciones
 * de cada prospecto. Vencidas = ya pasó su fecha (o no tiene);
 * Próximas a vencer = vencen hoy o mañana; Agendadas = el resto, más adelante.
 */
function latestTouchByLead() {
  const map = new Map();
  state.activities.forEach((activity) => {
    if (!activity.leadId || !activity.date) return;
    const current = map.get(activity.leadId);
    if (!current || String(activity.date) > String(current)) map.set(activity.leadId, activity.date);
  });
  state.leads.forEach((lead) => {
    const current = map.get(lead.id);
    if (lead.updatedAt && (!current || String(lead.updatedAt) > String(current))) map.set(lead.id, lead.updatedAt);
  });
  return map;
}

function managementLeadRow(lead, { staleDays = 0 } = {}) {
  const task = taskOf(lead);
  const taskText = task?.title || 'Sin próxima acción';
  const dateText = task?.date ? fmtDate(task.date) : 'Sin fecha';
  return `<div class="list-item">
    <div>
      <button class="link-btn" data-action="open-detail" data-id="${lead.id}"><strong>${e(lead.company)}</strong></button>
      <div class="muted">${e(lead.stage)}${lead.owner ? ` · ${e(lead.owner)}` : ''}</div>
      <div class="muted">${e(taskText)}${staleDays ? ` · ${staleDays} días sin movimiento` : ''}</div>
    </div>
    <div class="list-side">
      <span class="badge ${task?.date && task.date < todayISO() ? 'danger' : ''}">${e(dateText)}</span>
      <div class="actions">
        ${task
          ? taskActions(lead.id)
          : `<button class="small-btn" data-action="reschedule-task" data-id="${lead.id}">Agendar tarea</button>
             <button class="small-btn" data-action="new-activity" data-id="${lead.id}">Registrar actividad</button>
             <button class="small-btn" data-action="open-detail" data-id="${lead.id}">Ver ficha</button>`}
      </div>
    </div>
  </div>`;
}

function renderCommercialCenter(ui, allTasks = openTasks(), openLeads = metrics().open) {
  const today = todayISO();
  const touchMap = latestTouchByLead();
  const overdue = allTasks.filter((t) => !t.date || t.date < today);
  const todayRows = allTasks.filter((t) => t.date === today);
  const upcoming = allTasks.filter((t) => t.date && t.date > today);
  const noNext = openLeads
    .filter((lead) => !taskOf(lead))
    .sort((a, b) => String(a.updatedAt || '').localeCompare(String(b.updatedAt || '')));
  const stale = openLeads
    .map((lead) => ({ lead, days: daysBetween(touchMap.get(lead.id) || lead.updatedAt || lead.createdAt) }))
    .filter((row) => row.days > 14)
    .sort((a, b) => b.days - a.days);

  const tabs = [
    { id: 'overdue', label: 'Vencidos', rows: overdue, kind: 'tasks', emptyTitle: 'Sin tareas vencidas', emptyHint: 'Todo al día. Las tareas atrasadas aparecerán aquí.' },
    { id: 'today', label: 'Hoy', rows: todayRows, kind: 'tasks', emptyTitle: 'Nada pendiente para hoy', emptyHint: 'Las tareas con fecha de hoy aparecerán aquí.' },
    { id: 'upcoming', label: 'Próximos', rows: upcoming, kind: 'tasks', emptyTitle: 'Sin tareas futuras', emptyHint: 'Las tareas de mañana en adelante aparecerán aquí.' },
    { id: 'no-next', label: 'Sin próxima acción', rows: noNext, kind: 'leads', emptyTitle: 'Todas las oportunidades tienen próximo paso', emptyHint: 'Aquí aparecen oportunidades abiertas que quedaron sin tarea agendada.' },
    { id: 'stale', label: 'Estancados', rows: stale, kind: 'stale', emptyTitle: 'Sin oportunidades estancadas', emptyHint: 'Aquí aparecen oportunidades abiertas sin movimiento por más de 14 días.' }
  ];
  const active = tabs.find((tab) => tab.id === ui?.taskTab) || tabs[0];
  const canBatchManage = active.kind === 'tasks' && active.rows.length > 0;

  return `<div class="card commercial-center-card ${overdue.length ? 'card-alert' : ''}" style="margin-bottom:16px">
    <div class="card-head">
      <div><h3>Centro de gestión</h3><div class="muted">Qué requiere atención ahora y qué oportunidades están perdiendo seguimiento.</div></div>
      ${canBatchManage ? '<button class="small-btn commercial-see-all" data-action="open-manage">Ver todo <span aria-hidden="true">→</span></button>' : ''}
    </div>
    <div class="card-body">
      <div class="button-row commercial-center-tabs">
        ${tabs.map((tab) => `<button class="small-btn ${tab.id === active.id ? 'active-view' : ''}" data-action="tasks-tab" data-tab="${tab.id}"><span class="commercial-tab-label">${e(tab.label)}</span><span class="commercial-tab-count">${tab.rows.length}</span></button>`).join('')}
      </div>
      <div class="commercial-center-content">
        ${active.rows.length
          ? `<div class="list">${active.kind === 'tasks'
              ? active.rows.map((task) => taskRow(task, active.id === 'overdue')).join('')
              : active.kind === 'stale'
                ? active.rows.map((row) => managementLeadRow(row.lead, { staleDays: row.days })).join('')
                : active.rows.map((lead) => managementLeadRow(lead)).join('')
            }</div>`
          : empty(active.emptyTitle, active.emptyHint)}
      </div>
    </div>
  </div>`;
}
function renderRecentActivities() {
  const recent = [...state.activities].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 8);
  return `
    <div class="card" style="margin-top:16px">
      <div class="card-head">
        <h3>Últimos movimientos</h3>
        <span class="muted">${recent.length ? 'Registro de solo lectura' : ''}</span>
      </div>
      <div class="card-body">
        ${
          recent.length
            ? `<div class="list">${recent
                .map((a) => {
                  const l = getLead(a.leadId);
                  const contactName = a.contactId ? findContact(l, a.contactId)?.name : '';
                  const company = l
                    ? `<button class="link-btn" data-action="open-detail" data-id="${l.id}">${e(l.company)}</button>`
                    : `<span class="muted">${e(a.company || 'Empresa eliminada')}</span>`;
                  return `<div class="list-item">
                    <div>
                      <strong>${e(a.type)} · </strong>${company}${contactName ? `<span class="muted"> · ${e(contactName)}</span>` : ''}
                      <div class="muted">${e(a.detail)}</div>
                    </div>
                    <div class="list-side">
                      <span class="badge">${e(fmtDateTime(a.date))}</span>
                    </div>
                  </div>`;
                })
                .join('')}</div>`
            : empty('Sin movimientos registrados', 'Acá aparecen las actividades, las tareas cerradas y los cambios en tus oportunidades.')
        }
      </div>
    </div>`;
}

/* ---------------- Leads ---------------- */

export function filterLeads({ query = '', owner = '', sort = 'updated' }, pool = state.leads) {
  const q = query.trim().toLowerCase();
  let rows = pool.filter((l) => {
    const haystack = `${l.company} ${l.contact} ${l.email} ${l.industry} ${l.owner}`.toLowerCase();
    return (!q || haystack.includes(q)) && (!owner || l.owner === owner);
  });
  const sorters = {
    updated: (a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)),
    value: (a, b) => Number(b.value || 0) - Number(a.value || 0),
    company: (a, b) => a.company.localeCompare(b.company),
    next: (a, b) => (a.nextDate || '9999').localeCompare(b.nextDate || '9999')
  };
  return rows.sort(sorters[sort] || sorters.updated);
}

export function renderLeads(ui) {
  const pool = state.leads.filter((l) => l.stage === 'Lead');
  const rows = filterLeads(ui.leadFilters, pool);
  const owners = ownerNames();
  const total = rows.reduce((s, l) => s + Number(l.value || 0), 0);

  return `
    <div class="card lead-list-card">
      <div class="card-head lead-list-head">
        <h3>Prospectos sin calificar</h3>
        <button class="primary-btn" data-action="new-lead">+ Nuevo prospecto</button>
      </div>
      <div class="card-body">
        <div class="notice">Al calificar un prospecto pasa a “Contactado” y se administra desde el embudo comercial.</div>
        <div class="toolbar lead-toolbar">
          <input id="leadQuery" placeholder="Buscar empresa, contacto o correo" value="${e(ui.leadFilters.query)}" />
          <select id="leadOwner">
            <option value="">Todos los responsables</option>
            ${owners.map((o) => `<option ${ui.leadFilters.owner === o ? 'selected' : ''}>${e(o)}</option>`).join('')}
          </select>
          <select id="leadSort">
            <option value="updated" ${ui.leadFilters.sort === 'updated' ? 'selected' : ''}>Actualización reciente</option>
            <option value="value" ${ui.leadFilters.sort === 'value' ? 'selected' : ''}>Mayor valor</option>
            <option value="next" ${ui.leadFilters.sort === 'next' ? 'selected' : ''}>Próxima acción</option>
            <option value="company" ${ui.leadFilters.sort === 'company' ? 'selected' : ''}>Empresa A-Z</option>
          </select>
          <span class="toolbar-summary">${rows.length} de ${pool.length} · ${fmtMoney(total)}</span>
        </div>

        ${
          rows.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Empresa</th><th>Contacto</th><th>Valor</th><th>Próxima acción</th><th>Responsable</th><th></th></tr></thead>
                <tbody>${rows
                  .map(
                    (l) => `<tr>
                      <td>
                        <button class="link-btn" data-action="open-detail" data-id="${l.id}">${e(l.company)}</button>
                        <div class="muted">${e(l.industry || '')}</div>
                      </td>
                      <td>${e(l.contact || '—')}<div class="muted">${e(l.email || l.phone || '')}</div></td>
                      <td>${fmtMoney(l.value)}<div class="muted">${e(l.probability || 0)}%</div></td>
                      <td>${e(l.nextAction || '—')}<div class="muted ${l.nextDate && l.nextDate < todayISO() ? 'overdue' : ''}">${e(fmtDate(l.nextDate))}</div></td>
                      <td>${e(l.owner || '—')}</td>
                      <td><div class="actions">
                        <button class="small-btn" data-action="qualify-lead" data-id="${l.id}">Calificar</button>
                        <button class="small-btn" data-action="edit-lead" data-id="${l.id}">Editar</button>
                        <button class="small-btn" data-action="open-discovery" data-id="${l.id}">Levantar</button>
                        <button class="small-btn" data-action="new-activity" data-id="${l.id}">Actividad</button>
                        <button class="small-btn danger" data-action="delete-lead" data-id="${l.id}">Eliminar</button>
                      </div></td>
                    </tr>`
                  )
                  .join('')}</tbody>
              </table></div>`
            : empty(
                pool.length ? 'Ningún lead coincide con el filtro' : 'Aún no hay leads sin calificar',
                pool.length
                  ? 'Ajusta la búsqueda o limpia los filtros.'
                  : 'Crea el primero con “Nuevo lead”, o carga los datos demo desde Configuración.'
              )
        }
      </div>
    </div>`;
}

/* ---------------- Embudo comercial (Pipeline) ---------------- */

const PIPELINE_ALL = '__all__';
const PIPELINE_UNASSIGNED = '__unassigned__';

function pipelineOwners() {
  const ownId = session.user?.id || '';
  if (!isAdmin()) return ownId ? [{ id: ownId, name: session.profile?.name || 'Mi embudo' }, ...(state.sharedPipeline?.owners || [])] : [];
  const owners = new Map();
  for (const t of state.team) {
    if (t.id && t.active && ['super', 'admin', 'comercial'].includes(t.role)) owners.set(t.id, t.name || 'Ejecutivo');
  }
  for (const l of state.leads) {
    if (l.ownerId && !owners.has(l.ownerId)) owners.set(l.ownerId, l.owner || 'Ejecutivo');
  }
  if (ownId && !owners.has(ownId)) owners.set(ownId, session.profile?.name || 'Mi embudo');
  return [...owners].map(([id, name]) => ({ id, name })).sort((a,b) => a.name.localeCompare(b.name, 'es'));
}

function pipelineOwnerSelection(owner, owners = pipelineOwners()) {
  const ownId = session.user?.id || '';
  if (!isAdmin()) return owners.some(o => o.id === owner) ? owner : ownId || PIPELINE_UNASSIGNED;
  if (owner === PIPELINE_ALL || owner === PIPELINE_UNASSIGNED) return owner;
  if (owners.some(o => o.id === owner)) return owner;
  const legacy = owners.filter(o => o.name === owner);
  if (legacy.length === 1) return legacy[0].id;
  return owners.some(o => o.id === ownId) ? ownId : PIPELINE_ALL;
}

function pipelineOwnerMatches(lead, selected) {
  return selected === PIPELINE_ALL ||
    (selected === PIPELINE_UNASSIGNED ? !lead.ownerId : lead.ownerId === selected);
}

export function filterPipeline({ query = '', stage = '', owner = '' } = {}, pool) {
  const base = (pool || [...commercialLeads(), ...(state.sharedPipeline?.leads || [])]).filter(l => !isChileCompraLead(l) && PIPELINE_STAGES.includes(l.stage));
  const selected = pipelineOwnerSelection(owner);
  const q = query.trim().toLowerCase();
  return base.filter((l) => {
    const haystack = `${l.company} ${l.contact} ${l.email} ${l.industry} ${l.owner}`.toLowerCase();
    return pipelineOwnerMatches(l, selected) && (!q || haystack.includes(q)) && (!stage || l.stage === stage);
  });
}

function renderPipelineOwners(ui) {
  const owners = pipelineOwners();
  const selected = pipelineOwnerSelection(ui.pipelineFilters.owner, owners);
  ui.pipelineFilters.owner = selected;
  const pool = [...commercialLeads(), ...(state.sharedPipeline?.leads || [])].filter(l => !isChileCompraLead(l) && PIPELINE_STAGES.includes(l.stage));
  const count = id => pool.filter(l => pipelineOwnerMatches(l, id)).length;
  const ownId = session.user?.id || '';
  const options = isAdmin()
    ? [{ id: PIPELINE_ALL, name: 'Consolidado' }, ...owners, ...(count(PIPELINE_UNASSIGNED) || selected === PIPELINE_UNASSIGNED ? [{ id: PIPELINE_UNASSIGNED, name: 'Sin asignar' }] : [])]
    : owners;
  const current = options.find(o => o.id === selected);
  const shared = !isAdmin() && selected !== ownId;
  const rows = filterPipeline(ui.pipelineFilters);
  const total = rows.reduce((sum, l) => sum + Number(l.value || 0), 0);
  return `
    <div class="card" style="margin-bottom:16px">
      <div class="card-head"><h3>Embudo por ejecutivo</h3><span class="muted">${e(current?.name || 'Mi embudo')}${shared ? ' · Solo lectura' : ''}</span></div>
      <div class="card-body">
        <p class="muted" style="margin:0 0 10px">Ventas comerciales · Licitaciones y Convenio Marco se gestionan en ChileCompra.</p>
        <div class="button-row" style="flex-wrap:wrap;gap:8px;margin-bottom:12px" role="group" aria-label="Seleccionar embudo">
          ${options.map(o => `<button type="button" class="small-btn ${o.id === selected ? 'active-view' : ''}" data-action="pipeline-owner" data-id="${e(o.id)}" aria-pressed="${o.id === selected}">${e(o.id === ownId ? 'Mi embudo · ' + o.name : o.name)} · ${count(o.id)}</button>`).join('')}
        </div>
        <div class="toolbar">
          <input id="pipelineQuery" aria-label="Buscar prospectos" placeholder="Buscar empresa, contacto o correo" value="${e(ui.pipelineFilters.query)}" />
          <select id="pipelineStage" aria-label="Etapa">
            <option value="">Todas las etapas</option>
            ${PIPELINE_STAGES.map(s => `<option value="${e(s)}" ${ui.pipelineFilters.stage === s ? 'selected' : ''}>${e(s)}</option>`).join('')}
          </select>
          ${shared ? '' : '<button class="small-btn" data-action="export-pipeline-csv">Exportar a Excel</button>'}
          <span class="toolbar-summary">${rows.length} prospectos · ${fmtMoney(total)}</span>
        </div>
      </div>
    </div>`;
}

function renderPipelineKanban(ui) {
  const rows = filterPipeline(ui.pipelineFilters);
  return `
    <div class="notice">En escritorio arrastra las tarjetas. En móvil usa <strong>Mover</strong> para cambiar de etapa.</div>
    <div class="kanban">
      ${PIPELINE_STAGES.map((stage) => {
        const ls = rows.filter((l) => l.stage === stage);
        const sum = ls.reduce((s, l) => s + Number(l.value || 0), 0);
        return `<section class="kanban-col">
          <header class="kanban-head">
            <span>${e(stage)}</span>
            <span class="kanban-count">${ls.length}</span>
          </header>
          <div class="kanban-sum">${fmtMoney(sum)}</div>
          <div class="kanban-list" data-stage="${e(stage)}">
            ${ls
              .map(
                (l) => `<article class="deal-card" draggable="true" data-id="${l.id}"
                  data-action="open-detail" role="button" tabindex="0"
                  aria-label="Abrir ficha de ${e(l.company)}">
                  <div class="deal-company">${taskDot(l)}${e(l.company)}${l.isPrivate ? '<span class="badge warning" title="Privada: solo la ves tú">Privada</span>' : ''}</div>
                  <div class="meta">${e(l.contact || 'Sin contacto')}</div>
                  <div class="money">${fmtMoney(l.value)}</div>
                  <div class="meta ${l.nextDate && l.nextDate < todayISO() ? 'overdue' : ''}">${e(taskOf(l)?.title || 'Sin tarea agendada')}</div>
                  <div class="card-actions">
                    <button class="small-btn" data-action="move-stage" data-id="${l.id}">Mover</button>
                    <button class="small-btn" data-action="new-activity" data-id="${l.id}">Actividad</button>
                  </div>
                </article>`
              )
              .join('')}
          </div>
        </section>`;
      }).join('')}
    </div>`;
}

/** Ordena la lista del embudo. La etapa sigue el orden del embudo, no el alfabético. */
function sortPipeline(rows, { key = 'company', dir = 'asc' } = {}) {
  const value = (l) => {
    if (key === 'stage') return String(PIPELINE_STAGES.indexOf(l.stage)).padStart(3, '0');
    if (key === 'value') return Number(l.value || 0);
    if (key === 'nextDate') return l.nextDate || '9999-12-31';
    if (key === 'contact') return (l.contact || '').toLowerCase();
    if (key === 'owner') return (l.owner || '').toLowerCase();
    return (l.company || '').toLowerCase();
  };
  const sorted = [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (typeof x === 'number') return x - y;
    return String(x).localeCompare(String(y));
  });
  return dir === 'desc' ? sorted.reverse() : sorted;
}

const sortableTh = (label, key, sort) => {
  const active = sort.key === key;
  return `<th class="${active ? 'sorted' : ''}">
    <button class="th-sort" data-action="pipeline-sort" data-key="${key}">
      ${e(label)}<span class="sort-arrow">${active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
    </button>
  </th>`;
};

function renderPipelineList(ui) {
  const sort = ui.pipelineSort || { key: 'company', dir: 'asc' };
  const rows = sortPipeline(filterPipeline(ui.pipelineFilters), sort);

  return `
    ${
      rows.length
        ? `<div class="table-wrap"><table class="data-table">
            <thead><tr>
              ${sortableTh('Empresa', 'company', sort)}
              ${sortableTh('Contacto', 'contact', sort)}
              ${sortableTh('Etapa', 'stage', sort)}
              ${sortableTh('Valor', 'value', sort)}
              ${sortableTh('Gestión pendiente', 'nextDate', sort)}
              ${sortableTh('Responsable', 'owner', sort)}
              <th></th>
            </tr></thead>
            <tbody>${rows
              .map(
                (l) => `<tr>
                  <td><button class="link-btn" data-action="open-detail" data-id="${l.id}">${e(l.company)}</button><div class="muted">${e(l.industry || '')}</div></td>
                  <td>${e(l.contact || '—')}<div class="muted">${e(l.email || l.phone || '')}</div></td>
                  <td>${stageBadge(l.stage)}</td>
                  <td>${fmtMoney(l.value)}<div class="muted">${e(l.probability || 0)}%</div></td>
                  <td>${e(taskOf(l)?.title || '—')}<div class="muted ${l.nextDate && l.nextDate < todayISO() ? 'overdue' : ''}">${e(fmtDate(l.nextDate))}</div></td>
                  <td>${e(l.owner || '—')}</td>
                  <td><div class="actions">
                    <button class="small-btn" data-action="move-stage" data-id="${l.id}">Mover</button>
                    <button class="small-btn" data-action="new-activity" data-id="${l.id}">Actividad</button>
                  </div></td>
                </tr>`
              )
              .join('')}</tbody>
          </table></div>`
        : empty('Ningún prospecto coincide', 'Ajusta la búsqueda o limpia los filtros.')
    }`;
}

function renderSharedPipeline(ui) {
  const rows = sortPipeline(filterPipeline(ui.pipelineFilters), ui.pipelineSort);
  const notice = '<div class="notice">Embudo compartido de solo lectura. Puedes consultar las etapas y valores, sin modificar oportunidades ni acceder a fichas privadas.</div>';
  if (ui.pipelineView === 'list') return notice + (rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr>${sortableTh('Empresa','company',ui.pipelineSort)}${sortableTh('Etapa','stage',ui.pipelineSort)}${sortableTh('Valor','value',ui.pipelineSort)}${sortableTh('Gestión pendiente','nextDate',ui.pipelineSort)}</tr></thead><tbody>${rows.map(l => `<tr><td>${e(l.company)}<div class="muted">${e(l.industry || '')}</div></td><td>${stageBadge(l.stage)}</td><td>${fmtMoney(l.value)}</td><td>${e(l.nextAction || '—')}<div class="muted">${e(fmtDate(l.nextDate))}</div></td></tr>`).join('')}</tbody></table></div>` : empty('Sin prospectos','No hay oportunidades visibles con estos filtros.'));
  return notice + `<div class="kanban">${PIPELINE_STAGES.map(stage => {
    const ls = rows.filter(l => l.stage === stage);
    return `<section class="kanban-col"><header class="kanban-head"><span>${e(stage)}</span><span class="kanban-count">${ls.length}</span></header><div class="kanban-sum">${fmtMoney(ls.reduce((sum,l)=>sum+Number(l.value||0),0))}</div><div class="kanban-list">${ls.map(l=>`<article class="deal-card" draggable="false"><div class="deal-company">${e(l.company)}</div><div class="meta">${e(l.industry || l.owner || '')}</div><div class="money">${fmtMoney(l.value)}</div><div class="meta">${e(l.nextAction || 'Sin tarea agendada')}</div><span class="muted">Solo lectura</span></article>`).join('')}</div></section>`;
  }).join('')}</div>`;
}

export function renderPipeline(ui) {
  const view = ui.pipelineView || 'kanban';
  return `
    <div class="toolbar" style="margin-bottom:16px">
      <div class="button-row">
        <button class="small-btn ${view === 'kanban' ? 'active-view' : ''}" data-action="pipeline-view-kanban">Vista embudo</button>
        <button class="small-btn ${view === 'list' ? 'active-view' : ''}" data-action="pipeline-view-list">Vista lista</button>
      </div>
    </div>
    ${renderPipelineOwners(ui)}
    ${!isAdmin() && ui.pipelineFilters.owner !== session.user?.id ? renderSharedPipeline(ui) : view === 'list' ? renderPipelineList(ui) : renderPipelineKanban(ui)}`;
}

/* ---------------- Implementación ---------------- */

export function renderImplementation() {
  const won = state.leads.filter((l) => l.stage === 'Ganado');
  return `
    <div class="card">
      <div class="card-head"><h3>Clientes ganados · puesta en marcha</h3><span class="muted">${won.length} cliente(s)</span></div>
      <div class="card-body">
        ${
          won.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Cliente</th><th>Contacto</th><th>Valor</th><th>Alcance levantado</th><th>Integraciones</th><th>Próximo paso</th><th></th></tr></thead>
                <tbody>${won
                  .map((l) => {
                    const d = getDiscovery(l.id) || {};
                    const wonAt = l.stageHistory?.find((h) => h.stage === 'Ganado')?.at;
                    return `<tr>
                      <td><button class="link-btn" data-action="open-detail" data-id="${l.id}">${e(l.company)}</button><div class="muted">${wonAt ? `Ganado hace ${daysBetween(wonAt)} días` : ''}</div></td>
                      <td>${e(l.contact || '—')}<div class="muted">${e(l.email || '')}</div></td>
                      <td>${fmtMoney(l.value)}</td>
                      <td>${e((d.modules || []).join(', ') || 'Sin levantamiento')}</td>
                      <td>${e(d.integrations || '—')}</td>
                      <td>${e(l.nextAction || 'Coordinar reunión de inicio')}<div class="muted">${e(fmtDate(l.nextDate))}</div></td>
                      <td><button class="small-btn" data-action="open-discovery" data-id="${l.id}">Ver alcance</button></td>
                    </tr>`;
                  })
                  .join('')}</tbody>
              </table></div>`
            : empty('Sin clientes ganados', 'Al mover una oportunidad a “Ganado” aparece acá para su kick-off.')
        }
      </div>
    </div>`;
}

/* ---------------- Remarketing ---------------- */

export function renderRemarketing() {
  const rows = state.leads.filter((l) => l.stage === 'Remarketing');
  return `
    <div class="card">
      <div class="card-head"><h3>Prospectos en reactivación</h3><span class="muted">${rows.length} prospecto(s)</span></div>
      <div class="card-body">
        <div class="notice">Prospectos con un "no" temporal (no ahora, el próximo año, etc.). Usá los correos de seguimiento para retomar contacto sin perder el hilo.</div>
        ${
          rows.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Empresa</th><th>Contacto</th><th>Motivo</th><th>Valor</th><th>Próxima acción</th><th></th></tr></thead>
                <tbody>${rows
                  .map(
                    (l) => `<tr>
                      <td><button class="link-btn" data-action="open-detail" data-id="${l.id}">${e(l.company)}</button><div class="muted">${e(l.industry || '')}</div></td>
                      <td>${e(l.contact || '—')}<div class="muted">${e(l.email || l.phone || '')}</div></td>
                      <td>${e(l.remarketingReason || 'Sin especificar')}</td>
                      <td>${fmtMoney(l.value)}</td>
                      <td>${e(l.nextAction || '—')}<div class="muted ${l.nextDate && l.nextDate < todayISO() ? 'overdue' : ''}">${e(fmtDate(l.nextDate))}</div></td>
                      <td><div class="actions">
                        <button class="small-btn" data-action="remarketing-email" data-id="${l.id}" data-template="remarketing1">Correo 1</button>
                        <button class="small-btn" data-action="remarketing-email" data-id="${l.id}" data-template="remarketing2">Correo 2</button>
                        <button class="small-btn" data-action="remarketing-email" data-id="${l.id}" data-template="remarketing3">Correo 3</button>
                        <button class="small-btn" data-action="back-to-pipeline" data-id="${l.id}">Pasar a prospecto</button>
                        <button class="small-btn" data-action="move-stage" data-id="${l.id}">Mover</button>
                      </div></td>
                    </tr>`
                  )
                  .join('')}</tbody>
              </table></div>`
            : empty('Sin prospectos en remarketing', 'Cuando muevas una oportunidad a “Remarketing” aparece acá.')
        }
      </div>
    </div>`;
}

/* ---------------- Plantillas ---------------- */

/** Un saludo se escribe con el nombre de pila, no con nombre y apellido. */
const firstName = (full) => String(full || '').trim().split(/\s+/)[0] || '';

export function fillTemplate(text, leadId, contact = null) {
  const lead = getLead(leadId);
  const d = lead ? getDiscovery(lead.id) || {} : {};
  const fullName = contact?.name || lead?.contact || '';
  const name = firstName(fullName) || 'equipo';
  const map = {
    '{{nombre}}': name,
    '{{nombreCompleto}}': fullName || 'equipo',
    // Alias de la versión anterior: las plantillas ya guardadas siguen funcionando.
    '{{contacto}}': name,
    '{{empresa}}': lead?.company || 'su empresa',
    '{{cargo}}': contact?.role || lead?.role || '',
    '{{dolor}}': d.pain || 'la operación en terreno',
    '{{modulos}}': (d.modules || []).join(', ') || 'órdenes de trabajo y trazabilidad',
    // La firma sí va completa: uno se despide con nombre y apellido.
    '{{responsable}}': lead?.owner || ''
  };
  return Object.entries(map).reduce((acc, [k, v]) => acc.split(k).join(v), text);
}

const channelLabel = (channel) => TEMPLATE_CHANNELS.find((c) => c.id === channel)?.label || 'WhatsApp + Correo';

/**
 * Vista previa del mensaje ya resuelto: las variables reemplazadas por los datos
 * reales de la empresa elegida (o por ejemplos genéricos si no hay ninguna).
 */
export function templatePreviewHtml({ channel, subject, body }, leadId) {
  const filledSubject = fillTemplate(subject || '', leadId);
  const filledBody = fillTemplate(body || '', leadId);
  return `
    ${channel !== 'whatsapp' && filledSubject ? `<p class="preview-subject"><strong>Asunto:</strong> ${e(filledSubject)}</p>` : ''}
    <p class="preview-body">${e(filledBody).replace(/\n/g, '<br />') || '<span class="muted">Escribe el mensaje para ver la vista previa.</span>'}</p>`;
}

export function renderTemplates(ui) {
  const leadId = ui.templateLead;
  const channelFilter = ui.templateChannel || '';
  const rows = state.templates.filter((t) => !channelFilter || t.channel === channelFilter || t.channel === 'both').sort((a,b) => Number(Boolean(a.ownerId)) - Number(Boolean(b.ownerId)) || a.name.localeCompare(b.name, 'es'));
  const previewName = leadId ? getLead(leadId)?.company : 'ejemplo genérico';

  return `
    <div class="card">
      <div class="card-head template-card-head">
        <div>
          <h3>Plantillas de mensajes</h3>
          <span class="muted">Crea, ordena y prueba mensajes antes de usarlos con un prospecto.</span>
        </div>
        <div class="template-head-actions">
          ${isSuper() ? '<button class="ghost-btn" data-action="template-packages">Cargar paquete</button>' : ''}
          ${!isReadOnly() ? '<button class="primary-btn" data-action="new-template" data-personal="true">+ Personal</button>' : ''}
           ${isAdmin() ? '<button class="ghost-btn" data-action="new-template">+ Corporativa</button>' : ''}
        </div>
      </div>
      <div class="card-body">
        <div class="notice">
          <strong>Cómo funciona:</strong> aquí preparas mensajes reutilizables con variables como <code>{{empresa}}</code> o <code>{{nombre}}</code>.
          Las variables se completan al usar la plantilla desde la ficha de una empresa. <strong>Esta pantalla no envía mensajes.</strong> Las corporativas son compartidas; las personales son privadas de tu cuenta.
        </div>

        <div class="toolbar template-toolbar">
          <label class="template-filter">
            <span>Filtrar por canal</span>
            <select id="templateChannel">
              <option value="">Todos los canales</option>
              ${TEMPLATE_CHANNELS.filter((c) => c.id !== 'both')
                .map((c) => `<option value="${c.id}" ${channelFilter === c.id ? 'selected' : ''}>${e(c.label)}</option>`)
                .join('')}
            </select>
          </label>
          <span class="toolbar-summary">${rows.length} plantilla(s)</span>
        </div>

        ${
          rows.length
            ? `<div class="template-list">
                ${rows
                  .map(
                    (t, index) => `${index === 0 || Boolean(rows[index-1].ownerId) !== Boolean(t.ownerId) ? `<h4 style="margin:12px 0 4px">${t.ownerId ? 'Mis plantillas personales' : 'Plantillas corporativas'}</h4>` : ''}<details class="template-item" data-id="${t.id}" ${ui.templateOpen === t.id ? 'open' : ''}>
                      <summary>
                        <span class="template-title">${e(t.name || 'Sin nombre')}</span>
                        <span class="badge">${e(channelLabel(t.channel))}</span><span class="muted">${t.ownerId ? 'Personal' : 'Corporativa'}${canEditTemplate(t) ? '' : ' · Solo lectura'}</span>
                        <span class="template-peek">${e((t.body || '').replace(/\s+/g, ' ').slice(0, 70))}…</span>
                        <span class="unsaved-flag">Sin guardar</span>
                      </summary>

                      <div class="template-editor">
                        <div class="template-fields">
                          <label>Nombre
                            <input class="template-name" data-template-name="${t.id}" value="${e(t.name)}" placeholder="Ej. Presentación general" ${canEditTemplate(t) ? '' : 'readonly'} />
                          </label>
                          <label>Canal
                            <select class="template-channel" data-template-channel="${t.id}" ${canEditTemplate(t) ? '' : 'disabled'}>
                              ${TEMPLATE_CHANNELS.map((c) => `<option value="${c.id}" ${t.channel === c.id ? 'selected' : ''}>${e(c.label)}</option>`).join('')}
                            </select>
                          </label>
                          <label class="span-2 template-subject-field" ${t.channel === 'whatsapp' ? 'hidden' : ''}>Asunto del correo
                            <input class="template-subject" data-template-subject="${t.id}" value="${e(t.subject)}" placeholder="Asunto que verá el destinatario" ${canEditTemplate(t) ? '' : 'readonly'} />
                          </label>
                          <label class="span-2">Mensaje
                            <textarea data-template-body="${t.id}" rows="9" ${canEditTemplate(t) ? '' : 'readonly'}>${e(t.body)}</textarea>
                          </label>
                        </div>

                        <div class="var-chips" ${canEditTemplate(t) ? '' : 'hidden'}>
                          <span class="muted">Insertar variable:</span>
                          ${TEMPLATE_VARIABLES.map(
                            (v) => `<button type="button" class="var-chip" data-action="insert-var" data-id="${t.id}" data-var="${e(v)}">${e(v)}</button>`
                          ).join('')}
                        </div>

                        <div class="template-preview">
                          <div class="template-preview-head">
                            <div>
                              <h5>Comprobar mensaje</h5>
                              <p>Elige una empresa para reemplazar las variables y ver cómo quedaría el texto.</p>
                            </div>
                            <label>
                              <span>Usar datos de</span>
                              <select data-template-preview-lead>
                                <option value="">Ejemplo genérico</option>
                                ${state.leads.map((l) => `<option value="${l.id}" ${leadId === l.id ? 'selected' : ''}>${e(l.company)}</option>`).join('')}
                              </select>
                            </label>
                          </div>
                          <div class="template-preview-result">
                            <strong>${e(previewName || 'Ejemplo genérico')}</strong>
                            <div data-template-preview="${t.id}">${templatePreviewHtml(t, leadId)}</div>
                          </div>
                        </div>

                        <div class="template-actions">
                          ${canEditTemplate(t) ? `<button class="small-btn danger" data-action="delete-template" data-id="${t.id}">Eliminar</button>` : ''}
                          <button class="small-btn" data-action="copy-template" data-id="${t.id}">Copiar mensaje</button>
                          ${canEditTemplate(t) ? `<button class="primary-btn" data-action="save-template" data-id="${t.id}">Guardar plantilla</button>` : ''}
                           ${!t.ownerId && !isReadOnly() ? `<button class="small-btn" data-action="duplicate-personal-template" data-id="${t.id}">Duplicar como personal</button>` : ''}
                        </div>
                      </div>
                    </details>`
                  )
                  .join('')}
              </div>`
            : empty('Sin plantillas para este canal', 'Cambia el filtro o crea una nueva plantilla.')
        }
      </div>
    </div>`;
}

/* ---------------- Mi cuenta / Configuración ---------------- */

export function renderProfile() {
  const me = state.me;
  const role = USER_ROLES.find((r) => r.id === me?.role);
  const enabledModuleIds = new Set(Array.isArray(me?.moduleAccess)
    ? me.moduleAccess
    : USER_MODULES.map((module) => module.id));
  const navChoices = USER_MODULES.filter((module) => enabledModuleIds.has(module.id));
  const currentBottomNav = [...new Set(Array.isArray(me?.bottomNav) && me.bottomNav.length ? me.bottomNav : DEFAULT_BOTTOM_NAV)]
    .filter((id) => enabledModuleIds.has(id));
  navChoices.forEach((module) => {
    if (currentBottomNav.length < 4 && !currentBottomNav.includes(module.id)) currentBottomNav.push(module.id);
  });
  const bottomNav = currentBottomNav.slice(0, 4);
  const navOption = (selected = '') => [
    `<option value="" ${!selected ? 'selected' : ''}>No mostrar</option>`,
    ...navChoices.map((module) => `<option value="${module.id}" ${module.id === selected ? 'selected' : ''}>${e(module.label)}</option>`)
  ].join('');
  const navPreviewIcon = (id) => id === 'chilecompra'
    ? '<span class="profile-bottom-nav-logo profile-bottom-nav-logo--chilecompra" aria-label="ChileCompra"></span>'
    : `<span class="profile-bottom-nav-symbol profile-bottom-nav-symbol--${e(id)}" aria-hidden="true"></span>`;
  const navPreviewLabel = (id) => USER_MODULES.find((module) => module.id === id)?.label || id;

  return `
    <div class="card profile-settings-card">
      <div class="card-head">
        <div>
          <h3>Datos personales</h3>
          <span class="muted">Información y seguridad de acceso.</span>
        </div>
      </div>
      <div class="card-body">
        <div class="settings-grid">
          <label>Nombre<input id="profileName" value="${e(me?.name)}" placeholder="Tu nombre" /></label>
          <label>Correo<input value="${e(session.user?.email)}" disabled title="El correo se gestiona en el inicio de sesión" /></label>
          <label>Teléfono<input id="profilePhone" inputmode="tel" value="${e(me?.phone)}" placeholder="+56 9 ..." /></label>
          <label>Permiso<input value="${e(role?.label || me?.role)}" disabled /></label>
        </div>
        <p class="muted settings-hint" style="margin-top:10px">${e(role?.detail || '')}</p>
        <div class="button-row" style="margin-top:14px">
          <button class="primary-btn" data-action="save-profile">Guardar mis datos</button>
        </div>

        <h4 class="settings-subtitle">Contraseña</h4>
        <div class="settings-grid">
          <label>Nueva contraseña<input id="newPassword" type="password" placeholder="Mínimo 6 caracteres" autocomplete="new-password" /></label>
        </div>
        <div class="button-row" style="margin-top:10px">
          <button class="ghost-btn" data-action="change-password">Actualizar contraseña</button>
          <button class="ghost-btn" data-action="sign-out">Cerrar sesión</button>
        </div>
      </div>
    </div>

    <div class="card profile-app-card" style="margin-top:16px">
      <div class="card-head">
        <div>
          <h3>Aplicación CRM</h3>
          <span class="muted">Instalación y preferencias personales.</span>
        </div>
      </div>
      <div class="card-body">
        <p class="muted settings-hint">
          Instala CRM como aplicación para abrirlo desde tu escritorio o pantalla de inicio,
          sin depender de una pestaña del navegador.
        </p>
        <div class="button-row">
          <button class="primary-btn" data-action="install-pwa">Instalar CRM</button>
        </div>
        <p class="muted settings-hint" style="margin-top:10px">
          En iPhone o iPad, usa Compartir → Añadir a pantalla de inicio.
        </p>
      </div>
    </div>
    ${renderCallDetectionCard()}`;
}

function renderCallDetectionCard() {
  if (isReadOnly()) return '';
  const { info, token, url, body } = callSetup();
  const active = Boolean(info?.active);
  const status = !info
    ? 'Sin configurar.'
    : !active
      ? 'Desactivada.'
      : info.last_used_at
        ? `Activa. Último aviso desde tu teléfono: ${fmtDateTime(info.last_used_at)}.`
        : 'Activa. Todavía no llega ningún aviso desde tu teléfono.';
  const field = (label, value, id) => `
    <div class="call-setup-field">
      <span>${label}</span>
      <code>${e(value)}</code>
      <button type="button" class="small-btn" data-action="copy-call-config" data-id="${id}">Copiar</button>
    </div>`;

  return `
    <div class="card call-detect-card" style="margin-top:16px">
      <div class="card-head">
        <div>
          <h3>Llamadas desde tu teléfono</h3>
          <span class="muted">Android: al cortar con un prospecto, el CRM te pregunta si la registras.</span>
        </div>
      </div>
      <div class="card-body">
        <p class="muted settings-hint">${e(status)}</p>
        <div class="button-row">
          <button type="button" class="primary-btn" data-action="call-token-create">${info ? 'Generar llave nueva' : 'Generar llave'}</button>
          ${active ? '<button type="button" class="ghost-btn" data-action="call-token-disable">Desactivar</button>' : ''}
        </div>
        ${token ? '<p class="settings-hint" style="margin-top:12px"><strong>Copia el cuerpo ahora:</strong> la llave no se vuelve a mostrar.</p>' : ''}
        <details class="call-setup" ${token ? 'open' : ''}>
          <summary>Cómo configurar el teléfono</summary>
          ${field('Dirección (URL)', url, 'url')}
          ${field('Cuerpo', body, 'body')}
          <ol>
            <li>Instala <strong>MacroDroid</strong> desde Play Store y crea una macro nueva.</li>
            <li><strong>Activador:</strong> Llamada finalizada → cualquier número.</li>
            <li><strong>Acción 1:</strong> establecer la variable de texto <strong>crm</strong> con un guion (-).</li>
            <li><strong>Acción 2:</strong> Solicitud HTTP, método POST, con la dirección y el cuerpo de arriba (tipo application/json). Guarda la respuesta en la variable <strong>crm</strong> y marca «Bloquear las siguientes acciones hasta completar».</li>
            <li><strong>Acción 3:</strong> condición «Si» la variable <strong>crm</strong> contiene <strong>Hablaste</strong> → mostrar una notificación con el texto de <strong>crm</strong> que al tocarla abra ${e(window.CRM_PERSONAL_CONFIG.publicUrl)} → «Fin de si».</li>
            <li>Acepta los permisos que pida (incluido el registro de llamadas) y quita el ahorro de batería a MacroDroid.</li>
          </ol>
          <p class="muted settings-hint">Los nombres de las opciones pueden variar según la versión. Tu teléfono envía el número de cada llamada; el CRM solo guarda las que son de un prospecto tuyo.</p>
        </details>
      </div>
    </div>`;
}

export function renderSettings(ui = {}) {
  const me = state.me;
  const teamAdmin = isAdmin();
  const requestedSection = ui.settingsSection || 'home';
  const section = !teamAdmin && ['users', 'demo', 'data'].includes(requestedSection) ? 'home' : requestedSection;
  const teamSuper = isSuper();
  const members = [...state.team].sort((a, b) => Number(b.active) - Number(a.active) || String(a.name || a.email).localeCompare(String(b.name || b.email), 'es'));
  const activeMembers = members.filter((u) => u.active);
  const inactiveMembers = members.filter((u) => !u.active);
  const canManagePerson = (u) => teamSuper || ['comercial', 'visita'].includes(u.role);
  const roleOptionsFor = (u) =>
    USER_ROLES
      .filter((r) => teamSuper || ['comercial', 'visita'].includes(r.id))
      .map((r) => `<option value="${r.id}" ${u.role === r.id ? 'selected' : ''}>${e(r.label)}</option>`)
      .join('');
  const mobileNavMode = me?.mobileNavMode === 'bottom' ? 'bottom' : 'drawer';
  const mobileMenuPosition = me?.mobileMenuPosition === 'right' ? 'right' : 'left';
  const enabledModuleIds = new Set(Array.isArray(me?.moduleAccess) && me.moduleAccess.length
    ? me.moduleAccess
    : USER_MODULES.map((module) => module.id));
  const mobileNavChoices = USER_MODULES.filter((module) => enabledModuleIds.has(module.id));
  const mobileFavorites = [];
  [...(Array.isArray(me?.bottomNav) ? me.bottomNav : []), ...DEFAULT_BOTTOM_NAV, ...mobileNavChoices.map((module) => module.id)]
    .forEach((id) => {
      if (mobileFavorites.length >= 4 || mobileFavorites.includes(id) || !enabledModuleIds.has(id)) return;
      mobileFavorites.push(id);
    });
  const mobileFavoriteOption = (selected = '') =>
    mobileNavChoices.map((module) => `<option value="${module.id}" ${module.id === selected ? 'selected' : ''}>${e(module.label)}</option>`).join('');

  const moduleAccessHtml = (u, manageable) => {
    const selected = new Set(Array.isArray(u.moduleAccess) ? u.moduleAccess : USER_MODULES.map((module) => module.id));
    const rows = USER_MODULES.map((module) => `
      <label class="team-module-option">
        <input type="checkbox"
          data-team-module-profile="${u.id}"
          value="${module.id}"
          ${selected.has(module.id) ? 'checked' : ''}
          ${manageable ? '' : 'disabled'}>
        <span>
          <strong>${e(module.label)}</strong>
          <small>${e(module.detail)}</small>
        </span>
      </label>`).join('');
    const count = USER_MODULES.filter((module) => selected.has(module.id)).length;
    return `
      <details class="team-module-panel">
        <summary>
          <span>Módulos habilitados</span>
          <small>${count} de ${USER_MODULES.length}</small>
        </summary>
        <div class="team-module-panel-body">
          <div class="team-module-grid">${rows}</div>
          ${manageable ? `<button type="button" class="ghost-btn team-save-modules" data-action="team-save-modules" data-id="${u.id}">Guardar módulos</button>` : ''}
        </div>
      </details>`;
  };

  const trainingHtml = (u) => {
    if (!teamSuper) return '';
    const tutorials = availableTutorialsForRole(u.role);
    if (!tutorials.length) return '';
    const rows = tutorials.map((tutorial) => ({ tutorial, ...teamTutorialStatus(u.id, tutorial) }));
    const assignedCount = rows.filter((row) => row.assigned).length;
    return `
      <details class="team-module-panel team-training-panel">
        <summary>
          <span>Tutoriales asignados</span>
          <small>${assignedCount} de ${tutorials.length}</small>
        </summary>
        <div class="team-module-panel-body team-training-panel-body">
          <div class="team-training-list">
            ${rows.map(({ tutorial, assigned, assignment, progress }) => {
              const completed = progress?.status === 'completed';
              const inProgress = progress?.status === 'in_progress';
              const status = completed ? 'Completado' : inProgress ? 'En curso' : assigned ? 'Pendiente' : 'No asignado';
              const percent = completed ? 100 : inProgress
                ? Math.round(((Number(progress.current_step || 0) + 1) / tutorial.steps.length) * 100)
                : 0;
              return `
                <div class="team-training-row">
                  <label class="team-training-main">
                    <input type="checkbox"
                      data-tutorial-assign-profile="${u.id}"
                      data-tutorial-id="${tutorial.id}"
                      data-tutorial-version="${tutorial.version}"
                      ${assigned ? 'checked' : ''}>
                    <span>
                      <strong>${e(tutorial.name)}</strong>
                      <small>${tutorial.duration} min · ${e(status)}</small>
                    </span>
                  </label>
                  ${assigned ? `
                    <div class="team-training-actions">
                      <label><input type="checkbox"
                        data-tutorial-auto-profile="${u.id}"
                        data-tutorial-id="${tutorial.id}"
                        data-tutorial-version="${tutorial.version}"
                        ${assignment?.auto_start ? 'checked' : ''}> Mostrar al ingresar</label>
                      ${completed ? `<button type="button" class="link-btn"
                        data-tutorial-reset-profile="${u.id}"
                        data-tutorial-id="${tutorial.id}"
                        data-tutorial-version="${tutorial.version}">Reasignar</button>` : ''}
                    </div>
                    ${(inProgress || completed) ? `<div class="team-training-progress"><i style="width:${percent}%"></i></div>` : ''}
                  ` : ''}
                </div>`;
            }).join('')}
          </div>
        </div>
      </details>`;
  };

  const memberCard = (u) => {
    const mine = u.id === me?.id;
    const manageable = teamAdmin && canManagePerson(u);
    const role = USER_ROLES.find((r) => r.id === u.role);
    const initials = String(u.name || u.email || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?';

    return `
      <article class="team-member-card ${u.active ? '' : 'is-inactive'}">
        <div class="team-member-main">
          <span class="team-avatar" aria-hidden="true">${e(initials)}</span>
          <div class="team-member-copy">
            <div class="team-member-name">
              <strong>${e(u.name || 'Sin nombre')}</strong>
              ${mine ? '<span class="badge">Tú</span>' : ''}
              <span class="badge ${u.active ? 'success' : 'warning'}">${u.active ? 'Activo' : 'Dado de baja'}</span>
            </div>
            <span>${e(u.email)}</span>
            ${u.phone ? `<small>${e(u.phone)}</small>` : ''}
          </div>
        </div>
        <div class="team-member-controls">
          <label>
            <span>Perfil base</span>
            <select data-team-role data-id="${u.id}" ${!manageable || mine ? 'disabled' : ''}>
              ${roleOptionsFor(u)}
            </select>
          </label>
          <p class="team-role-help">${e(role?.detail || '')}</p>
          ${moduleAccessHtml(u, manageable)}
          ${trainingHtml(u)}
          ${manageable
            ? `<div class="team-member-actions">
                <button type="button" class="ghost-btn" data-action="team-resend" data-id="${u.id}" ${u.active ? '' : 'disabled'}>Reenviar acceso</button>
                <button type="button" class="ghost-btn ${u.active ? 'danger-text' : ''}" data-action="team-toggle-active" data-id="${u.id}" data-active="${u.active ? 'false' : 'true'}" ${mine ? 'disabled' : ''}>
                  ${u.active ? 'Dar de baja' : 'Reactivar'}
                </button>
              </div>`
            : '<p class="muted team-lock-note">No tienes permiso para modificar este perfil.</p>'}
        </div>
      </article>`;
  };

  const back = (title) => `
    <div class="settings-section-head">
      <button type="button" class="settings-back" data-action="settings-home" aria-label="Volver a Configuración">‹</button>
      <div><strong>${e(title)}</strong></div>
    </div>`;

  const usersSection = `
    ${back('Usuarios y permisos')}
    <div class="card team-settings-card">
      <div class="team-users-toolbar">
        ${teamAdmin ? '<button type="button" class="primary-btn" data-action="team-add">+ Agregar usuario</button>' : ''}
      </div>
      <div class="card-body">
        <div class="team-summary">
          <div><strong>${activeMembers.length}</strong><span>personas activas</span></div>
          <div><strong>${inactiveMembers.length}</strong><span>dados de baja</span></div>
          <div><strong>${activeMembers.filter((u) => u.role === 'comercial').length}</strong><span>comerciales</span></div>
        </div>
        <div class="team-members">
          ${activeMembers.length ? activeMembers.map(memberCard).join('') : empty('Sin personas activas', 'Agrega la primera persona al equipo.')}
        </div>
        ${inactiveMembers.length
          ? `<details class="team-inactive">
              <summary>Dados de baja (${inactiveMembers.length})</summary>
              <div class="team-members">${inactiveMembers.map(memberCard).join('')}</div>
            </details>`
          : ''}
      </div>
    </div>`;

  const navigationSection = `
    ${back('Navegación móvil')}
    <div class="card settings-mobile-nav-card">
      <div class="card-body mobile-nav-settings">
        <div class="mobile-nav-mode-grid" role="radiogroup" aria-label="Tipo de navegación móvil">
          <label class="mobile-nav-mode-option">
            <input type="radio" name="mobileNavMode" value="drawer" ${mobileNavMode === 'drawer' ? 'checked' : ''}>
            <span><strong>Menú hamburguesa</strong><small>Un botón en el encabezado abre todos tus módulos.</small></span>
          </label>
          <label class="mobile-nav-mode-option">
            <input type="radio" name="mobileNavMode" value="bottom" ${mobileNavMode === 'bottom' ? 'checked' : ''}>
            <span><strong>Barra inferior</strong><small>Cuatro accesos rápidos y “Más” para el resto.</small></span>
          </label>
        </div>
        <div id="mobileDrawerSettings" class="mobile-nav-dependent" ${mobileNavMode === 'drawer' ? '' : 'hidden'}>
          <label class="mobile-nav-field">
            <span>Ubicación</span>
            <select id="mobileMenuPosition">
              <option value="left" ${mobileMenuPosition === 'left' ? 'selected' : ''}>Izquierda</option>
              <option value="right" ${mobileMenuPosition === 'right' ? 'selected' : ''}>Derecha</option>
            </select>
          </label>
        </div>
        <div id="mobileBottomSettings" class="mobile-nav-dependent" ${mobileNavMode === 'bottom' ? '' : 'hidden'}>
          <div class="mobile-nav-field">
            <span>Accesos rápidos</span>
            <small>El quinto acceso siempre es “Más”.</small>
          </div>
          <div class="mobile-nav-favorites-grid">
            ${Array.from({ length: 4 }, (_, index) => {
              const selected = mobileFavorites[index] || mobileNavChoices[index]?.id || '';
              return `<label><span>Posición ${index + 1}</span><select data-mobile-nav-favorite="${index + 1}">${mobileFavoriteOption(selected)}</select></label>`;
            }).join('')}
          </div>
        </div>
        <div class="button-row mobile-nav-save">
          <button type="button" class="primary-btn" data-action="save-mobile-navigation">Guardar</button>
        </div>
      </div>
    </div>`;

  const demoSection = `
    ${back('Datos de demostración')}
    <div class="card settings-demo-card">
      <div class="card-body">
        <p class="muted settings-hint">Carga información de ejemplo para probar el CRM o elimina esos datos cuando termines.</p>
        <div class="button-row">
          <button class="ghost-btn" data-action="load-demo">Cargar datos demo</button>
          <button class="danger-btn" data-action="clear-demo">Borrar todos los datos</button>
        </div>
      </div>
    </div>`;

  if (section === 'account') {
    return `${back('Mi cuenta')}<div id="settingsAccountHost" class="settings-account-host">${renderProfile()}</div>`;
  }
  if (section === 'navigation') return navigationSection;
  if (section === 'users' && teamAdmin) return usersSection;
  if (section === 'demo' && teamAdmin) return demoSection;
  if (section === 'data' && teamAdmin) {
    return `${back('Datos y respaldo')}<div id="settingsDataSectionHost"></div>`;
  }

  return `
    <div class="card settings-hub-card">
      <div class="settings-hub-group">
        <span class="settings-hub-label">Cuenta</span>
        <button type="button" class="settings-hub-row" data-action="settings-open" data-id="account">
          <span class="settings-hub-icon">◉</span>
          <span><strong>Mi cuenta</strong><small>Datos personales, contraseña y aplicación.</small></span>
          <b>›</b>
        </button>
        <button type="button" class="settings-hub-row" data-action="settings-open" data-id="navigation">
          <span class="settings-hub-icon">☰</span>
          <span><strong>Navegación móvil</strong><small>Barra inferior o menú hamburguesa.</small></span>
          <b>›</b>
        </button>
      </div>
      ${teamAdmin ? `
        <div class="settings-hub-group">
          <span class="settings-hub-label">Administración</span>
          <button type="button" class="settings-hub-row" data-action="settings-open" data-id="users">
            <span class="settings-hub-icon">◎</span>
            <span><strong>Usuarios y permisos</strong><small>Accesos, perfiles y módulos habilitados.</small></span>
            <b>›</b>
          </button>
          <button type="button" class="settings-hub-row" data-action="settings-open" data-id="demo">
            <span class="settings-hub-icon">▦</span>
            <span><strong>Datos de demostración</strong><small>Carga o elimina contenido de prueba.</small></span>
            <b>›</b>
          </button>
          <button type="button" class="settings-hub-row" data-action="settings-open" data-id="data">
            <span class="settings-hub-icon">⇩</span>
            <span><strong>Datos y respaldo</strong><small>Exportar, importar y revisar sincronización.</small></span>
            <b>›</b>
          </button>
        </div>` : ''}
    </div>`;

}

/* ---------------- Cotizador ---------------- */

const quoteStatusBadge = (status) => {
  const tone = status === 'aceptada' ? 'success' : status === 'rechazada' ? 'danger' : status === 'enviada' ? 'warning' : '';
  return `<span class="badge ${tone}">${e(QUOTE_STATUS_LABEL[status] || status)}</span>`;
};

/** Cada opción es una cotización independiente; su historial mantiene el número. */
function quoteOptionRow(q, index) {
  const versions = versionsOf(q.rootId || q.id);
  const name = quotePlanLabel(q) || (q.alternativeOfRootId ? 'Propuesta alternativa' : 'Propuesta original');
  const monthly = q.totals?.monthly?.total == null ? 'Monto por confirmar'
    : fmtCurrency(q.totals.monthly.total, q.currency) + ' / mes · IVA incluido';
  return `<article class="quote-group-option" data-quote-id="${e(q.id)}">
    <div class="quote-option-top">
      <div class="quote-option-title-group">
        <strong>Opción ${index + 1} · ${e(name)}</strong>
        <span>${e(q.number || 'Sin número')} · versión vigente v${e(q.version)} ${quoteStatusBadge(q.status)}</span>
      </div>
      <div class="quote-option-price">
        <strong>${e(monthly)}</strong>
        <span>Contrato ${e(q.contractMonths)} meses · ${fmtCurrency(q.total, q.currency)} IVA incluido</span>
      </div>
    </div>
    <div class="quote-option-meta">${e(q.sellerName || q.owner || 'Sin vendedor')} · actualizada ${e(fmtDateTime(q.updatedAt))}</div>
    ${q.acceptedDate && q.status==='aceptada' ? `<div class="quote-option-meta">Aceptada el ${e(fmtDate(q.acceptedDate))} · ${e(({email:'Correo electrónico',whatsapp:'WhatsApp',verbal:'Confirmación verbal',oc:'Orden de compra del cliente',signed:'Cotización firmada'})[q.acceptanceMethod] || '')}${q.acceptanceNotes ? ` · ${e(q.acceptanceNotes)}` : ''}</div>` : ''}
    <div class="actions quote-option-actions">
      <button type="button" class="small-btn" data-action="view-quote" data-id="${e(q.id)}">Ver cotización</button>
      <button type="button" class="small-btn" data-action="edit-quote" data-id="${e(q.id)}">Editar (nueva versión)</button>
      <button type="button" class="small-btn" data-action="send-quote" data-id="${e(q.id)}">Preparar correo</button>
      ${!isReadOnly() && q.isCurrent && (isAdmin() || q.ownerId === session.user?.id) && (!q.leadId || canEditLeadLocally(q.leadId)) && !(q.status === 'aceptada' && q.acceptedDate) ? `<button type="button" class="primary-btn" data-action="accept-quote" data-id="${e(q.id)}">Registrar aceptación</button>` : ''}
      ${isAdmin() || q.ownerId === session.user?.id ? `<button type="button" class="small-btn danger" data-action="delete-quote" data-id="${e(q.id)}">Eliminar</button>` : ''}
    </div>
    ${versions.length > 1 ? `<details class="quote-option-history">
      <summary>Historial de versiones (${versions.length})</summary>
      <div class="quote-option-history-list">
        ${versions.map((v) => `<div class="quote-option-version">
          <span><strong>v${e(v.version)}</strong> ${v.isCurrent ? '<span class="badge success">Vigente</span>' : '<span class="muted">Anterior</span>'}</span>
          <span class="muted">${e(fmtDateTime(v.updatedAt))}</span>
          <button type="button" class="small-btn" data-action="view-quote" data-id="${e(v.id)}">Ver</button>
        </div>`).join('')}
      </div>
    </details>` : '<span class="quote-option-no-history">Sin versiones anteriores</span>'}
  </article>`;
}

/** Ficha única y expandible para cada familia de opciones relacionadas. */
function quoteGroupCard(group) {
  const choices = group.options;
  const first = choices.find((q) => !q.alternativeOfRootId) || choices[0];
  const lead = getLead(first.leadId);
  const company = lead?.company || first.client?.company || 'Cliente sin nombre';
  const count = choices.length;
  const versionCount = choices.reduce((sum, q) => sum + versionsOf(q.rootId || q.id).length, 0);
  const versionLabel = versionCount === 1 ? '1 versión' : `${versionCount} versiones`;
  return `<details class="quote-group-card" data-quote-group="${e(group.key)}">
    <summary class="quote-group-summary">
      <span class="quote-group-header">
        <strong class="quote-group-company">${e(company)}</strong>
        <span class="quote-group-count">${count} ${count === 1 ? 'opción comercial' : 'opciones comerciales'} · ${versionLabel}</span>
        ${!first.leadId ? '<span class="quote-group-unlinked">Sin ficha en el CRM</span>' : ''}
      </span>
      <span class="quote-group-disclose"><span>${count === 1 ? 'Ver propuesta' : 'Ver opciones'}</span><span class="quote-group-chevron" aria-hidden="true">⌄</span></span>
    </summary>
    <div class="quote-group-options">${choices.map((q, index) => quoteOptionRow(q, index)).join('')}</div>
  </details>`;
}

export function renderQuotesSection(leadId) {
  const groups = quoteGroupsOf(quotesOf(leadId));
  return groups.length
    ? `<div class="list quote-group-list">${groups.map((group) => quoteGroupCard(group)).join('')}</div>`
    : '<p class="muted">Sin cotizaciones para esta empresa.</p>';
}

export const PERIODICITY_LABEL = { unico: 'Único', mensual: 'Mensual' };

function renderPriceListItems(list) {
  const items = [...itemsOfPriceList(list.id)].sort((a, b) => Number(a.price) - Number(b.price) || a.name.localeCompare(b.name, 'es'));
  const admin = isAdmin();
  return `
    <div class="card" style="margin-top:16px">
      <div class="card-head">
        <div>
          <h3>${e(list.name)} <span class="badge">${e(list.currency)}</span> ${list.status === 'archivada' ? '<span class="badge warning">Archivada</span>' : ''}</h3>
          <p class="muted">${items.length} servicio(s) registrado(s).</p>
        </div>
        <div class="actions">
          <button class="small-btn" data-action="download-price-list-xlsx" data-id="${list.id}">Descargar Excel</button>
          <button class="small-btn" data-action="download-price-list-csv" data-id="${list.id}">Descargar CSV</button>
          ${admin ? `<button class="primary-btn" data-action="new-price-item" data-id="${list.id}">+ Agregar servicio</button>` : ''}
        </div>
      </div>
      <div class="card-body">
        <div class="price-list-brand-summary">
          <div class="price-list-brand-logo">
            ${list.issuerProfile?.logoUrl
              ? `<img src="${e(list.issuerProfile.logoUrl)}" alt="Logo ${e(list.issuerProfile.commercialName || list.issuerProfile.legalName || list.name)}" />`
              : '<span>LOGO</span>'}
          </div>
          <div class="price-list-brand-copy">
            <strong>${e(list.issuerProfile?.commercialName || list.issuerProfile?.legalName || 'Empresa no configurada')}</strong>
            ${list.issuerProfile?.legalName && list.issuerProfile?.legalName !== list.issuerProfile?.commercialName ? `<span>${e(list.issuerProfile.legalName)}</span>` : ''}
            ${list.issuerProfile?.rut ? `<small>RUT ${e(list.issuerProfile.rut)}</small>` : '<small>Configura la empresa que emitirá las cotizaciones de esta lista.</small>'}
            ${list.commercialInfo?.length ? `<small>${list.commercialInfo.length} beneficio(s) comercial(es) configurado(s)</small>` : ''}
          </div>
          ${admin ? `<button class="small-btn" data-action="edit-price-brand" data-id="${list.id}">Datos de empresa</button>` : ''}
        </div>
        ${
          items.length
            ? `<div class="table-wrap"><table class="data-table price-items-table">
                <thead><tr><th>Código</th><th>Nombre</th><th>Capacidades y alcance</th><th class="num">Precio ${e(list.currency)}</th><th>Periodicidad</th><th>Categoría</th><th>Activo</th>${admin ? '<th>Acciones</th>' : ''}</tr></thead>
                <tbody>${items
                  .map(
                    (it) => `<tr>
                      <td><strong>${e(it.code)}</strong></td>
                      <td>${e(it.name)}</td>
                      <td class="price-item-scope">${it.description ? e(it.description) : '—'}</td>
                      <td class="num">${fmtAmount(it.price, list.currency)}</td>
                      <td>${e(PERIODICITY_LABEL[it.periodicity] || it.periodicity)}</td>
                      <td>${e(it.category || '—')}</td>
                      <td>${it.active ? 'Sí' : '<span class="badge">No</span>'}</td>
                      ${
                        admin
                          ? `<td><div class="actions">
                              <button class="small-btn" data-action="edit-price-item" data-id="${it.id}">Editar</button>
                              <button class="small-btn danger" data-action="delete-price-item" data-id="${it.id}">Eliminar</button>
                            </div></td>`
                          : ''
                      }
                    </tr>`
                  )
                  .join('')}</tbody>
              </table></div>`
            : empty('Lista sin servicios', admin ? 'Agrega uno con "Agregar servicio".' : 'Todavía no hay servicios en esta lista.')
        }
      </div>
    </div>`;
}

function renderPriceLists(ui) {
  const lists = quoteState.priceLists;
  const admin = isAdmin();
  const selected = lists.find((l) => l.id === ui.priceListId) || lists.find((l) => l.isDefault) || lists.find((l) => l.status === 'vigente') || lists[0] || null;
  return `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>Listas de precios</h3>
          <p class="muted">Cada archivo importado crea una lista nueva. Al cotizar se elige la lista a usar.</p>
        </div>
        <div class="actions">
          <button class="small-btn" data-action="quotes-view-defender">TaskFlow Defender · configurar</button>
          ${lists.length ? '<button class="small-btn" data-action="download-all-price-lists">Descargar todas (Excel)</button>' : ''}
          ${admin ? '<button class="primary-btn" data-action="import-price-list">Importar lista</button>' : ''}
        </div>
      </div>
      <div class="card-body">
        ${
          lists.length
            ? `<div class="table-wrap"><table class="data-table">
                <thead><tr><th>Nombre</th><th>Empresa emisora</th><th>Moneda</th><th class="num">Servicios</th><th>Estado</th><th>Cargada</th><th>Acciones</th></tr></thead>
                <tbody>${lists
                  .map((l) => {
                    const items = itemsOfPriceList(l.id);
                    const active = items.filter((it) => it.active).length;
                    return `<tr class="${selected?.id === l.id ? 'row-selected' : ''}">
                      <td><strong>${e(l.name)}</strong>${l.sourceFile ? `<div class="muted">${e(l.sourceFile)}</div>` : ''}</td>
                      <td><div class="price-list-company-cell">
                        ${l.issuerProfile?.logoUrl ? `<img src="${e(l.issuerProfile.logoUrl)}" alt="" />` : ''}
                        <span>${e(l.issuerProfile?.commercialName || l.issuerProfile?.legalName || 'Sin configurar')}</span>
                      </div></td>
                      <td>${e(l.currency)}</td>
                      <td class="num">${active} de ${items.length} activos</td>
                      <td>${l.status === 'vigente' ? '<span class="badge success">Vigente</span>' : '<span class="badge warning">Archivada</span>'}${l.isDefault ? ' <span class="badge">Predefinida</span>' : ''}</td>
                      <td>${fmtDate(l.createdAt)}</td>
                      <td><div class="actions">
                        <button class="small-btn" data-action="view-price-list" data-id="${l.id}">Ver</button>
                        <button class="small-btn" data-action="download-price-list-xlsx" data-id="${l.id}" title="Descargar la lista actual completa en Excel">Excel</button>
                        <button class="small-btn" data-action="download-price-list-csv" data-id="${l.id}" title="Descargar la lista actual completa en CSV">CSV</button>
                        ${
                          admin
                            ? `<button class="small-btn" data-action="edit-price-brand" data-id="${l.id}">Empresa</button>
                               ${l.isDefault ? '' : `<button class="small-btn" data-action="set-default-price-list" data-id="${l.id}">Hacer predefinida</button>`}
                               <button class="small-btn" data-action="toggle-price-list" data-id="${l.id}">${l.status === 'vigente' ? 'Archivar' : 'Reactivar'}</button>
                               <button class="small-btn danger" data-action="delete-price-list" data-id="${l.id}">Eliminar</button>`
                            : ''
                        }
                      </div></td>
                    </tr>`;
                  })
                  .join('')}</tbody>
              </table></div>`
            : empty('Sin listas de precios', admin ? 'Carga la primera con "Importar lista".' : 'Un administrador debe cargar una lista de precios.')
        }
      </div>
    </div>
    ${selected ? renderPriceListItems(selected) : ''}`;
}

function renderQuotesList(ui) {
  const status = ui.quoteFilters?.status || '';
  const groups = quoteGroupsOf(quoteState.quotes, { status });
  const optionsCount = groups.reduce((sum, group) => sum + group.options.length, 0);
  return `
    <div class="card">
      <div class="card-head">
        <h3>Propuestas comerciales</h3>
        <div class="actions"><button class="small-btn" data-action="quotes-view-defender">TaskFlow Defender</button><button class="primary-btn" data-action="new-quote">+ Nueva cotización</button></div>
      </div>
      <div class="card-body">
        <div class="toolbar">
          <select id="quoteStatus">
            <option value="">Todos los estados</option>
            ${QUOTE_STATUSES.map((item) => `<option value="${item.id}" ${status === item.id ? 'selected' : ''}>${e(item.label)}</option>`).join('')}
          </select>
          <span class="toolbar-summary">${groups.length} ${groups.length === 1 ? 'grupo' : 'grupos'} · ${optionsCount} ${optionsCount === 1 ? 'opción vigente' : 'opciones vigentes'}</span>
        </div>
        ${groups.length
          ? `<div class="list quote-group-list">${groups.map((group) => quoteGroupCard(group)).join('')}</div>`
          : empty('Sin cotizaciones', 'Crea la primera con "Nueva cotización" o desde la ficha de una empresa.')}
      </div>
    </div>`;
}

// Cotizador comercial V2: vista independiente, solo lectura del catálogo vigente.
const commercialName = clientServiceName;
// Diseño V2 independiente del documento oficial y de sus cálculos.
const V2_BENEFITS = [
  ['Equipos y ubicaciones', 'Organiza máquinas e instalaciones según su ubicación operacional.'],
  ['Planes de mantenimiento', 'Define tareas y periodicidades para cada equipo.'],
  ['Programación de intervenciones', 'Estructura el trabajo preventivo y correctivo.'],
  ['Seguimiento del mantenimiento', 'Consulta planes, tareas y actividades de mantenimiento.']
];
export function commercialV2DocHtml({ company = '', contact = '', rows = [], currency = 'UF', early = false } = {}) {
  const monthly = rows.filter(x => x.period !== 'unico');
  const once = rows.filter(x => x.period === 'unico');
  const sum = xs => xs.reduce((total, x) => total + x.amount, 0);
  const money = n => fmtAmount(n, currency) + ' ' + e(currency);
  const table = xs => xs.length ? '<table style="width:100%;border-collapse:collapse;margin:12px 0 18px"><thead><tr style="background:#e8f2ff"><th style="padding:10px;text-align:left">Solución incluida</th><th>Cantidad</th><th style="text-align:right">Valor unitario</th><th style="text-align:right">Subtotal</th></tr></thead><tbody>' +
    xs.map(x => '<tr style="border-bottom:1px solid #dbe5f1"><td style="padding:10px"><strong>' + e(x.name) + '</strong><br><small>' + e(x.description || '') + '</small></td><td style="text-align:center">' + x.qty + '</td><td style="text-align:right">' + money(x.unitPrice) + '</td><td style="text-align:right"><strong>' + money(x.amount) + '</strong></td></tr>').join('') + '</tbody></table>' : '<p>No se seleccionaron servicios para esta etapa.</p>';
  return '<article class="commercial-v2-document" style="font:14px Arial,sans-serif;color:#172c49;background:white;padding:26px;max-width:780px;margin:auto">' +
    '<header style="background:#1B3257;color:white;padding:26px;border-radius:12px"><strong style="font-size:26px">Task<span style="color:#6CAAF4">Flow</span></strong><span style="float:right">4R Labs</span><p style="margin:20px 0 6px;color:#a8d5ff">PROPUESTA COMERCIAL · MANTENIMIENTO</p><h1 style="font-size:27px;line-height:1.2;margin:8px 0">El mantenimiento de tus equipos, planificado y bajo control</h1><p style="line-height:1.5">Organiza tus equipos, estructura planes de mantenimiento y prepara la gestión de intervenciones desde una plataforma modular.</p></header>' +
    '<p style="margin:18px 0"><strong>Empresa:</strong> ' + e(company || 'Por definir') + ' &nbsp; <strong>Contacto:</strong> ' + e(contact || 'Por definir') + '</p>' +
    '<h2 style="border-left:4px solid #1D71B8;padding-left:12px">¿Qué permite organizar la solución?</h2>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' + V2_BENEFITS.map(([title,desc])=>'<div style="border:1px solid #dce6f2;border-radius:9px;padding:12px"><strong>'+e(title)+'</strong><p style="margin:7px 0 0">'+e(desc)+'</p></div>').join('') + '</div>' +
    '<p style="font-size:12px;color:#4b617a;margin:14px 0">La disponibilidad de cada funcionalidad se confirma en el alcance contratado. Las automatizaciones, mediciones por uso y funciones predictivas mencionadas en la hoja de ruta no se incluyen por defecto.</p>' +
    '<h2 style="border-left:4px solid #1D71B8;padding-left:12px">Soluciones seleccionadas para su operación</h2><h3>Servicios mensuales</h3>' + table(monthly) +
    '<div style="background:#e7f2ff;border-radius:10px;padding:16px;display:flex;justify-content:space-between;align-items:center"><strong>Valor mensual de catálogo</strong><strong style="font-size:23px;color:#1D71B8">' + money(sum(monthly)) + '</strong></div>' +
    '<h3>Implementación y servicios de pago único</h3>' + table(once) +
    '<p><strong>Total de pago único:</strong> ' + money(sum(once)) + '</p>' +
    (early ? '<section style="border:1px solid #1B7533;border-radius:10px;padding:16px;margin:20px 0"><h3 style="color:#1B7533">Acceso anticipado · Beneficios sujetos a confirmación</h3><p>La duración del piloto, acompañamiento y condiciones de continuidad se especificarán en la propuesta individual. Los precios de catálogo anteriores no representan un cobro durante un eventual período gratuito.</p></section>' : '') +
    '<h2 style="border-left:4px solid #1D71B8;padding-left:12px">Próximos pasos</h2><p>Revisar el alcance → Coordinar demostración → Acordar implementación.</p>' +
    '<footer style="border-top:1px solid #ddd;padding-top:12px;font-size:11px;color:#53657c">Valores tomados de la lista de precios vigente del CRM, sin descuentos ni impuestos. Esta propuesta preliminar no constituye contratación; condiciones finales sujetas a confirmación de 4R Labs.</footer></article>';
}
function renderCommercialQuoteV2() {
  const list = quoteState.priceLists.find(x => x.isDefault) || quoteState.priceLists.find(x => x.status === 'vigente') || quoteState.priceLists[0];
  const items = list ? itemsOfPriceList(list.id).filter(x => x.active) : [];
  return '<section class="card" style="padding:24px"><h2>Propuesta comercial · TaskFlow</h2><p>Seleccione las soluciones, revise las capacidades incluidas y prepare una propuesta clara para su cliente.</p>' +
    '<div class="form-grid"><label>Empresa<input id="v2Company" placeholder="Nombre de la empresa"></label><label>Contacto<input id="v2Contact" placeholder="Nombre del contacto"></label><label>Modalidad<select id="v2Mode"><option value="standard">Comercial estándar</option><option value="early">Acceso anticipado</option></select></label></div>' +
    '<h3>Selecciona las soluciones</h3><div class="list">' + items.map(item=>'<label style="display:flex;align-items:center;gap:12px;padding:12px;border-bottom:1px solid #8883"><input type="checkbox" class="v2-select" data-code="'+e(item.code)+'" data-price="'+item.price+'" data-id="'+e(item.id)+'" data-period="'+e(item.periodicity)+'"><span style="flex:1"><strong>'+e(commercialName(item))+'</strong><small style="display:block">'+e(item.category)+' · '+e(item.periodicity === 'unico' ? 'Pago único' : 'Mensual')+'</small>'+((item.description || isInternalRepairService(item)) ? '<small class="price-item-scope" style="display:block">'+e(isInternalRepairService(item) ? clientServiceScope(item) : item.description)+'</small>' : '')+'</span><span>'+fmtAmount(item.price,list.currency)+' '+e(list.currency)+'</span><input type="number" class="v2-qty" value="1" min="1" step="1" style="width:65px" aria-label="Cantidad"></label>').join('') +
    '</div><div id="v2Summary" class="card" style="margin-top:18px;padding:18px">Selecciona los servicios para preparar tu propuesta.</div><div class="button-row" style="margin-top:16px"><button type="button" class="primary-btn" data-action="v2-print">Descargar propuesta PDF V2</button></div><p class="muted">Los importes se calculan en '+e(list?.currency || 'UF')+' con la lista vigente, sin alterar la cotización tradicional.</p></section>';
}

const defenderNumberInput = (field, label, value, min = 0) =>
  '<label>' + e(label) + '<input type="number" min="' + min + '" max="1000000" step="1" data-defender-field="' +
  e(field) + '" value="' + e(value) + '" /></label>';

export function renderDefenderSummaryHtml(input = {}) {
  const calc = calculateDefender(input);
  const money = (amount, decimals = 4) => Number(amount).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: decimals }) + ' UF';
  const table = [
    ['Hardware RFID en arriendo', calc.hardwareReference, calc.hardware],
    ['Etiquetas RFID', calc.tagsReference, calc.tags],
    ['Implementación', calc.implementationReference, calc.implementation],
    ['Software por usuario activo', calc.software * calc.config.months, calc.software]
  ].map(([name, base, monthly]) => '<tr><td>' + e(name) + '</td><td class="num">' + e(money(base, 2)) + '</td><td class="num">' + e(money(monthly)) + '</td></tr>').join('');
  return '<div class="table-wrap"><table class="data-table"><thead><tr><th>Componente</th><th class="num">Contrato neto</th><th class="num">Cuota mensual neta</th></tr></thead>' +
    '<tbody>' + table + '<tr><td><strong>Total</strong></td><td class="num"><strong>' + e(money(calc.contractNet, 2)) +
    '</strong></td><td class="num"><strong>' + e(money(calc.monthlyNet)) + '</strong></td></tr></tbody></table></div>' +
    '<p class="muted">Pago inicial: 0 UF · Mensual con IVA: ' + e(money(calc.monthlyWithVat)) +
    ' · ' + calc.tagged + ' elementos etiquetados · ' + calc.config.users + ' usuarios activos · ' + e(money(calc.software / calc.config.users, 2)) + ' por usuario/mes.</p>' +
    '<p class="muted">Tarifa del tramo aplicada a todos los usuarios. Los importes mensuales se muestran con hasta cuatro decimales; el contrato se calcula sin redondear cada cuota. Total estimado con dotación constante.</p>';
}
function renderDefenderCalculator(ui) {
  const c = calculateDefender(ui.defenderDraft || DEFENDER_DEFAULT).config;
  const select = (key, label, options) => '<label>' + e(label) + '<select data-defender-field="' + e(key) + '">' +
    options.map(([value, name]) => '<option value="' + e(value) + '"' + (String(value) === String(c[key]) ? ' selected' : '') + '>' + e(name) + '</option>').join('') + '</select></label>';
  return '<div class="card"><div class="card-head"><div><h3>TaskFlow Defender · cotizador</h3>' +
    '<p class="muted">Tarifas diciembre 2026. Sin pago inicial; hardware, etiquetas e implementación distribuidos en el plazo del contrato.</p></div></div>' +
    '<div class="card-body"><section class="quote-section"><h4>Configuración del cliente</h4><div class="form-grid">' +
    select('profile', 'Tipo de institución', Object.entries(DEFENDER_PROFILES).map(([key, val]) => [key, val.label])) +
    select('deployment', 'Modalidad tecnológica', [['saas','SaaS · nube 4R Labs'],['onprem','On-premise · infraestructura cliente']]) +
    defenderNumberInput('users', 'Usuarios activos estimados', c.users, 1) +
    defenderNumberInput('sites', 'Locales / dependencias', c.sites, 1) +
    select('months', 'Duración del contrato', [12,24,36].map(n => [n,n + ' meses'])) +
    '<div id="defenderHoursField" ' + (c.deployment !== 'onprem' ? 'hidden' : '') + '>' + defenderNumberInput('onPremHours', 'Horas totales on-premise (1,50 UF/h)', c.onPremHours, 1) + '</div></div></section>' +
    '<section class="quote-section"><h4>Hardware RFID</h4><p class="muted">Equipamiento sugerido por local. Puedes ajustar cantidades.</p><div class="form-grid">' +
    DEFENDER_HARDWARE.map(item => defenderNumberInput(item.key, item.name + ' · ' + item.price + ' UF', c[item.key])).join('') +
    '</div></section><section class="quote-section"><h4>Etiquetas RFID por tipo</h4><p class="muted">Cantidades sugeridas según perfil y dotación, editables.</p><div class="form-grid">' +
    DEFENDER_TAGS.map(item => defenderNumberInput(item.key, item.name + ' · ' + item.price.toLocaleString('es-CL') + ' UF', c[item.key])).join('') +
    '</div></section><section class="quote-section"><h4>Resumen valorizado</h4><div id="defenderSummaryRoot">' + renderDefenderSummaryHtml(c) + '</div></section>' +
    '<div class="actions"><button type="button" class="primary-btn" data-action="defender-prepare-quote">Preparar cotización</button></div>' +
    '<p class="muted">El administrador registra el catálogo por plazo en el primer uso. Las cotizaciones anteriores se mantienen intactas.</p></div></div>';
}

export function renderQuotes(ui) {
  const view = ui.quotesView || 'list';
  return `
    <div class="toolbar" style="margin-bottom:16px">
      <div class="button-row">
        <button class="small-btn ${view === 'list' ? 'active-view' : ''}" data-action="quotes-view-list">Cotizaciones</button>
        <button class="small-btn ${view === 'lists' ? 'active-view' : ''}" data-action="quotes-view-lists">Listas de precios</button>
        <button class="small-btn ${view === 'defender' ? 'active-view' : ''}" data-action="quotes-view-defender">TaskFlow Defender</button>
        <button class="small-btn ${view === 'v2' ? 'active-view' : ''}" data-action="quotes-view-v2">Cotizador comercial V2</button>
      </div>
    </div>
    ${view === 'v2' ? renderCommercialQuoteV2() : view === 'lists' ? renderPriceLists(ui) : view === 'defender' ? renderDefenderCalculator(ui) : renderQuotesList(ui)}`;
}

/* ---------- Documento de cotización (vista previa, "Ver" y PDF) ---------- */

const optionLabel = (list, id) => list.find((x) => x.id === id)?.label || '—';

/**
 * Documento de una cotización. `doc` es la misma forma para un borrador (con el
 * cálculo de quote_preview) y para una versión guardada: encabezado, líneas con
 * sus montos por mes 1 y `totals` { setup, monthly, projection, contract }.
 * Usa colores fijos (papel blanco) para verse igual en tema oscuro y en el PDF.
 */
export function quoteDocHtml(doc) {
  const match = (doc.notes || '').match(/\[\[TF_EARLY:(.*?)\]\]/);
  let early = doc.early || null;
  try { if (!early && match) early = JSON.parse(decodeURIComponent(match[1])); } catch {}
  const notesWithoutEarly = match ? (doc.notes || '').replace(match[0], '').trim() : doc.notes;
  const parsedOptional = readOptionalQuoteData(notesWithoutEarly);
  const cleanNotes = parsedOptional.notes;
  const optionalItems = Array.isArray(doc.optionalItems) ? doc.optionalItems : parsedOptional.items;
  const cur = doc.currency || 'UF';
  const absorbed = doc.absorbIva === true;
  const detailTaxLabel = absorbed ? 'IVA incluido' : 'neto';
  const t = doc.totals || {};
  const client = doc.client || {};
  const issuer = doc.issuer || {};
  const commercialInfo = Array.isArray(doc.commercialInfo) ? doc.commercialInfo.filter(Boolean) : [];
  const issuerName = issuer.commercialName || issuer.legalName || QUOTE_ISSUER.name || '';
  // La cotización guardada tiene prioridad; para versiones anteriores usamos
  // el alcance del catálogo y, finalmente, la ficha descriptiva del producto.
  const quotedLines = (doc.lines || []).map((line) => ({
    ...line, description: clientServiceScope(line)
  }));
  const defender = defenderDocumentSummary(doc);
  const setup = quotedLines.filter((l) => l.periodicity === 'unico');
  const monthly = quotedLines.filter((l) => l.periodicity !== 'unico');
  const amount = (n) => defender && cur === 'UF' ? Number(n || 0).toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : fmtAmount(n, cur);
  const scopeHtml = (item) => `<ul class="qd-line-scope">${clientServiceScope(item).split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => `<li>${e(line.replace(/^[-•]\s*/, ''))}</li>`).join('')}</ul>`;
  const moduleTag = item => `<span class="qd-billing-tag qd-module-tag">${e(clientServiceModule(item))}</span>`;
  // Bloques cortos e indivisibles para html2pdf: una tabla HTML larga puede
  // partir un <tr> aunque tenga break-inside: avoid. Cada bloque lleva una
  // cabecera propia y puede comenzar en otra hoja sin dividir ningún pack.
  const optionalGroups = [];
  for (let i = 0; i < optionalItems.length; i += 4) {
    optionalGroups.push(optionalItems.slice(i, i + 4));
  }

  // Una sola tabla comercial, con cobros únicos y recurrentes diferenciados.
  // Con muchas líneas se conserva el encabezado al paginar grupos de 5 filas.
  const financialRows = [...setup, ...monthly];
  const financialGroups = [];
  for (let i = 0; i < financialRows.length; i += 5) {
    financialGroups.push(financialRows.slice(i, i + 5));
  }
  const financialTable = (rows) => `
    <table class="qd-table qd-unified-table">
      <thead><tr><th>Solución</th><th class="num">Cant.</th><th class="num">Valor unit. ${cur} (${detailTaxLabel})</th><th class="num">Valor base ${cur} (${detailTaxLabel})</th><th class="num">Descuento ${cur} (${detailTaxLabel})</th><th class="num">Subtotal ${cur} (${detailTaxLabel})</th></tr></thead>
      <tbody>${rows.map((l) => `<tr>
        <td data-label="Solución">
          <strong>${e(commercialName(l))}</strong>
          ${moduleTag(l)}
          ${scopeHtml(l)}
        </td>
        <td class="num" data-label="Cantidad">${fmtNumber(l.quantity)}</td>
        <td class="num" data-label="Valor unitario ${cur}">${amount(l.unitPrice)}</td>
        <td class="num" data-label="Valor base ${cur}">${amount(l.subtotal)}</td>
        <td class="num qd-disc" data-label="Descuento ${cur}">${amount(l.discount)}</td>
        <td class="num" data-label="Total ${cur}"><strong>${amount(l.total)}</strong></td>
      </tr>`).join('')}</tbody>
    </table>`;

  const summaryRow = (totals, label, recurring) => {
    const prices = quoteDiscountComparison(totals, { absorbIva: absorbed });
    return `
      <div class="qd-economic-summary-row">
        <div class="qd-economic-summary-heading">
          <strong>${label} (IVA incluido)</strong>
          <span>${recurring ? 'Suscripción mensual' : 'Pago único'}</span>
        </div>
        <div class="qd-economic-summary-columns">
          <div class="qd-economic-summary-value qd-economic-before">
            <span>Precio sin descuento (IVA incluido)</span>
            <strong>${amount(prices.listWithVat)} ${cur}</strong>
          </div>
          <div class="qd-economic-summary-value qd-economic-discount">
            <span>Descuento aplicado <b>${quoteDiscountPercent(prices.discountPercent)}</b></span>
            <strong>−${amount(prices.savedWithVat)} ${cur}</strong>
          </div>
          <div class="qd-economic-summary-value qd-economic-after">
            <span>${recurring ? 'Total mensual' : label} con descuento (IVA incluido)</span>
            <strong>${amount(prices.finalWithVat)} ${cur}</strong>
          </div>
        </div>
        <p class="qd-economic-summary-note">${absorbed
          ? 'Valores finales con IVA incluido.'
          : `Precio con descuento: neto ${amount(prices.netAfterDiscount)} ${cur} + IVA 19% ${amount(prices.vatAfterDiscount)} ${cur}.`}</p>
      </div>`;
  };

  return `
    <div class="quote-doc">
      <div class="qd-head">
        <div class="qd-issuer">
          ${issuer.logoUrl
            ? `<img class="qd-logo" src="${e(issuer.logoUrl)}" alt="${e(issuerName || 'Logo')}" />`
            : '<div class="crm-brand-mark qd-brand-mark" aria-label="CRM">CRM</div>'}
          ${issuerName ? `<strong>${e(issuerName)}</strong>` : ''}
          ${issuer.legalName && issuer.legalName !== issuerName ? `<span>${e(issuer.legalName)}</span>` : ''}
          ${issuer.rut ? `<span>RUT ${e(issuer.rut)}</span>` : ''}
          ${issuer.email ? `<span>${e(issuer.email)}</span>` : ''}
          ${issuer.phone ? `<span>${e(issuer.phone)}</span>` : ''}
          ${issuer.website ? `<span>${e(issuer.website)}</span>` : ''}
          ${issuer.address ? `<span>${e(issuer.address)}</span>` : ''}
        </div>
        <div class="qd-client">
          <div>Cliente: <strong>${e(client.company || '—')}</strong></div>
          ${client.rut ? `<div>RUT: ${e(client.rut)}</div>` : ''}
          <div>Cotización: <strong>${e(doc.number || 'Se asigna al guardar')}</strong>${doc.version > 1 ? ` · versión ${doc.version}` : ''}</div>
          <div>Vendedor: <strong>${e(doc.owner || '—')}</strong></div>
          <div>Contacto: ${e(client.contact || '—')}${client.role ? ` (${e(client.role)})` : ''}</div>
          ${client.email || client.phone ? `<div>${e([client.email, client.phone].filter(Boolean).join(' · '))}</div>` : ''}
        </div>
        <div class="qd-meta">
          <div>Fecha: ${e(fmtDate(doc.quoteDate) || '—')}</div>
          <div>Vencimiento: ${e(fmtDate(doc.validUntil) || '—')}</div>
          <div>Meses contrato: ${e(doc.contractMonths)}</div>
          <div>Forma de pago: ${e(optionLabel(PAYMENT_METHODS, doc.paymentMethod))}</div>
          <div>Condición: ${e(optionLabel(PAYMENT_TERMS, doc.paymentTerms))}</div>
        </div>
      </div>
      <section class="qd-proposal-intro">
        <strong>${defender ? 'Propuesta técnico-comercial TaskFlow Defender' : 'Propuesta de soluciones TaskFlow'}</strong>
        <p>Las capacidades y condiciones que se presentan a continuación corresponden a los servicios seleccionados para su operación.</p>
      </section>
      ${early ? `<section class="qd-commercial"><h3>Acceso Anticipado TaskFlow</h3><p>Piloto: ${e(early.days)} días. Precio piloto: ${amount(early.pilotPrice)}.</p><p>Alcance: ${e(early.scope)}</p><p>Condiciones: ${e(early.conditions)}</p><p>Beneficio posterior: ${e(early.benefit === '40x6' ? '40 % por seis meses' : early.benefit === 'preferential12' ? 'Tarifa preferencial por doce meses' : 'Sin descuento')}</p><p>Los precios siguientes corresponden a contratación posterior opcional.</p></section>` : ''}
      ${defender ? defenderProposalSections(doc).map(section => `<section class="qd-commercial"><h3>${e(section.title)}</h3>${section.paragraphs.map(p=>`<p>${e(p)}</p>`).join("")}</section>`).join("") : ""}
      ${!defender && cleanNotes ? `<p class="qd-notes"><strong>${defender ? "Condiciones comerciales" : "Observaciones"}:</strong> ${e(cleanNotes)}</p>` : ''}
      ${commercialInfo.length ? `
        <section class="qd-commercial qd-included-benefits">
          <h4>Incluidos</h4>
          <ul>${commercialInfo.map((item) => `<li>${e(item)}</li>`).join('')}</ul>
        </section>` : ''}

      <section class="qd-price-section qd-unified-economics">
        <h3 class="qd-economic-title">${defender ? "5. Cotización" : "Propuesta económica"}</h3>
        <p class="qd-economic-caption">${defender ? (defender.singlePayment ? 'Pago único por todo el contrato. Valores netos en UF, más IVA.' : 'Sin pago inicial. Cuotas netas en UF, más IVA. Software por usuario activo.') : 'Servicios de pago único y suscripción mensual. Los importes de cada modalidad se calculan por separado.'}</p>
        ${defender ? `<div class="qd-financial-group"><h4>Resumen Defender · ${defender.singlePayment ? "pago único neto" : "cuota mensual neta"}</h4>
          <table class="qd-table"><thead><tr><th>Componente</th><th class="num">${defender.singlePayment ? "UF contrato" : "UF/mes"}</th></tr></thead><tbody>
          ${defender.groups.map(g => `<tr><td>${e(g.name)}</td><td class="num">${amount(g.monthly)}</td></tr>`).join('')}
          ${defender.singlePayment ? "" : `<tr><td><strong>Total mensual neto</strong></td><td class="num"><strong>${amount(defender.monthly)}</strong></td></tr>`}
          <tr><td>Total contrato neto</td><td class="num">${fmtAmount(defender.contract, cur)}</td></tr></tbody></table>
          ${defender.ufValue > 0 ? `<p>CLP referencial: ${fmtAmount(defender.monthly * defender.ufValue, 'CLP')} al mes · ${fmtAmount(defender.contract * defender.ufValue, 'CLP')} contrato (UF de referencia: ${fmtAmount(defender.ufValue, 'CLP')} CLP).</p>` : ''}
          </div>` : ''}
        ${financialGroups.length ? financialGroups.map((group, i) => `<div class="qd-financial-group">
          ${i ? '<div class="qd-financial-continued">Detalle de servicios (continuación)</div>' : ''}
          ${financialTable(group)}
        </div>`).join('') : '<p class="qd-empty">No se han seleccionado servicios.</p>'}
        <div class="qd-economic-summary">
          <h4>Resumen de valores</h4>
          ${setup.length ? summaryRow(t.setup, defender?.singlePayment ? 'Pago único del contrato' : 'Total puesta en marcha', false) : ''}
          ${defender?.singlePayment ? '' : summaryRow(t.monthly, 'Total mensual', true)}
        </div>
      </section>

      ${optionalGroups.length ? `<section class="qd-optionals-section">
        ${optionalGroups.map((group, groupIndex) => `<div class="qd-optional-page-group">
          ${groupIndex === 0 ? `<h4>Complementos opcionales (contratación por separado)</h4>
          <p class="qd-optional-notice"><strong>Valores informativos.</strong> Estos productos no forman parte de la solución contratada y no se incluyen en el total ni en la proyección del contrato.</p>`
          : `<p class="qd-optional-continued">Complementos opcionales (continuación)</p>`}
          <table class="qd-table qd-optional-table">
            <thead><tr><th>Complemento</th><th class="num">Cant.</th><th class="num">Precio unit. ${cur}</th><th class="num">Valor referencial ${cur}</th></tr></thead>
            <tbody>${group.map((it) => `<tr>
              <td data-label="Complemento"><strong>${e(catalogServiceName(it))}</strong> ${moduleTag(it)}${scopeHtml(it)}</td>
              <td class="num" data-label="Cantidad">${fmtNumber(it.quantity)}</td>
              <td class="num" data-label="Precio unitario ${cur}">${amount(it.unitPrice)}<div class="qd-muted">${it.includesIva ? 'IVA incluido' : 'neto + IVA'} · ${it.periodicity === 'unico' ? 'pago único' : 'mensual'}</div></td>
              <td class="num" data-label="Valor referencial ${cur}"><strong>${amount(it.total)}</strong><div class="qd-muted">IVA incluido</div></td>
            </tr>`).join('')}</tbody>
          </table>
        </div>`).join('')}
      </section>` : ''}

      <section class="qd-projection-summary">
      <h4>${defender?.singlePayment ? "Resumen del contrato" : "Proyección de valores mensuales"} <span class="qd-muted">(IVA incluido)</span></h4>
      <div class="qd-months">${(t.projection || [])
        .map((p) => `<div><span>Mes ${p.month}</span><strong>${amount(p.total)}</strong></div>`)
        .join('')}</div>

      <div class="qd-totals qd-contract">
        ${absorbed ? '' : `<div><span>Neto contrato (${e(doc.contractMonths)} meses${defender ? "" : " + habilitación"})</span><span>${amount(t.contract?.net)}</span></div>
        <div><span>IVA 19%</span><span>${amount(t.contract?.iva)}</span></div>`}
        <div class="qd-final"><span>Valor total del contrato ${cur} (IVA incluido)</span><span>${amount(t.contract?.total)}</span></div>
      </div>
      </section>
      ${defender ? `<section class="qd-commercial"><h3>6. Condiciones comerciales</h3><p>${e(cleanNotes)}</p></section><section class="qd-commercial"><h3>7. Contacto</h3><p>${e(doc.owner || "")} · 4R Labs · TaskFlow Defender</p></section>` : `      <section class="qd-closing qd-roadmap">
        <div class="qd-closing-intro">
          <span>IMPLEMENTACIÓN TASKFLOW</span>
          <h4>Próximos pasos: de la contratación a la operación</h4>
          <p>Un proceso de puesta en marcha acompañado, con actividades y responsables coordinados con el cliente.</p>
        </div>
        <ol class="qd-roadmap-steps">
          ${QUOTE_IMPLEMENTATION_STEPS.map((step, i) => `<li class="qd-roadmap-step ${i === QUOTE_IMPLEMENTATION_STEPS.length - 1 ? 'qd-roadmap-step-final' : ''}">
            <div class="qd-roadmap-phase"><span>${String(i + 1).padStart(2, '0')}</span><strong>${e(step.period)}</strong><small>${e(step.title)}</small></div>
            <p>${e(step.body)}</p>
          </li>`).join('')}
        </ol>
      </section>`}
    </div>`;
}

/** Documento a partir de una versión guardada. */
export function quoteDocFromSaved(q) {
  const list = quoteState.priceLists.find((row) => row.id === q.priceListId);
  const savedIssuer = q.issuer && Object.keys(q.issuer).length ? q.issuer : null;
  const savedCommercial = Array.isArray(q.commercialInfo) && q.commercialInfo.length ? q.commercialInfo : null;
  return {
    number: q.number,
    version: q.version,
    status: q.status,
    owner: q.sellerName || q.owner,
    currency: q.currency,
    absorbIva: q.absorbIva === true,
    ufValue: q.ufValue,
    ufDate: q.ufDate,
    usdValue: q.usdValue,
    usdDate: q.usdDate,
    quoteDate: q.quoteDate,
    validUntil: q.validUntil,
    contractMonths: q.contractMonths,
    paymentMethod: q.paymentMethod,
    paymentTerms: q.paymentTerms,
    notes: q.notes,
    optionalItems: q.optionalItems || readOptionalQuoteData(q.notes).items,
    client: q.client,
    issuer: savedIssuer || list?.issuerProfile || {},
    commercialInfo: savedCommercial || list?.commercialInfo || [],
    lines: q.items.map((item) => {
      const currentCatalog = quoteState.priceListItems.find((row) =>
        row.id === item.priceListItemId && row.priceListId === q.priceListId);
      return {
        ...item,
        category: item.category || currentCatalog?.category || '',
        description: item.description?.trim() || currentCatalog?.description || ''
      };
    }),
    totals: q.totals
  };
}

/* ---------- Constructor de cotización ---------- */

const PERIODICITY_BADGE = (p) => `<span class="badge">${p === 'unico' ? 'único' : 'mensual'}</span>`;

/** Detalle de la capacidad del producto elegido antes de incorporarlo a la propuesta. */
export function quoteCatalogServiceInfoHtml(itemId, { optional = false } = {}) {
  const item = quoteState.priceListItems.find((entry) => entry.id === itemId);
  if (!item) return '<p class="muted quote-service-info-empty">Selecciona un producto para consultar sus características.</p>';
  const description = clientServiceScope(item);
  const features = String(description || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const list = quoteState.priceLists.find((entry) => entry.id === item.priceListId);
  const price = fmtCurrency(item.price, list?.currency || 'UF');
  const periodicity = item.periodicity === 'unico' ? 'pago único' : 'mensual';
  const name = clientServiceName(item);
  return `<div class="quote-service-info-card" role="status" aria-live="polite">
    <div class="quote-service-info-heading">
      <div><span class="quote-service-info-eyebrow">Qué incluye el producto seleccionado</span>
      <strong>${e(name)}</strong></div>
      <span class="quote-service-info-price">${e(price)} · ${e(periodicity)}</span>
    </div>
    <ul class="quote-service-info-features">${features.map((feature) => `<li>${e(feature)}</li>`).join('')}</ul>
    <p class="quote-service-info-hint">${optional
      ? 'Complemento informativo: no forma parte del total del contrato salvo contratación posterior.'
      : 'Estas capacidades se incluyen si agregas este producto a la cotización.'}</p>
  </div>`;
}

const quoteLineDetailHtml = (item) => {
  if (!item) return '';
  const scope = clientServiceScope(item).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return scope.length ? `<details class="quote-line-details">
    <summary>Ver qué incluye</summary>
    <ul>${scope.map((line) => `<li>${e(line)}</li>`).join('')}</ul>
  </details>` : '';
};

/** Líneas del borrador. Los montos vienen del último cálculo del servidor (`builder.calc`). */
export function quoteLinesHtml(builder) {
  const cur = builder.currency;
  const calcItem = (ref) => builder.calc?.items?.find((x) => x.ref === ref);
  const calcLine = (ref) => builder.calc?.lines?.find((x) => x.ref === ref);
  const dash = '—';
  if (!builder.items.length) return '<p class="muted">Sin líneas. Agrega servicios desde el catálogo con el botón +.</p>';
  return `<div class="table-wrap"><table class="data-table quote-lines-table">
    <thead><tr><th>Servicio</th><th class="num">Cant.</th><th class="num">P. unit. ${cur}</th><th class="num">Subtotal</th><th class="num">Dscto</th><th class="num">Total</th><th></th></tr></thead>
    <tbody>${builder.items
      .map((it) => {
        const li = quoteState.priceListItems.find((x) => x.id === it.priceListItemId);
        const ci = calcItem(it.ref);
        const cl = calcLine(it.ref);
        return `<tr>
          <td>${e(commercialName(li || { code: "", name: "Servicio no disponible" }))} ${PERIODICITY_BADGE(li?.periodicity)}<div class="qd-code">${e(li?.code || '')}</div>${quoteLineDetailHtml(li)}</td>
          <td class="num"><input class="cell-input qty" type="number" min="1" step="1" data-quote-line-qty="${e(it.ref)}" value="${e(it.quantity)}" /></td>
          <td class="num">${ci ? fmtAmount(ci.unit_price, cur) : dash}</td>
          <td class="num">${cl ? fmtAmount(cl.subtotal, cur) : dash}</td>
          <td class="num qd-disc">${cl ? fmtAmount(cl.discount, cur) : dash}</td>
          <td class="num"><strong>${cl ? fmtAmount(cl.total, cur) : dash}</strong></td>
          <td><button type="button" class="small-btn danger" data-action="remove-quote-line" data-id="${e(it.ref)}">Quitar</button></td>
        </tr>`;
      })
      .join('')}</tbody>
  </table></div>`;
}

/** Opcionales seleccionados individualmente; no se incorporan a los descuentos ni al total. */
export function quoteOptionalLinesHtml(builder) {
  if (!builder.optionalItems?.length) return '<p class="muted">Sin complementos opcionales seleccionados.</p>';
  const currency = builder.currency || 'UF';
  return `<div class="table-wrap"><table class="data-table quote-optionals-table">
    <thead><tr><th>Complemento</th><th>Cantidad</th><th>Precio unit. ${e(currency)}</th><th>Precio referencial IVA incl.</th><th></th></tr></thead>
    <tbody>${builder.optionalItems.map((it, index) => {
      const value = buildQuoteOptionalItems({ ...builder, optionalItems: [it] })[0];
      return `<tr>
        <td><strong>${e(catalogServiceName(value || it) || it.name || 'Producto no disponible')}</strong><div class="muted">${e((value?.periodicity || it.periodicity) === 'unico' ? 'Pago único' : 'Mensual')}</div>${quoteLineDetailHtml(quoteState.priceListItems.find((row) => row.id === it.priceListItemId) || value || it)}</td>
        <td><input type="number" class="cell-input qty" min="1" step="1" data-quote-optional-qty="${index}" value="${e(it.quantity)}" aria-label="Cantidad de ${e(it.name || 'complemento')}" /></td>
        <td>${value ? fmtAmount(value.unitPrice, currency) : 'Falta tipo de cambio'}</td>
        <td><strong>${value ? fmtAmount(value.total, currency) : '—'}</strong></td>
        <td><button type="button" class="small-btn danger" data-action="remove-quote-optional" data-id="${index}">Quitar</button></td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

export function discountTargetLabel(builder, d) {
  if (d.scope === 'monthly_total') return 'Total mensual';
  if (d.scope === 'setup_total') return 'Total habilitación';
  const it = builder.items.find((x) => x.ref === d.itemRef);
  const li = quoteState.priceListItems.find((x) => x.id === it?.priceListItemId);
  return li ? li.name : 'Línea eliminada';
}

function discountValueLabel(d, cur) {
  if (d.kind === 'free') return 'Gratis';
  if (d.kind === 'percent') return `${fmtNumber(d.value)}%`;
  const v = fmtCurrency(d.value, cur);
  return d.kind === 'fixed_price' ? `${v}${d.scope === 'line' ? ' c/u' : ''}` : v;
}

/** Descuentos del borrador en orden FIFO + fila para agregar uno nuevo. */
export function quoteDiscountsHtml(builder) {
  const cur = builder.currency;
  const isSetupTarget = (d) =>
    d.scope === 'setup_total' ||
    (d.scope === 'line' && quoteState.priceListItems.find((x) => x.id === builder.items.find((i) => i.ref === d.itemRef)?.priceListItemId)?.periodicity === 'unico');
  const lineOptions = builder.items
    .map((it) => {
      const li = quoteState.priceListItems.find((x) => x.id === it.priceListItemId);
      return li ? `<option value="line:${e(it.ref)}">${e(li.name)} (${li.periodicity === 'unico' ? 'único' : 'mensual'})</option>` : '';
    })
    .join('');
  return `
    ${
      builder.discounts.length
        ? `<div class="table-wrap"><table class="data-table quote-discounts-table">
            <thead><tr><th>#</th><th>Aplica a</th><th>Tipo</th><th class="num">Valor</th><th class="num">Meses</th><th></th></tr></thead>
            <tbody>${builder.discounts
              .map(
                (d, i) => `<tr>
                  <td>${i + 1}</td>
                  <td>${e(discountTargetLabel(builder, d))}</td>
                  <td>${e(optionLabel(DISCOUNT_KINDS, d.kind))}</td>
                  <td class="num">${e(discountValueLabel(d, cur))}</td>
                  <td class="num">${isSetupTarget(d) ? 'Pago único' : d.months ? `Primeros ${d.months}` : 'Todo el contrato'}</td>
                  <td><button type="button" class="small-btn danger" data-action="remove-quote-discount" data-id="${i}">Quitar</button></td>
                </tr>`
              )
              .join('')}</tbody>
          </table></div>
          <p class="muted quote-hint">Se aplican en este orden. Un descuento al total se reparte proporcionalmente entre las líneas.</p>`
        : '<p class="muted">Sin descuentos.</p>'
    }
    <div class="quote-add-row">
      <label class="grow">Aplica a<select id="quoteDiscTarget">
        <option value="monthly_total">Total mensual</option>
        <option value="setup_total">Total habilitación</option>
        ${lineOptions}
      </select></label>
      <label>Tipo<select id="quoteDiscKind">${DISCOUNT_KINDS.map((k) => `<option value="${k.id}">${e(k.label)}</option>`).join('')}</select></label>
      <label>Valor<input id="quoteDiscValue" type="number" min="0" step="any" inputmode="decimal" placeholder="${cur === 'CLP' ? '$' : cur === 'USD' ? 'US$' : 'UF'} o %" /></label>
      <label>Meses<input id="quoteDiscMonths" type="number" min="1" step="1" placeholder="Todos" /></label>
      <button type="button" class="ghost-btn" data-action="add-quote-discount">Agregar descuento</button>
    </div>`;
}

/* ---------------- Ficha de la oportunidad ---------------- */

/** Sección plegable de la ficha. `count` se muestra como badge en el encabezado. */
const section = (title, body, { open = false, count = null, tone = '' } = {}) => `
  <details class="detail-section" ${open ? 'open' : ''}>
    <summary>
      <span class="detail-section-title">${e(title)}</span>
      ${count == null ? '' : `<span class="badge ${tone}">${count}</span>`}
    </summary>
    <div class="detail-section-body">${body}</div>
  </details>`;

const detailRow = (label, value) =>
  value ? `<div class="detail-row"><span>${e(label)}</span><strong>${e(value)}</strong></div>` : '';

/** Actividad del historial: se expande para ver todo y editarla sin salir de la ficha. */
function timelineDateBadge(at) {
  return `<span class="badge timeline-date">${e(fmtDateTime(at))}</span>`;
}

function activityTimelineItem(a, lead) {
  const contactName = a.contactId ? findContact(lead, a.contactId)?.name : '';
  const title = a.task ? `${a.type} · tarea cerrada` : a.type;
  const summary = a.task ? `Cerró: ${a.task}` : a.detail;

  return `
    <div class="timeline-entry timeline-activity">
      <span class="timeline-dot" aria-hidden="true"></span>
      <details class="timeline-card activity-item">
        <summary>
          <span class="timeline-kind">Actividad</span>
          <span class="activity-type">${e(title)}</span>
          <span class="activity-peek">${e(summary)}</span>
          ${timelineDateBadge(a.date)}
        </summary>
        <div class="activity-body">
          ${detailRow('Fecha', fmtDateTime(a.date))}
          ${detailRow('Contacto', contactName)}
          ${detailRow('Responsable', a.owner)}
          ${detailRow('Tarea cerrada', a.task)}
          ${detailRow(a.task ? 'Resultado' : 'Detalle', a.detail)}
          ${editableActivity(a)
            ? `<div class="actions">
                <button class="small-btn" data-action="edit-activity" data-id="${a.id}">Editar</button>
                <button class="small-btn danger" data-action="delete-activity" data-id="${a.id}">Eliminar</button>
              </div>`
            : '<p class="muted">Este movimiento es parte del historial y no se modifica.</p>'}
        </div>
      </details>
    </div>`;
}

function stageTimelineItem(h) {
  return `
    <div class="timeline-entry timeline-stage">
      <span class="timeline-dot" aria-hidden="true"></span>
      <div class="timeline-card timeline-simple">
        <div>
          <span class="timeline-kind">Etapa</span>
          <strong>Pasó a ${e(h.stage)}</strong>
        </div>
        ${timelineDateBadge(h.at)}
      </div>
    </div>`;
}

function quoteTimelineItem(q, kind = 'created') {
  const sent = kind === 'sent';
  const status = QUOTE_STATUS_LABEL[q.status] || q.status || 'Sin estado';
  const title = sent ? `Cotización ${q.number || ''} v${q.version} enviada` : `Cotización ${q.number || ''} v${q.version}`;
  const detail = sent
    ? `${fmtCurrency(q.total, q.currency)} · enviada al cliente`
    : `${fmtCurrency(q.total, q.currency)} · estado actual: ${status}`;

  return `
    <div class="timeline-entry timeline-quote">
      <span class="timeline-dot" aria-hidden="true"></span>
      <div class="timeline-card timeline-simple">
        <div>
          <span class="timeline-kind">Cotización</span>
          <strong>${e(title)}</strong>
          <div class="muted">${e(detail)}</div>
          <div class="actions timeline-actions">
            <button class="small-btn" data-action="view-quote" data-id="${q.id}">Ver cotización</button>
          </div>
        </div>
        ${timelineDateBadge(sent ? q.sentAt : q.createdAt)}
      </div>
    </div>`;
}

function discoveryTimelineItem(discovery) {
  return `
    <div class="timeline-entry timeline-discovery">
      <span class="timeline-dot" aria-hidden="true"></span>
      <div class="timeline-card timeline-simple">
        <div>
          <span class="timeline-kind">Levantamiento</span>
          <strong>Levantamiento comercial actualizado</strong>
          ${discovery.pain ? `<div class="muted">${e(discovery.pain)}</div>` : ''}
        </div>
        ${timelineDateBadge(discovery.updatedAt)}
      </div>
    </div>`;
}

function createdTimelineItem(lead) {
  const detail = [
    lead.source ? `Origen: ${lead.source}` : '',
    lead.owner ? `Responsable: ${lead.owner}` : ''
  ].filter(Boolean).join(' · ');

  return `
    <div class="timeline-entry timeline-created">
      <span class="timeline-dot" aria-hidden="true"></span>
      <div class="timeline-card timeline-simple">
        <div>
          <span class="timeline-kind">CRM</span>
          <strong>Oportunidad creada</strong>
          ${detail ? `<div class="muted">${e(detail)}</div>` : ''}
        </div>
        ${timelineDateBadge(lead.createdAt)}
      </div>
    </div>`;
}

function sameTimelineMoment(a, b, toleranceMs = 5000) {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  return Number.isFinite(ta) && Number.isFinite(tb) && Math.abs(ta - tb) <= toleranceMs;
}

function buildTimelineEntries(lead, acts, discovery, quotes) {
  const stageHistory = [...(lead.stageHistory || [])];
  const firstStageIndex = stageHistory.findIndex((h) => sameTimelineMoment(h.at, lead.createdAt));
  if (firstStageIndex >= 0) stageHistory.splice(firstStageIndex, 1);

  const entries = [
    ...acts.map((activity) => ({
      at: activity.date,
      type: 'activity',
      html: activityTimelineItem(activity, lead)
    })),
    ...stageHistory.map((history) => ({
      at: history.at,
      type: 'stage',
      html: stageTimelineItem(history)
    })),
    ...quotes.flatMap((quote) => {
      const quoteEntries = [];
      if (quote.createdAt) {
        quoteEntries.push({ at: quote.createdAt, type: 'quote', html: quoteTimelineItem(quote, 'created') });
      }
      if (quote.sentAt && !sameTimelineMoment(quote.sentAt, quote.createdAt)) {
        quoteEntries.push({ at: quote.sentAt, type: 'quote', html: quoteTimelineItem(quote, 'sent') });
      }
      return quoteEntries;
    }),
    ...(discovery?.updatedAt
      ? [{ at: discovery.updatedAt, type: 'discovery', html: discoveryTimelineItem(discovery) }]
      : []),
    ...(lead.createdAt
      ? [{ at: lead.createdAt, type: 'created', html: createdTimelineItem(lead) }]
      : [])
  ];

  return entries
    .filter((entry) => entry.at)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

function renderHistory(lead, acts, discovery = {}, quotes = []) {
  const entries = buildTimelineEntries(lead, acts, discovery, quotes);
  return entries.length
    ? `<div class="timeline-360">${entries.map((entry) => entry.html).join('')}</div>`
    : '<p class="muted">Sin movimientos registrados.</p>';
}

export function renderLeadDetail(id) {
  const l = getLead(id);
  if (!l) return empty('Oportunidad no encontrada', 'Puede haber sido eliminada.');
  const d = getDiscovery(id) || {};
  const acts = activitiesOf(id);
  const leadQuotes = quotesOf(id);
  const timelineEntries = buildTimelineEntries(l, acts, d, leadQuotes);
  const contacts = contactsOf(l);
  const sendable = contacts.filter((c) => c.email || c.phone);
  const today = todayISO();

  const row = detailRow;

  // Una única tarea abierta por prospecto. Si pasó su fecha se marca vencida, sin salir de acá.
  const task = taskOf(l);
  const taskOverdue = Boolean(task && (!task.date || task.date < today));

  const canManageTask = !isReadOnly() && canEditLeadLocally(l);
  const nextTaskBody = task
    ? `<div class="task-flow task-flow--ficha" data-task-flow="ficha" data-task-signature="${e(JSON.stringify([l.id, task.type, task.note, task.date]))}">

        <section class="task-flow-step is-active" data-flow-step="1">
          <div class="next-highlight ${taskOverdue ? 'overdue-box' : ''}">
            <div>
              <span class="task-flow-eyebrow">Gestión pendiente</span>
              <strong>${e(task.title)}</strong>
            </div>
            <div class="task-flow-status">
              <span class="badge ${taskOverdue ? 'danger' : ''}">${e(task.date ? fmtDate(task.date) : 'Sin fecha')}</span>
              ${taskOverdue ? '<span class="badge danger">Vencida</span>' : ''}
            </div>
          </div>
          ${canManageTask ? `<div class="task-form task-flow-current-form">
            <label class="span-2">Resultado de la gestión <span class="muted">(opcional)</span>
              <textarea id="fichaResult" rows="3" placeholder="Registra qué ocurrió o los acuerdos alcanzados"></textarea>
            </label>
            <label class="span-2">¿Cómo se realizó la gestión?
              <select id="fichaActualType">
                <option value="" ${task.type ? '' : 'selected'}>Sin especificar</option>
                ${[...new Set([...ACTIVITY_TYPES, ...(task.type ? [task.type] : [])])].map(type => `<option value="${e(type)}" ${type === task.type ? 'selected' : ''}>${e(type)}</option>`).join('')}
              </select>
              <small class="muted">Si cambió la modalidad, selecciona la que realmente utilizaste.</small>
            </label>
          </div>
          <div class="actions task-form-actions task-flow-footer task-flow-footer--stack ficha-task-decisions">
            <button type="button" class="primary-btn" data-action="ficha-task-close-no-next" data-id="${l.id}">✓ Marcar como realizada</button>
            <button type="button" class="ghost-btn" data-action="ficha-task-continue" data-id="${l.id}">Realizar y agendar siguiente</button>
            <button type="button" class="small-btn ficha-task-reschedule" data-action="reschedule-task" data-id="${l.id}">Reagendar tarea pendiente</button>
          </div>
          <p class="muted form-note task-flow-note">Marcar como realizada cierra la tarea y la registra en Actividad. Reagendar mantiene la tarea pendiente.</p>` : '<p class="muted form-note task-flow-note">Solo el responsable o un perfil autorizado puede gestionar esta tarea.</p>'}
        </section>

        <section class="task-flow-step" data-flow-step="2" hidden>
          <div class="task-flow-completed-summary">
            <span class="task-flow-check">✓</span>
            <div><strong>Agendar siguiente acción</strong><span>La tarea actual se marcará como realizada al guardar la nueva.</span></div>
          </div>
          <div class="task-form">
            <div class="span-2 task-type-row" data-task-type-group="ficha">
              <span class="task-type-label">Siguiente acción</span>
              <input type="hidden" id="fichaNextType" />
            </div>
            <label class="span-2">Objetivo de la siguiente acción
              <textarea id="fichaNextAction" rows="3" placeholder="Ej. Confirmar reunión con jefe de operaciones"></textarea>
            </label>
            <label class="span-2">Fecha de la siguiente acción<input id="fichaNextDate" type="date" /></label>
          </div>
          <div class="actions task-form-actions task-flow-footer task-flow-footer--stack">
            <button class="primary-btn" data-action="complete-task-inline" data-id="${l.id}">Marcar realizada y agendar</button>
            <button class="ghost-btn" data-action="ficha-task-close-no-next" data-id="${l.id}">Solo marcar como realizada</button>
            <button class="link-btn task-flow-back" data-action="ficha-task-back" data-id="${l.id}">← Volver a la tarea pendiente</button>
          </div>
        </section>
      </div>`
    : `<p class="muted">Sin gestión pendiente para este prospecto.</p>
       ${canManageTask ? `<div class="actions"><button class="primary-btn" data-action="reschedule-task" data-id="${l.id}">Agendar nueva tarea</button></div>` : ''}`;

  return `
    <div class="detail-grid">
      ${section('Gestión pendiente', nextTaskBody, { open: true })}

      ${section(
        'Datos comerciales',
        `
        <div class="detail-row">
          <span>Etapa</span>
          <strong class="stage-cell">${stageBadge(l.stage)}<button class="small-btn" data-action="move-stage" data-id="${l.id}">Cambiar etapa</button></strong>
        </div>
        <div class="detail-row"><span>Visibilidad</span><strong>${l.isPrivate ? '<span class="badge warning">Privada · solo tú</span>' : 'Compartida con el equipo'}</strong></div>
        ${row('Motivo de pérdida', l.lossReason)}
        ${row('Valor', fmtMoney(l.value))}
        ${row('Probabilidad', `${l.probability || 0}%`)}
        ${row('Cierre estimado', fmtDate(l.expectedCloseDate))}
        ${row('Contacto', [l.contact, l.role].filter(Boolean).join(' · '))}
        ${row('Email', l.email)}
        ${row('Teléfono', l.phone)}
        ${row('Rubro', l.industry)}
        ${row('Origen', l.source)}
        ${row('Responsable', l.owner)}
        ${l.notes ? `<p class="detail-notes">${e(l.notes)}</p>` : ''}
        <button class="small-btn" data-action="edit-lead" data-id="${l.id}">Editar datos de la empresa</button>`,
        { open: true }
      )}

      ${section(
        'Contactos',
        `${
          contacts.length
            ? `<div class="list">${contacts
                .map(
                  (c) => `<div class="list-item">
                    <div>
                      <strong>${e(c.name || 'Sin nombre')}</strong>${c.role ? `<span class="muted"> · ${e(c.role)}</span>` : ''}
                      <div class="muted">${e(c.email || '—')}${c.phone ? ` · ${e(c.phone)}` : ''}</div>
                    </div>
                    <div class="list-side">
                      <div class="actions">
                        ${c.phone ? `<button class="small-btn" data-action="call-contact" data-id="${l.id}" data-contact="${c.key}">Llamar</button>` : ''}
                        ${c.phone ? `<button class="small-btn" data-action="open-whatsapp" data-id="${l.id}" data-contact="${c.key}">WhatsApp</button>` : ''}
                        ${c.email ? `<button class="small-btn" data-action="open-email" data-id="${l.id}" data-contact="${c.key}">Correo</button>` : ''}
                        <button class="small-btn" data-action="edit-contact" data-id="${l.id}" data-contact="${c.key}">Editar</button>
                        ${c.primary ? '' : `<button class="small-btn danger" data-action="delete-contact" data-id="${l.id}" data-contact="${c.key}">Eliminar</button>`}
                      </div>
                    </div>
                  </div>`
                )
                .join('')}</div>`
            : '<p class="muted">Sin contactos registrados.</p>'
        }
        ${sendable.length ? '' : '<p class="muted">Agrega un email o teléfono a algún contacto para poder escribirle o llamarlo.</p>'}
        <button class="small-btn" data-action="add-contact" data-id="${l.id}">+ Agregar contacto</button>`,
        { open: true, count: contacts.length }
      )}

      ${section(
        'Levantamiento',
        `${
          d.pain
            ? `${row('Dolor principal', d.pain)}
               ${row('Gestión actual', d.currentManagement)}
               ${row('Técnicos', d.technicians)}
               ${row('Sucursales', d.locations)}
               ${row('Gatillo', d.buyTrigger)}
               ${row('Módulos', (d.modules || []).join(', '))}
               ${row('Integraciones', d.integrations)}
               ${row('Criterio de éxito', d.successCriteria)}`
            : '<p class="muted">Sin levantamiento registrado.</p>'
        }
        <button class="small-btn" data-action="open-discovery" data-id="${l.id}">${d.pain ? 'Editar levantamiento' : 'Completar levantamiento'}</button>`
      )}

      ${section(
        'Cotizaciones',
        `${renderQuotesSection(l.id)}
        <button class="small-btn" data-action="new-quote" data-id="${l.id}">+ Nueva cotización</button>`,
        { count: leadQuotes.filter((q) => q.isCurrent).length }
      )}

      ${section(
        'Timeline 360',
        `<div class="timeline-toolbar">
           <div class="muted">Historia comercial completa de esta empresa, ordenada desde lo más reciente.</div>
           <button class="small-btn" data-action="new-activity" data-id="${l.id}">+ Registrar actividad</button>
         </div>
         ${renderHistory(l, acts, d, leadQuotes)}`,
        { open: true, count: timelineEntries.length }
      )}

      ${section(
        'Administración',
        `<p class="muted">Eliminar borra la empresa con su levantamiento y todo su historial. No se puede deshacer.</p>
         <button class="small-btn danger" data-action="delete-lead" data-id="${l.id}">Eliminar oportunidad</button>`
      )}
    </div>`;
}
