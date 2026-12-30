/**
 * Defender · tarifas netas UF, perfiles municipal y aeroportuario, diciembre 2026.
 * Los códigos DEF26_<plazo>_ aíslan el catálogo de las ofertas Las Condes históricas.
 * Hardware, etiquetas e implementación se prorratean; software por usuario activo.
 */
export const DEFENDER_HARDWARE = [
  { key: 'tunnel', code: 'HW_TUNNEL', name: 'Túnel RFID Defender (huella, QR y computador)', price: 150, perSite: 1 },
  { key: 'controller', code: 'HW_CONTROL', name: 'Controlador RFID TaskFlow', price: 50, perSite: 1 },
  { key: 'indoor', code: 'HW_INDOOR', name: 'Antena RFID interior', price: 8, perSite: 2 },
  { key: 'outdoor', code: 'HW_OUTDOOR', name: 'Antena RFID exterior IP67', price: 10, perSite: 2 },
  { key: 'alarm', code: 'HW_ALARM', name: 'Kit alarma (sirena y baliza)', price: 4, perSite: 2 },
  { key: 'biometric', code: 'HW_BIOMETRIC', name: 'Lector biométrico de enrolamiento', price: 5, perSite: 1 },
  { key: 'portable', code: 'HW_PORTABLE', name: 'Lector RFID portátil', price: 5, perSite: 1 },
  { key: 'printer', code: 'HW_PRINTER', name: 'Codificador / impresora RFID', price: 10, perSite: 0 },
  { key: 'ups', code: 'HW_UPS', name: 'UPS', price: 6, perSite: 1 },
  { key: 'router', code: 'HW_ROUTER', name: 'Router 4G respaldo', price: 2, perSite: 1 }
];
export const DEFENDER_TAGS = [
  { key: 'tagMini', code: 'TAG_MINI', name: 'Tag on-metal mini', price: 0.15 },
  { key: 'tagStandard', code: 'TAG_STD', name: 'Tag on-metal estándar', price: 0.14 },
  { key: 'tagTextile', code: 'TAG_TEXT', name: 'Tag textil', price: 0.10 }
];
export const DEFENDER_IMPLEMENTATION = [
  { key: 'sites', code: 'SETUP_SITE', name: 'Instalación, configuración y capacitación (por local)', price: 400 },
  { key: 'tagged', code: 'SETUP_TAGGED', name: 'Etiquetado y registro (por elemento)', price: 0.10 },
  { key: 'onPremHours', code: 'SETUP_ONPREM', name: 'Instalación y puesta en marcha on-premise (hora)', price: 1.50 }
];
export const DEFENDER_SOFTWARE = [
  { key: 'tier1', code: 'SW_001_100', name: 'Software Defender · 1 a 100 usuarios', price: 1.20 },
  { key: 'tier2', code: 'SW_101_500', name: 'Software Defender · 101 a 500 usuarios', price: 1.00 },
  { key: 'tier3', code: 'SW_501_PLUS', name: 'Software Defender · más de 500 usuarios', price: 0.80 }
];
export const DEFENDER_PROFILES = {
  municipal: { label: 'Seguridad municipal', tagMini: 3, tagStandard: 2, tagTextile: 1,
    scope: 'Cámaras corporales, bastones y esposas; cascos y radios; chalecos.' },
  airport: { label: 'Seguridad aeroportuaria / AVSEC', tagMini: 3, tagStandard: 1, tagTextile: 1,
    scope: 'Armamento y equipamiento AVSEC; distribución de etiquetas ajustable.' },
  custom: { label: 'Otra institución / configuración libre', tagMini: 0, tagStandard: 0, tagTextile: 0,
    scope: 'Equipamiento definido por el cliente.' }
};
export const DEFENDER_MONTHS = [12, 24, 36];
export const DEFENDER_SOURCE = 'Tarifas TaskFlow Defender diciembre 2026';
export const DEFENDER_DEFAULT = { profile: 'municipal', deployment: 'saas', users: 52, sites: 1, months: 12, onPremHours: 16 };

const whole = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1000000, Math.floor(n))) : fallback;
};
const codeFor = (months, code) => 'DEF26_' + months + '_' + code;
export const isDefender2026Code = code => /^DEF26_(12|24|36)_/.test(String(code || ''));
export const isDefender2026List = name => /^TaskFlow Defender · diciembre 2026 · (12|24|36) meses$/.test(String(name || ''));
export const defenderConfig = (input = {}) => {
  const config = { ...DEFENDER_DEFAULT, ...input };
  const profile = Object.hasOwn(DEFENDER_PROFILES, config.profile) ? config.profile : 'municipal';
  const out = { profile, deployment: config.deployment === 'onprem' ? 'onprem' : 'saas',
    users: Math.max(1, whole(config.users, 52)), sites: Math.max(1, whole(config.sites, 1)),
    months: DEFENDER_MONTHS.includes(Number(config.months)) ? Number(config.months) : 12,
    onPremHours: whole(config.onPremHours, 16) };
  for (const part of DEFENDER_HARDWARE) out[part.key] = whole(config[part.key] ?? part.perSite * out.sites);
  for (const part of DEFENDER_TAGS) out[part.key] = whole(config[part.key] ?? DEFENDER_PROFILES[profile][part.key] * out.users);
  return out;
};

