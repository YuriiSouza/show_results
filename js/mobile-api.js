// Versão mobile (Android/iOS, via Capacitor) da ponte window.hubApi que o Electron
// fornece em electron/preload.js. Mesmas funções, implementadas no próprio aparelho:
// - lê a planilha pela API do Google com o login Google de quem usa o app (OAuth com PKCE no navegador);
// - guarda configuração e relatórios Audit na área privada do app.
(() => {
  const Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform() || window.hubApi) return;

  const { Preferences, Filesystem, App, Browser, SecureStorage, CapacitorHttp, Share } = Cap.Plugins;
  // SPX (Parcel, Avarias, Recebimento por hora): mesma lógica do computador, pelo HTTP nativo. Sessão só na memória.
  const spx = window.ParcelSpx;
  spx.setFetch(spx.capacitorFetch(CapacitorHttp));
  const DATA = 'DATA';
  const AUDIT_DIR = 'audit';
  const { TURNOS } = window.Util;
  const SC = window.SheetsCore;   // acesso ao Google Sheets, o mesmo código do computador (js/sheets-core.js)

  // ---------- Configuração ----------
  const getPref = async (key, fallback) => {
    const { value } = await Preferences.get({ key });
    if (value == null) return fallback;
    try { return JSON.parse(value); } catch (e) { return fallback; }
  };
  const setPref = (key, v) => Preferences.set({ key, value: JSON.stringify(v) });

  const spreadsheetId = SC.spreadsheetId;

  async function publicConfig() {
    const cfg = await getPref('config', {});
    const st = await authState();
    return {
      spreadsheetUrl: cfg.spreadsheetUrl || '',
      months: cfg.months || {},
      signedIn: st.signedIn,
      email: st.email,
      dataDir: '',
      mobile: true,
    };
  }

  // ---------- Login Google (authorization code + PKCE, client OAuth Android) ----------
  // O navegador (Custom Tab) volta para o app pelo esquema reverso do client id, registrado no AndroidManifest.
  const { AUTH_URL, TOKEN_URL, REVOKE_URL, SCOPES } = SC.OAUTH;
  const AUTH_KEY = 'hub_google_auth';       // { refreshToken, email } no Keystore (SecureStorage)
  const PENDING_KEY = 'hub_google_pending'; // { verifier, state } enquanto o login está no navegador
  const clientId = () => (window.GOOGLE_OAUTH && window.GOOGLE_OAUTH.androidClientId) || '';
  const redirectScheme = () => `com.googleusercontent.apps.${clientId().replace('.apps.googleusercontent.com', '')}`;
  const redirectUri = () => `${redirectScheme()}:/oauthredirect`;

  const b64url = bytes => {
    let bin = '';
    new Uint8Array(bytes).forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  };
  const randomStr = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

  async function readAuth() {
    try { const { data } = await SecureStorage.internalGetItem({ prefixedKey: AUTH_KEY }); return data ? JSON.parse(data) : null; }
    catch (e) { return null; }
  }
  const writeAuth = v => SecureStorage.internalSetItem({ prefixedKey: AUTH_KEY, data: JSON.stringify(v) });
  const clearAuth = () => SecureStorage.internalRemoveItem({ prefixedKey: AUTH_KEY }).catch(() => {});
  async function authState() {
    const a = await readAuth();
    return { signedIn: !!(a && a.refreshToken), email: (a && a.email) || '' };
  }
  function notSignedIn() {
    const e = new Error('Entre com sua conta Google em ⚙ Conectar planilhas.');
    e.code = 'NOT_SIGNED_IN';
    return e;
  }

  let tokenCache = { token: null, exp: 0 };
  async function postForm(url, params) {
    const res = await httpFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
  }
  const emailFromIdToken = t => {
    try { return JSON.parse(atob(String(t).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch (e) { return ''; }
  };

  let signInWaiter = null; // { resolve, reject } do login em andamento
  async function signIn() {
    if (!clientId()) throw new Error('Este aplicativo foi gerado sem o client OAuth do Google (google-oauth.local.json).');
    const verifier = randomStr(32);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const state = randomStr(16);
    await setPref(PENDING_KEY, { verifier, state });
    const url = `${AUTH_URL}?${new URLSearchParams({
      client_id: clientId(), redirect_uri: redirectUri(), response_type: 'code', scope: SCOPES,
      code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent',
    })}`;
    if (signInWaiter) signInWaiter.reject(new Error('Login anterior cancelado.'));
    const done = new Promise((resolve, reject) => { signInWaiter = { resolve, reject }; });
    await Browser.open({ url });
    return done;
  }

  // Recebe com.googleusercontent.apps.<id>:/oauthredirect?code=...&state=... e troca o código por tokens.
  async function handleRedirect(url) {
    if (!url || !clientId() || !url.startsWith(redirectScheme() + ':')) return;
    const waiter = signInWaiter;
    signInWaiter = null;
    try {
      Browser.close().catch(() => {});
      const params = new URL(url.replace(/^[^:]+:\/*/, 'https://x/')).searchParams;
      const pending = await getPref(PENDING_KEY, null);
      await Preferences.remove({ key: PENDING_KEY });
      if (params.get('error')) throw new Error(params.get('error') === 'access_denied' ? 'Login cancelado.' : 'O Google não devolveu a autorização. Tente de novo.');
      if (!pending || params.get('state') !== pending.state || !params.get('code')) throw new Error('Login inválido ou expirado. Tente de novo.');
      const r = await postForm(TOKEN_URL, { code: params.get('code'), client_id: clientId(), code_verifier: pending.verifier, redirect_uri: redirectUri(), grant_type: 'authorization_code' });
      if (!r.ok || !r.body.refresh_token) throw new Error('O Google recusou o login (' + (r.body.error_description || r.body.error || r.status) + ').');
      await writeAuth({ refreshToken: r.body.refresh_token, email: emailFromIdToken(r.body.id_token) });
      tokenCache = { token: r.body.access_token, exp: Date.now() + (r.body.expires_in || 3600) * 1000 };
      const st = await authState();
      if (waiter) waiter.resolve(st);
      else location.reload(); // o app foi reaberto pelo retorno do login
    } catch (err) {
      if (waiter) waiter.reject(err);
    }
  }
  App.addListener('appUrlOpen', e => handleRedirect(e.url));
  App.getLaunchUrl().then(r => r && handleRedirect(r.url)).catch(() => {});
  // Fechou o navegador sem concluir: libera o botão "Entrar".
  Browser.addListener('browserFinished', () => setTimeout(() => {
    if (signInWaiter) { signInWaiter.reject(new Error('Login cancelado.')); signInWaiter = null; }
  }, 1500));

  async function signOut() {
    const a = await readAuth();
    await clearAuth();
    tokenCache = { token: null, exp: 0 };
    if (a && a.refreshToken) await postForm(REVOKE_URL, { token: a.refreshToken }).catch(() => {});
    return authState();
  }

  async function getValidAccessToken() {
    if (tokenCache.token && tokenCache.exp - 60000 > Date.now()) return tokenCache.token;
    const a = await readAuth();
    if (!a || !a.refreshToken) throw notSignedIn();
    const r = await postForm(TOKEN_URL, { client_id: clientId(), refresh_token: a.refreshToken, grant_type: 'refresh_token' });
    if (!r.ok) {
      if (r.body.error === 'invalid_grant') { await clearAuth(); throw notSignedIn(); }
      throw new Error('Não foi possível renovar o login do Google (' + (r.body.error_description || r.body.error || r.status) + ').');
    }
    tokenCache = { token: r.body.access_token, exp: Date.now() + (r.body.expires_in || 3600) * 1000 };
    return tokenCache.token;
  }

  // ---------- Google Sheets (js/sheets-core.js): só o transporte é do celular ----------
  const sheets = SC.create({
    fetch: (url, init) => fetch(url, init),
    getToken: () => getValidAccessToken(),
    email: async () => (await authState()).email,
    where: 'do aparelho',
  });
  const httpFetch = sheets.httpFetch;   // também usado no login (postForm)
  const fetchSheets = async (wanted, override) => {
    const cfg = await getPref('config', {});
    return sheets.fetchSheets(spreadsheetId(override && override.spreadsheetUrl != null ? override.spreadsheetUrl : cfg.spreadsheetUrl), wanted);
  };
  const { baseEnsure, baseCreate, baseRead, baseReadAll, baseReadTab, baseAppend, centralEnsure, centralRead, centralAppend } = sheets;

  async function reportsListLocal() {
    const out = {};
    let files = [];
    try { files = (await Filesystem.readdir({ path: 'reports', directory: DATA })).files; } catch (e) { return out; }
    for (const f of files) {
      const n = typeof f === 'string' ? f : f.name;
      if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(n)) continue;
      try { out[n.slice(0, 10)] = JSON.parse((await Filesystem.readFile({ path: `reports/${n}`, directory: DATA, encoding: 'utf8' })).data); } catch (e) { /* ignora */ }
    }
    return out;
  }

  // ---------- Relatórios Audit (arquivos na área privada do app) ----------
  const auditPath = (date, shift) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TURNOS.includes(shift)) throw new Error('Dia ou turno inválido.');
    return `${AUDIT_DIR}/${date}_${shift}.json`;
  };
  async function auditList() {
    let files = [];
    try { files = (await Filesystem.readdir({ path: AUDIT_DIR, directory: DATA })).files; } catch (e) { return []; }
    const names = files.map(f => (typeof f === 'string' ? f : f.name)).filter(n => /^\d{4}-\d{2}-\d{2}_(AM|PM1|PM2)\.json$/.test(n));
    const out = [];
    for (const n of names) {
      try { out.push(JSON.parse((await Filesystem.readFile({ path: `${AUDIT_DIR}/${n}`, directory: DATA, encoding: 'utf8' })).data)); }
      catch (e) { /* arquivo corrompido: ignora */ }
    }
    return out;
  }
  async function auditSave(rep) {
    const path = auditPath(rep.date, rep.shift);
    // Só o resumo calculado é guardado (as linhas do CSV não).
    const data = { date: rep.date, shift: rep.shift, fileName: String(rep.fileName || ''), importedAt: new Date().toISOString(),
                   summary: rep.summary };
    await Filesystem.writeFile({ path, directory: DATA, encoding: 'utf8', data: JSON.stringify(data), recursive: true });
    return data;
  }
  async function auditDelete(date, shift) {
    try { await Filesystem.deleteFile({ path: auditPath(date, shift), directory: DATA }); } catch (e) { /* já removido */ }
    return true;
  }

  // Tela cheia do modo registro (Erros de piso). No Android, pelo plugin nativo HubWindow (MainActivity): esconde as
  // barras do sistema; arrastar da borda mostra por um instante. O "voltar" do Android não sai do modo registro, e ao
  // voltar de outro app a tela cheia é refeita.
  const HubWindow = Cap.getPlatform() === 'android' && Cap.registerPlugin ? Cap.registerPlugin('HubWindow') : null;
  const kioskOpen = () => !!document.querySelector('.kiosk');
  if (Cap.getPlatform() === 'android') {
    App.addListener('backButton', ({ canGoBack }) => {
      if (kioskOpen()) return;
      if (canGoBack) history.back(); else App.exitApp();
    });
    if (HubWindow) App.addListener('resume', () => { if (kioskOpen()) HubWindow.setFullscreen({ on: true }).catch(() => {}); });
  }

  window.hubApi = {
    getConfig: publicConfig,
    async saveConfig({ months }) {
      const cfg = await getPref('config', {});
      const clean = {};
      Object.entries(months || {}).forEach(([m, url]) => {
        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(m) && String(url || '').trim()) clean[m] = String(url).trim();
      });
      cfg.months = clean;
      delete cfg.spreadsheetUrl;
      await setPref('config', cfg);
      return publicConfig();
    },
    async cacheGet(month) {
      try { return JSON.parse((await Filesystem.readFile({ path: `cache/${month}.json`, directory: DATA, encoding: 'utf8' })).data); }
      catch (e) { return null; }
    },
    async cacheSet(month, data) {
      if (!/^(\d{4}-\d{2}|base-[a-zA-Z0-9_-]{20,})$/.test(month)) throw new Error('Mês inválido.');
      await Filesystem.writeFile({ path: `cache/${month}.json`, directory: DATA, encoding: 'utf8', data: JSON.stringify(data), recursive: true });
      return true;
    },
    async cacheClear() {
      try { await Filesystem.rmdir({ path: 'cache', directory: DATA, recursive: true }); } catch (e) { /* vazio */ }
      return true;
    },
    fetchSheets,
    auditList, auditSave, auditDelete,
    baseEnsure, baseCreate, baseRead, baseReadAll, baseReadTab, baseAppend, centralEnsure, centralRead, centralAppend, reportsListLocal,
    parcelSetSession: async curl => spx.setSession(curl),
    parcelClearSession: async () => spx.clearSession(),
    parcelHasSession: async () => spx.hasSession(),
    parcelTrack: code => spx.track(code),
    parcelAt: at => spx.atDetail(at),
    parcelStatus: async () => spx.status(),
    spxWfm: () => spx.wfm(),
    ...(HubWindow ? { setFullscreen: on => HubWindow.setFullscreen({ on: !!on }).then(() => true) } : {}),
    // Arquivo gerado no app (CSV do Parcel e das Avarias): grava no cache e abre o "Compartilhar" do Android
    // (salvar nos arquivos, mandar no WhatsApp, e-mail…), já que o WebView não faz download por link.
    async saveFile(name, text) {
      const path = String(name).replace(/[^\w.\-]+/g, '_');
      const { uri } = await Filesystem.writeFile({ path, directory: 'CACHE', encoding: 'utf8', data: text });
      try { await Share.share({ title: path, files: [uri] }); }
      catch (e) { if (!/cancel/i.test(String((e && e.message) || e))) throw e; }
      return true;
    },
    os: Cap.getPlatform(), // 'android' | 'ios'
    openExternal: url => { window.open(url, '_system'); },
    platform: Cap.getPlatform(),
    async reportGet(date) {
      try { return JSON.parse((await Filesystem.readFile({ path: `reports/${date}.json`, directory: DATA, encoding: 'utf8' })).data); }
      catch (e) { return {}; }
    },
    async reportSet(date, data) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Data inválida.');
      await Filesystem.writeFile({ path: `reports/${date}.json`, directory: DATA, encoding: 'utf8', data: JSON.stringify(data || {}), recursive: true });
      return true;
    },
  };
  window.auth = { getState: authState, signIn, signOut };
  document.documentElement.classList.add('is-mobile-app');
})();
