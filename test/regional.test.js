// Testes dos painéis regionais colados (js/regional-core.js). Rodar com: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../js/regional-core.js');

const fx = name => fs.readFileSync(path.join(__dirname, 'fixtures', 'regional', name), 'utf8');
const hubs = ['LGO03', 'LMT01', 'LMT02', 'LMS02', 'LMS03', 'LMS04', 'LGO04', 'LRO01', 'LDF01', 'LDF04', 'LDF05'].map(id => ({ id, names: [] }));
const val = (res, hubId, p, iso) => { const r = res.rows.find(x => x.hubId === hubId); const v = r && r.values.find(x => x.path === p && (!iso || x.iso === iso)); return v ? v.v : undefined; };

test('números, durações e datas da planilha', () => {
  assert.equal(R.num('67.08%'), 0.6708);
  assert.equal(R.num('0,80%'), 0.008);
  assert.equal(R.num('2.5'), 2.5);
  assert.equal(R.num('1.234,5'), 1234.5);
  assert.equal(R.num('-'), null);
  assert.equal(R.num('🔴'), null);
  assert.equal(R.dur('0:21:14'), 1274);
  assert.equal(R.clock('5:49'), 349);
  assert.equal(R.clock('0:00'), null);
  assert.deepEqual(R.fieldDates('12/8/2026'), ['2026-12-08', '2026-08-12']);   // a planilha mostra mês/dia
  assert.deepEqual(R.fieldDates('2026-12-08'), ['2026-12-08']);
  assert.equal(R.codeId('HUB-LGO-03'), 'LGO03');
});

test('Parcel Sweeper: um valor por dia (todas as colunas de data)', () => {
  const r = R.parse(fx('sweeper.tsv'), { hubs });
  assert.equal(r.panel, 'sweeper');
  assert.equal(val(r, 'LGO03', 'reg.sweeper', '2026-12-08'), 0.9519);
  assert.equal(val(r, 'LGO03', 'reg.sweeper', '2026-12-02'), 0.9874);
  assert.equal(val(r, 'LRO01', 'reg.sweeper', '2026-12-07'), 0);
  assert.equal(r.rows.find(x => x.hubId === 'LGO03').values.length, 7);
  assert.equal(r.learned[R.nameKey('LM Hub_GO_Anápolis')], 'LGO03');            // aprende o nome para os painéis sem código
});

test('Outra Rota: datas da tabela, meta e "-" ignorado; linha regional fora', () => {
  const r = R.parse(fx('outra-rota.tsv'), { hubs });
  assert.equal(val(r, 'LGO03', 'reg.outraRota', '2026-12-08'), 0.0041);
  assert.equal(val(r, 'LGO03', 'reg.outraRota.meta', '2026-12-08'), 0.008);
  assert.equal(val(r, 'LMT01', 'reg.outraRota', '2026-12-06'), undefined);
  assert.equal(r.rows.length, 3);
});

test('Leftover: pelo nome do hub, dia do campo Data e pares "a / b"', () => {
  const names = { [R.nameKey('LM Hub_GO_Anápolis')]: 'LGO03', [R.nameKey('LM Hub_MT_Cuiabá_02')]: 'LMT02' };
  const r = R.parse(fx('leftover.tsv'), { hubs, names });
  assert.equal(r.date, '2026-12-08');
  assert.equal(val(r, 'LGO03', 'reg.leftover.pct'), 0.05);
  assert.equal(val(r, 'LGO03', 'reg.leftover.qtd'), 774);
  assert.equal(val(r, 'LGO03', 'reg.leftover.meta'), 0.06);
  assert.equal(val(r, 'LMT02', 'reg.leftover.assigning'), 610);
  assert.equal(val(r, 'LMT02', 'reg.leftover.assigned'), 16);
  assert.equal(val(r, 'LMT02', 'reg.leftover.nonRouted'), 0.0584);
  assert.deepEqual(r.unmatched, ['LM Hub_MT_Cuiabá_01']);                       // nome que o app ainda não conhece
});

