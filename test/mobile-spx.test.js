// Testes do SPX no celular: as mesmas consultas do computador passando pelo HTTP nativo do Capacitor (CapacitorHttp).
// Rodar com: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const Spx = require('../js/parcel-spx.js');
Spx._setTiming({ retryMs: 0, blockMs: 0, gapMs: 0 });

const fakeHttp = handler => { const calls = []; return { calls, request: async o => { calls.push(o); return handler(o, calls.length); } } };

test('celular: rastreio manda a sessão no cabeçalho, sem seguir redirecionamento, e lê o JSON', async () => {
  const http = fakeHttp(() => ({ status: 200, headers: { 'Content-Type': 'application/json' }, data: { retcode: 0, data: { ok: 1 } } }));
  assert.equal(Spx.setSession(`curl 'https://spx.shopee.com.br/x' -H 'cookie: SPC=1' -H 'x-sap-ri: zz'`).ok, true);
  const r = await Spx.track('br2698263380980', Spx.capacitorFetch(http));
  assert.deepEqual(r, { ok: true, data: { ok: 1 } });
  const c = http.calls[0];
  assert.equal(c.url, 'https://spx.shopee.com.br/api/fleet_order/order/detail/tracking_info?shipment_id=BR2698263380980');
  assert.equal(c.method, 'GET');
  assert.equal(c.headers.cookie, 'SPC=1');
  assert.equal(c.headers['x-sap-ri'], 'zz'); // 1ª tentativa (ímpar) vai com as assinaturas SAP
  assert.equal(c.disableRedirects, true);
});

test('celular: WFM vai como POST com o corpo em JSON e junta as páginas', async () => {
  Spx._setSession({ cookie: 'a=1' });
  const http = fakeHttp(o => {
    const page = o.data.pageno === 1 ? [{ operator: 'A' }, { operator: 'B' }] : [{ operator: 'C' }];
    return { status: 200, headers: {}, data: { retcode: 0, data: { total: 3, efficiency_list: page, time_list: [] } } };
  });
  const r = await Spx.wfm(Spx.capacitorFetch(http));
  assert.deepEqual(r.data.efficiency_list.map(x => x.operator), ['A', 'B', 'C']);
  assert.equal(http.calls[0].method, 'POST');
  assert.equal(http.calls[0].headers['content-type'], 'application/json;charset=UTF-8');
  assert.deepEqual(http.calls.map(c => c.data.pageno), [1, 2]);
});

test('celular: anti-robô (90309999) pausa e tenta de novo; resposta em texto também é lida; 302 pede sessão nova', async () => {
  Spx._setSession({ cookie: 'x' });
  const http = fakeHttp((o, n) => (n === 1 ? { status: 403, headers: {}, data: { error: 90309999, is_login: true } } : { status: 200, headers: {}, data: '{"retcode":0,"data":{"a":2}}' }));
  const r0 = Spx.status().refusals;
  assert.deepEqual(await Spx.atDetail('AT20260929ABC01', Spx.capacitorFetch(http)), { ok: true, data: { a: 2 } });
  assert.equal(Spx.status().refusals - r0, 1);
  const login = fakeHttp(() => ({ status: 302, headers: {}, data: '' }));
  assert.equal((await Spx.atDetail('AT20260929ABC01', Spx.capacitorFetch(login))).noSession, true);
});

test('celular: tempo esgotado no HTTP nativo vira "Tempo esgotado"', async () => {
  Spx._setSession({ cookie: 'x' });
  const f = Spx.capacitorFetch({ request: async () => { throw new Error('Read timed out'); } });
  await assert.rejects(f('https://x'), e => e.name === 'TimeoutError');
});