/** Preserve explicit overrides when changing quantities. Switching profile resets tag assumptions. */
export function updateDefenderConfig(input, key, value) {
  const current = defenderConfig(input);
  const next = defenderConfig({ ...current, [key]: value });
  if (key === 'profile' && next.profile !== 'custom') {
    for (const part of DEFENDER_TAGS) next[part.key] = DEFENDER_PROFILES[next.profile][part.key] * next.users;
  }
  if (key === 'users' && current.profile !== 'custom') {
    for (const part of DEFENDER_TAGS) {
      const ratio = DEFENDER_PROFILES[current.profile][part.key];
      if (current[part.key] === ratio * current.users) next[part.key] = ratio * next.users;
    }
  }
  if (key === 'sites') {
    for (const part of DEFENDER_HARDWARE) {
      if (current[part.key] === part.perSite * current.sites) next[part.key] = part.perSite * next.sites;
    }
  }
  return defenderConfig(next);
}

/** A single volume tier applies to the entire active user count (not marginal tiers). */
export function defenderSoftwareQuantities(users) {
  const n = Math.max(1, whole(users, 1));
  return { tier1: n <= 100 ? n : 0, tier2: n > 100 && n <= 500 ? n : 0, tier3: n > 500 ? n : 0 };
}
export function defenderPriceListName(input) {
  return 'TaskFlow Defender · diciembre 2026 · ' + defenderConfig(input).months + ' meses';
}
export function defenderPriceListItems(input) {
  const c = defenderConfig(input);
  const split = (x, group, description) => ({ ...x, group, price: Number((x.price / c.months).toFixed(12)),
    description: 'Valor unitario de referencia: ' + x.price.toLocaleString('es-CL') + ' UF netas. ' + description + ' Prorrateado en ' + c.months + ' meses.' });
  const rows = [
    ...DEFENDER_HARDWARE.map(x => split(x, 'Hardware RFID', 'Hardware en arriendo con mantención y garantía.')),
    ...DEFENDER_TAGS.map(x => split(x, 'Etiquetas RFID', 'Etiqueta RFID por elemento.')),
    ...DEFENDER_IMPLEMENTATION.map(x => split(x, 'Implementación', 'Implementación sin pago inicial.')),
    ...DEFENDER_SOFTWARE.map(x => ({ ...x, group: 'Software Defender', description: 'Tarifa mensual del tramo aplicada a todos los usuarios activos. Incluye soporte 8×5.' }))
  ];
  return rows.map((x, position) => ({ code: codeFor(c.months, x.code), name: x.name, description: x.description,
    category: x.group, periodicity: 'mensual', active: true, position, price: x.price }));
}
export function defenderQuoteLines(input = {}) {
  const c = defenderConfig(input);
  const tier = defenderSoftwareQuantities(c.users);
  const tagged = DEFENDER_TAGS.reduce((n, x) => n + c[x.key], 0);
  return [
    ...DEFENDER_HARDWARE.map(x => ({ code: x.code, quantity: c[x.key] })),
    ...DEFENDER_TAGS.map(x => ({ code: x.code, quantity: c[x.key] })),
    { code: 'SETUP_SITE', quantity: c.sites },
    { code: 'SETUP_TAGGED', quantity: tagged },
    { code: 'SETUP_ONPREM', quantity: c.deployment === 'onprem' ? c.onPremHours : 0 },
    ...DEFENDER_SOFTWARE.map(x => ({ code: x.code, quantity: tier[x.key] }))
  ].filter(x => x.quantity > 0).map(x => ({ ...x, code: codeFor(c.months, x.code) }));
}
export function calculateDefender(input = {}) {
  const c = defenderConfig(input);
  const hardwareReference = DEFENDER_HARDWARE.reduce((n, x) => n + c[x.key] * x.price, 0);
  const tagsReference = DEFENDER_TAGS.reduce((n, x) => n + c[x.key] * x.price, 0);
  const tagged = DEFENDER_TAGS.reduce((n, x) => n + c[x.key], 0);
  const implementationReference = 400 * c.sites + 0.10 * tagged + (c.deployment === 'onprem' ? c.onPremHours * 1.50 : 0);
  const tier = defenderSoftwareQuantities(c.users);
  const software = DEFENDER_SOFTWARE.reduce((n, x) => n + tier[x.key] * x.price, 0);
  const hardware = hardwareReference / c.months, tags = tagsReference / c.months, implementation = implementationReference / c.months;
  const contractNet = hardwareReference + tagsReference + implementationReference + software * c.months;
  const monthlyNet = contractNet / c.months;
  return { config: c, tagged, softwareTierUsers: tier, hardwareReference, tagsReference, implementationReference,
    hardware, tags, implementation, software, monthlyNet, contractNet, monthlyWithVat: monthlyNet * 1.19,
    lines: defenderQuoteLines(c) };
}
export function defenderNotes(input = {}) {
  const c = defenderConfig(input);
  const profile = DEFENDER_PROFILES[c.profile];
  return [
    'TaskFlow Defender · control y trazabilidad de equipamiento · ' + profile.label + '.',
    c.users + ' usuarios activos estimados; ' + c.sites + ' locales; ' + (c.tagMini + c.tagStandard + c.tagTextile) + ' elementos etiquetados.',
    'Modalidad: ' + (c.deployment === 'onprem' ? 'on-premise en infraestructura del cliente; ' + c.onPremHours + ' horas de puesta en marcha.' : 'SaaS en nube de 4R Labs.'),
    'Hardware, etiquetas e implementación prorrateados en ' + c.months + ' meses sin pago inicial. Software mensual por usuario activo; tarifa del tramo aplicada a todos los usuarios. El total del contrato supone una dotación constante.',
    'Hardware propiedad de 4R Labs; mantención y garantía incluidas durante el contrato. Soporte 8×5.',
    'Valores netos en UF, más IVA. Facturación en pesos a la UF del día de emisión de factura.',
    'Cliente proporciona espacio, energía, conectividad y nóminas; no incluye obras civiles, cableado estructurado ni red' + (c.deployment === 'onprem' ? ' ni servidores del cliente.' : ' del cliente.'),
    'Término anticipado: pago de cuotas pendientes de hardware, etiquetas e implementación. Plazo de entrega e instalación por acordar.'
  ].join('\n');
}
/** Four categories reconstructed only from saved lines; no live catalog price lookup. */
export function defenderDocumentSummary(doc) {
  const all = doc.lines || [];
  if (!all.length || !all.every(x => /^(DEF26_\d+_|DEF_)/.test(String(x.code || '')))) return null;
  const groups = [
    ['HW_', 'Hardware en arriendo'], ['TAG_', 'Etiquetas RFID'],
    ['SETUP_', 'Implementación'], ['SW_', 'Software por usuario activo']
  ].map(([prefix, name]) => ({ name, monthly: all.filter(x => x.code.replace(/^(DEF26_\d+_|DEF_)/, '').startsWith(prefix))
    .reduce((n, x) => n + Number(x.total || 0), 0) }));
  return { groups: groups.filter(g => g.monthly !== 0), singlePayment: all.every(x => x.periodicity === 'unico'), monthly: Number(doc.totals?.monthly?.net || 0), contract: Number(doc.totals?.contract?.net || 0),
    ufValue: Number(doc.ufValue || 0), months: Number(doc.contractMonths || 0) };
}

