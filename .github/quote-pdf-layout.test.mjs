import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';

// PDF real de cada tipo de cotización: hojas completas, nada cortado y el cierre al final.
const shots = process.env.SHOTS_DIR;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
try {
  const response = await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  if (!response?.ok()) throw new Error('No se pudo iniciar el sitio local para probar PDF');

  // Revisa la composición de un documento ya paginado. Vive en la página para compartirla entre casos.
  await page.evaluate(async () => {
    const { quoteDocHtml, paginateQuoteDoc, A4 } = await import('./js/quote-document.js');
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 12px Poppins`)));
    window.inspectQuote = (doc) => {
      const words = (x) => x.textContent.replace(/\s+/g, ' ').trim();
      const holder = document.createElement('div');
      holder.className = 'quote-pdf-holder';
      holder.innerHTML = quoteDocHtml(doc);
      document.body.append(holder);
      const root = holder.firstElementChild;
      const rowsOf = (x) => [...x.querySelectorAll('tbody tr:not(.d-gr), li, .d-p, .d-res, .d-tot')].map(words).sort();
      const before = rowsOf(root);
      const pages = paginateQuoteDoc(root);
      const after = rowsOf(root);
      const problems = [];
      if (JSON.stringify(before) !== JSON.stringify(after)) problems.push('contenido distinto tras paginar: ' + before.length + ' y ' + after.length + ' ' + before.filter((x) => !after.includes(x)).slice(0, 2).join(' | '));
      pages.forEach((sheet, i) => {
        const title = (x) => words(x).replace(/ ?continuación$/, '');
        const titles = [...sheet.querySelectorAll('h2')].map(title);
        if (new Set(titles).size !== titles.length) problems.push('hoja ' + (i + 1) + ': título repetido: ' + titles.join(' | '));
        const box = sheet.getBoundingClientRect();
        const at = 'hoja ' + (i + 1) + ': ';
        if (Math.abs(box.width - A4.width) > 1 || Math.abs(box.height - A4.height) > 3) problems.push(at + 'tamaño ' + box.width + 'x' + box.height);
        const foot = sheet.lastElementChild.getBoundingClientRect();
        if (!sheet.lastElementChild.classList.contains('d-pie') || foot.bottom > box.bottom + 2) problems.push(at + 'pie fuera de la hoja');
        if (!words(sheet.lastElementChild).includes(`Página ${i + 1} de ${pages.length}`)) problems.push(at + 'numeración');
        for (const x of sheet.querySelectorAll('tr, li, p, h2, h3, img')) {
          const r = x.getBoundingClientRect();
          if (r.right > box.right + 1 || r.left < box.left - 1) problems.push(at + 'se sale del ancho: ' + words(x).slice(0, 40));
          if (!sheet.lastElementChild.contains(x) && r.bottom > foot.top + 2) problems.push(at + 'tapa el pie: ' + words(x).slice(0, 40));
        }
        for (const x of sheet.querySelectorAll('td, dd, th, .d-valor b')) if (x.scrollWidth > x.clientWidth + 2 && x.clientWidth) problems.push(at + 'texto cortado: ' + words(x).slice(0, 40));
        const main = sheet.querySelector('main');
        if (i && main && !main.children.length && !sheet.querySelector('.d-cierre')) problems.push(at + 'vacía');
        const last = main?.lastElementChild?.lastElementChild;
        if (last && /^H[23]$/.test(last.tagName)) problems.push(at + 'título solo al final');
      });
      // Las condiciones van una bajo la otra, siempre con la misma separación.
      for (const list of root.querySelectorAll('.d-lista')) {
        const items = [...list.children].map((x) => x.getBoundingClientRect());
        const gaps = items.slice(1).map((r, i) => r.top - items[i].bottom);
        if (gaps.some((g) => Math.abs(g - gaps[0]) > 1)) problems.push('separación dispareja en una lista: ' + gaps.map(Math.round).join(', '));
      }
      if (!pages.at(-1).querySelector('.d-cierre')) problems.push('el cierre no está en la última hoja');
      if (root.querySelectorAll('.d-cierre').length !== 1) problems.push('cierre repetido');
      holder.remove();
      return { pages, problems };
    };
  });
  const run = (name) => page.evaluate(async (name) => {
    const { scenarios } = await import('/.github/quote-fixtures.mjs');
    const { buildQuotePdf } = await import('./js/quote-pdf.js');
    const doc = scenarios[name];
    const { pages, problems } = window.inspectQuote(doc);
    if (name === 'neoffDemo' || name === 'neoffDemoPriced') {
      const { quoteDocHtml } = await import('./js/quote-document.js');
      const sample = document.createElement('div');sample.innerHTML = quoteDocHtml(doc);
      const rows = [...sample.querySelectorAll('.d-linea')];
      if (rows.length !== doc.lines.length || doc.lines.some(x=>!rows.some(r=>r.textContent.includes(x.name)))) problems.push('Faltan ítems del levantamiento');
      if (/DETALLE_TECNICO_NO_CONFIRMADO|987[.]?654/.test(sample.textContent)) problems.push('Se divulga información interna o técnica no confirmada');
      if (!sample.textContent.includes('Resumen de valores') || !sample.textContent.includes(name==='neoffDemo'?'Por definir':'95.200')) problems.push('Resumen incorrecto');
    }
    const { pdf, pages: count, drift } = await buildQuotePdf(doc);
    if (drift > 2) problems.push('la captura del PDF no conserva los estilos de la hoja: ' + drift + ' px de diferencia');
    if (count !== pages.length || pdf.getNumberOfPages() !== pages.length) problems.push('el PDF tiene ' + pdf.getNumberOfPages() + ' hojas y el documento ' + pages.length);
    if (document.querySelector('.quote-pdf-holder, .html2pdf__overlay')) problems.push('quedaron restos de la captura en la página');
    return { name, pages: pages.length, problems, data: pdf.output('datauristring').split(',').pop() };
  }, name);

  const failed = [];
  const names = ['ots', 'otsSmall', 'otsStress', 'absorbed', 'neoff', 'neoffDemo', 'neoffDemoPriced', 'defender', 'defenderUnico', 'defenderCorto', 'defenderSinPago', 'defenderSinPagoMensual', 'defenderAviso', 'otsAviso', 'defenderPesos', 'defenderPesosUnico'];
  for (const [name, width] of [...names.map((n) => [n, 1440]), ['ots', 390], ['defender', 390]]) {
    await page.setViewportSize({ width, height: 844 });
    const { data, ...result } = await run(name);
    console.log('QUOTE PDF', width, JSON.stringify(result));
    if (shots) await writeFile(`${shots}/pdf-${name}-${width}.pdf`, Buffer.from(data, 'base64'));
    if (result.problems.length) failed.push(name + ' ' + width + ': ' + result.problems.join('; '));
  }
  // Los cortes de hoja caen en lugares distintos según el largo: se prueban muchos largos.
  const swept = await page.evaluate(async () => {
    const { sweep } = await import('/.github/quote-fixtures.mjs');
    return sweep.map(([name, doc]) => { const { pages, problems } = window.inspectQuote(doc); return { name, pages: pages.length, problems }; });
  });
  console.log('QUOTE PDF BARRIDO', swept.length, 'documentos,', swept.filter((x) => x.problems.length).length, 'con fallas');
  failed.push(...swept.filter((x) => x.problems.length).map((x) => x.name + ': ' + x.problems.join('; ')));
  if (failed.length) throw new Error('Diseño del PDF:\n' + failed.join('\n'));
  console.log('QUOTE PDF LAYOUT PASS');
} finally {
  await browser.close();
}
