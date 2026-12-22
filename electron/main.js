// Processo principal do aplicativo desktop.
// Lê a planilha pela API do Google Sheets com o login Google de quem usa o app (electron/googleAuth.js):
// cada pessoa só acessa as planilhas compartilhadas com a própria conta.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const auth = require('./googleAuth');
const SheetsCore = require('../js/sheets-core.js');
const { TURNOS } = require('../js/util.js');

const DATA_DIR = () => app.getPath('userData');

// ---------- Registro de erros e alertas (logs) ----------
// Um arquivo por dia em <pasta do app>/logs/AAAA-MM-DD.jsonl (guarda 30 dias). Cada chamada da tela ao processo principal
// (Google Sheets, SPX…) é cronometrada: falha vira "error"; demora acima do limite vira "warn" (lento). Os erros e alertas
// ficam também numa fila que a tela envia, de tempos em tempos, para a guia Logs da planilha do hub.
const LOG_DIR = () => path.join(DATA_DIR(), 'logs');
// Limite de "lento" de CADA chamada ao processo principal (uma requisição ao Google/SPX), por canal.
// Não é o mesmo que o SLOW de js/applog.js, que mede a operação inteira na tela (atualizar = várias chamadas + desenhar).
const SLOW_MS = { 'sheets:fetch': 8000, 'base:read': 6000, 'base:readAll': 15000, 'base:append': 6000, 'base:ensure': 6000, 'central:read': 5000,
  'central:ensure': 6000, 'central:append': 5000, 'parcel:track': 8000, 'parcel:at': 8000, 'spx:wfm': 10000 };
const NO_TIMING = new Set(['win:fullscreen', 'auth:sign-in', 'updater:download', 'updater:check', 'log:write', 'log:take', 'log:open']);
// Tempo máximo de espera da tela por uma resposta do processo principal (as chamadas ao Google já têm limite de 45 s por
// tentativa, com novas tentativas; isto é a última garantia). Leituras grandes têm mais tempo.
const IPC_MAX_MS = { default: 3 * 60000, 'base:readAll': 6 * 60000, 'base:read': 5 * 60000, 'sheets:fetch': 5 * 60000 };
const logQueue = [];   // erros e alertas ainda não enviados à planilha
function logWrite(entry) {
  const e = { t: new Date().toISOString(), src: 'app', ...entry };
  try {
    fs.mkdirSync(LOG_DIR(), { recursive: true });
    fs.appendFileSync(path.join(LOG_DIR(), `${e.t.slice(0, 10)}.jsonl`), JSON.stringify(e) + '\n');
  } catch (err) { /* sem disco: segue sem log */ }
  if (e.level === 'error' || e.level === 'warn') { logQueue.push(e); if (logQueue.length > 500) logQueue.shift(); }
}
function logPrune() {
  try {
    const old = Date.now() - 30 * 864e5;
    fs.readdirSync(LOG_DIR()).filter(f => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f) && new Date(f.slice(0, 10)).getTime() < old).forEach(f => fs.unlinkSync(path.join(LOG_DIR(), f)));
  } catch (e) { /* nada a limpar */ }
}
// Cronometra todos os ipcMain.handle registrados daqui para frente (inclusive os de parcel.js e updater.js).
{
  const handle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (ch, fn) => handle(ch, async (...args) => {
    if (NO_TIMING.has(ch)) return fn(...args);
    const t0 = Date.now();
    // Nenhuma chamada pode deixar a tela esperando para sempre (ex.: conexão que caiu sem erro depois de o Mac dormir):
    // aos 30 s fica registrado no log qual chamada está presa; no limite (IPC_MAX_MS) ela é encerrada com erro.
    let cap;
    const stuck = setTimeout(() => logWrite({ level: 'warn', tipo: 'travado', msg: `${ch} sem resposta há 30 s`, canal: ch }), 30000);
    const limit = new Promise((_, rej) => { cap = setTimeout(() => rej(new Error('O app não recebeu resposta a tempo (internet instável?). Tente de novo.')), IPC_MAX_MS[ch] || IPC_MAX_MS.default); });
    try {
      const r = await Promise.race([fn(...args), limit]);
      const ms = Date.now() - t0;
      if (ms > (SLOW_MS[ch] || 10000)) logWrite({ level: 'warn', tipo: 'lento', msg: `${ch} demorou ${(ms / 1000).toFixed(1)} s`, ms, canal: ch });
      if (r && r.ok === false && r.error && !r.noSession) logWrite({ level: 'warn', tipo: 'falha', msg: `${ch}: ${String(r.error).slice(0, 300)}`, ms, canal: ch });
      return r;
    } catch (err) {
      logWrite({ level: 'error', tipo: 'falha', msg: `${ch}: ${String((err && err.message) || err).slice(0, 300)}`, ms: Date.now() - t0, canal: ch });
      throw err;
    } finally { clearTimeout(stuck); clearTimeout(cap); }
  });
}
const CONFIG_FILE = () => path.join(DATA_DIR(), 'config.json');

