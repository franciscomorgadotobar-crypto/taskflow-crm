import assert from 'node:assert/strict';
import { defender, scenarios } from './quote-fixtures.mjs';
import { defenderDocModel, defenderSummaryTables, quoteDocHtml } from '../js/quote-document.js';
import { defenderWorkbook } from '../js/quote-defender-excel.js';
import { quoteWordModel } from '../js/quote-word-export.js';

const fmt = n => new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP', maximumFractionDigits:0}).format(n);
const mockXlsx = { utils: {
  encode_cell: ({r,c})=>String.fromCharCode(65+c)+(r+1),
  encode_range: ({s,e})=>String.fromCharCode(65+s.c)+(s.r+1)+':'+String.fromCharCode(65+e.c)+(e.r+1),
  book_new:()=>({Sheets:{}}),
  book_append_sheet:(book,sheet,name)=>{book.Sheets[name]=sheet;}
}};
for (const [key, doc] of Object.entries({
  monthly:scenarios.defender, unique:scenarios.defenderUnico,
  hidden:scenarios.defenderSinPago, hiddenMonthly:scenarios.defenderSinPagoMensual,
  clp:scenarios.defenderPesos, clpUnique:scenarios.defenderPesosUnico,
  withoutRate:{...defender(),ufValue:null}, invalidRate:{...defender(),ufValue:-1}
})) {
  const model=defenderDocModel(doc), tables=defenderSummaryTables(model);
  const both=doc.currency==='UF' && doc.ufValue>0;
  assert.equal(tables.length, model.single?1:2, key);
  const contract=tables.at(-1);
  assert.equal(contract.head.length,both?3:2,key);
  const expected=[doc.totals.contract.net,doc.totals.contract.iva,doc.totals.contract.total];
  const cells=[...contract.rows, contract.subtotal];
  expected.forEach((val,i)=>{
    assert.equal(cells[i][1],model.money(val),key);
    if(both) assert.equal(cells[i][2],fmt(Math.round(val*doc.ufValue)),key);
  });
  const html=quoteDocHtml(doc);
  assert.ok(html.includes('Total del contrato de '+doc.contractMonths+' meses'),key);
  assert.ok(html.includes('Total con IVA'),key);
  if(both) {
    assert.ok(html.includes('CLP referencial'),key);
    assert.ok(html.includes(fmt(Math.round(doc.totals.contract.total*doc.ufValue))),key);
  }
  if(model.hidden) assert.ok(!html.includes('Pago único, más IVA'),key);
  if(doc.currency==='UF' && !both) assert.ok(html.includes('falta el valor UF'),key);
  assert.deepEqual(defenderSummaryTables(quoteWordModel(doc).defender),tables,key);
  const sheet=defenderWorkbook(doc,mockXlsx).Sheets['Cotización'];
  const headings=Object.keys(sheet).filter(k=>k.startsWith('A') && sheet[k]?.v===contract.title);
  assert.equal(headings.length,1,key);
  const row=Number(headings[0].slice(1));
  assert.equal(sheet['B'+(row+1)].v,expected[0],key);
  assert.equal(sheet['B'+(row+2)].v,expected[1],key);
  assert.equal(sheet['B'+(row+3)].v,expected[2],key);
  if(both) {
    assert.equal(sheet['C'+(row+3)].v,Math.round(expected[2]*doc.ufValue),key);
    assert.ok(sheet['C'+(row+3)].f.includes('Parámetros!$B$6'),key);
  }
  console.log('OK',key);
}
console.log('Defender: formatos, neto, IVA, total y conversión verificados.');
