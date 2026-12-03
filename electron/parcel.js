// Consultas no SPX para o Parcel, Avarias e Recebimento por hora, no computador. A lógica (leitura do cURL, ritmo
// anti-robô, rastreio, AT, WFM) fica em js/parcel-spx.js, a mesma usada no celular; aqui só fica a ponte IPC com a tela.
// A sessão fica SÓ na memória deste processo: nunca é gravada em disco, nunca aparece em log e nunca volta para a tela.
const spx = require('../js/parcel-spx.js');

function register(ipcMain) {
  ipcMain.handle('parcel:setSession', (_e, curl) => spx.setSession(curl));
  ipcMain.handle('parcel:clearSession', () => spx.clearSession());
  ipcMain.handle('parcel:hasSession', () => spx.hasSession());
  ipcMain.handle('parcel:track', (_e, code) => spx.track(code));
  ipcMain.handle('parcel:at', (_e, at) => spx.atDetail(at));
  ipcMain.handle('parcel:status', () => spx.status());
  ipcMain.handle('spx:wfm', () => spx.wfm());
}

const { parseCurl, track, atDetail, wfm, status, _setTiming, ALLOWED, _setSession } = spx;
module.exports = { register, parseCurl, track, atDetail, wfm, status, _setTiming, ALLOWED, _setSession };
