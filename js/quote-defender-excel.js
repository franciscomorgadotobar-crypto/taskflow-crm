/** Cotización Defender en Excel, con hoja Parámetros y fórmulas, en el formato de la planilla comercial. */
import { LIST_NOTICE, defenderDocModel, hasListNotice } from './quote-document.js';
import { quoteFilename } from './quote-pdf.js';
import { DEFENDER_GROUPS } from './quote-products.js';
import { fmtDate } from './utils.js';

/** Libro sin descargar: `XLSX` es la biblioteca que el CRM ya usa para las listas de precios. */
export function defenderWorkbook(doc, XLSX) {
  const m = defenderDocModel(doc);
  const text = (v) => ({ t: 's', v: String(v ?? '') });
  const Z = m.unit === 'CLP' ? '#,##0' : '#,##0.00';
  const num = (v, z = '#,##0.00') => ({ t: 'n', v: Number(v) || 0, z });
  const calc = (f, v, z = Z) => ({ t: 'n', f, v: Number(v) || 0, z });
  const write = (rows, widths) => {
    const sheet = {};
    let cols = 0;
    rows.forEach((row, r) => row.forEach((cell, c) => { if (cell != null) { sheet[XLSX.utils.encode_cell({ r, c })] = cell; cols = Math.max(cols, c); } }));
    sheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: cols } });
    sheet['!cols'] = widths.map((wch) => ({ wch }));
    return sheet;
  };

  // Parámetros: lo que se puede cambiar. La hoja Cotización se recalcula desde aquí.
  const params = [[text('Parámetros de la cotización')], [],
    [text('Usuarios activos'), num(m.config.users, '#,##0')], [text('Locales'), num(m.config.sites, '#,##0')], [text('Meses de contrato'), num(m.months, '0')],
    [text('Valor UF en pesos'), num(doc.ufValue)], [text('Fecha de la UF'), text(doc.ufDate ? fmtDate(doc.ufDate) : '')], [text('IVA'), num(0.19, '0%')], [],
    [text('Código'), text('Concepto'), text('Cantidad'), text(`Valor unitario ${m.unit}`)]];
  const at = {};
  for (const g of m.groups) for (const x of g.lines) {
    params.push([text(x.code), text(x.name), num(x.quantity, '#,##0'), num(x.base, m.unit === 'CLP' ? Z : '#,##0.00####')]);
    at[x.code] = params.length;
  }
  const M = 'Parámetros!$B$5';
  const UF = 'Parámetros!$B$6';
  const IVA = 'Parámetros!$B$8';

  const rows = [[text(m.title)], [text('Cliente'), text(doc.client?.company)], [text('Cotización'), text(`${doc.number || ''}${doc.version > 1 ? `, versión ${doc.version}` : ''}`)],
    [text('Fecha'), text(fmtDate(doc.quoteDate))], [text('Válida hasta'), text(fmtDate(doc.validUntil))], [text('Vendedor'), text(doc.owner)], [], ...(hasListNotice(doc) ? [[text(LIST_NOTICE.join('. '))]] : []), [text(m.intro)], []];
  const subtotals = [];
  for (const g of m.groups) {
    const sw = g.key === 'SW';
    rows.push([text(`${g.letter} · ${g.name}`), text(sw ? 'Usuarios' : 'Cantidad'), text(sw ? `${m.unit} por usuario al mes` : `Valor unitario ${m.unit}`), text(`Total contrato ${m.unit}`), ...(m.single ? [] : [text(`Cuota mensual ${m.unit}`)])]);
    const first = rows.length + 1;
    for (const x of g.lines) {
      const r = rows.length + 1;
      rows.push([text(x.name), calc(`Parámetros!C${at[x.code]}`, x.quantity, '#,##0'), calc(`Parámetros!D${at[x.code]}`, x.base, m.unit === 'CLP' ? Z : '#,##0.00####'),
        calc(`B${r}*C${r}${sw ? `*${M}` : ''}`, x.total), ...(m.single ? [] : [calc(`D${r}/${M}`, x.monthly)])]);
    }
    const last = rows.length;
    rows.push([text(DEFENDER_GROUPS.find((y) => y.key === g.key)?.subtotal || g.subtotal), null, null, calc(`SUM(D${first}:D${last})`, g.total), ...(m.single ? [] : [calc(`SUM(E${first}:E${last})`, g.monthly)])], []);
    subtotals.push(rows.length - 1);
  }
  const net = m.groups.reduce((n, g) => n + g.total, 0);
  const sum = (col) => subtotals.map((r) => `${col}${r}`).join('+');
  const decimals = m.unit === 'CLP' ? 0 : 2;
  const header = (title) => rows.push([text(title), text(m.unit), ...(m.ufValue ? [text('CLP referencial')] : [])]);
  const line = (name, f, v) => { const r = rows.length + 1; rows.push([text(name), calc(f, v), ...(m.ufValue ? [calc(`ROUND(B${r}*${UF},0)`, Math.round(v * m.ufValue), '#,##0')] : [])]); return r; };
  const round = (f) => `ROUND(${f},${decimals})`;
  if (!m.single) {
    header('Cuota mensual');
    const monthlyBefore = m.groups.reduce((n, g) => n + g.monthly, 0);
    const monthlyAdjustment = m.monthly - monthlyBefore;
    const monthlyNet = line('Valor neto', sum('E') + (Math.abs(monthlyAdjustment) > 0.000001 ? `+(${monthlyAdjustment})` : ''), m.monthly);
    const monthlyTax = line('IVA 19%', m.unit === 'CLP' ? round(`B${monthlyNet}*${IVA}`) : `B${monthlyNet}*${IVA}`, m.monthlyIva);
    line('Total con IVA', `B${monthlyNet}+B${monthlyTax}`, m.monthlyVat);
    rows.push([]);
  }
  header('Total del contrato de ' + m.months + ' meses');
  const off = m.net - net;
  let final;
  if (Math.abs(off) > 0.01) {
    const base = line('Valor antes de descuento', round(sum('D')), net);
    const discount = line('Ajuste comercial', String(off), off);
    final = line('Valor neto', round(`B${base}+B${discount}`), m.net);
  } else {
    final = line('Valor neto', round(sum('D')), m.net);
  }
  const contractTax = line('IVA 19%', round(`B${final}*${IVA}`), m.iva);
  line('Total con IVA', round(`B${final}+B${contractTax}`), m.total);
  if (m.reference) rows.push([], [text(m.reference)]);
  rows.push([], [text('Condiciones comerciales')], ...m.conditions.map((x) => [text(x)]));

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, write(rows, [62, 14, 20, 20, 20]), 'Cotización');
  XLSX.utils.book_append_sheet(book, write(params, [22, 58, 12, 18]), 'Parámetros');
  return book;
}

export async function downloadDefenderXlsx(doc, XLSX) {
  XLSX.writeFile(defenderWorkbook(doc, XLSX), quoteFilename(doc, 'xlsx'), { bookType: 'xlsx', compression: true });
}
