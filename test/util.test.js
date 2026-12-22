// Utilitários comuns (js/util.js): datas no fuso do hub, turnos e janelas, preferências, textos e CSV.
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/util.js');

test('datas: dia de hoje no fuso do hub, somar dias, formatos dd/mm', () => {
  // 01:30 UTC do dia 15 ainda é dia 14 em Brasília (UTC−3).
  assert.equal(U.todayIso(new Date('2026-12-15T01:30:00Z')), '2026-12-14');
  assert.equal(U.todayIso(new Date('2026-12-15T03:00:00Z')), '2026-12-15');
  assert.equal(U.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(U.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(U.brDate('2026-12-05'), '05/12/2026');
  assert.equal(U.brShort('2026-12-05'), '05/12');
  assert.equal(U.brDate(''), '');
  // 22:00 da véspera em Brasília = 01:00 UTC do dia.
  assert.equal(U.tsAt('2026-12-15', '22:00', -1), Date.UTC(2026, 11, 15, 1, 0) / 1000);
});

test('turnos: noite a partir das 18:00 e janela que vira a noite', () => {
  assert.ok(U.isNightStart('22:00') && U.isNightStart('18:00'));
  assert.ok(!U.isNightStart('17:59') && !U.isNightStart('') && !U.isNightStart(null));
  assert.ok(U.crossesMidnight({ inicio: '22:00', fim: '05:30' }));
  assert.ok(!U.crossesMidnight({ inicio: '09:00', fim: '11:15' }) && !U.crossesMidnight(null));
  assert.equal(U.janTxt({ inicio: '22:00', fim: '05:30' }), '22:00 da véspera às 05:30');
  assert.equal(U.janTxt({ inicio: '09:00', fim: '11:15' }), '09:00 às 11:15');
  assert.equal(U.janTxt(null), 'sem janela');
  assert.deepEqual(U.TURNOS, ['AM', 'PM1', 'PM2']);
});

test('preferências: JSON com padrão, null gravado volta null, sem armazenamento não quebra', () => {
  const store = {};
  global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const p = U.prefs();
  assert.equal(p.get('x', 7), 7);
  p.set('x', { a: 1 });
  assert.equal(store['hub.x'], '{"a":1}');
  assert.deepEqual(p.get('x', 7), { a: 1 });
  p.set('x', null);
  assert.equal(p.get('x', 7), null);
  store['hub.ruim'] = '{quebrado';
  assert.equal(p.get('ruim', 'padrão'), 'padrão');
  const sp = U.screenPrefs('hub.tela');
  sp.data.view = 'hist'; sp.save();
  assert.deepEqual(U.screenPrefs('hub.tela').data, { view: 'hist' });
  U.removeKey('hub.tela');
  assert.deepEqual(U.screenPrefs('hub.tela').data, {});
  global.localStorage = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('cheio'); } };
  assert.equal(U.readJson('k', 1), 1);
  assert.doesNotThrow(() => U.writeJson('k', 2));
  assert.equal(U.readText('k', 'a'), 'a');
  delete global.localStorage;
});

test('textos e listas: nome curto, contagem, mais recente por chave, <option>, erro limpo', () => {
  assert.equal(U.shortName('Ana Maria da Silva'), 'Ana Silva');
  assert.equal(U.shortName('Bia dos Santos'), 'Bia Santos');
  assert.equal(U.shortName(''), '');
  assert.deepEqual(U.countBy(['b', 'a', 'b', '', '10', '9'], x => x), [['b', 2], ['9', 1], ['10', 1], ['a', 1]]);
  const rows = [['A', '2026-12-01T10'], ['A', '2026-12-01T09'], ['B', '1'], ['', '9'], ['B', '1']];
  assert.deepEqual(U.latestBy(rows, r => r[0], 1), [rows[0], rows[4]]);
  assert.equal(U.options(['x', '<y>'], 'x', 'Todos'), '<option value="">Todos</option><option selected>x</option><option >&lt;y&gt;</option>');
  assert.equal(U.cleanErr(new Error("Error invoking remote method 'base:read': Error: Sem conexão")), 'Sem conexão');
  assert.equal(U.escHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('CSV: BOM, separador ";", aspas e proteção contra fórmula', () => {
  const t = U.csv([['Nome', 'Obs'], ['=SOMA(A1)', 'tem "aspas"; e ponto e vírgula'], [null, -5]]);
  assert.equal(t, '﻿Nome;Obs\r\n\'=SOMA(A1);"tem ""aspas""; e ponto e vírgula"\r\n;\'-5');
});
