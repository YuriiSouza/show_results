// Leitura da planilha do hub (js/base.js): a linha mais recente de cada chave vale, JSON em pedaços, linhas quebradas.
const test = require('node:test');
const assert = require('node:assert/strict');

function load() {
  global.window = { APP_CONFIG: { METAS: {} }, hubApi: null };
  global.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  delete require.cache[require.resolve('../js/base.js')];
  require('../js/base.js');
  return global.window.Base;
}

test('splitChunks: pedaços de 45 mil caracteres e erro acima do máximo', () => {
  const { splitChunks, CHUNK } = load()._;
  assert.deepEqual(splitChunks('', 3, 'x'), []);
  assert.deepEqual(splitChunks('abc', 3, 'x'), ['abc']);
  const big = 'a'.repeat(CHUNK * 2 + 1);
  const parts = splitChunks(big, 3, 'x');
  assert.deepEqual(parts.map(p => p.length), [CHUNK, CHUNK, 1]);
  assert.equal(parts.join(''), big);
  assert.throws(() => splitChunks(big, 2, 'grande demais'), /grande demais/);
});

test('applyData: vale a linha mais recente de cada chave (empate: a última lida)', () => {
  const B = load();
  B._.applyData({
    indicadores: [
      ['2026-12-01', 'rec.total', '100', 'ativo', 'ana', '2026-12-01T10:00'],
      ['2026-12-01', 'rec.total', '90', 'ativo', 'bia', '2026-12-01T09:00'],   // mais antiga: ignorada
      ['2026-12-02', 'rec.total', '50', 'ativo', 'ana', '2026-12-02T10:00'],
      ['2026-12-02', 'rec.total', '55', 'excluido', 'bia', '2026-12-02T11:00'], // excluído: some
      ['12/2026', 'rec.total', '1', 'ativo', 'x', 'z'],                         // data inválida
    ],
    noshow: [
      ['2026-12-01', 'AM', 'AT1', 'erro', '', 'ana', '2026-12-01T10:00'],
      ['2026-12-01', 'AM', 'AT1', 'confirmado', 'ok', 'bia', '2026-12-01T10:00'], // empate: a última vale
    ],
  }, 'id');
  assert.equal(B.indicadorGet('2026-12-01', 'rec.total').v, 100);
  assert.equal(B.indicadorGet('2026-12-02', 'rec.total').v, null);
  assert.equal(B.indicadorGet('12/2026', 'rec.total'), null);
  assert.equal(B.noshowGet('2026-12-01', 'AM', 'AT1').status, 'confirmado');
});

test('applyData: JSON em pedaços é juntado; JSON quebrado não apaga o que já valia', () => {
  const B = load();
  const json = JSON.stringify({ versions: [{ from: '', slots: { 'desc.0': 'ANA' } }] });
  const half = Math.floor(json.length / 2);
  const mapa = (at, ...chunks) => ['2026-12-01', 'AM', 'ativo', 'ana', at, 'pc', 1, 1, ...chunks];
  B._.applyData({
    mapa: [mapa('2026-12-01T10:00', json.slice(0, half), json.slice(half)), mapa('2026-12-01T11:00', '{quebrado')],
    parcel: [['2026-12-01', 'ativo', 'ana', '2026-12-01T10:00', 'pc', 1, 1, 0, 0, 0, 1, '[{"s":"ok"}]']],
    receb: [['2026-12-01', 'AM', 'ativo', 'ana', '2026-12-01T10:00', 'pc', '22:00', '1000', '', '', '', '', '']],
    avarias: [['A1', '2026-12-01', 'BR1', 'Hub', 'T', 'S', '', '', '', '', '', '', 'ativo', 'ana', '2026-12-01T10:00', 'pc', 'null']],
    reports: [['2026-12-01', 'F1', 'ana', '2026-12-01T10:00', 'pc', 1, '{"phd":"450"}'], ['2026-12-01', 'F1', 'bia', '2026-12-01T11:00', 'pc', 1, '{quebrado']],
    reunioes: [['R1', 'Semanal', 'ativo', 'ana', '2026-12-01T10:00', '{"a":', '1}']],
  }, 'id');
  assert.deepEqual(B.mapaGet('2026-12-01', 'AM').map.versions[0].slots, { 'desc.0': 'ANA' });
  assert.equal(B.mapaHistory('2026-12-01', 'AM').length, 1);
  assert.deepEqual(B.parcelGet('2026-12-01').items, [{ s: 'ok' }]);
  assert.deepEqual(B.recebGet('2026-12-01', 'AM'), { date: '2026-12-01', turno: 'AM', status: 'ativo', user: 'ana', at: '2026-12-01T10:00', inicio: '22:00', meta: 1000, res: null });
  assert.deepEqual(B.avariaList()[0].detail, {});
  assert.equal(B.reportDay('2026-12-01').vals.F1.phd, '450');
  assert.deepEqual(B.reuniaoList()[0].cfg, { a: 1 });
});
