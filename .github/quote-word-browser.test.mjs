import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import JSZip from 'jszip';

const browser = await chromium.launch({ headless: true, acceptDownloads: true });
try {
  const page = await browser.newPage({ acceptDownloads: true, serviceWorkers: 'block' });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ path: 'node_modules/docx/dist/index.umd.cjs' });
  const libraryReady = await page.evaluate(() => !!(window.docx?.Document && window.docx?.Packer?.toBlob));
  assert.ok(libraryReady, 'El constructor Word no se registró como window.docx');
  const doc = {
    number: 'P-202611-0004', version: 2, currency: 'UF', contractMonths: 12,
    quoteDate: '2026-11-06', client: {company:'Prueba cliente'},
    issuer: { commercialName:'TaskFlow', legalName:'Cuatro R Labs SpA' },
    lines: [
      {code:'CFG_ADV', name:'Configuración avanzada', quantity:4, periodicity:'unico',unitPrice:2,subtotal:8,discount:8,total:0},
      {code:'INV_BASICO', name:'Inventario Plan Básico',quantity:1,periodicity:'mensual',unitPrice:2.8,subtotal:2.8,discount:0.98,total:1.82}
    ],
    optionalItems: [],
    totals: {
      setup:{subtotal:8,discount:8,net:0,iva:0,total:0},
      monthly:{subtotal:2.8,discount:0.98,net:1.82,iva:0.35,total:2.17},
      contract:{net:21.84,iva:4.15,total:25.99},
      projection:[{month:1,total:2.17},{month:2,total:2.17}]
    }
  };
  const [download] = await Promise.all([
    page.waitForEvent('download', {timeout: 30000}),
    page.evaluate(async (docData) => {
      const mod = await import('./js/quote-word-export.js');
      await mod.downloadQuoteWord(docData);
    }, doc)
  ]);
  assert.match(download.suggestedFilename(), /^P4 Taskflow - Prueba cliente v2\.docx$/);
  const filePath = await download.path();
  const bytes = await readFile(filePath);
  assert.ok(bytes.subarray(0,2).equals(Buffer.from('PK')));
  const docx = await JSZip.loadAsync(bytes);
  const xml = await docx.file('word/document.xml').async('string');
  for(const label of ['Total mensual (IVA incluido)', 'Total puesta en marcha (IVA incluido)',
    'Inventario', 'Salida a producción','09:00 a 18:00']){
    assert.ok(xml.includes(label), 'Falta en DOCX descargado por el navegador: ' + label);
  }
  // La propuesta Defender también se descarga en Word y en Excel con fórmulas.
  const get = async (run) => { const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), run()]); return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }; };
  const word = await get(() => page.evaluate(async () => { const { scenarios } = await import('/.github/quote-fixtures.mjs'); await (await import('./js/quote-word-export.js')).downloadQuoteWord(scenarios.defender); }));
  const defXml = await (await JSZip.loadAsync(word.bytes)).file('word/document.xml').async('string');
  for (const label of ['Municipalidad Ficticia', 'UF 153,60', 'UF 1.843,20', '186,00', '45 días desde la orden de compra', 'ventas@ejemplo.cl']) assert.ok(defXml.includes(label), 'Falta en el Word Defender: ' + label);
  assert.ok(!defXml.includes('7. Contacto'));
  // El levantamiento NEOFF exporta el mismo desglose económico que el PDF.
  const demo = await get(() => page.evaluate(async () => { const { scenarios } = await import('/.github/quote-fixtures.mjs'); await (await import('./js/quote-word-export.js')).downloadQuoteWord(scenarios.neoffDemo); }));
  const demoXml = await (await JSZip.loadAsync(demo.bytes)).file('word/document.xml').async('string');
  for (const label of ['Levantamiento y evaluación técnica','Sensor ultrasónico de nivel','Panel solar 30 W','Batería para sistema solar','Subtotal neto','Por definir','Resumen de valores'])
    assert.ok(demoXml.includes(label), 'Falta en el Word NEOFF: '+label);
  assert.ok(!/DETALLE_TECNICO_NO_CONFIRMADO|987[.]?654/.test(demoXml), 'El Word NEOFF contiene información interna');
  await page.addScriptTag({ url: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js' });
  const excel = await get(() => page.evaluate(async () => { const { scenarios } = await import('/.github/quote-fixtures.mjs'); await (await import('./js/quote-defender-excel.js')).downloadDefenderXlsx(scenarios.defender, window.XLSX); }));
  assert.match(excel.name, /^P9010 Taskflow Defender - Municipalidad Ficticia · Seguridad Municipal\.xlsx$/);
  const sheet = await (await JSZip.loadAsync(excel.bytes)).file('xl/worksheets/sheet1.xml').async('string');
  assert.ok(sheet.includes('<f>') && /153\.6/.test(sheet), 'El Excel no trae fórmulas o la cuota no calza');
  assert.equal(word.name, 'P9010 Taskflow Defender - Municipalidad Ficticia · Seguridad Municipal.docx');
  // Sin forma de pago y con aviso de precios de lista, en el Word y en el Excel.
  const noPay = await page.evaluate(async () => {
    const { scenarios } = await import('/.github/quote-fixtures.mjs');
    const book = (await import('./js/quote-defender-excel.js')).defenderWorkbook(scenarios.defenderAviso, window.XLSX);
    const blob = await (await import('./js/quote-word-export.js')).createQuoteWordBlob(scenarios.defenderAviso);
    return { sheet: JSON.stringify(book.Sheets['Cotización']), word: Array.from(new Uint8Array(await blob.arrayBuffer())) };
  });
  const noPayWord = (await (await JSZip.loadAsync(Buffer.from(noPay.word))).file('word/document.xml').async('string')).replace(/<[^>]+>/g, ' ');
  for (const text of [noPay.sheet, noPayWord]) { assert.ok(text.includes('Total del contrato')); assert.ok(text.includes('precios de lista, sin descuentos aplicados')); assert.ok(!/pago|cuota/i.test(text), text.match(/.{0,60}(pago|cuota).{0,20}/i)?.[0]); }
  // En pesos: Word y Excel sin montos en UF.
  const pesos = await page.evaluate(async () => {
    const { scenarios } = await import('/.github/quote-fixtures.mjs');
    const book = (await import('./js/quote-defender-excel.js')).defenderWorkbook(scenarios.defenderPesos, window.XLSX);
    const blob = await (await import('./js/quote-word-export.js')).createQuoteWordBlob(scenarios.defenderPesos);
    return { cells: Object.values(book.Sheets['Cotización']).map((x) => x.v), word: Array.from(new Uint8Array(await blob.arrayBuffer())) };
  });
  const pesosWord = (await (await JSZip.loadAsync(Buffer.from(pesos.word))).file('word/document.xml').async('string')).replace(/<[^>]+>/g, ' ');
  assert.ok(pesosWord.includes('$6.144.000') && pesosWord.includes('$73.728.000') && !/UF \d|UF al mes|Total UF/.test(pesosWord), 'Word en pesos');
  assert.ok(pesos.cells.some((v) => Math.abs(v - 73728000) < 1) && !pesos.cells.some((v) => /Total contrato UF|unitario UF/.test(v)), 'Excel en pesos');
  const pdf = await get(() => page.evaluate(async () => { const { scenarios } = await import('/.github/quote-fixtures.mjs'); await (await import('./js/quote-pdf.js')).downloadQuotePdf(scenarios.defender); }));
  assert.equal(pdf.name, 'P9010 Taskflow Defender - Municipalidad Ficticia · Seguridad Municipal.pdf');
  assert.ok(pdf.bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) && pdf.bytes.includes('/Title'), 'El PDF descargado no lleva título');
  if (process.env.SHOTS_DIR) { await writeFile(process.env.SHOTS_DIR + '/defender.docx', word.bytes); await writeFile(process.env.SHOTS_DIR + '/defender.xlsx', excel.bytes); await writeFile(process.env.SHOTS_DIR + '/ots.docx', bytes); }
  console.log('QUOTE WORD BROWSER DOWNLOAD PASS', download.suggestedFilename(), bytes.length);
} finally {
  await browser.close();
}
