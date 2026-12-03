// Consultas no SPX (rastreio do pedido, detalhe da AT e painel de produtividade WFM), usadas pelo Parcel, Avarias e
// Recebimento por hora. É o mesmo código no computador (electron/parcel.js, no processo principal) e no celular
// (js/mobile-api.js, pelo HTTP nativo do Capacitor): a tela nunca fala com o SPX direto.
// A sessão vem do cURL que o usuário cola no app e fica SÓ na memória: nunca é gravada em disco, nunca aparece em log
// e nunca volta para a tela.
(root => {
  const HOST = 'https://spx.shopee.com.br';
  const PATH = '/api/fleet_order/order/detail/tracking_info';
  const AT_PATH = '/spx_delivery/admin/assignment/assignment_task/detail';
  // Painel de produtividade (WFM): pacotes recebidos por operador e por hora.
  const WFM_PATH = '/api/wfm/admin/dashboard/list';
  // Só estes cabeçalhos do cURL são reaproveitados. Os x-sap-* (assinaturas por requisição geradas
  // pelo site) ficam de fora de propósito: se o SPX exigir, a saída é uma exportação oficial em lote.
  const ALLOWED = ['cookie', 'x-csrftoken', 'device-id', 'app', 'referer', 'user-agent', 'accept', 'accept-language'];
  const CODE_RE = /^[A-Z0-9]{8,40}$/;
  const AT_CODE_RE = /^AT[A-Z0-9]{6,30}$/;
  const TIMEOUT_MS = 15000, RETRIES = 3;

  let session = null;
  // Quem faz as chamadas: o fetch do Node no computador; no celular, setFetch(capacitorFetch(CapacitorHttp)).
  let defaultFetch = (...a) => fetch(...a);
  const timeoutSignal = () => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined);

  // "Copiar como cURL" (bash ou cmd) -> { cabeçalho: valor } só com os cabeçalhos permitidos.
  function parseCurl(text) {
    let s = String(text || '');
    if (/\^"|\^\r?\n/.test(s)) s = s.replace(/\^\r?\n/g, ' ').replace(/\^(.)/g, '$1'); // formato cmd do Windows
    s = s.replace(/\\\r?\n/g, ' ');
    const headers = {};
    const re = /(?:^|\s)(-H|--header|-b|--cookie|-A|--user-agent|-e|--referer)\s+(?:\$'((?:[^'\\]|\\.)*)'|'([^']*)'|"((?:[^"\\]|\\.)*)")/g;
    const unesc = v => v.replace(/\\(.)/g, '$1');
    let m;
    while ((m = re.exec(s))) {
      const value = m[3] != null ? m[3] : unesc(m[2] != null ? m[2] : m[4]);
      let name = { '-b': 'cookie', '--cookie': 'cookie', '-A': 'user-agent', '--user-agent': 'user-agent', '-e': 'referer', '--referer': 'referer' }[m[1]];
      let val = value;
      if (!name) {
        const i = value.indexOf(':');
        if (i < 0) continue;
        name = value.slice(0, i).trim().toLowerCase();
        val = value.slice(i + 1);
      }
      val = val.replace(/[\r\n]+/g, ' ').trim();
      if (ALLOWED.includes(name) && val) headers[name] = val;
    }
    return headers;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const BLOCK_MSG = 'O SPX está limitando as consultas (anti-robô). Consulte este código de novo daqui a pouco.';

  // Ritmo das chamadas ao SPX (todas passam por aqui, mesmo em paralelo): intervalo fixo de 2 s entre uma chamada e a
  // outra (o SPX aceita umas 7 seguidas e depois começa a recusar). Recusa (401/403, redirecionamento, resposta que não é
  // JSON, retcode de login/permissão, 429) é sempre o anti-robô — a sessão continua valendo: TODAS as consultas pausam 5 s
  // e a mesma chamada é tentada de novo.
  const timing = { gapMs: 2000, coolMs: 5000, refusedTries: 6 };
  const gate = { until: 0, refusals: 0 };
  let gapChain = Promise.resolve(), lastAt = 0;
  function pace() {
    const p = gapChain.then(async () => {
      for (;;) { const w = Math.max(lastAt + timing.gapMs, gate.until) - Date.now(); if (w <= 0) break; await sleep(w); }
      lastAt = Date.now();
    });
    gapChain = p.catch(() => {});
    return p;
  }
  function refusedNow() { gate.refusals++; gate.until = Math.max(gate.until, Date.now() + timing.coolMs); }
  // Situação do ritmo, para a tela mostrar quando o SPX está segurando.
  const status = () => ({ pausedMs: Math.max(0, gate.until - Date.now()), pauseMs: timing.coolMs, gapMs: timing.gapMs, refusals: gate.refusals });

  // Uma chamada ao SPX (GET, ou POST com JSON quando há body). Tenta de novo (com espera crescente) em 5xx, tempo
  // esgotado e falha de rede; recusa do anti-robô pausa o ritmo e tenta de novo (até refusedTries vezes).
  async function request(url, fetchImpl, payload) {
    if (!session) return { ok: false, noSession: true, error: 'Informe a sessão do SPX.' };
    let last = 'Falha na consulta', wait = 0, tries = 0, refused = 0;
    const init = payload == null ? { headers: session } : { method: 'POST', headers: { ...session, 'content-type': 'application/json;charset=UTF-8', origin: HOST }, body: JSON.stringify(payload) };
    for (;;) {
      if (wait) await sleep(wait);
      wait = 0;
      await pace();
      let res;
      try { res = await fetchImpl(url, { ...init, redirect: 'manual', signal: timeoutSignal() }); }
      catch (e) {
        last = e && e.name === 'TimeoutError' ? 'Tempo esgotado (15 s)' : 'Sem conexão com o SPX';
        if (++tries > RETRIES) break;
        wait = 1000 * 2 ** tries + Math.random() * 300; continue;
      }
      const block = () => { refusedNow(); return ++refused > timing.refusedTries ? { ok: false, blocked: true, error: BLOCK_MSG } : null; };
      if (res.status === 401 || res.status === 403 || res.status === 429 || (res.status >= 300 && res.status < 400)) { const r = block(); if (r) return r; continue; }
      if (res.status >= 500) {
        last = `SPX respondeu HTTP ${res.status}`;
        if (++tries > RETRIES) break;
        wait = 2000 * 2 ** tries + Math.random() * 500;
        continue;
      }
      if (!res.ok) return { ok: false, status: res.status, error: `SPX respondeu HTTP ${res.status}` };
      const body = await res.json().catch(() => null);
      if (!body || typeof body !== 'object') { const r = block(); if (r) return r; continue; }
      if (body.retcode != null && body.retcode !== 0) {
        const msg = String(body.message || body.msg || '').slice(0, 120);
        if (!/login|auth|token|session|permission/i.test(msg)) { return { ok: false, error: `SPX: ${msg || 'erro'} (retcode ${body.retcode})` }; }
        const r = block(); if (r) return r; continue;
      }
      return { ok: true, data: body.data || body };
    }
    return { ok: false, error: `${last} — ${tries} tentativas` };
  }

  // Rastreio de um pedido.
  function track(code, fetchImpl = defaultFetch) {
    code = String(code || '').trim().toUpperCase();
    if (session && !CODE_RE.test(code)) return Promise.resolve({ ok: false, error: 'Código inválido' });
    return request(`${HOST}${PATH}?shipment_id=${encodeURIComponent(code)}`, fetchImpl);
  }

  // Detalhe de uma AT (a mesma chamada da tela "Assignment Task"): traz a gaiola e o motorista.
  function atDetail(at, fetchImpl = defaultFetch) {
    at = String(at || '').trim().toUpperCase();
    if (session && !AT_CODE_RE.test(at)) return Promise.resolve({ ok: false, error: 'AT inválida' });
    return request(`${HOST}${AT_PATH}?assignment_task_id=${encodeURIComponent(at)}`, fetchImpl);
  }

  // Recebimento por operador e por hora (a mesma chamada do painel de produtividade do SPX). Busca todas as páginas.
  async function wfm(fetchImpl = defaultFetch) {
    const list = [];
    let times = null;
    for (let page = 1; page <= 10; page++) {
      const r = await request(`${HOST}${WFM_PATH}`, fetchImpl, { unit_type: 1, process_type: 1, period_type: 1, operator_email: '',
        pageno: page, count: 24, productivity: 1, order_by_total: 100, event_id_list: [] });
      if (!r.ok) return r;
      const d = r.data || {};
      list.push(...(d.efficiency_list || []));
      if (!times) times = d.time_list || [];
      if (!(d.efficiency_list || []).length || list.length >= (Number(d.total) || 0)) break;
    }
    return { ok: true, data: { efficiency_list: list, time_list: times || [] } };
  }

  // No celular: fetch sobre o HTTP nativo do Capacitor (sem CORS e com o cookie da sessão no cabeçalho).
  function capacitorFetch(CapacitorHttp) {
    return async (url, opts = {}) => {
      const headers = opts.headers || {};
      let data;
      if (opts.body != null) { try { data = JSON.parse(opts.body); } catch (e) { data = opts.body; } }
      let r;
      try {
        r = await CapacitorHttp.request({ url, method: opts.method || 'GET', headers, data, connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS,
          disableRedirects: opts.redirect === 'manual', responseType: 'json' });
      } catch (e) {
        const err = new Error(String((e && e.message) || e));
        if (/timeout|timed out/i.test(err.message)) err.name = 'TimeoutError';
        throw err;
      }
      const h = {};
      Object.entries(r.headers || {}).forEach(([k, v]) => { h[k.toLowerCase()] = v; });
      return {
        status: r.status,
        ok: r.status >= 200 && r.status < 300,
        headers: { get: n => (h[String(n).toLowerCase()] == null ? null : String(h[String(n).toLowerCase()])) },
        json: async () => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data),
      };
    };
  }

  const setSession = curl => {
    const h = parseCurl(curl);
    if (!h.cookie) return { ok: false, error: 'Não encontrei o cookie da sessão. Use "Copiar como cURL" na requisição tracking_info, com o SPX logado.' };
    session = h;
    return { ok: true, headers: Object.keys(h) };
  };
  const api = { parseCurl, track, atDetail, wfm, status, setSession, clearSession: () => { session = null; return true; }, hasSession: () => !!session,
    capacitorFetch, setFetch: f => { defaultFetch = f; }, ALLOWED, _setTiming: t => { Object.assign(timing, t); gate.until = 0; }, _setSession: h => { session = h; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ParcelSpx = api;
})(typeof window !== 'undefined' ? window : globalThis);