// ---------- Configuração local ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writePrivate(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch (e) { /* Windows ignora */ }
}
const readConfig = () => readJson(CONFIG_FILE(), {});
const writeConfig = cfg => writePrivate(CONFIG_FILE(), JSON.stringify(cfg, null, 2));
function publicConfig() {
  const cfg = readConfig();
  const st = auth.getAuthState();
  return {
    spreadsheetUrl: cfg.spreadsheetUrl || '',
    months: cfg.months || {},
    signedIn: st.signedIn,
    email: st.email,
    dataDir: DATA_DIR(),
  };
}

// Acesso ao Google Sheets (guias, só leitura das planilhas antigas, tempo limite e novas tentativas): js/sheets-core.js,
// o mesmo código do celular. Aqui só entra o transporte: fetch do Node e o login Google deste computador.
const sheets = SheetsCore.create({
  fetch: (url, init) => fetch(url, init),
  getToken: () => auth.getValidAccessToken(),
  email: () => auth.getAuthState().email,
  where: 'do computador',
});

// Modo antigo: guias de uma planilha mensal -> { spreadsheet, updatedAt, sheets: { nome: [[texto,...],...] } }.
const fetchSheets = (wanted, override) => {
  const cfg = readConfig();
  return sheets.fetchSheets(SheetsCore.spreadsheetId(override && override.spreadsheetUrl != null ? override.spreadsheetUrl : cfg.spreadsheetUrl), wanted);
};

// ---------- Relatórios Audit (LMHub), salvos só neste computador ----------
const AUDIT_DIR = () => path.join(DATA_DIR(), 'audit');
const auditFile = (date, shift) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !TURNOS.includes(shift)) throw new Error('Dia ou turno inválido.');
  return path.join(AUDIT_DIR(), `${date}_${shift}.json`);
};

ipcMain.handle('audit:list', () => {
  let files = [];
  try { files = fs.readdirSync(AUDIT_DIR()).filter(f => /^\d{4}-\d{2}-\d{2}_(AM|PM1|PM2)\.json$/.test(f)); } catch (e) { return []; }
  return files.map(f => readJson(path.join(AUDIT_DIR(), f), null)).filter(Boolean);
});

ipcMain.handle('audit:save', (_e, rep) => {
  const file = auditFile(rep.date, rep.shift);
  if (!rep.summary || typeof rep.summary !== 'object') throw new Error('Relatório inválido.');
  // Só o resumo calculado é guardado (as linhas do CSV não).
  const data = { date: rep.date, shift: rep.shift, fileName: String(rep.fileName || ''), importedAt: new Date().toISOString(),
                 summary: rep.summary };
  writePrivate(file, JSON.stringify(data));
  return data;
});

ipcMain.handle('audit:delete', (_e, { date, shift }) => {
  try { fs.unlinkSync(auditFile(date, shift)); } catch (e) { /* já removido */ }
  return true;
});

// ---------- Planilha de dados do hub e planilha Central (js/sheets-core.js) ----------
ipcMain.handle('base:ensure', (_e, id) => sheets.baseEnsure(id));
ipcMain.handle('base:create', (_e, title) => sheets.baseCreate(title));
ipcMain.handle('base:read', (_e, id) => sheets.baseRead(id));
ipcMain.handle('base:readAll', (_e, id) => sheets.baseReadAll(id));
ipcMain.handle('base:readTab', (_e, id, tab) => sheets.baseReadTab(id, tab));
ipcMain.handle('base:append', (_e, id, tab, rows) => sheets.baseAppend(id, tab, rows));
ipcMain.handle('central:ensure', (_e, id) => sheets.centralEnsure(id));
ipcMain.handle('central:read', (_e, id) => sheets.centralRead(id));
ipcMain.handle('central:append', (_e, id, tab, rows) => sheets.centralAppend(id, tab, rows));

// Dados antigos gravados só neste computador (para enviar à planilha-base uma única vez).
ipcMain.handle('reports:listLocal', () => {
  const out = {};
  try {
    fs.readdirSync(REPORTS_DIR()).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .forEach(f => { out[f.slice(0, 10)] = readJson(path.join(REPORTS_DIR(), f), {}); });
  } catch (e) { /* nenhum */ }
  return out;
});

// ---------- Valores digitados nos reports (um arquivo por dia) ----------
const REPORTS_DIR = () => path.join(DATA_DIR(), 'reports');
const reportFile = date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Data inválida.');
  return path.join(REPORTS_DIR(), `${date}.json`);
};
ipcMain.handle('reports:get', (_e, date) => readJson(reportFile(date), {}));
ipcMain.handle('reports:set', (_e, date, data) => { writePrivate(reportFile(date), JSON.stringify(data || {})); return true; });

