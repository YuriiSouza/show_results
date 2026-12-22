// Parte de baixo da Visão geral: contas do resumo, período anterior e semáforo das metas (dados fictícios).
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/visao-dash.js');
const META = { aderenciaMin: 0.9, absMax: 0.05, dsMin: 0.98, dsD0Min: 0.95, phd: 457 };
const N = null;
// 8 dias; os dois últimos ainda não lançados (as fórmulas deixam 0).
const model = () => ({
  dates: ['01', '02', '03', '04', '05', '06', '07', '08'].map(d => d + '/09/2026'),
  rec: { total: [1000, 1000, 1000, 1000, 2000, 2000, 0, 0], projetado: [1000, N, 1000, 1000, 2500, 2000, N, N], packedXpt: [1, 1, 1, 1, 1, 1, 0, 0] },
  hc: { presente: [10, 10, 10, 10, 20, 20, 0, 0], total: { presente: [10, 10, 10, 10, 20, 20, 0, 0], abs: [0, 0, 0, 0, 2, 0, 0, 0], diaristas: [0, 0, 0, 0, 0, 0, 0, 0] } },
  phd: { people: [2, 2, 2, 2, 4, 5, 0, 0], dw: [0, 0, 0, 0, 1, 0, 0, 0] },
  tr: { rotas: [5, 5, 5, 5, 5, 5, 0, 0], ats: [0, 0, 0, 0, 0, 0, 0, 0], spr: [90, 90, 90, 90, 100, 110, 0, 0], ds: [0.99, 0.99, 0.99, 0.99, 0.9796, 0.99, N, N], dsD0: [N, N, N, N, 0.96, 0.9, N, N] },
  rev: { onHold: [1, 1, 1, 1, 3, 1, 0, 0], retornoSoc: [], avariaHub: [], avariaSoc: [], avariaXpt: [] },
});
const find = (m, l) => V.metrics(m).flatMap(g => g.rows).find(x => x.l === l);

test('visão geral: soma, média e proporção usam só os dias com valor', () => {
  const m = model(), d = [4, 5, 6, 7];
  assert.equal(V.value(find(m, 'Volume'), d), 4000);
  assert.equal(V.value(find(m, 'SPR (média)'), d), 105);
  assert.equal(V.value(find(m, '% do projetado'), [0, 1, 2]), 1);   // dia 2 sem projetado fica fora dos dois lados
  assert.equal(V.value(find(m, 'PHD'), d), 400);                    // 4000 ÷ (4 + 1 + 5)
  assert.equal(V.value(find(m, 'Avaria HUB'), d), null);
});
test('visão geral: compara pela média por dia lançado e exige histórico', () => {
  const m = model(), d = [4, 5, 6, 7], p = V.previous(m, d);
  assert.deepEqual(p, [0, 1, 2, 3]);
  assert.equal(V.rate(m, find(m, 'Volume'), d), 2000);   // 2 dias lançados de 4
  assert.equal(V.rate(m, find(m, 'Volume'), p), 1000);
  assert.equal(V.previous(m, [2, 3, 4, 5]), null);        // não há 4 dias antes
  assert.equal(V.previous({ ...m, rec: { ...m.rec, total: [0, 0, 0, 5, 5, 5, 5, 5] }, hc: { ...m.hc, total: { presente: [] } } }, d), null);
});
test('visão geral: período longo agrupa as metas por semana', () => {
  const dates = Array.from({ length: 35 }, (_, i) => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10).split('-').reverse().join('/'));
  const all = v => dates.map(() => v), m = { dates, rec: { total: all(900), projetado: all(1000), packedXpt: all(0) }, hc: { presente: all(10), total: { presente: all(10), abs: all(0), diaristas: all(0) } },
    phd: { people: all(2), dw: all(0) }, tr: { rotas: all(1), ats: all(0), spr: all(1), ds: all(0.98), dsD0: all(0.9) }, rev: { onHold: all(0), retornoSoc: all(0), avariaHub: all(0), avariaSoc: all(0), avariaXpt: all(0) } };
  const L = V.lights(m, dates.map((_, i) => i), META, () => 'warn');
  assert.equal(L.unit, 'semana'); assert.equal(L.keys.length, 6);
  assert.equal(L.rows[0].ok, 6); assert.equal(L.rows[4].bad, 6);   // exatamente 90% conta como na meta
});
test('visão geral: semáforo marca fora da meta sem arredondar a favor', () => {
  const L = V.lights(model(), [4, 5, 6], META, (v, dw) => (v >= 457 ? 'good' : dw ? 'bad' : 'warn'));
  const r = l => L.rows.find(x => x.l === l);
  assert.equal(L.unit, 'dia');
  assert.deepEqual(r('% do projetado').cells.map(c => c.tone), ['bad', 'good', null]);
  assert.deepEqual(r('% ABS').cells.map(c => [c.tone, c.show]), [['bad', '10'], ['good', '0'], [null, '']]);
  assert.deepEqual(r('PHD').cells.map(c => c.tone), ['bad', 'warn', null]);
  assert.equal(r('DS').cells[0].show, '97,9');           // 97,96% não vira "98" em vermelho
  assert.equal(r('DS').on, 2); assert.equal(r('DS').ok, 1); assert.equal(r('DS').bad, 1);
});