export function defenderProposalSections(doc) {
  const d = defenderDocumentSummary(doc);
  if (!d) return [];
  const lines = doc.lines || [];
  const has = re => lines.some(x => re.test(x.code || ''));
  const users = lines.filter(x => /_SW_/.test(x.code)).reduce((n,x)=>n+Number(x.quantity||0),0);
  const client = doc.client?.company || 'la institución';
  const municipal = /municipal/i.test(client);
  const benefits = ['Trazabilidad individual del equipamiento y registro digital de entregas y devoluciones.', 'Menor carga administrativa y mejor información para la gestión de activos.', 'Protección del patrimonio y apoyo a la rendición de cuentas.'];
  const flow = ['Identificación del usuario y asociación del equipamiento a su registro.'];
  if (has(/HW_TUNNEL/)) flow.push('Lectura RFID del equipamiento mediante el túnel Defender.');
  if (has(/HW_OUTDOOR|HW_INDOOR/)) flow.push('Lectura RFID en puntos de control mediante las antenas seleccionadas; su operación requiere infraestructura compatible.');
  if (has(/HW_ALARM/)) flow.push('Alertas mediante los kits de alarma incluidos.');
  flow.push('Consulta de asignaciones y devoluciones en la plataforma.');
  return [
    {title:'1. Quiénes somos', paragraphs:['4R Labs es una empresa chilena de tecnología que desarrolla software y hardware para la gestión operacional, inventarios, activos y trazabilidad de procesos.']},
    {title:'2. Qué es TaskFlow Defender', paragraphs:['Solución integrada de RFID y software para controlar la entrega y devolución del equipamiento de seguridad.', 'Objetivo: disponer de registros digitales confiables del equipamiento asignado.', 'Cómo funciona: ', ...flow]},
    {title:'3. Beneficios para '+client, paragraphs:[...benefits, ...(municipal?['Apoyo a la gestión del equipamiento de seguridad municipal.']:[])]},
    {title:'4. Supuestos de la cotización', paragraphs:[users+' usuarios activos estimados.', 'Contrato de '+d.months+' meses; '+(d.singlePayment?'pago único.':'cuotas mensuales.'), ...lines.filter(x=>!/_SW_/.test(x.code)).map(x=>x.quantity+' × '+x.name), 'El cliente proporciona espacio, energía, conectividad y nóminas. Los elementos no cotizados no están incluidos.']}
  ];
}
