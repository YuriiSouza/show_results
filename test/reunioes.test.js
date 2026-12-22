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
