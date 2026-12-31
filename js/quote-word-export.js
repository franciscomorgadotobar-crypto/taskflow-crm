import { LIST_NOTICE, defenderDocModel, defenderGroupTable, hasListNotice, isDefenderDoc, monthlyRanges, neoffDocModel, neoffGroupTable, neoffDemoTotals } from './quote-document.js';
import { clientServiceName, clientServiceScope, clientServiceModule, catalogServiceName } from './quote-client-copy.js';
import { readOptionalQuoteData } from './quote-optionals.js';
import { QUOTE_IMPLEMENTATION_STEPS } from './quote-implementation.js';
import { quoteDiscountComparison, quoteDiscountPercent } from './quote-commercial-pricing.js';
import { quoteTitle } from './quote-products.js';
import { fmtAmount, fmtDate } from './utils.js';

// Biblioteca DOCX real: el archivo es editable en Microsoft Word, no HTML .doc.
const DOCX_SOURCES = [
  'https://cdn.jsdelivr.net/npm/docx@9.5.3/dist/index.umd.cjs',
  'https://unpkg.com/docx@9.5.3/dist/index.umd.cjs'
];
let loadingLibrary = null;

export function loadQuoteWordLibrary() {
  if (window.docx?.Packer?.toBlob && window.docx?.Document) return Promise.resolve(window.docx);
  if (loadingLibrary) return loadingLibrary;
  loadingLibrary = (async () => {
    for (const source of DOCX_SOURCES) {
      try {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = source;
          script.async = true;
          script.onload = resolve;
          script.onerror = () => { script.remove(); reject(new Error('No se pudo cargar biblioteca Word.')); };
          document.head.appendChild(script);
        });
        if (window.docx?.Packer?.toBlob) return window.docx;
      } catch {
        // Probar espejo alternativo si la primera red está bloqueada.
      }
    }
    throw new Error('No se pudo cargar la biblioteca Word. Revisa tu conexión e inténtalo nuevamente.');
  })().catch((error) => {
    loadingLibrary = null;
    throw error;
  });
  return loadingLibrary;
}

export function quoteWordModel(rawDoc = {}) {
  const doc = rawDoc;
  const currency = doc.currency || 'UF';
  const taxBasis = doc.absorbIva ? 'IVA incluido' : 'neto';
  const optional = Array.isArray(doc.optionalItems)
    ? doc.optionalItems
    : readOptionalQuoteData(doc.notes).items;
  const cleanNotes = readOptionalQuoteData(doc.notes).notes.replace(/\[\[TF_EARLY:.*?\]\]/g, '').trim();
  const defender = isDefenderDoc(doc) ? defenderDocModel(doc) : null;
  const money = (value) => fmtAmount(value, currency) + ' ' + currency;
  return {
    defender,
    number: doc.number || 'Cotización en preparación',
    version: doc.version || 1,
    issuer: doc.issuer || {},
    client: doc.client || {},
    owner: doc.owner || 'Equipo TaskFlow',
    quoteDate: fmtDate(doc.quoteDate) || '',
    validUntil: fmtDate(doc.validUntil) || '',
    contractMonths: Number(doc.contractMonths) || 0,
    currency, taxBasis, notes: cleanNotes,
    commercialInfo: doc.commercialInfo || [],
    items: (doc.lines || []).map((l) => ({
      name: clientServiceName(l),
      description: clientServiceScope(l),
      module: clientServiceModule(l),
      periodicity: l.periodicity === 'unico' ? 'Pago único' : 'Mensual',
      quantity: Number(l.quantity) || 0,
      unit: money(l.unitPrice),
      subtotal: money(l.subtotal),
      discount: money(l.discount),
      total: money(l.total)
    })),
    optional: optional.map((o) => ({
      name: catalogServiceName(o) || 'Complemento',
      description: clientServiceScope(o),
      module: clientServiceModule(o),
      periodicity: o.periodicity === 'unico' ? 'Pago único' : 'Mensual',
      quantity: Number(o.quantity) || 0,
      unit: money(o.unitPrice),
      total: money(o.total)
    })),
    totals: doc.totals || {},
    money,
    steps: (defender ? [] : QUOTE_IMPLEMENTATION_STEPS).map((step) => ({ ...step }))
  };
}

