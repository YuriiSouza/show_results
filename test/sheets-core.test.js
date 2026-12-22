// Acesso ao Google Sheets comum ao computador e ao celular (js/sheets-core.js), com um fetch falso (sem rede).
const test = require('node:test');
const assert = require('node:assert');
const SC = require('../js/sheets-core.js');

const ID = 'a'.repeat(30);
const json = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body) });

// fetch falso: responde pela ordem da lista e guarda as chamadas.
function fake(responses) {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: decodeURIComponent(url), init }); const r = responses.shift(); if (r instanceof Error) throw r; return r; };
  const sheets = SC.create({ fetch, getToken: async () => 'tok', email: () => 'quem@exemplo.com', where: 'do computador' });
  return { sheets, calls };
}

test('as guias lidas pela leitura normal existem em BASE_TABS', () => {
  SC.BASE_READ.forEach(([, tab]) => assert.ok(SC.BASE_TABS[tab], tab));
  assert.deepStrictEqual(SC.BASE_READ.map(([k]) => k), ['reports', 'audit', 'parcel', 'mapa', 'erros', 'receb', 'avarias', 'indicadores', 'hse', 'noshow', 'reunioes']);
});

test('spreadsheetId aceita link ou ID e recusa o resto', () => {
  assert.strictEqual(SC.spreadsheetId(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`), ID);
  assert.strictEqual(SC.spreadsheetId(` ${ID} `), ID);
  assert.strictEqual(SC.spreadsheetId('curto'), '');
});

test('planilhas só de leitura: nenhuma gravação chega ao Google', async () => {
  const ro = [...SC.READ_ONLY_SHEETS][0];
  const { sheets, calls } = fake([]);
  await assert.rejects(sheets.baseAppend(ro, 'Reports', [['x']]), /só leitura/);
  await assert.rejects(sheets.centralAppend(ro, 'Usuarios', [['x']]), /só leitura/);
  await assert.rejects(sheets.baseEnsure(ro), /só leitura/);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(SC.READ_ONLY_SHEETS.size, 8);
});

test('baseRead monta as faixas e devolve as linhas por chave', async () => {
  const valueRanges = SC.BASE_READ.map((_, k) => (k === 1 ? { values: [['2026-01-01', 'AM']] } : {}));
  const { sheets, calls } = fake([json(200, { valueRanges })]);
  const out = await sheets.baseRead(ID);
  assert.deepStrictEqual(out.audit, [['2026-01-01', 'AM']]);
  assert.deepStrictEqual(out.reunioes, []);
  assert.match(calls[0].url, /'Reports'!A2:G&ranges='Audit'!A2:U&.*'Reunioes'!A2:G&valueRenderOption=UNFORMATTED_VALUE$/);
  assert.strictEqual(calls[0].init.headers.Authorization, 'Bearer tok');
});

test('baseAppend recusa guia desconhecida e acrescenta no fim', async () => {
  const { sheets, calls } = fake([json(200, {})]);
  await assert.rejects(sheets.baseAppend(ID, 'Inventada', [['x']]), /Guia inválida/);
  assert.strictEqual(await sheets.baseAppend(ID, 'Reports', []), true);
  await sheets.baseAppend(ID, 'Reports', [['a', 'b']]);
  assert.strictEqual(calls.length, 1);
  assert.match(calls[0].url, /'Reports'!A1:append\?valueInputOption=RAW&insertDataOption=INSERT_ROWS$/);
  assert.deepStrictEqual(JSON.parse(calls[0].init.body), { values: [['a', 'b']] });
});

test('ensureTabs cria a guia que falta e corrige cabeçalho desatualizado', async () => {
  const tabs = Object.keys(SC.CENTRAL_TABS);
  const heads = { valueRanges: [{ values: [SC.CENTRAL_TABS.Usuarios] }, { values: [['ID', 'Nome']] }] };
  const { sheets, calls } = fake([
    json(200, { properties: { title: 'Central' }, sheets: [{ properties: { title: 'Usuarios' } }, { properties: { title: 'Hubs' } }] }),
    json(200, {}), json(200, {}),   // cria Arquivos + cabeçalho
    json(200, heads),
    json(200, {}),                  // reescreve o cabeçalho de Hubs
  ]);
  const r = await sheets.centralEnsure(ID);
  assert.deepStrictEqual(r, { title: 'Central', created: ['Arquivos'] });
  assert.ok(tabs.includes('Arquivos'));
  assert.match(calls[4].url, /'Hubs'!A1\?valueInputOption=RAW$/);
  assert.strictEqual(calls.length, 5);
});

test('mensagens de erro do Google em português', async () => {
  let s = fake([json(403, { error: { message: 'The caller does not have permission' } })]).sheets;
  await assert.rejects(s.baseRead(ID), /Sem permissão.*quem@exemplo\.com/);
  s = fake([json(401, {})]).sheets;
  await assert.rejects(s.baseRead(ID), /login do Google expirou/);
  s = fake([json(404, {})]).sheets;
  await assert.rejects(s.baseAppend(ID, 'Reports', [['x']]), /Planilha-base não encontrada/);
  await assert.rejects(fake([]).sheets.baseRead('curto'), /Link da planilha-base inválido/);
});

test('sem conexão: tenta 3 vezes e avisa com o nome do aparelho', { timeout: 20000 }, async () => {
  const err = new Error('fetch failed');
  const { sheets, calls } = fake([err, err, err]);
  await assert.rejects(sheets.baseRead(ID), /Verifique a internet do computador/);
  assert.strictEqual(calls.length, 3);
});