ipcMain.handle('log:write', (_e, entry) => { if (entry && typeof entry === 'object') logWrite({ ...entry, src: 'tela' }); return true; });
ipcMain.handle('log:take', () => logQueue.splice(0));
ipcMain.handle('log:open', () => { fs.mkdirSync(LOG_DIR(), { recursive: true }); return shell.openPath(LOG_DIR()); });
ipcMain.handle('win:fullscreen', (e, on) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setFullScreen(!!on); return true; });
ipcMain.handle('app:openExternal', (_e, url) => { if (/^https:\/\//.test(String(url))) shell.openExternal(url); });

// ---------- IPC ----------
ipcMain.handle('config:get', () => publicConfig());

// months: { 'AAAA-MM': 'link da planilha do mês' }
ipcMain.handle('config:save', (_e, { months }) => {
  const cfg = readConfig();
  const clean = {};
  Object.entries(months || {}).forEach(([m, url]) => {
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(m) && String(url || '').trim()) clean[m] = String(url).trim();
  });
  cfg.months = clean;
  delete cfg.spreadsheetUrl;
  writeConfig(cfg);
  return publicConfig();
});

// Cache dos meses já lidos (meses fechados não precisam ser baixados de novo).
const CACHE_DIR = () => path.join(DATA_DIR(), 'cache');
// Cópia local: um mês (planilhas mensais) ou a última leitura da planilha do hub ("base-<id>"), para abrir na hora.
const cacheFile = m => {
  if (!/^(\d{4}-\d{2}|base-[a-zA-Z0-9_-]{20,})$/.test(m)) throw new Error('Mês inválido.');
  return path.join(CACHE_DIR(), `${m}.json`);
};
ipcMain.handle('cache:get', (_e, month) => readJson(cacheFile(month), null));
ipcMain.handle('cache:set', (_e, month, data) => { writePrivate(cacheFile(month), JSON.stringify(data)); return true; });
ipcMain.handle('cache:clear', () => { fs.rmSync(CACHE_DIR(), { recursive: true, force: true }); return true; });

// Login Google de quem usa o app.
ipcMain.handle('auth:state', () => auth.getAuthState());
ipcMain.handle('auth:sign-in', async e => {
  const st = await auth.signIn();
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); } // volta do navegador para o app
  return st;
});
ipcMain.handle('auth:sign-out', () => auth.signOut());

ipcMain.handle('sheets:fetch', (_e, { sheets, override } = {}) => fetchSheets(sheets, override));

// Rastreio do SPX (aba Parcel): a sessão colada pelo usuário fica só na memória.
require('./parcel').register(ipcMain);

// Atualização automática (GitHub Releases).
const updater = require('./updater');
updater.register(ipcMain);

// ---------- Janela ----------
function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 380, minHeight: 500,
    title: 'Dashboard HUB LGO 03',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    backgroundColor: '#F5F5F5',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      devTools: !app.isPackaged,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  updater.setWindow(win);

  // Links (ex.: HSE) abrem no navegador do sistema; a janela do app nunca navega para fora.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Menu do botão direito: copiar/colar em campos e em textos selecionados.
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    if (p.isEditable) items.push({ role: 'cut', label: 'Recortar', enabled: p.editFlags.canCut },
      { role: 'copy', label: 'Copiar', enabled: p.editFlags.canCopy },
      { role: 'paste', label: 'Colar', enabled: p.editFlags.canPaste },
      { type: 'separator' }, { role: 'selectAll', label: 'Selecionar tudo' });
    else if (p.selectionText) items.push({ role: 'copy', label: 'Copiar' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  // A janela nunca sai da tela do app (ex.: soltar um arquivo fora da área de importação). Recarregar a própria tela
  // (location.reload, usado no "Tentar de novo" e quando o acesso muda na planilha Central) continua permitido: barrar isso
  // deixava a abertura parada em "Conferindo o seu acesso" até fechar e abrir o app.
  win.webContents.on('will-navigate', (e, url) => {
    if (url.split('#')[0] === win.webContents.getURL().split('#')[0]) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
}

Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
  { label: 'Editar', submenu: [
    { role: 'undo', label: 'Desfazer' }, { role: 'redo', label: 'Refazer' }, { type: 'separator' },
    { role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' },
    { role: 'selectAll', label: 'Selecionar tudo' },
  ] },
  { label: 'Aplicativo', submenu: [{ role: 'reload', label: 'Recarregar' }, { role: 'togglefullscreen', label: 'Tela cheia' }, { type: 'separator' }, { role: 'quit', label: 'Sair' }] },
  { label: 'Exibir', submenu: [{ role: 'zoomIn', label: 'Aumentar' }, { role: 'zoomOut', label: 'Diminuir' }, { role: 'resetZoom', label: 'Tamanho original' },
    // Ferramentas de desenvolvedor só ao rodar pelo código (npm start): no instalador elas mostrariam os links das planilhas.
    ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Ferramentas de desenvolvedor' }])] },
]));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => { logPrune(); createWindow(); });
  app.on('window-all-closed', () => app.quit());
}
