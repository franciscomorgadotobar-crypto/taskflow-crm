import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const cases = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'mobile', viewport: { width: 390, height: 844 } }
];

try {
  for (const testCase of cases) {
    const page = await browser.newPage({ viewport: testCase.viewport, locale: 'en-US', serviceWorkers: 'block' });
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (error) => pageErrors.push(error?.stack || error?.message || String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    const response = await page.goto('http://127.0.0.1:4173/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });

    if (!response?.ok()) {
      throw new Error(`[${testCase.name}] index.html respondió HTTP ${response?.status() ?? 'sin respuesta'}`);
    }

    await page.waitForFunction(() => {
      const auth = document.getElementById('authScreen');
      const app = document.getElementById('appShell');
      return Boolean(auth && app && (!auth.hidden || !app.hidden));
    }, { timeout: 20000 });

    await page.waitForTimeout(750);

    if (pageErrors.length) {
      throw new Error(`[${testCase.name}] Errores JavaScript de página:\n` + pageErrors.join('\n---\n'));
    }

    const state = await page.evaluate(() => ({
      authVisible: !document.getElementById('authScreen')?.hidden,
      appVisible: !document.getElementById('appShell')?.hidden,
      title: document.title,
      hasAppModule: Boolean(document.querySelector('script[type="module"][src*="js/app.js"]')),
      width: window.innerWidth,
      height: window.innerHeight,
      horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    }));

    if (!state.hasAppModule) throw new Error(`[${testCase.name}] No se encontró el módulo js/app.js.`);
    if (!state.authVisible && !state.appVisible) throw new Error(`[${testCase.name}] Pantalla blanca: authScreen y appShell siguen ocultos.`);
    if (state.horizontalOverflow) throw new Error(`[${testCase.name}] Hay overflow horizontal global (${state.width}x${state.height}).`);

    // Calendario independiente del idioma del navegador, incluso en formularios dinámicos.
    const dates = await page.evaluate(async () => {
      const host=document.createElement('form');
      host.innerHTML='<label>Fecha<input id="tfFixtureDate" type="date" min="2026-12-01" max="2026-12-10" value="2026-12-03"></label><label>Fecha y hora<input id="tfFixtureDateTime" type="datetime-local" value="2026-12-03T14:30"></label>';
      document.body.append(host);
      await new Promise(resolve=>requestAnimationFrame(resolve));
      try {
        const input=host.querySelector('#tfFixtureDate'), dt=host.querySelector('#tfFixtureDateTime');
        const b=host.querySelector('[data-date-for="tfFixtureDate"]'), bdt=host.querySelector('[data-date-for="tfFixtureDateTime"]');
        const initial=b?.textContent.includes('03/12/2026') && bdt?.textContent.includes('14:30');
        input.value='2026-12-05';
        const synced=b?.textContent.includes('05/12/2026');
        let changes=0;input.addEventListener('change',()=>changes++);
        b.click();
        const cal=document.getElementById('tfSpanishCalendar');
        const spanish=cal.open && cal.querySelector('.tf-cal-month').selectedOptions[0].textContent==='diciembre' && cal.textContent.includes('Limpiar') && cal.textContent.includes('Cancelar') && cal.querySelector('.tf-cal-weekday').textContent==='Lu';
        const range=cal.querySelector('[data-date="2026-12-11"]').disabled;
        cal.querySelector('[data-date="2026-12-08"]').click();
        const saved=input.value==='2026-12-08'&&changes===1&&b.textContent.includes('08/12/2026');
        await new Promise(resolve=>requestAnimationFrame(resolve));
        bdt.click();
        cal.querySelector('[data-date="2026-12-09"]').click();
        cal.querySelector('#tfCalendarHour').value='18';cal.querySelector('#tfCalendarMinute').value='45';
        [...cal.querySelectorAll('button')].find(x=>x.textContent==='Aceptar').click();
        const datetime=dt.value==='2026-12-09T18:45'&&bdt.textContent.includes('18:45');
        await new Promise(resolve=>requestAnimationFrame(resolve));
        b.click();[...cal.querySelectorAll('button')].find(x=>x.textContent==='Limpiar').click();
        const cleared=input.value==='' && b.textContent.includes('Seleccionar fecha');
        return {initial,synced,spanish,range,saved,datetime,cleared,lang:document.documentElement.lang==='es-CL'};
      } finally {document.getElementById('tfSpanishCalendar')?.close();host.remove();}
    });
    if (Object.values(dates).some(v=>!v)) throw new Error('Calendario español: '+JSON.stringify(dates));
    console.log('SPANISH CALENDAR PASS',testCase.name,JSON.stringify(dates));

    // Cotizador: pestañas por producto, ficha, editor y documento, con datos ficticios.
    const quotes = await page.evaluate(async () => {
      const fx = await import('/.github/quote-fixtures.mjs');
      const { state } = await import('./js/quotes.js');
      const { session } = await import('./js/auth.js');
      const { supabase } = await import('./js/supabase.js');
      const ui = await import('./js/quote-ui.js');
      const { quoteDocHtml } = await import('./js/quote-document.js');
      Object.assign(session, { user: { id: 'u1' }, profile: { id: 'u1', name: 'Vendedora Prueba', role: 'super' } });
      Object.assign(state, { priceLists: fx.lists, priceListItems: fx.listItems, quotes: fx.quotes });
      // El cálculo real está en la base de datos; aquí basta una suma simple.
      supabase.rpc = async (name, { p_quote: q, p_items }) => {
        const items = p_items.map((x) => { const it = state.priceListItems.find((y) => y.id === x.price_list_item_id);
          return { ref: x.ref, code: it.code, name: it.name, description: it.description, quantity: x.quantity, unit_price: it.price, list_price: it.price, list_currency: 'UF', periodicity: it.periodicity, price_list_item_id: it.id }; });
        const lines = items.map((x) => ({ ref: x.ref, periodicity: x.periodicity, subtotal: x.quantity * x.unit_price, discount: 0, total: x.quantity * x.unit_price, discount_months: 0 }));
        const sum = (unico) => { const net = lines.filter((x) => (x.periodicity === 'unico') === unico).reduce((n, x) => n + x.total, 0); return { subtotal: net, discount: 0, net, iva: net * 0.19, total: net * 1.19 }; };
        const setup = sum(true), monthly = sum(false), net = setup.net + monthly.net * q.contract_months;
        return { data: { items, lines, setup, monthly, currency: 'UF', iva_rate: 0.19, contract_months: q.contract_months, contract: { net, iva: net * 0.19, total: net * 1.19 },
          projection: Array.from({ length: q.contract_months }, (_, i) => ({ month: i + 1, ...monthly })) }, error: null };
      };
      document.getElementById('authScreen').hidden = true;
      document.getElementById('appShell').hidden = false;
      document.documentElement.dataset.crmView = 'quotes';
      window.showQuotes = (more = {}) => { document.getElementById('viewRoot').innerHTML = ui.renderQuotes({ quoteProduct: 'ots', quotesView: 'list', quoteFilters: { status: '', query: '' }, ...more }); };
      const view = document.getElementById('viewRoot');
      const out = {};
      showQuotes();
      const clients = [...view.querySelectorAll('.qz-client')];
      const company = clients.find((c) => c.querySelectorAll('.qz-row').length === 3)?.querySelector('details.qz-company');
      out.byClient = clients.length === 2 && Boolean(company) && clients.every((c) => c.querySelectorAll('.qz-company > summary').length === 1);
      out.versions = view.textContent.includes('Versión 2') && view.textContent.includes('Reemplazada por la versión 2') && view.textContent.includes('Alternativa');
      out.collapsed = clients.every((c) => !c.querySelector('details.qz-company')?.open && getComputedStyle(c.querySelector('.qz-company > ul')).display === 'none');
      if (company) {
        const companyKey = company.dataset.quoteCompany;
        company.querySelector('summary').click();
        // Comprobar antes de que los refrescos asíncronos del CRM reemplacen el DOM.
        out.expandCompany = company.open && getComputedStyle(company.querySelector('ul')).display === 'block';
        await new Promise((resolve) => setTimeout(resolve, 30));
        showQuotes();
        const same = [...view.querySelectorAll('details.qz-company')].find((d) => d.dataset.quoteCompany === companyKey);
        out.keepExpanded = Boolean(same?.open);
        same?.querySelector('summary').click();
        await new Promise((resolve) => setTimeout(resolve, 30));
        out.collapseCompany = same?.open === false;
      } else {
        out.expandCompany = out.keepExpanded = out.collapseCompany = false;
      }
      out.onlyOts = !view.textContent.includes('P-202612-9010');
      showQuotes({ quoteFilters: { status: 'enviada', query: '' } }); out.filter = view.querySelectorAll('.qz-client').length === 1;
      showQuotes({ quoteFilters: { status: '', query: 'mantencion general' } }); out.search = view.querySelectorAll('.qz-client').length === 1;
      showQuotes({ quoteProduct: 'neoff' }); out.neoffEmpty = view.textContent.includes('Aún no hay una lista de precios Neoff');
      showQuotes({ quoteProduct: 'defender', quotesView: 'lists' }); out.basePrices = view.textContent.includes('UF 100,00') && !view.textContent.includes('8,33');
      // Documento: un solo idioma tributario, sin datos internos y con todo lo cotizado.
      const absorbed = quoteDocHtml(fx.absorbed), ots = quoteDocHtml({ ...fx.ots, notes: 'Nota visible\n[[TF_OPTIONALS:metadato]]' }), def = quoteDocHtml(fx.scenarios.defender);
      const neoff = quoteDocHtml({ ...fx.ots, product: 'neoff', lines: [], productConfig: { neoff: { type: 'levantamiento' } } });
      const sample = document.createElement('div');
      sample.innerHTML = neoff;
      document.body.append(sample);
      out.neoffTheme = Boolean(sample.querySelector('.quote-doc.d-neoff')) && sample.querySelector('.d-marca img')?.getAttribute('src')?.endsWith('logo_blanco.png') && getComputedStyle(sample.querySelector('.d-tapa')).backgroundColor === 'rgb(28, 28, 58)' && !neoff.includes('logo_neoff.png');
      sample.remove();
      out.absorbedVat = /IVA incluido/.test(absorbed) && absorbed.includes('238,00') && !/IVA 19%|Neto del contrato/.test(absorbed);
      out.ots = ['Propuesta económica', 'Resumen de valores', 'Precio de lista, IVA incluido', '35%', 'Meses 1 a 6', 'Complementos opcionales', 'Salida a producción', '09:00 a 18:00', 'Hasta 500 ítems de inventario'].filter((x) => !ots.includes(x)).join() === '';
      out.clean = !/TF_OPTIONALS|undefined|\bNaN\b|Borrador|[Ii]nversi[oó]n/.test(ots + def + absorbed);
      out.defender = ['UF 153,60', 'UF 1.843,20', '$6.144.000', '186,00', '46,80', '362,40', '104,00', '45 días desde la orden de compra', 'ventas@ejemplo.cl'].filter((x) => !def.includes(x)).join() === '';
      out.closing = !def.includes('7. Contacto') && def.trim().endsWith('</section></div>') && def.lastIndexOf('data-closing') > def.lastIndexOf('d-sec');
      return out;
    });
    if (!Object.values(quotes).every(Boolean)) throw new Error('Cotizador: ' + JSON.stringify(quotes));

    const shots = process.env.SHOTS_DIR;
    const shot = async (name, target = page) => { if (shots) await target.screenshot({ path: `${shots}/${testCase.name}-${name}.jpg`, type: 'jpeg', quality: 60 }); };
    /** Nada se sale de su contenedor ni queda cortado, salvo zonas que se desplazan a propósito. */
    const fits = async (selector) => page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const edge = root.getBoundingClientRect();
      return [...root.querySelectorAll('button,input,select,b,h3,td,small')].filter((x) => x.offsetParent && !x.closest('.quote-doc') && !(x.closest('details:not([open])') && !x.closest('summary'))).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.right > edge.right + 2 || r.left < edge.left - 2); })
        .map((x) => `${x.tagName}.${x.className} ${x.textContent.slice(0, 30)}`).slice(0, 5);
    }, selector);
    const act = async (action, id = '', extra = {}) => { await page.evaluate(([a, i, e]) => { const x = document.createElement('button'); x.dataset.action = a; x.dataset.id = i; Object.assign(x.dataset, e); document.body.append(x); x.click(); x.remove(); }, [action, id, extra]); await page.waitForTimeout(700); };
    const problems = [];
    const check = async (name, selector) => {
      const bad = await fits(selector); if (bad.length) problems.push(name + ': ' + bad.join(' | '));
      // Los menús abiertos quedan enteros dentro de la pantalla.
      const menus = await page.evaluate((sel) => [...document.querySelectorAll(sel + ' .qz-menu')].filter((m) => { m.open = true; const r = m.querySelector('.qz-menu-list').getBoundingClientRect(); m.open = false; return r.left < 0 || r.right > innerWidth; }).map((m) => m.textContent.slice(0, 20)), selector);
      if (menus.length) problems.push(name + ' menú fuera de pantalla: ' + menus.join(' | '));
    };

    // Desde aquí, la aplicación real: se navega con sus propios botones.
    await page.evaluate(() => document.querySelector('.nav-item[data-view="quotes"]').click()); await page.waitForTimeout(500);
    for (const [name, ...steps] of [['lista-ots', ['quote-product', 'ots']], ['editar-precios', ['quotes-view-lists'], ['edit-price-list', 'l-ots']], ['neoff', ['quote-product', 'neoff']],
      ['precios-defender', ['quote-product', 'defender'], ['quotes-view-lists']], ['lista-defender', ['quotes-view-list']]]) {
      for (const [action, id] of steps) await act(action, id);
      if (!(await page.locator('#viewRoot .qz').count())) problems.push(name + ': no se abrió el cotizador');
      await check(name, '#viewRoot'); await shot(name);
    }
    // Fixture NEOFF sin precios: también debe poder descargar su propuesta preliminar.
    await page.evaluate(async () => {
      const { neoffDemo } = await import('/.github/quote-fixtures.mjs');
      const { state } = await import('./js/quotes.js');
      state.priceLists = [...state.priceLists, {id:'l-neoff',name:'NEOFF de prueba',product:'neoff',currency:'CLP',status:'vigente',issuerProfile:{commercialName:'NEOFF'}}];
      state.quotes = [...state.quotes, { ...neoffDemo, id:'n-demo',rootId:'n-demo',isCurrent:true,priceListId:'l-neoff',ownerId:'u1',sellerName:neoffDemo.owner,status:'borrador',items:neoffDemo.lines,discounts:[],alternativeOfRootId:'',updatedAt:'2026-12-30T12:00:00Z' }];
    });
    for (const id of ['a2', 'd1', 'n-demo']) { await act('view-quote', id); await check('ficha ' + id, '#quoteViewDialog'); await shot('ficha-' + id);
      const menuResult = await page.evaluate(() => {
        const view = document.getElementById('quoteViewBody');
        const menu = view.querySelector('.qz-menu-download');
        if (!menu) return { visible:false, options:[] };
        menu.querySelector('summary').click();
        const list = menu.querySelector('.qz-menu-list');
        const r = list.getBoundingClientRect(), clip = view.getBoundingClientRect();
        const options = [...list.querySelectorAll('button')].map(b => {
          const k = b.getBoundingClientRect(), hit = document.elementFromPoint(k.left + Math.min(20, k.width / 2), k.top + k.height / 2);
          return { action:b.dataset.action, visible:k.left>=clip.left-1 && k.right<=clip.right+1 && k.height>0 && (hit===b || b.contains(hit)) };
        });
        const visible = menu.open && r.width>0 && r.left>=Math.max(0,clip.left)-1 && r.right<=Math.min(innerWidth,clip.right)+1;
        menu.open = false;
        return {visible,options};
      });
      const required = id==='d1' ? ['quote-pdf','quote-word','quote-excel'] : ['quote-pdf','quote-word'];
      if (!menuResult.visible || required.some(a=>!menuResult.options.some(o=>o.action===a && o.visible))) problems.push('Menú Descargar ' + id + ': ' + JSON.stringify(menuResult));
      const paged = await page.evaluate(() => ({ pages: document.querySelectorAll('#quoteViewBody .hoja').length, wide: document.getElementById('quoteViewBody').scrollWidth > document.getElementById('quoteViewBody').clientWidth + 2 }));
      if (!paged.pages || paged.wide) problems.push('hojas en ficha ' + id + ' ' + JSON.stringify(paged));
      await page.evaluate(() => document.getElementById('quoteViewDialog').close()); }
    for (const [id, extra, name] of [['a2', {}, 'editor-ots'], ['d1', {}, 'editor-defender']]) {
      await act('edit-quote', id, extra); await check(name, '#quoteDialog'); await shot(name);
      const body = page.locator('#quoteDialog .qz-body');
      for (const n of [2, 3, 4]) { await body.evaluate((x, k) => { x.scrollTop = x.clientHeight * 0.92 * (k - 1); }, n); await shot(`${name}-${n}`); }
      const total = await page.locator('#quoteSummaryRoot .qz-amount b').first().textContent();
      if (!/^UF \d/.test(total)) problems.push(name + ' sin total: ' + total);
      if (id === 'd1' && total !== 'UF 153,60') problems.push('Defender en el editor: ' + total);
      await page.evaluate(() => document.getElementById('quoteDialog').close());
    }
    if (problems.length) throw new Error('Diseño del cotizador: ' + problems.join('\n'));
    if (pageErrors.length) throw new Error('Errores en el cotizador: ' + pageErrors.join('\n'));
    console.log('QUOTES UI PASS', testCase.name, JSON.stringify(quotes));

    const itemScopeRecovered = await page.evaluate(async () => {
      document.getElementById('priceItemDescription')?.closest('label')?.remove();
      const { ensurePriceItemDescription } = await import('./js/quote-form-compat.js');
      const input = ensurePriceItemDescription();
      input.value = 'Ítems ilimitados desde 10.000';
      const again = ensurePriceItemDescription();
      return {
        unique: document.querySelectorAll('#priceItemDescription').length === 1,
        kept: again.value === 'Ítems ilimitados desde 10.000',
        inForm: document.getElementById('priceItemForm')?.contains(again)
      };
    });
    if (!itemScopeRecovered.unique || !itemScopeRecovered.kept || !itemScopeRecovered.inForm) {
      throw new Error('No se recuperó el campo de capacidades del catálogo: ' + JSON.stringify(itemScopeRecovered));
    }
    console.log('CATALOG OLD SHELL PASS', testCase.name);

    console.log(`SMOKE PASS ${testCase.name}`, JSON.stringify(state));
    if (consoleErrors.length) {
      console.log(`Console errors no bloqueantes [${testCase.name}]:`, consoleErrors.join('\n'));
    }
    await page.close();
  }
} finally {
  await browser.close();
}