export async function createQuoteWordBlob(rawDoc, lib) {
  const D = lib || await loadQuoteWordLibrary();
  const model = quoteWordModel(rawDoc);
  const {
    Document, Paragraph, TextRun, Table, TableRow, TableCell, Header, Footer,
    WidthType, AlignmentType, HeadingLevel, BorderStyle, Packer
  } = D;
  // NEOFF toma su propia paleta, manteniendo TaskFlow como marca gráfica.
  const isNeoff = rawDoc.product === 'neoff';
  const NAVY = isNeoff ? '1C1C3A' : '223154';
  const BLUE = isNeoff ? '6C48DC' : '3970B3';
  const SKY = isNeoff ? 'EEECF9' : 'E9F5FE';
  const MUTED = isNeoff ? '565276' : '53657C';
  const BORDER = isNeoff ? 'E3DFED' : 'D7E3F2';
  const p = (value, opts = {}) => new Paragraph({
    text: String(value ?? ''), spacing: { after: 105 }, ...opts
  });
  const title = (value) => new Paragraph({
    children: [new TextRun({ text: value, bold: true, color: NAVY, size: 31 })],
    spacing: { before: 180, after: 160 }, keepNext: true
  });
  const heading = (value) => new Paragraph({
    children: [new TextRun({ text: value, bold: true, color: NAVY, size: 24 })],
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 250, after: 100 },
    keepNext: true
  });
  const subheading = (value) => new Paragraph({
    children: [new TextRun({ text: value, bold: true, color: BLUE, size: 20 })],
    spacing: { before: 130, after: 70 }, keepNext: true
  });
  const cell = (value, { head = false, strong = false, right = false, fill = '' } = {}) => new TableCell({
    shading: head || fill ? { fill: fill || NAVY } : undefined,
    margins: { top: 90, bottom: 90, left: 90, right: 90 },
    children: typeof value === 'object' && value !== null
      ? [
          new Paragraph({ children: [new TextRun({text: value.name, bold:true, color:NAVY, size:17})], spacing:{after:50} }),
          new Paragraph({ children: [new TextRun({text:value.module, bold:true, color:BLUE, size:16})], spacing:{after:60} }),
          ...String(value.description || '').split(/\r?\n/).map(v=>v.trim()).filter(Boolean).map(v=>new Paragraph({
            children:[new TextRun({text:'• '+v.replace(/^[-•]\s*/, ''), color:MUTED, size:16})],
            spacing:{after:40}, keepLines:true
          }))
        ]
      : [new Paragraph({
          children: [new TextRun({ text: String(value ?? ''), bold: head || strong, color: head ? 'FFFFFF' : NAVY, size: 17 })],
          alignment: right ? AlignmentType.RIGHT : undefined,
          spacing: { after: 0 }
        })]
  });
  const table = (headings, rows, columnWidths) => new Table({
    ...(columnWidths ? { columnWidths } : {}),
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      left: { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      right: { style: BorderStyle.SINGLE, size: 4, color: BORDER },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 3, color: BORDER },
      insideVertical: { style: BorderStyle.SINGLE, size: 3, color: BORDER }
    },
    rows: [
      new TableRow({ cantSplit: true, tableHeader: true, children: headings.map((v) => cell(v, { head: true })) }),
      ...rows.map((values) => new TableRow({
        cantSplit: true,
        children: values.map((v, i) => cell(v, { strong: i === values.length - 1 }))
      }))
    ]
  });
  const contact = rawDoc.sellerContact || {};
  const children = [];
  const put = (...entries) => children.push(...entries);
  const line = (k, v) => p(k + ': ' + (v || '—'));
  const notice = hasListNotice(rawDoc) ? [subheading(LIST_NOTICE[0]), p(LIST_NOTICE[1])] : [];
  const issuerName = model.issuer.commercialName || model.issuer.legalName || 'TaskFlow';
  if (isNeoff && typeof window !== 'undefined' && D.ImageRun) {
    try {
      const asset = await fetch('assets/cotizacion/logo_azul.png');
      if (asset.ok) put(new Paragraph({ children: [new D.ImageRun({
        type: 'png', data: new Uint8Array(await asset.arrayBuffer()),
        transformation: { width: 186, height: 37 }
      })], spacing: { after: 140 } }));
      else put(p('TaskFlow by 4R Labs'));
    } catch { put(p('TaskFlow by 4R Labs')); }
  }
  put(title((model.defender ? 'Propuesta TaskFlow Defender | ' : 'Propuesta comercial | ') + issuerName));
  put(p('Cotización ' + model.number + ' · Versión ' + model.version));
  if (model.issuer.legalName) put(p(model.issuer.legalName + (model.issuer.rut ? ' · RUT ' + model.issuer.rut : '')));
  if (model.issuer.email || model.issuer.website) put(p([model.issuer.email, model.issuer.website].filter(Boolean).join(' · ')));
  put(heading('Datos de la propuesta'));
  put(line('Cliente', model.client.company), line('RUT cliente', model.client.rut));
  put(line('Contacto', [model.client.contact, model.client.email].filter(Boolean).join(' · ')));
  put(line('Vendedor', [model.owner, contact.email, contact.phone].filter(Boolean).join(' · ')), line('Fecha', model.quoteDate));
  if (rawDoc.product === 'neoff') {
    const m = neoffDocModel(rawDoc);
    put(heading(m.title),p(m.scope));
    if (m.demo) put(p('Ítems considerados para la evaluación y demostración; equipos y cantidades referenciales, sujetos al levantamiento.'));
    for (const group of m.groups) {
      const grid = neoffGroupTable(group, m);
      put(heading(group.name), table(grid.head, [
        ...grid.rows.map(r => [m.demo ? r.name : {name:r.name,module:'',description:r.description},
          r.quantity,r.unit,r.total + (r.period === 'al mes' ? ' / mes' : '')]),
        ...grid.subtotals.map(t=>[t.label,'','',t.amount])
      ], [5000,1000,2000,2000]));
    }
    if (m.demo) {
      put(heading('Resumen de valores'),table(['Concepto','Valor'],neoffDemoTotals(m)));
      if (m.pending) put(p('Los valores por definir no implican gratuidad.'));
    } else put(heading('Valorización'),p(m.pending ? 'Precio por definir. No implica gratuidad.' : m.termPending ? 'Plazo contractual por definir.' : 'Valor total del contrato con IVA: '+m.amount));
    if (!m.pending && !m.demo) {
      if (m.lines.some(x=>x.periodicity==='mensual')) put(p('Licencia mensual con IVA: '+m.money(m.t.monthly?.total)));
      if (m.lines.some(x=>x.periodicity==='unico')) put(p('Pago único con IVA: '+m.money(m.t.setup?.total)));
    }
    put(heading('Consideraciones'),...m.conditions.map(x=>p(x)),...m.notes.split(/\n+/).filter(Boolean).map(x=>p(x)));
    return finish(children);
  }
  put(line('Vigencia hasta', model.validUntil), line('Contrato considerado', model.contractMonths + ' meses'));

  if (model.defender) return finish(defenderBody());
  if (model.notes) put(heading('Observaciones'), ...model.notes.split(/\n+/).map((x) => p(x)));
  if (model.commercialInfo.length) {
    put(heading('Incluidos'));
    for (const benefit of model.commercialInfo) put(p('• ' + benefit));
  }
  put(heading('Propuesta económica'), ...notice);
  put(p('Precios unitarios, valores de lista, descuentos y subtotales expresados como ' + model.taxBasis + '. Los importes finales indicados a continuación incluyen IVA.'));
  const financeHead = ['Solución / tipo', 'Cant.', 'Unit. ' + model.taxBasis, 'Base ' + model.taxBasis, 'Descuento ' + model.taxBasis, 'Subtotal ' + model.taxBasis];
  if (model.items.length) put(table(financeHead, model.items.map((it) => [
    {name:it.name,module:it.module,description:it.description}, it.quantity, it.unit, it.subtotal, it.discount, it.total
  ]), [3700,800,1400,1400,1400,1400]));
  const setup = model.totals.setup || {};
  const monthly = model.totals.monthly || {};
  const contract = model.totals.contract || {};
  put(heading('Resumen de valores'));
  // Los tres importes del comparativo usan la MISMA base: IVA incluido.
  const addComparison = (name, values) => {
    const prices = quoteDiscountComparison(values, { absorbIva: rawDoc.absorbIva === true });
    put(subheading(name + ' (IVA incluido)'));
    put(table(
      ['Sin descuento (IVA incluido)', 'Descuento aplicado', 'Con descuento (IVA incluido)'],
      [[
        model.money(prices.listWithVat),
        quoteDiscountPercent(prices.discountPercent) + '  (−' + model.money(prices.savedWithVat) + ')',
        model.money(prices.finalWithVat)
      ]]
    ));
    if (!rawDoc.absorbIva) put(p(
      'Precio final: neto ' + model.money(prices.netAfterDiscount) +
      ' + IVA 19% ' + model.money(prices.vatAfterDiscount) + '.'
    ));
  };
  if (model.items.some((it) => it.periodicity === 'Pago único')) {
    addComparison('Total puesta en marcha', setup);
  }
  if (model.items.some((it) => it.periodicity !== 'Pago único')) addComparison('Total mensual', monthly);

  if (model.optional.length) {
    put(heading('Complementos opcionales, contratación por separado'));
    put(p('Valores informativos, no incluidos en la solución ni en el valor total del contrato.'));
    put(table(['Complemento', 'Tipo', 'Cantidad', 'Unitario (' + model.taxBasis + ')', 'Total (IVA incluido)'], model.optional.map((it) => [
      {name:it.name,module:it.module,description:it.description}, it.periodicity, it.quantity, it.unit, it.total
    ]), [4300,1400,900,1700,1800]));
  }
  put(heading('Valor del contrato'));
  const ranges = monthlyRanges(model.totals.projection);
  if (ranges.length > 1) put(table(['Meses', 'Valor de cada mes (IVA incluido)'], ranges.map((x) => [x.from === x.to ? 'Mes ' + x.from : 'Meses ' + x.from + ' a ' + x.to, model.money(x.total)])));
  if (!rawDoc.absorbIva) put(p('Neto del contrato: ' + model.money(contract.net) + ' · IVA 19%: ' + model.money(contract.iva)));
  put(subheading('Valor total del contrato (IVA incluido): ' + model.money(contract.total)));

  if (model.steps.length) put(heading('Próximos pasos: de la contratación a la operación'));
  for (let i = 0; i < model.steps.length; i++) {
    const step = model.steps[i];
    put(subheading(String(i + 1).padStart(2, '0') + '  ' + step.period + ' · ' + step.title));
    put(p(step.body, { keepLines: true }));
  }
  return finish(children);

  /** Propuesta Defender: las mismas secciones, tablas y condiciones del PDF. */
  function defenderBody() {
    const d = model.defender;
    const grid = (t, widths) => new Table({
      width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: widths,
      borders: Object.fromEntries(['top', 'bottom', 'left', 'right', 'insideHorizontal', 'insideVertical'].map((k) => [k, { style: BorderStyle.SINGLE, size: 3, color: BORDER }])),
      rows: [new TableRow({ cantSplit: true, tableHeader: true, children: t.head.map((x, i) => cell(x, { head: true, right: i > 0 })) }),
        ...t.rows.map((row) => new TableRow({ cantSplit: true, children: row.map((x, i) => cell(x, { right: i > 0 })) })),
        ...(t.subtotal ? [new TableRow({ cantSplit: true, children: t.subtotal.map((x, i) => cell(x, { strong: true, right: i > 0, fill: SKY })) })] : [])]
    });
    const bullets = (xs) => xs.map((x) => p('• ' + (Array.isArray(x) ? x[0] + ': ' + x[1] : x)));
    const uf = d.money;
    const clp = (n) => d.ufValue > 0 ? fmtAmount(Math.round(n * d.ufValue), 'CLP') : '';
    const wide = (n) => n === 5 ? [4000, 1300, 1600, 1600, 1700] : [4600, 1700, 1700, 2100].slice(0, n);
    put(p(d.title));
    put(heading('1. Quiénes somos'), ...d.about.map((x) => p(x)));
    put(heading('2. Qué es TaskFlow Defender'), p(d.what), p('Objetivo: ' + d.goal), subheading('Cómo funciona'), ...d.steps.map((x, i) => p((i + 1) + '. ' + x[0] + ': ' + x[1])));
    put(heading('3. Beneficios para ' + d.target), ...bullets(d.benefits));
    put(heading('4. Supuestos de la cotización'), p('Esta cotización se preparó con los siguientes supuestos. Si alguno cambia, los valores se ajustan.'), ...bullets(d.assumptions));
    put(heading('5. Cotización'), ...notice, p(d.intro));
    for (const g of d.groups) {
      const t = defenderGroupTable(g, d, rawDoc.softwareTiers);
      put(subheading(g.letter + '. ' + g.name), grid(t, wide(t.head.length)));
    }
    put(subheading(d.single ? 'Resumen del contrato' : 'Resumen de la cuota mensual'));
    const money = d.ufValue > 0;
    const row = (name, n) => [name, uf(n), ...(money ? [clp(n)] : [])];
    put(grid({ head: ['Valores netos', d.single ? d.unit : d.unit + ' al mes', ...(money ? [d.single ? 'CLP' : 'CLP al mes'] : [])],
      rows: d.groups.map((g) => row(g.letter + '. ' + g.name, d.single ? g.total : g.monthly)),
      subtotal: row(d.hidden ? 'Total del contrato' : d.single ? 'Pago único del contrato' : 'Cuota mensual', d.single ? d.net : d.monthly) }, [5000, 2300, 2900]));
    put(p(d.single ? 'Con IVA: ' + uf(d.total) + '.' : 'Total del contrato de ' + d.months + ' meses, valor neto: ' + uf(d.net) + (money ? ' (' + clp(d.net) + ')' : '') + '. Con IVA: ' + uf(d.monthlyVat) + ' al mes y ' + uf(d.total) + ' por el contrato.'));
    if (model.optional.length) put(heading('Complementos opcionales'), ...bullets(model.optional.map((x) => [x.name, x.quantity + ' × ' + x.unit])));
    put(heading('6. Condiciones comerciales'), ...bullets(d.conditions));
    put(p('Quedamos a disposición para resolver dudas, ajustar los supuestos o coordinar una demostración de TaskFlow Defender.'));
    put(p([model.owner, contact.email, contact.phone, '4R Labs'].filter(Boolean).join(' · ')));
    return children;
  }

  async function finish(content) {
  const word = new Document({
    creator: issuerName,
    title: 'Propuesta comercial ' + model.number,
    description: 'Cotización editable TaskFlow, valores con IVA y plan de implementación',
    styles: { default: { document: { run: { font: 'Poppins', size: 19, color: NAVY } } } },
    sections: [{
      properties: { page: {
        size: { width: 11906, height: 16838 },
        margin: { top: 870, bottom: 900, left: 850, right: 850 }
      } },
      headers: { default: new Header({ children: [p(issuerName + '  |  Propuesta comercial', { alignment: AlignmentType.RIGHT })] }) },
      footers: { default: new Footer({ children: [p(model.number + '  |  ' + (rawDoc.product === 'neoff' ? 'NEOFF' : 'TaskFlow'), { alignment: AlignmentType.CENTER })] }) },
      children: content
    }]
  });
  const blob = await Packer.toBlob(word);
  if (!blob || blob.size < 500 || blob.type && !/wordprocessingml|octet-stream/i.test(blob.type)) {
    throw new Error('No se pudo generar un archivo Word válido.');
  }
  return blob;
  }
}

export async function downloadQuoteWord(doc, lib) {
  const blob = await createQuoteWordBlob(doc, lib);
  const filename = `${quoteTitle(doc)}.docx`;
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Revocar en otra tarea de event loop para no invalidar la descarga.
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return filename;
}
