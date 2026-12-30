import assert from 'node:assert/strict';
import { defenderBasePrice, defenderConfigOf, defenderLineBase, defenderListPrice, defenderQuantity, defenderTier, defenderTotals, isSimpleDiscount, newDefenderConfig, productOfList, quoteTitle, resizeDefender, setSimpleDiscount, simpleDiscount } from '../js/quote-products.js';
import { DEFENDER_PRICES, defender } from './quote-fixtures.mjs';

const near = (a, b, d = 0.005) => assert.ok(Math.abs(a - b) < d, `${a} no es ${b}`);
const cost = (config, months) => defenderTotals(DEFENDER_PRICES.map(([code, name, base]) => ({ code, name, base, quantity: defenderQuantity(config, code) })), months);
assert.equal(productOfList({ product: 'defender' }), 'defender');
assert.equal(productOfList({}), 'ots');

// 52 funcionarios y un local: totales calculados a mano.
const c = resizeDefender(newDefenderConfig(), 'users', 52);
const year = cost(c, 12);
near(year.monthly, 153.6); near(year.net, 1843.2); near(cost(c, 24).net, 3091.2);
assert.deepEqual(year.groups.map((g) => [g.key, Math.round(g.total * 100) / 100]), [['HW', 186], ['TAG', 46.8], ['SETUP', 362.4], ['SW', 1248]]);
// Tramo de software según el total de usuarios.
assert.deepEqual([100, 101, 500, 501].map(defenderTier), ['DEF_SW_001_100', 'DEF_SW_101_500', 'DEF_SW_101_500', 'DEF_SW_501_PLUS']);
// Al cambiar usuarios o locales solo se mueven las cantidades que seguían la sugerencia.
c.qty.DEF_TAG_STD = 10; resizeDefender(c, 'users', 60); resizeDefender(c, 'sites', 2);
assert.equal(c.qty.DEF_TAG_MINI, 180); assert.equal(c.qty.DEF_TAG_STD, 10); assert.equal(c.qty.DEF_HW_TUNNEL, 2);
assert.equal(defenderQuantity(c, 'DEF_SETUP_TAGGED'), 180 + 10 + 60);
c.install = false; assert.equal(defenderQuantity(c, 'DEF_SETUP_TAGGED'), 0); assert.equal(defenderQuantity(c, 'DEF_SETUP_SITE'), 0);
c.deployment = 'onprem'; c.hours = 20; assert.equal(defenderQuantity(c, 'DEF_SETUP_ONPREM'), 20);
// La lista guarda cuotas de 12 meses y la pantalla muestra el valor base.
for (const [code, , base] of DEFENDER_PRICES) near(defenderBasePrice({ code, price: defenderListPrice(code, base) }), base, 1e-6);
for (const billing of ['mensual', 'unico']) for (const months of [12, 24]) {
  const doc = defender({ billing, months });
  for (const x of doc.lines) near(defenderLineBase(x, months), DEFENDER_PRICES.find((p) => p[0] === x.code)[2], 1e-5);
  const back = defenderConfigOf({ items: doc.lines, productConfig: doc.productConfig, notes: '' });
  assert.equal(back.billing, billing); assert.equal(back.users, 52); assert.equal(back.sites, 1);
}
// Descuento simple: se lee y se escribe sin tocar otros descuentos.
const other = { scope: 'line', kind: 'free', code: 'GE_APP' };
const set = setSimpleDiscount([other], 'monthly_total', 12, 20);
assert.equal(simpleDiscount(set, 'monthly_total', 12), 20);
assert.ok(set.includes(other)); assert.equal(set.filter((d) => isSimpleDiscount(d, 'monthly_total', 12)).length, 1);
assert.deepEqual(setSimpleDiscount(set, 'monthly_total', 12, 0), [other]);
console.log('QUOTE PRODUCTS PASS');

// Título de las descargas.
const title = (number, product, company, version = 1) => quoteTitle({ number, product, version, client: { company } });
assert.equal(title('P-202612-0012', 'defender', 'Ilustre Municipalidad de Ciudad Ficticia'), 'P12 Taskflow Defender - Ciudad Ficticia');
assert.equal(title('P-202612-0100', 'ots', 'Climatización Ñandú S.A.', 3), 'P100 Taskflow - Climatización Ñandú S.A. v3');
assert.equal(title('P-202612-0005', 'neoff', 'Uno/Dos: "Tres"'), 'P5 Neoff - Uno Dos Tres');
assert.equal(title('', undefined, ''), 'Cotización Taskflow - Cliente');

// Sin forma de pago: el documento no menciona pagos ni cuotas, y los montos del contrato no cambian.
const { defenderDocModel, defenderGroupTable, quoteDocHtml } = await import('../js/quote-document.js');
for (const billing of ['mensual', 'unico']) {
  const doc = defender({ billing, product: { payment: 'hide' } });
  const m = defenderDocModel(doc);
  const text = [quoteDocHtml(doc), JSON.stringify([m.intro, m.assumptions, m.conditions, m.groups.map((g) => defenderGroupTable(g, m, doc.softwareTiers))])].join(' ').replace(/<[^>]+>/g, ' ');
  assert.ok(!/pago|cuota|mensual|al mes|transferencia/i.test(text), text.match(/.{40}(pago|cuota|mensual|al mes|transferencia).{20}/i)?.[0]);
  assert.ok(text.includes('1.843,20'));
  assert.match(quoteDocHtml(defender({ billing })), /Forma de pago/);
}

// Aviso de precios de lista: va antes de los precios y desaparece si hay un descuento.
const { otsSmall, ots } = await import('./quote-fixtures.mjs');
const NOTICE = 'precios de lista, sin descuentos aplicados';
for (const [doc, first] of [[defender({ product: { listNotice: true } }), 'Hardware en arriendo</h3>'], [{ ...otsSmall, productConfig: { listNotice: true } }, '<table class="d-ots"']]) {
  const html = quoteDocHtml(doc);
  assert.ok(html.includes(NOTICE) && html.indexOf(NOTICE) < html.indexOf(first), first);
  assert.ok(!quoteDocHtml({ ...doc, productConfig: { ...doc.productConfig, listNotice: false } }).includes(NOTICE));
  assert.ok(!quoteDocHtml({ ...doc, totals: { ...doc.totals, monthly: { ...doc.totals.monthly, discount: 1 } } }).includes(NOTICE));
}

// Defender en pesos: los mismos conceptos, sin montos en UF; la UF solo aparece como referencia del cálculo.
for (const billing of ['mensual', 'unico']) {
  const doc = defender({ currency: 'CLP', billing });
  const text = quoteDocHtml(doc).replace(/<[^>]+>/g, ' ');
  assert.ok(text.includes('$73.728.000'), 'neto en pesos'); // 1.843,20 UF × 40.000
  assert.ok(!/UF \d|UF por|Total UF|UF al mes|en UF|undefined|NaN/.test(text), text.match(/.{30}(UF \d|UF por|Total UF|UF al mes|en UF|undefined|NaN).{20}/)?.[0]);
  assert.match(text, /expresados en pesos chilenos\. Se calcularon con la UF del 24 dic 2026 \(\$40\.000,00\)/);
  if (billing === 'mensual') assert.ok(text.includes('$6.144.000'));
}
assert.ok(quoteDocHtml(defender()).includes('expresados en UF'));
