import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const source = await readFile(new URL('../js/defender-pricing.js', import.meta.url), 'utf8');
const p = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const near = (a,b,eps=1e-7) => assert.ok(Math.abs(a-b)<eps, `${a} != ${b}`);
const cases = [
  [{profile:'municipal', deployment:'saas', users:52, sites:1, months:12}, [262,43.16,431.2,62.4,1485.16,5155284.916733333,61863419.0008]],
  [{profile:'airport', deployment:'onprem', users:50, sites:1, months:12,onPremHours:16}, [262,34.5,449,60,1465.5,5087041.1575,61044493.89]]
];
for (const [input, expected] of cases) {
  const c=p.calculateDefender(input);
  const results=[c.hardwareReference,c.tagsReference,c.implementationReference,c.software,c.contractNet,c.monthlyNet*41654.38,c.contractNet*41654.38];
  results.forEach((v,i)=>near(v,expected[i]));
  assert.equal(c.tagged,input.profile==='municipal'?312:250);
  const list=p.defenderPriceListItems(input);
  const sum=c.lines.reduce((s,line)=>s+line.quantity*list.find(i=>i.code===line.code).price,0);
  near(sum,c.monthlyNet); near(sum*12,c.contractNet);
  assert.equal(c.lines.filter(l=>l.code.includes('_SW_')).length,1);
  assert.equal(c.lines.some(l=>l.code.endsWith('_SETUP_ONPREM')),input.deployment==='onprem');
  console.log(input.profile, c.monthlyNet, c.contractNet);
}
for(const [n,rate] of [[1,1.2],[100,1.2],[101,1],[500,1],[501,.8]]) near(p.calculateDefender({users:n}).software,n*rate);
for(const months of [12,24,36]){
  const c=p.calculateDefender({months,users:52});
  near(c.contractNet,262+43.16+431.2+62.4*months);
  assert.ok(c.lines.every(l=>l.code.startsWith('DEF26_'+months+'_')));
}
let cfg=p.defenderConfig({users:52,profile:'municipal'});
cfg=p.updateDefenderConfig(cfg,'users',60); assert.equal(cfg.tagMini,180);assert.equal(cfg.tagStandard,120);
cfg=p.updateDefenderConfig(cfg,'tagMini',190);cfg=p.updateDefenderConfig(cfg,'users',70);assert.equal(cfg.tagMini,190);assert.equal(cfg.tagStandard,140);
cfg=p.updateDefenderConfig(cfg,'sites',2);assert.equal(cfg.tunnel,2);assert.equal(cfg.indoor,4);
cfg=p.updateDefenderConfig(cfg,'profile','airport');assert.equal(cfg.tagStandard,70);
cfg=p.updateDefenderConfig(cfg,'profile','custom');cfg=p.updateDefenderConfig(cfg,'users',80);assert.equal(cfg.tagStandard,70);
const d=p.defenderDocumentSummary({lines:[{code:'DEF26_12_HW_TUNNEL',total:12.5}],totals:{monthly:{net:12.5},contract:{net:150}},contractMonths:12});
near(d.groups[0].monthly,12.5);assert.equal(p.defenderDocumentSummary({lines:[{code:'DEF_HW_TUNNEL',total:7.5}]}),null);
assert.equal(p.isDefender2026List('TaskFlow Defender · referencia Las Condes · 12 meses'),false);
console.log('Defender: pruebas de tarifas, tramos, plazo, documentos y perfiles OK.');
