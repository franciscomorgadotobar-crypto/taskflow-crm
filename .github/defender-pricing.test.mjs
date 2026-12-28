// CI uses the versioned Defender calculation fixtures; legacy proposals are
// protected by tests/defender-dec2026.sql (legacy 2-decimal computation).
import '../tests/defender-dec2026.test.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../js/defender-pricing.js', import.meta.url), 'utf8');
const { defenderConfig, defenderPriceListItems, defenderPriceListName, defenderQuoteLines, calculateDefender } =
  await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

assert.equal(defenderConfig({ users: -50, sites: -2 }).users, 1);
assert.equal(defenderConfig({ users: -50, sites: -2 }).sites, 1);
for (const months of [12, 24, 36]) {
  for (const deployment of ['saas', 'onprem']) {
    const config = {profile:'municipal', users:52, sites:2, months, deployment, onPremHours:16};
    const items = defenderPriceListItems(config);
    const lines = defenderQuoteLines(config);
    const calc = calculateDefender(config);
    assert.equal(items.length, 19);
    assert.equal(new Set(items.map(x => x.code)).size, items.length);
    assert.ok(items.every(x => x.price > 0 && x.periodicity === 'mensual'));
    assert.ok(items.every(x => x.code.startsWith('DEF26_' + months + '_')));
    assert.ok(defenderPriceListName(config).includes(String(months)));
    assert.ok(lines.every(x => items.some(item => item.code === x.code)));
    assert.equal(lines.find(x => x.code.endsWith('_SETUP_TAGGED')).quantity, 312);
    assert.equal(calc.hardwareReference, 524);
    assert.equal(calc.implementationReference, deployment === 'saas' ? 831.2 : 855.2);
    assert.ok(Math.abs(lines.reduce((sum, x) => sum + x.quantity * items.find(y => y.code === x.code).price, 0) - calc.monthlyNet) < 1e-7);
  }
}
console.log('defender-pricing: PASS');
