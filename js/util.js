// Utilitários comuns (uma fonte só para o que antes estava copiado em várias telas): fuso e datas do hub, turnos e
// janelas de recebimento, preferências guardadas no aparelho, textos, <select>, mensagens de erro e exportação CSV.
// Roda no app (window.Util, carregado logo depois de js/config.js) e no Node (testes e electron/main.js).
// Antes de criar um helper numa tela, procure aqui.
const Util = (() => {
  // ---------- Fuso e datas ----------
  // O hub fica em Brasília: UTC−3 o ano todo (o Brasil não tem horário de verão desde 2019).
  const TZ = 'America/Sao_Paulo';
  const TZ_OFFSET_H = -3;
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  /** Dia de hoje (ou de `d`) no fuso do hub, em AAAA-MM-DD. */
  const todayIso = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: TZ });
  /** AAAA-MM-DD mais `n` dias (negativo volta). Conta em UTC, sem depender do fuso do aparelho. */
  const addDays = (iso, n) => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  /** AAAA-MM-DD -> dd/mm/aaaa (vazio fica vazio). */
  const brDate = iso => (iso ? String(iso).split('-').reverse().join('/') : '');
  /** AAAA-MM-DD -> dd/mm (vazio fica vazio). */
  const brShort = iso => (iso ? String(iso).split('-').reverse().slice(0, 2).join('/') : '');
  /** Horário HH:MM de um dia AAAA-MM-DD no fuso do hub -> segundos desde 1970. plusDays = -1: o mesmo horário na véspera. */
  const tsAt = (iso, hhmm, plusDays = 0) => {
    const [y, m, d] = String(iso).split('-').map(Number), [h, mi] = String(hhmm || '00:00').split(':').map(Number);
    return Date.UTC(y, m - 1, d + plusDays, h - TZ_OFFSET_H, mi) / 1000;
  };

  // ---------- Turnos e janelas de recebimento ----------
  const TURNOS = ['AM', 'PM1', 'PM2'];
  // Turno que começa a partir das 18:00 é da noite e pertence ao dia em que TERMINA (convenção de todo o app):
  // o AM do dia 15 vai das 22:00 do dia 14 às 05:30 do dia 15.
  const NIGHT_FROM_H = 18;
  /** O turno que começa em `inicio` (HH:MM) é da noite? */
  const isNightStart = inicio => +String(inicio || '').split(':')[0] >= NIGHT_FROM_H;
  /** Janela {inicio, fim} que vira a noite (ex.: 22:00 → 05:30): começa na véspera do dia do turno. */
  const crossesMidnight = j => !!j && String(j.inicio) > String(j.fim);
  /** Texto da janela para a tela: "22:00 da véspera às 05:30", "09:00 às 11:15" ou "sem janela". */
  const janTxt = j => (j && j.inicio && j.fim ? `${j.inicio}${crossesMidnight(j) ? ' da véspera' : ''} às ${j.fim}` : 'sem janela');

  // ---------- Preferências guardadas no aparelho (localStorage) ----------
  // Sem armazenamento (navegador bloqueado, cota cheia): lê o padrão e não grava, sem quebrar a tela.
  /** Lê um JSON do localStorage; sem a chave ou com JSON inválido, devolve `fallback` (um `null` gravado volta `null`). */
  const readJson = (key, fallback) => {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  };
  /** Grava um valor como JSON no localStorage. */
  const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* sem armazenamento */ } };
  /** Apaga uma chave do localStorage. */
  const removeKey = key => { try { localStorage.removeItem(key); } catch (e) { /* sem armazenamento */ } };
  /**
   * Objeto de preferências de uma tela, guardado inteiro numa chave (ex.: hub.piso): devolve { data, save }.
   * `data` é lido uma vez ({} se não houver); mude-o à vontade e chame save() para gravar.
   */
  const screenPrefs = key => { const data = readJson(key, {}) || {}; return { data, save: () => writeJson(key, data) }; };
  /** Lê um texto puro (sem JSON) do localStorage. Usado pela casca (hub.tab, hub.theme…), que grava texto. */
  const readText = (key, fallback) => { try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch (e) { return fallback; } };
  /** Grava um texto puro no localStorage. */
  const writeText = (key, value) => { try { localStorage.setItem(key, String(value)); } catch (e) { /* sem armazenamento */ } };
  /** Preferências com prefixo (padrão "hub."), em JSON: prefs().get('central', null) lê hub.central. */
  const prefs = (prefix = 'hub.') => ({ get: (k, d) => readJson(prefix + k, d), set: (k, v) => writeJson(prefix + k, v) });

  // ---------- Listas ----------
  /** A linha mais recente de cada chave (coluna `atCol` com a data de gravação; empate: a última lida). Chave vazia não entra. */
  const latestBy = (rows, key, atCol) => {
    const m = new Map();
    (rows || []).forEach(r => { const k = key(r); if (!k) return; const cur = m.get(k); if (!cur || String(r[atCol] || '') >= String(cur[atCol] || '')) m.set(k, r); });
    return [...m.values()];
  };

  // ---------- Textos ----------
  /** Volume recebido por dia (modelo das telas): Map AAAA-MM-DD -> pacotes; dia sem lançamento ou zerado fica de fora. */
  const volumeByIso = m => {
    const out = new Map();
    if (m && m.dates) m.dates.forEach((d, i) => { const v = m.rec && m.rec.total ? m.rec.total[i] : null; if (v) out.set(d.split('/').reverse().join('-'), v); });
    return out;
  };
  /** Nome curto para gráficos: "Ana Maria da Silva" -> "Ana Silva" (ignora da/de/do/das/dos/e). */
  const shortName = n => {
    const t = String(n || '').trim().split(/\s+/).filter(w => w && !/^(d[aeo]s?|e)$/i.test(w));
    return t.length > 2 ? `${t[0]} ${t[t.length - 1]}` : t.join(' ');
  };
  /** Conta itens por chave (vazias não contam) -> [[chave, n], …] do maior para o menor; empate em ordem alfabética (números em ordem numérica). */
  const countBy = (list, get) => {
    const m = new Map();
    list.forEach(x => { const k = get(x); if (k) m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'pt-BR', { numeric: true }));
  };
  const escHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** <option> de uma lista, marcando `cur`; `all` = primeira opção vazia (ex.: "Tipo: todos"). */
  const options = (list, cur, all = '') => (all ? `<option value="">${escHtml(all)}</option>` : '')
    + list.map(v => `<option ${v === cur ? 'selected' : ''}>${escHtml(v)}</option>`).join('');
  /** Mensagem de erro limpa: tira o prefixo que o Electron põe nos erros vindos do processo principal. */
  const cleanErr = err => String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  // ---------- Exportação CSV ----------
  // Separador ";" e BOM UTF-8: o Excel em português abre direto, com acentos. Célula que começa com = + - @ ganha um
  // apóstrofo para o Excel não tratar como fórmula (proteção contra fórmula injetada pelo conteúdo).
  const csvCell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  /** Linhas (a 1ª é o cabeçalho) -> texto CSV pronto para o Excel. */
  const csv = lines => '﻿' + lines.map(l => l.map(csvCell).join(';')).join('\r\n');
  /**
   * Entrega um arquivo de texto ao usuário. No celular não existe download por link: grava e abre o "Compartilhar"
   * (hubApi.saveFile). No computador, baixa pelo navegador. Devolve a promessa do celular (ou undefined).
   */
  function download(name, text, onError) {
    const api = typeof window !== 'undefined' ? window.hubApi : null;
    if (api && api.saveFile) return api.saveFile(name, text).catch(err => onError && onError(err));
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return undefined;
  }

  return {
    TZ, TZ_OFFSET_H, MESES, MESES_CURTOS, DIAS_SEMANA, todayIso, addDays, brDate, brShort, tsAt,
    TURNOS, NIGHT_FROM_H, isNightStart, crossesMidnight, janTxt,
    readJson, writeJson, removeKey, screenPrefs, readText, writeText, prefs, latestBy,
    shortName, countBy, volumeByIso, escHtml, options, cleanErr, csvCell, csv, download,
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Util;
if (typeof window !== 'undefined') window.Util = Util;