test('Tempo de conferência, Produtividade, Auto Add, Expedição e Aging', () => {
  const names = { [R.nameKey('LM Hub_GO_Anápolis')]: 'LGO03', [R.nameKey('LM Hub_RO_Porto Velho')]: 'LRO01' };
  const c = R.parse(fx('conferencia.tsv'), { hubs, names });
  assert.equal(c.date, '2026-12-08');
  assert.equal(val(c, 'LGO03', 'reg.conf.tempo'), 11 * 60 + 26);
  assert.equal(val(c, 'LGO03', 'reg.conf.pacMin'), 16.5);

  const p = R.parse(fx('produtividade.tsv'), { hubs });
  assert.equal(p.date, '2026-12-08');
  assert.equal(val(p, 'LGO03', 'reg.prod.phd'), 341);
  assert.equal(val(p, 'LGO03', 'reg.prod.meta'), 444);
  assert.equal(val(p, 'LMT01', 'reg.prod.dw'), 0.8);
  assert.equal(val(p, 'LMT01', 'reg.prod.meta'), undefined);

  const a = R.parse(fx('auto-add.tsv'), { hubs, names });
  assert.equal(a.date, '2026-12-08');
  assert.equal(val(a, 'LGO03', 'reg.autoAdd.pct'), 0.9839);
  assert.equal(val(a, 'LGO03', 'reg.autoAdd.pacotes'), 183);
  assert.equal(val(a, 'LRO01', 'reg.autoAdd.pct'), undefined);

  const e = R.parse(fx('expedicao.tsv'), { hubs });
  assert.equal(val(e, 'LGO03', 'reg.exp.pct'), 1);
  assert.equal(val(e, 'LGO03', 'reg.exp.amIni'), 5 * 60 + 40);
  assert.equal(val(e, 'LGO03', 'reg.exp.pmFim'), 11 * 60 + 18);                 // 2º "Final" = onda PM
  assert.equal(val(e, 'LMT01', 'reg.exp.amIni'), undefined);                     // 0:00 = sem dado

  const g = R.parse(fx('aging.tsv'), { hubs });
  assert.equal(val(g, 'LGO03', 'reg.aging24', '2026-12-07'), 0.0126);
  assert.equal(val(g, 'LGO03', 'reg.aging24.vol', '2026-12-07'), 227);
  assert.equal(val(g, 'LGO03', 'reg.aging24.meta', '2026-12-08'), 0.01);
});

test('Painel HSE: semana da tabela (não a do seletor) e indicadores na 2ª linha do cabeçalho', () => {
  const r = R.parse(fx('hse.tsv'), { hubs });
  assert.equal(r.panel, 'hse');
  assert.equal(r.week.n, 49);
  assert.equal(r.date, '2026-12-06');                                            // último dia da semana 49
  assert.equal(val(r, 'LGO03', 'hse.spi'), 0.5039);
  assert.equal(val(r, 'LGO03', 'hse.ca'), 0.8);
  assert.equal(val(r, 'LMS04', 'hse.opa'), 30);
  assert.equal(val(r, 'LDF01', 'hse.opaRes'), 0.4464);
  assert.equal(r.rows.length, 3);                                                // regional e sub-regionais ficam de fora
});

test('colagem que não é painel, hub fora do cadastro e troca de data', () => {
  assert.throws(() => R.parse('qualquer coisa\tsem painel'), /Não reconheci o painel/);
  const r = R.parse(fx('produtividade.tsv'), { hubs: [{ id: 'LGO03', names: [] }] });
  assert.deepEqual(r.rows.map(x => x.hubId), ['LGO03']);
  assert.deepEqual(r.notRegistered, ['LMT01', 'LRO01']);                         // têm código, mas não estão no app
  assert.deepEqual(r.unmatched, []);
  const d = R.withDate(r, '2026-12-07');
  assert.ok(d.rows[0].values.every(v => v.iso === '2026-12-07'));
});
