// Estratificação dos dashboards: filtros, tabela cruzada, ranking, períodos e a conta de pessoas do Mapa de piso.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/estrat.js');
const D = [{ k: 'o', l: 'Origem', get: x => x.o }, { k: 't', l: 'Tipo', get: x => x.t }];
const L = [{ o: 'Hub', t: 'A' }, { o: 'Hub', t: 'B' }, { o: 'Hub', t: 'A' }, { o: 'SOC', t: 'A' }, { o: '', t: 'B' }];

test('estrat: filtros somam dentro do campo e cruzam entre campos; vazio também filtra', () => {
  assert.equal(E.filter(L, D, { o: ['Hub', 'SOC'] }).length, 4);
  assert.equal(E.filter(L, D, { o: ['Hub'], t: ['A'] }).length, 2);
  assert.equal(E.filter(L, D, { o: ['Hub'], t: ['A'] }, 'o').length, 3);   // o ranking da origem ignora o filtro dela
  assert.equal(E.filter(L, D, { o: [E.VAZIO] }).length, 1);
  assert.equal(E.filter(L, D, {}).length, 5);
});
test('estrat: tabela cruzada fecha com o total e agrupa o excedente em Outros', () => {
  const x = E.cross(L, D[0], D[1]);
  assert.deepEqual(x.rows, ['Hub', E.VAZIO, 'SOC'].sort((a, b) => (a === 'Hub' ? -1 : b === 'Hub' ? 1 : a.localeCompare(b, 'pt-BR'))));
  assert.equal(x.at('Hub', 'A'), 2); assert.equal(x.at('SOC', 'B'), 0);
  assert.equal(x.rowTot('Hub'), 3); assert.equal(x.colTot('A'), 3); assert.equal(x.total, 5);
  const many = Array.from({ length: 30 }, (_, i) => ({ o: 'r' + i, t: 'A' })), y = E.cross(many, D[0], D[1]);
  assert.equal(y.rows.at(-1), E.OUTROS);
  assert.equal(y.rows.reduce((a, r) => a + y.rowTot(r), 0), 30);
});
test('estrat: contagem distinta não soma duas vezes a mesma pessoa no turno', () => {
  const recs = [{ p: 'ANA', o: 'Sorting', t: 'AM' }, { p: 'ANA', o: 'Descarga', t: 'AM' }, { p: 'BIA', o: 'Sorting', t: 'AM' }];
  const x = E.cross(recs, D[0], D[1], r => r.p + r.t);
  assert.equal(x.rowTot('Sorting'), 2); assert.equal(x.rowTot('Descarga'), 1); assert.equal(x.total, 2);
});
test('estrat: pareto, divisões do tempo e período anterior', () => {
  assert.equal(E.pareto([['a', 8], ['b', 1], ['c', 1]]).n, 1);
  assert.equal(E.buckets('2026-09-01', '2026-09-30').unit, 'dia');
  const w = E.buckets('2026-09-01', '2026-11-15');
  assert.equal(w.unit, 'semana'); assert.equal(w.keys[0], '2026-08-31'); assert.equal(w.keyOf('2026-09-06'), '2026-08-31');   // domingo fecha a semana
  assert.deepEqual(E.buckets('2026-01-10', '2026-12-31').keys.length, 12);
  assert.deepEqual(E.prevRange({ from: '2026-09-08', to: '2026-09-14' }), { from: '2026-09-01', to: '2026-09-07' });
  const all = [{ date: '2026-09-03' }, { date: '2026-09-09' }];
  assert.equal(E.prevList(all, { from: '2026-09-08', to: '2026-09-14' }), null);   // o histórico começou no meio: não compara
  assert.equal(E.prevList(all, { from: '2026-09-07', to: '2026-09-10' }).length, 1);
});
test('mapa de piso (dashboard): vagas, quadro, diarista, cobertura e rodízio', () => {
  const PD = require('../js/piso-dash.js');
  const FUNCS = { ind: 'Indução', sort: 'Sorting', s2: '2º Sorting', aud: 'Auditoria', int: 'Intervalo' };
  const k = { FUNCS, DEFAULT_LAYOUT: { mesas: [] }, nk: s => String(s).toUpperCase(), isDw: n => /^DIARISTA/i.test(n), funcOf: key => { const p = key.split('.'); return FUNCS[p[0]] ? p[0] : p[1]; },
    sortedVers: m => m.versions, slotsOf: () => [{ key: 'm1.ind.0', func: 'ind' }, { key: 'm1.sort.0', func: 'sort' }, { key: 'm1.sort.1', func: 'sort' }],
    bStateAt: ev => new Map(ev.map(e => [e.n.toUpperCase(), e])) };
  const mapa = (date, slots) => ({ date, turno: 'AM', map: { layout: { mesas: [{ id: 'm1', nome: 'Mesa 1' }] }, versions: [{ from: '', slots }], board: { aud: [{ t: '06:00', n: 'Caio', to: 'C' }, { t: '07:00', n: 'Caio', to: 'D' }] } } });
  const a = mapa('2026-09-01', { 'm1.ind.0': 'Ana', 'm1.sort.0': 'Bia' }), b = mapa('2026-09-02', { 'm1.sort.0': 'Ana', 'm1.sort.1': 'Bia', 'm1.ind.0': 'DIARISTA', 'int.0': 'Ana' });
  const f = PD._.facts(b, k);
  assert.deepEqual(f.recs.map(x => [x.pessoa, x.func, x.local]), [['Ana', 'Sorting', 'Mesa 1'], ['Bia', 'Sorting', 'Mesa 1'], ['Caio', 'Auditoria', 'Letra C'], ['Caio', 'Auditoria', 'Letra D']]);
  assert.equal(f.dw, 1); assert.deepEqual(f.cover, { ind: [1, 1], sort: [2, 2] }); assert.ok(f.intv.has('ANA'));
  assert.deepEqual(PD._.rotation([b], [a, b], k, () => true), { comp: 3, mudou: 1 });   // só a Ana mudou
  const p = PD._.people(f.recs, () => f.intv);
  assert.equal(p.find(x => x.nome === 'Caio').turnos, 1);   // duas letras no mesmo turno = 1 turno
  assert.equal(p.find(x => x.nome === 'Ana').int, 1);
});
