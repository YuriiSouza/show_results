// Reuniões: período padrão (ontem, semana passada…) e o resumo de cada indicador no período.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = { window: {}, console, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} } };
ctx.window.window = ctx.window; ctx.window.document = ctx.document; ctx.window.addEventListener = () => {}; vm.createContext(ctx);
ctx.window.Charts = { fmt: { int: v => String(v), dec: v => String(v), pct: v => String(v) } };
for (const f of ['js/config.js', 'js/util.js', 'js/reunioes.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
const R = ctx.window.Reunioes;
const plain = o => JSON.parse(JSON.stringify(o));

test('reuniões: períodos padrão a partir de hoje', () => {
  const hoje = '2026-12-09'; // quarta-feira
  assert.deepEqual(plain(R.periodRange('ontem', hoje)), { from: '2026-12-08', to: '2026-12-08' });
  assert.deepEqual(plain(R.periodRange('ult7', hoje)), { from: '2026-12-02', to: '2026-12-08' });
  assert.deepEqual(plain(R.periodRange('semana', hoje)), { from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(plain(R.periodRange('semanaAtual', hoje)), { from: '2026-12-07', to: '2026-12-08' });
  assert.deepEqual(plain(R.periodRange('mes', hoje)), { from: '2026-12-01', to: '2026-12-08' });
  assert.deepEqual(plain(R.periodRange('mesAnt', hoje)), { from: '2026-11-01', to: '2026-11-30' });
  // Segunda-feira: "esta semana" ainda não tem dia fechado, então mostra a semana anterior.
  assert.deepEqual(plain(R.periodRange('semanaAtual', '2026-12-07')), { from: '2026-11-30', to: '2026-12-06' });
  // Dia 1º: "mês atual" vira o mês que acabou de fechar.
  assert.deepEqual(plain(R.periodRange('mes', '2026-12-01')), { from: '2026-11-01', to: '2026-11-30' });
});

test('reuniões: resumo do período por tipo de indicador', () => {
  const m = { rec: { total: [1000, null, 3000], projetado: [1000, 2000, 2000] }, inv: { total: [50, 40, null] }, tr: { ds: [0.98, 0.96, null] },
    phd: { people: [2, 0, 4], dw: [0, 0, 2] } };
  const C = Object.fromEntries(R.CATALOG.map(c => [c.key, c]));
  const idx = [0, 1, 2];
  assert.equal(R.aggregate(C['rec.total'], m, idx), 4000);                 // soma
  assert.equal(R.aggregate(C['inv.total'], m, idx), 40);                   // último dia com valor
  assert.ok(Math.abs(R.aggregate(C['tr.ds'], m, idx) - 0.97) < 1e-9);      // média dos dias com valor
  assert.equal(R.aggregate(C['rec.aderencia'], m, idx), 4000 / 5000);      // ponderado: soma ÷ soma
  assert.equal(R.aggregate(C['phd.phd'], m, idx), Math.round(4000 / 8));   // volume ÷ (pessoas + diaristas)
  assert.equal(R.aggregate(C['rec.total'], m, [1]), null);                 // dia sem valor
});

// ---------- Indicadores dos painéis regionais (reg.* e hse.*, guia Indicadores do hub) ----------
function comPaineis(valores, from, to) {
  const c = { window: {}, console, document: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} } };
  c.window.window = c.window; c.window.document = c.document; c.window.addEventListener = () => {}; vm.createContext(c);
  c.window.Charts = { fmt: { int: v => String(Math.round(v)), dec: (v, d = 1) => v.toFixed(d), pct: (v, d = 1) => `${(v * 100).toFixed(d)}%` } };
  c.window.Base = { enabled: () => false, indicadorGet: (iso, p) => (valores[p] && valores[p][iso] != null ? { v: valores[p][iso] } : null) };
  for (const f of ['js/config.js', 'js/util.js', 'js/regional-core.js', 'js/regional-views.js', 'js/reunioes.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), c);
  const { addDays } = c.window.Util, U = c.window.Reunioes;
  const dias = (a, b) => { const o = []; for (let d = a; d <= b; d = addDays(d, 1)) o.push(d); return o; };
  const isos = dias('2026-11-01', '2026-12-31'), pos = new Map(isos.map((d, i) => [d, i])), n = dias(from, to).length;
  Object.assign(U._.st, { from, to });
  const sel = { m: { dates: isos.map(d => d.split('-').reverse().join('/')) }, on: dias(from, to), pos };
  sel.idx = sel.on.map(d => pos.get(d)); sel.prevIdx = dias(addDays(from, -n), addDays(from, -1)).map(d => pos.get(d)).filter(i => i != null);
  return key => U._.stats(U.CATALOG.find(x => x.key === key), sel);
}

test('reuniões: painel regional usa a meta colada do hub e a direção do indicador', () => {
  const s = comPaineis({ 'reg.leftover.pct': { '2026-12-07': 0.05, '2026-12-08': 0.09 }, 'reg.leftover.meta': { '2026-12-01': 0.08, '2026-12-08': 0.06 },
    'reg.leftover.qtd': { '2026-12-07': 700, '2026-12-08': 900 }, 'reg.autoAdd.pacotes': { '2026-12-07': 100, '2026-12-08': 50 }, 'reg.sweeper': { '2026-12-08': 0.5 } }, '2026-12-07', '2026-12-08');
  const l = s('reg.leftover.pct');
  assert.ok(Math.abs(l.tot - 0.07) < 1e-9);
  assert.deepEqual(plain(l.mt), { v: 0.06, dir: 'max' });      // a meta mais recente até o fim do período
  assert.equal(l.ok, false);
  assert.equal(l.off.length, 1);
  assert.equal(s('reg.leftover.qtd').tot, 900);                // estoque: último dia, não soma
  assert.equal(s('reg.autoAdd.pacotes').tot, 150);             // pacotes do dia: soma
  assert.equal(s('reg.sweeper').ok, null);                     // painel sem meta: não diz "fora da meta"
});

test('reuniões: HSE é por semana; "Ontem" no meio da semana usa a mais recente', () => {
  const v = { 'hse.spi': { '2026-11-22': 0.4, '2026-11-29': 0.45, '2026-12-06': 0.5 }, 'hse.opa': { '2026-11-22': 3, '2026-11-29': 4, '2026-12-06': 5 } };
  const ontem = comPaineis(v, '2026-12-08', '2026-12-08')('hse.spi');
  assert.equal(ontem.tot, 0.5);
  assert.equal(ontem.prev, 0.45);
  assert.match(ontem.perTxt, /^Semana de 30 nov a 6 dez/);
  assert.deepEqual(plain(ontem.pts.map(p => [p.d, !!p.ctx])), [['2026-11-22', true], ['2026-11-29', true], ['2026-12-06', false]]);
  const duas = comPaineis(v, '2026-11-23', '2026-12-06');
  assert.equal(duas('hse.spi').tot, 0.5);                      // taxa: a última semana do período
  assert.equal(duas('hse.opa').tot, 9);                        // quantidade: soma das semanas
  assert.equal(comPaineis({}, '2026-12-08', '2026-12-08')('hse.spi').tot, null);
});

test('reuniões: tempo e horário têm formato e variação próprios', () => {
  const s = comPaineis({ 'reg.conf.tempo': { '2026-12-07': 600, '2026-12-08': 660 }, 'reg.exp.amFim': { '2026-12-07': 450, '2026-12-08': 480 } }, '2026-12-08', '2026-12-08');
  const t = s('reg.conf.tempo'), h = s('reg.exp.amFim');
  assert.equal(t.F(t.tot), '0:11:00');
  assert.equal(t.delta.tone, 'bad');                           // mais demorado = pior
  assert.equal(h.F(h.tot), '08:00');
  assert.equal(h.delta.abs, '30 min');
});

test('reuniões: um dia só com histórico falho busca os últimos dias com lançamento', () => {
  const v = { '2026-11-03': 0.1, '2026-11-05': 0.2, '2026-11-10': 0.3, '2026-11-12': 0.4, '2026-12-08': 0.5 };
  const s = comPaineis({ 'reg.sweeper': v, 'reg.exp.pct': { '2026-12-08': 0.9 } }, '2026-12-08', '2026-12-08');
  const pts = plain(s('reg.sweeper').pts);
  assert.deepEqual(pts.map(p => p.d), Object.keys(v));
  assert.deepEqual(pts.map(p => p.ctx), [true, true, true, true, false]);
  assert.equal(s('reg.exp.pct').pts.length, 1);                // sem histórico nenhum: a tela mostra barras, não um ponto
});
