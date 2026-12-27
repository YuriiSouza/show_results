// Consultas no SPX para o Parcel, Avarias e Recebimento por hora, no computador. A lógica (leitura do cURL, ritmo
// anti-robô, rastreio, AT, WFM) fica em js/parcel-spx.js, a mesma usada no celular; aqui só fica a ponte IPC com a tela.
// A sessão fica SÓ na memória deste processo: nunca é gravada em disco, nunca aparece em log e nunca volta para a tela.
const spx = require('../js/parcel-spx.js');

// Rede do Chromium, como no wpp_bots. A partição sem "persist:" vive só na memória e credentials 'omit' manda apenas o
// cookie colado, sem guardar os que o SPX devolve: a sessão continua fora do disco.
const PARTITION = 'spx';
// O Chromium recusa a chamada inteira (ERR_INVALID_ARGUMENT) se receber cabeçalhos que só ele pode definir.
const FORBIDDEN = /^(sec-|proxy-|(host|connection|content-length|accept-encoding|keep-alive|transfer-encoding|upgrade|via|te|trailer|expect|origin)$)/i;
const chromiumHeaders = h => Object.fromEntries(Object.entries(h || {}).filter(([k, v]) => v !== '' && !FORBIDDEN.test(k)));

// fetch pela rede do Chromium; se ela recusar a chamada, usa o fetch do Node (plano B do wpp_bots).
function chromiumFetch(electronSession, nodeFetch = (...a) => fetch(...a)) {
  return async (url, opts = {}) => {
    try {
      return await electronSession.fromPartition(PARTITION, { cache: false }).fetch(url, { ...opts, headers: chromiumHeaders(opts.headers), credentials: 'omit' });
    } catch (e) {
      if (opts.signal && opts.signal.aborted) throw opts.signal.reason || e;
      // Com redirect 'manual' o Electron cancela em vez de devolver o 302: aqui vira resposta, para ser lida como sessão recusada.
      if (/redirect was cancelled/i.test(String(e && e.message))) return { status: 302, ok: false, text: async () => '' };
      return nodeFetch(url, opts);
    }
  };
}

// ─── Janela logada do SPX assina cada chamada (SAP válido por requisição) ────────────
// O endpoint de rastreio exige assinatura anti-robô nova a cada chamada, gerada só pelo JS do site.
// Em vez de replicar o cURL, abrimos uma janela OCULTA logada (cookies do cURL, só na memória) e
// disparamos cada fetch DENTRO dela: o próprio SPX assina. A tela nunca fala com o SPX direto.
const SPX_ORIGIN = 'https://spx.shopee.com.br';
// Cabeçalhos que o navegador define sozinho (e a página assina): não adianta mandar à mão.
const PAGE_FORBIDDEN = /^(cookie|referer|origin|host|content-length|connection|x-sap-ri|x-sap-sec)$/i;
const pageHeaders = h => Object.fromEntries(Object.entries(h || {}).filter(([k, v]) => v !== '' && !PAGE_FORBIDDEN.test(k)));

let signWin = null, signReady = null;

const cookiePairs = str => String(str || '').split(';').map(s => s.trim()).filter(Boolean)
  .map(p => { const i = p.indexOf('='); return i < 0 ? null : { name: p.slice(0, i).trim(), value: p.slice(i + 1).trim() }; }).filter(Boolean);

// (Re)injeta os cookies do cURL na partição em memória e carrega a página, esperando o SDK anti-robô iniciar.
async function initSignWindow(cookieStr) {
  const { BrowserWindow, session } = require('electron');
  const ses = session.fromPartition(PARTITION);
  try { await ses.clearStorageData({ storages: ['cookies'] }); } catch (e) { /* ok */ }
  for (const c of cookiePairs(cookieStr)) {
    for (const domain of ['.shopee.com.br', 'spx.shopee.com.br']) {
      try { await ses.cookies.set({ url: SPX_ORIGIN, name: c.name, value: c.value, domain, path: '/', secure: true }); break; } catch (e) { /* tenta o próximo domínio */ }
    }
  }
  if (!signWin || signWin.isDestroyed()) {
    signWin = new BrowserWindow({ show: true, width: 1200, height: 800, title: 'SPX — faça login aqui (janela de assinatura das consultas)', webPreferences: { partition: PARTITION, backgroundThrottling: false } });
    signWin.on('closed', () => { signWin = null; signReady = null; });
  }
  signReady = new Promise(res => {
    const done = () => { try { signWin.webContents.removeListener('did-finish-load', done); } catch (e) {} setTimeout(res, 2500); };
    signWin.webContents.on('did-finish-load', done);
    signWin.webContents.once('did-fail-load', () => setTimeout(res, 2500));
  });
  signWin.loadURL(`${SPX_ORIGIN}/`);
  await signReady;
}

function closeSignWindow() {
  if (signWin && !signWin.isDestroyed()) signWin.destroy();
  signWin = null; signReady = null;
}

// fetchImpl do desktop: roda o fetch DENTRO da página logada (o SPX assina a chamada com SAP válido).
async function signingFetch(url, opts = {}) {
  if (!signWin || signWin.isDestroyed()) return { status: 0, ok: false, text: async () => '' };
  if (signReady) { try { await signReady; } catch (e) { /* ok */ } }
  const headers = pageHeaders(opts.headers);
  const code = `(async () => { try {
    const h = ${JSON.stringify(headers)};
    const m = document.cookie.match(/(?:^|;\\s*)csrftoken=([^;]+)/);
    if (m && !h['x-csrftoken']) h['x-csrftoken'] = decodeURIComponent(m[1]); // csrf da própria página logada
    const r = await fetch(${JSON.stringify(url)}, { method: ${JSON.stringify(opts.method || 'GET')}, headers: h, body: ${opts.body != null ? JSON.stringify(opts.body) : 'undefined'}, credentials: 'include', redirect: 'manual' });
    return { status: r.status, body: await r.text() };
  } catch (e) { return { status: 0, body: '', err: String((e && e.message) || e) }; } })()`;
  const timeout = new Promise(res => setTimeout(() => res({ status: 0, body: '' }), 20000));
  let out;
  try { out = await Promise.race([signWin.webContents.executeJavaScript(code, true), timeout]); }
  catch (e) { return { status: 0, ok: false, text: async () => '' }; }
  return { status: out.status, ok: out.status >= 200 && out.status < 300, text: async () => out.body || '' };
}

function register(ipcMain) {
  spx.setFetch(signingFetch); // desktop: a página logada assina (não o replay do cURL)
  ipcMain.handle('parcel:setSession', async (_e, curl) => {
    const r = spx.setSession(curl);
    if (r.ok) { try { await initSignWindow(spx.parseCurl(curl).cookie); } catch (e) { /* a consulta avisa se a janela falhar */ } }
    return r;
  });
  ipcMain.handle('parcel:clearSession', () => { closeSignWindow(); return spx.clearSession(); });
  ipcMain.handle('parcel:hasSession', () => spx.hasSession());
  ipcMain.handle('parcel:track', (_e, code) => spx.track(code));
  ipcMain.handle('parcel:at', (_e, at) => spx.atDetail(at));
  ipcMain.handle('parcel:status', () => spx.status());
  ipcMain.handle('spx:wfm', () => spx.wfm());
}

const { parseCurl, track, atDetail, wfm, status, _setTiming, ALLOWED, _setSession } = spx;
module.exports = { register, chromiumFetch, signingFetch, parseCurl, track, atDetail, wfm, status, _setTiming, ALLOWED, _setSession };
