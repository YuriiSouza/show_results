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
  // Cabeçalhos do cURL reaproveitados. Os x-sap-ri/x-sap-sec são as assinaturas anti-robô do site
  // (geradas por requisição): são usadas nas tentativas ímpares e, se o SPX recusar, a próxima tentativa
  // repete sem elas (mesma estratégia do wpp_bots).
  const ALLOWED = ['cookie', 'x-csrftoken', 'device-id', 'app', 'referer', 'user-agent', 'accept', 'accept-language', 'x-sap-ri', 'x-sap-sec'];
  const CODE_RE = /^[A-Z0-9]{8,40}$/;
  const AT_CODE_RE = /^AT[A-Z0-9]{6,30}$/;
  const TIMEOUT_MS = 15000;    // limite de cada chamada
  const ATTEMPTS = 4;          // tentativas por consulta, contando a primeira
  const CONCURRENCY = 2;       // chamadas ao mesmo tempo no app inteiro: rajadas disparam o anti-robô do SPX
  // Cabeçalhos fixos da API do SPX, para quando o cURL colado não os traz (o que vier no cURL vale mais).
  const HEADER_DEFAULTS = { accept: 'application/json, text/plain, */*', 'accept-language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7', app: 'FMS Portal', referer: `${HOST}/` };

  let session = null;
  // A assinatura x-sap-* é de uso único: depois que ela leva o 1º bloqueio, paramos de reusá-la nesta sessão.
  let sapBurned = false;
  // Quem faz as chamadas: o fetch do Node no computador; no celular, setFetch(capacitorFetch(CapacitorHttp)).
  let defaultFetch = (...a) => fetch(...a);
  const timeoutSignal = () => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined);

  // "Copiar como cURL" (bash ou cmd) -> { cabeçalho: valor } só com os cabeçalhos permitidos.
  function parseCurl(text) {
    let s = String(text || '');
    if (/\^"|\^\r?\n/.test(s)) s = s.replace(/\^\r?\n/g, ' ').replace(/\^(.)/g, '$1'); // formato cmd do Windows
    s = s.replace(/\\\r?\n/g, ' ');
    const headers = {};
    const re = /(?:^|\s)(-H|--header|-b|--cookie|-A|--user-agent|-e|--referer)\s+(?:\$'((?:[^'\\]|\\.)*)'|'([^']*)'|"((?:[^"\\]|\\.)*)"|([^\s'"$-]\S*))/g; // o último caso é valor sem aspas
    const unesc = v => v.replace(/\\(.)/g, '$1');
    let m;
    while ((m = re.exec(s))) {
      const value = m[3] != null ? m[3] : unesc([m[2], m[4], m[5]].find(v => v != null));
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
    // Sem o cabeçalho x-csrftoken, o mesmo valor costuma estar no cookie csrftoken.
    const csrf = !headers['x-csrftoken'] && /(?:^|;\s*)csrftoken=([^;]+)/.exec(headers.cookie || '');
    if (csrf) headers['x-csrftoken'] = csrf[1];
    return headers;
  }

  // Explica por que o texto colado não serve (null = parece um cURL do SPX).
  function curlProblem(text) {
    const t = String(text || '').trim();
    if (/Invoke-WebRequest|Invoke-RestMethod|New-Object Microsoft\.PowerShell/i.test(t)) return 'Isso é "Copiar como PowerShell". Use "Copiar como cURL (bash)" ou "Copiar como cURL (cmd)".';
    if (/^fetch\(/i.test(t)) return 'Isso é "Copiar como fetch". Use "Copiar como cURL".';
    if (!/curl/i.test(t)) return 'Não parece um cURL. No F12 → Rede, clique com o botão direito na requisição → Copiar → Copiar como cURL.';
    if (!/spx\.shopee/i.test(t)) return 'Esse cURL não é do SPX (spx.shopee.com.br).';
    return null;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const BLOCK_MSG = 'O SPX está limitando as consultas (anti-robô). A sessão está ok: aguarde cerca de 1 minuto e tente de novo.';
  const SESSION_MSG = 'Sessão do SPX recusada: cole um cURL novo no botão SPX, no topo do app.';

  // Ritmo e leitura das recusas inspirados no wpp_bots (spxAtDetailFetcher.ts): até CONCURRENCY ao mesmo tempo,
  // um intervalo mínimo (gapMs) entre os inícios, e espera que cresce a cada tentativa (espera × nº da tentativa).
  const timing = { retryMs: 800, blockMs: 2500, gapMs: 700 };   // falha comum · anti-robô · intervalo mínimo entre chamadas
  const gate = { until: 0, refusals: 0 };
  let active = 0;
  let nextStart = 0;   // horário em que a próxima chamada pode começar — dá ritmo sustentável no lote
  const waiting = [];
  // Roda fn quando houver vaga. A pausa do anti-robô vale para todas as consultas, não só para a que foi recusada.
  async function withSlot(fn) {
    while (active >= CONCURRENCY) await new Promise(r => waiting.push(r));
    active++;
    try {
      // Reserva um horário de início respeitando a pausa do anti-robô E um intervalo mínimo entre chamadas:
      // mesmo com CONCURRENCY>1, os inícios ficam espaçados por gapMs (lote de 170 não vira rajada).
      const start = Math.max(Date.now(), nextStart, gate.until);
      nextStart = start + timing.gapMs;
      for (let w; (w = start - Date.now()) > 0;) await sleep(w);
      return await fn();
    } finally {
      active--;
      const next = waiting.shift();
      if (next) next();
    }
  }
  // Situação da pausa, para a tela mostrar quando o SPX está segurando.
  const status = () => ({ pausedMs: Math.max(0, gate.until - Date.now()), refusals: gate.refusals });

  // 90309999 = anti-robô do SPX: a sessão continua valendo (o corpo traz "is_login":true), é só esperar.
  const isBlock = text => /90309999/.test(text);
  // Falha real de sessão: 401, redirecionamento para o login, ou 403 sem sinal de login ativo.
  const isSessionFail = (code, text) => code === 401 || (code >= 300 && code < 400) || (code === 403 && !/"is_login"\s*:\s*true/.test(text));

  // Uma chamada, sem repetir: { ok, data } ou { ok: false, error } + blocked (anti-robô) / noSession (pedir cURL novo).
  async function callOnce(url, init, fetchImpl) {
    let res, text;
    try {
      res = await fetchImpl(url, { ...init, redirect: 'manual', signal: timeoutSignal() });
      text = String(await res.text());
    } catch (e) {
      return { ok: false, error: e && e.name === 'TimeoutError' ? 'Tempo esgotado (15 s)' : 'Sem conexão com o SPX' };
    }
    if (res.status === 429 || res.status >= 500) return { ok: false, error: `SPX respondeu HTTP ${res.status}` };
    if (isBlock(text)) { gate.refusals++; return { ok: false, blocked: true, error: BLOCK_MSG }; }
    if (isSessionFail(res.status, text)) return { ok: false, noSession: true, error: SESSION_MSG };
    let body = null;
    try { body = JSON.parse(text); } catch (e) { /* página de login em HTML: tratada abaixo */ }
    if (!body || typeof body !== 'object') return { ok: false, noSession: true, error: SESSION_MSG };
    if (body.retcode != null && body.retcode !== 0) return { ok: false, error: `SPX: ${String(body.message || body.msg || 'erro').slice(0, 120)} (retcode ${body.retcode})` };
    if (res.status < 200 || res.status >= 300) return { ok: false, error: `SPX respondeu HTTP ${res.status}` };
    return { ok: true, data: body.data || body };
  }

  // Consulta ao SPX (GET, ou POST com JSON quando há payload), com até ATTEMPTS tentativas. Sessão recusada não se repete.
  async function request(url, fetchImpl, payload) {
    if (!session) return { ok: false, noSession: true, error: 'Informe a sessão do SPX.' };
    // As assinaturas x-sap-* valem por requisição; separa-as para usar só em parte das tentativas.
    const { 'x-sap-ri': sapRi, 'x-sap-sec': sapSec, ...base } = session;
    const hasSap = !!(sapRi || sapSec);
    const buildInit = withSap => {
      const headers = { ...HEADER_DEFAULTS, ...base };
      if (withSap) { if (sapRi) headers['x-sap-ri'] = sapRi; if (sapSec) headers['x-sap-sec'] = sapSec; }
      return payload == null ? { headers } : { method: 'POST', headers: { ...headers, 'content-type': 'application/json;charset=UTF-8', origin: HOST }, body: JSON.stringify(payload) };
    };
    for (let attempt = 1; ; attempt++) {
      // SAP só na 1ª tentativa e enquanto não foi "queimado": é assinatura de uso único, reusar gasta/parece replay.
      // (No desktop o fetch da janela do SPX ignora isto: a própria página assina cada chamada.)
      const withSap = hasSap && !sapBurned && attempt === 1;
      const r = await withSlot(() => callOnce(url, buildInit(withSap), fetchImpl));
      if (r.ok || r.noSession || attempt >= ATTEMPTS) return r;
      if (r.blocked) {
        if (withSap) sapBurned = true; // a assinatura já era: para de reusá-la no resto do lote
        gate.until = Math.max(gate.until, Date.now() + timing.blockMs * attempt);
      } else await sleep(timing.retryMs * attempt);
    }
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
        text: async () => (typeof r.data === 'string' ? r.data : JSON.stringify(r.data == null ? '' : r.data)),
      };
    };
  }

  const setSession = curl => {
    const problem = curlProblem(curl);
    if (problem) return { ok: false, error: problem };
    const h = parseCurl(curl);
    if (!h.cookie) return { ok: false, error: 'Não encontrei o cookie da sessão. Use "Copiar como cURL" na requisição tracking_info, com o SPX logado.' };
    session = h;
    sapBurned = false; // cURL novo = assinatura SAP nova
    return { ok: true, headers: Object.keys(h) };
  };
  const api = { parseCurl, curlProblem, track, atDetail, wfm, status, setSession, clearSession: () => { session = null; return true; }, hasSession: () => !!session,
    capacitorFetch, setFetch: f => { defaultFetch = f; }, ALLOWED, _setTiming: t => { Object.assign(timing, t); gate.until = 0; }, _setSession: h => { session = h; sapBurned = false; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ParcelSpx = api;
})(typeof window !== 'undefined' ? window : globalThis);
