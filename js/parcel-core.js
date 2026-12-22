// Lógica pura da aba "Parcel" (sem tela e sem rede): leitura do relatório de contagem e extração de
// chegada / missing / AT / motorista a partir do JSON de rastreio do SPX.
// Roda no app (window.ParcelCore) e no Node (testes em test/).
const ParcelCore = (() => {
  const U = (typeof window !== 'undefined' && window.Util) || require('./util.js'); // no Node (testes) vem do require
  // tzOffsetMin: fuso do hub em minutos (Brasília = -180, de Util.TZ_OFFSET_H), usado para achar o dia do missing.
  // atFromHour: a AT vale a partir desta hora do dia ANTERIOR ao missing (21 = 21:00 da véspera).
  const DEFAULTS = { stationName: 'LM Hub_GO_Anápolis', stationId: 9657, driverWindowSec: 30 * 60, tzOffsetMin: U.TZ_OFFSET_H * 60, atFromHour: 21 };
  // Avaria: só vale quando algum evento traz "Avaria de Produto" ou "Avaria Externa – SOC/LH/XPT" (com ou sem "/Driver" no fim).
  // Outros textos com a palavra "avaria" não contam.
  const DAMAGE_RE = /avaria\s+de\s+produto|avaria\s+externa\s*[–—-]\s*soc\s*\/\s*lh\s*\/\s*xpt/i;
  const damageIn = obj => { const v = Object.values(obj).find(x => typeof x === 'string' && DAMAGE_RE.test(x)); return v ? v.trim() : ''; };
  // Tira o identificador entre colchetes do começo do nome: "[ops123]FULANO" -> "FULANO".
  const stripId = v => String(v == null ? '' : v).replace(/^\s*\[[^\]]*\]\s*/, '').trim();
  const CODE_RE = /^[A-Z0-9]{8,40}$/;
  const AT_RE = /Assignment Task \[(AT\w+)\]/;
  const DRIVER_RE = /Motorista:\s*\[(\d+)\]\s*([^;]+)/;
  // Evento de AT: pelo status ou pelo texto "em processamento na / adicionado à Assignment Task [AT...]".
  const AT_TEXT_RE = /(processamento|adicionad[oa])\b.*Assignment Task \[/i;
  // Gaiola: uma letra, traço e número (ex.: A-13).
  const CAGE_RE = /(?<![\w-])([A-Z]-\d{1,3})(?![\w-])/;
  const CAGE_ONLY_RE = /^[A-Z]-\d{1,3}$/;
  // Gaiola de um objeto (sem descer nos filhos): campo com nome de gaiola (cage/gaiola/corridor),
  // qualquer campo cujo valor inteiro seja uma gaiola, ou o texto da mensagem.
  function cageIn(obj) {
    if (!obj || typeof obj !== 'object') return '';
    const entries = Object.entries(obj).filter(([, v]) => typeof v === 'string');
    const named = entries.find(([k, v]) => /cage|gaiola|corridor/i.test(k) && CAGE_RE.test(v));
    if (named) return named[1].match(CAGE_RE)[1];
    const whole = entries.find(([, v]) => CAGE_ONLY_RE.test(v.trim()));
    if (whole) return whole[1].trim();
    const m = String(obj.message || '').match(CAGE_RE);
    return m ? m[1] : '';
  }
  // Gaiola fora dos eventos (dados gerais do pedido), em qualquer nível da resposta.
  function cageTop(resp) {
    const walk = (x, depth) => {
      if (!x || typeof x !== 'object' || depth > 6) return '';
      if (!Array.isArray(x)) { const c = cageIn({ ...x, message: '' }); if (c) return c; }
      for (const [k, v] of Object.entries(x)) {
        if (k === 'tracking_list' || k === 'children' || k === 'event_children') continue;
        const c = walk(v, depth + 1);
        if (c) return c;
      }
      return '';
    };
    return walk(resp, 0);
  }
  // AT: nas respostas reais os eventos vêm com status 49 (em processamento) e 50 (adicionado); 417/418 são aceitos também.
  const ST = { delivering: 2, at: [49, 50, 417, 418], transfer: 420, missing: 581 };

  // Texto delimitado (TSV/CSV) -> matriz de textos. O separador é detectado na 1ª linha e
  // nenhuma célula vira número (os códigos de rastreio ficam exatamente como estão no arquivo).
  function parseTable(text) {
    text = String(text || '').replace(/^﻿/, '');
    const nl = text.search(/\r|\n/);
    const first = nl >= 0 ? text.slice(0, nl) : text;
    const count = ch => first.split(ch).length - 1;
    const sep = ['\t', ';', ','].reduce((a, b) => (count(b) > count(a) ? b : a));
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
  }

  // tracking_list + children + event_children, achatados e em ordem de horário.
  function flatten(resp) {
    const root = (resp && (resp.tracking_list || (resp.data && resp.data.tracking_list))) || [];
    const out = [], seen = new Set();
    const walk = list => (Array.isArray(list) ? list : []).forEach(ev => {
      if (!ev || typeof ev !== 'object') return;
      let ts = Number(ev.timestamp);
      if (ts > 1e12) ts = Math.floor(ts / 1000);
      if (isFinite(ts) && ts > 0) {
        const key = [ts, ev.status, ev.message, ev.operator].join('|');
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ ts, status: Number(ev.status), statusText: [ev.status, ev.status_name, ev.status_desc].filter(x => typeof x === 'string').join(' '), message: String(ev.message || ''), operator: String(ev.operator || '').trim(),
            station: String(ev.station_name || '').trim(), stationId: Number(ev.station_id) || null, cage: cageIn(ev), damage: damageIn(ev) });
        }
      }
      walk(ev.children); walk(ev.event_children);
    });
    walk(root);
    return out.sort((a, b) => a.ts - b.ts);
  }

  // Regras por código (opts.reportDay = dia do relatório do Parcel, AAAA-MM-DD, no fuso do hub):
  // - janela do dia: das 21:00 da véspera do dia do relatório até 23:59:59 do dia do relatório. Sem reportDay, o dia
  //   é o do último missing do rastreio;
  // - chegada: de trás para frente, a ÚLTIMA passagem pelo hub que começou até o fim da janela (início do último
  //   trecho seguido de eventos na estação do hub);
  // - missing: o PRIMEIRO missing (status 581 ou "marked as missing") da janela, depois dessa chegada. Missing de
  //   outro dia não conta (a linha fica "sem missing no dia", com aviso);
  // - avaria: evento de "Avaria de Produto" ou "Avaria Externa – SOC/LH/XPT" dentro da janela (sem missing, qualquer
  //   um conta). Sendo avaria, não se procura AT nem motorista;
  // - AT anterior: do missing para trás, a 1ª AT do hub encontrada (a mais próxima antes do missing), desde que a
  //   partir das 21:00 da véspera. Sem AT nessa janela, a linha fica marcada (noAtToday);
  // - gaiola e motorista: vêm do detalhe da AT (outra requisição; ver rowOf). Sem o detalhe, o motorista é o do
  //   evento seguinte de status 2 ("Motorista:[ID] NOME"), até 30 min depois — vínculo por proximidade de horário.
  function extract(resp, opts) {
    const o = { ...DEFAULTS, ...(opts || {}) };
    const ev = flatten(resp);
    const info = { events: ev.length, arrival: null, missing: null, atBefore: null, noAtToday: false, lastOldAt: null, otherAt: null, damage: null, cageTop: cageTop(resp), notes: [] };
    if (!ev.length) { info.notes.push('Rastreio sem eventos'); return info; }
    // Janela: das 21:00 da véspera do dia do relatório até o fim desse dia, no fuso do hub.
    const off = o.tzOffsetMin * 60;
    const dayOf = ts => Math.floor((ts + off) / 86400) * 86400 - off;
    const isMiss = e => e.status === ST.missing || /marked as missing/i.test(e.message);
    const atHubEv = e => e.station === o.stationName || e.stationId === o.stationId;
    const setDamage = (from, to = Infinity) => {
      const dmg = ev.filter(e => e.damage && e.ts >= from && e.ts <= to).pop();
      if (dmg) { info.damage = { ts: dmg.ts, reason: dmg.damage, operator: dmg.operator }; info.notes.unshift('Avaria: ' + dmg.damage); }
    };

    if (!ev.some(atHubEv)) { info.notes.push(`Sem passagem pelo ${o.stationName}`); setDamage(0); return info; }
    const rep = /^\d{4}-\d{2}-\d{2}$/.test(String(o.reportDay || '')) ? o.reportDay : '';
    const firstHub = ev.find(atHubEv).ts, lastMiss = ev.filter(e => isMiss(e) && e.ts >= firstHub).pop();
    const dayStart = rep ? Date.UTC(+rep.slice(0, 4), +rep.slice(5, 7) - 1, +rep.slice(8, 10)) / 1000 - off : dayOf((lastMiss || ev[ev.length - 1]).ts);
    const from = dayStart - (24 - o.atFromHour) * 3600, to = dayStart + 86400 - 1;
    info.dayStart = dayStart; info.atFrom = from; info.atTo = to;
    // Chegada: de trás para frente, o último evento no hub até o fim da janela e, dele para trás, o início desse trecho.
    let k = -1;
    for (let i = ev.length - 1; i >= 0; i--) if (ev[i].ts <= to && atHubEv(ev[i])) { k = i; break; }
    if (k < 0) { info.notes.push(`Sem passagem pelo ${o.stationName} até o dia do relatório`); setDamage(from, to); return info; }
    while (k > 0 && (atHubEv(ev[k - 1]) || !ev[k - 1].station)) k--;
    while (!atHubEv(ev[k])) k++;
    const arrival = ev[k];
    info.arrival = { ts: arrival.ts, status: arrival.status, message: arrival.message };

    const dm = ts => { const d = new Date((ts + off) * 1000); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
    const misses = ev.filter(e => e.ts >= Math.max(arrival.ts, from) && e.ts <= to && isMiss(e));
    const missing = misses[0];
    if (!missing) {
      const outros = ev.filter(e => e.ts >= arrival.ts && isMiss(e));
      info.notes.push('Sem missing no dia' + (outros.length ? ` · missing em outro dia: ${[...new Set(outros.map(e => dm(e.ts)))].join(', ')}` : ''));
      setDamage(from, to); return info;
    }
    info.missing = { ts: missing.ts, status: missing.status, operator: missing.operator };
    setDamage(from, to);
    if (info.damage) return info;

    const ats = ev.filter(e => AT_RE.test(e.message) && (ST.at.includes(e.status) || AT_TEXT_RE.test(e.message)))
      .map(e => ({ ...e, code: e.message.match(AT_RE)[1] }));
    const describe = at => {
      const same = ats.filter(x => x.code === at.code);
      const from = same[0].ts, last = same[same.length - 1].ts;
      const next = ats.find(x => x.code !== at.code && x.ts > last);
      const d = ev.find(e => e.status === ST.delivering && e.ts >= from && e.ts <= last + o.driverWindowSec && DRIVER_RE.test(e.message));
      const m = d && d.message.match(DRIVER_RE);
      // Transferência (status 420): a mensagem traz o ID em notação científica; o ID certo está em operator "[ID]NOME".
      const transfers = !d ? [] : ev.filter(e => e.status === ST.transfer && e.ts >= d.ts && (!next || e.ts < next.ts))
        .map(e => { const t = e.operator.match(/^\[(\d+)\]\s*(.*)$/); return t ? { id: t[1], name: t[2].trim(), ts: e.ts } : null; })
        .filter(Boolean);
      // Gaiola: nos eventos da própria AT; senão, nos eventos seguintes até a próxima AT (ou até o fim da janela do motorista).
      const until = next ? next.ts : last + o.driverWindowSec;
      const cage = (same.find(x => x.cage) || ev.find(e => e.cage && e.ts >= from && e.ts < until) || {}).cage || '';
      return { code: at.code, ts: from, station: same[0].station, cage,
        driver: m ? { id: m[1], name: m[2].trim(), ts: d.ts } : null, transfers };
    };
    const dmh = ts => { const d = new Date((ts + off) * 1000), p = n => String(n).padStart(2, '0'); return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
    const fromTxt = `${String(o.atFromHour).padStart(2, '0')}:00 do dia anterior`;
    // Só conta AT feita no hub. AT de outra estação (ex.: XPT_GO_Crixás) indica que o pacote é daquele XPT, não do hub.
    const atHub = x => x.station === o.stationName || x.stationId === o.stationId;
    const hubAts = ats.filter(atHub), others = ats.filter(x => !atHub(x));
    const other = others.filter(x => x.ts >= missing.ts)[0] || others[others.length - 1];
    if (other) info.otherAt = { code: other.code, ts: other.ts, station: other.station };
    const before = hubAts.filter(x => x.ts < missing.ts && x.ts >= from).pop();
    if (misses.length > 1) info.notes.push(`${misses.length} missings no dia; usado o primeiro (${dmh(missing.ts)})`);
    if (before) info.atBefore = describe(before);
    else {
      info.noAtToday = true;
      const old = hubAts.filter(x => x.ts < from).pop();
      if (old) info.lastOldAt = { code: old.code, ts: old.ts };
      info.notes.push(`Sem AT no dia (desde ${fromTxt})` + (old ? ` · última AT: ${old.code} em ${dm(old.ts)}` : ''));
      if (info.otherAt) info.notes.push(`Pacote de outro XPT: ${info.otherAt.station} (AT ${info.otherAt.code} em ${dm(info.otherAt.ts)})`);
    }
    return info;
  }

  // Uma linha da tabela de resultado. atDetail = resposta do detalhe da AT anterior (assignment_task/detail):
  // traz a gaiola (corridor_cage) e o motorista (driver_id / driver_name) da AT, sem precisar inferir.
  function rowOf(code, info, atDetail, atError) {
    const at = info.atBefore;
    const notes = info.notes.slice();
    let cage = '', driverId = '', driverName = '';
    if (at && atDetail) {
      cage = String(atDetail.corridor_cage || '').trim();
      driverId = atDetail.driver_id ? String(atDetail.driver_id) : '';
      driverName = String(atDetail.driver_name || '').trim();
      if (!cage) notes.push('AT sem gaiola');
      if (!driverId && !driverName) notes.push('AT sem motorista atribuído');
    } else if (at) {
      if (atError) notes.push('Detalhe da AT indisponível: ' + atError);
      cage = at.cage || info.cageTop || '';
      if (at.driver) { driverId = at.driver.id; driverName = at.driver.name; notes.push('Motorista vinculado à AT por proximidade de horário'); }
      else if (!atError) notes.push('Motorista da AT não encontrado');
      if (at.transfers.length) notes.push('Transferido para ' + at.transfers.map(t => `[${t.id}] ${t.name}`).join(' → '));
    }
    return {
      code,
      missingOperator: info.missing ? stripId(info.missing.operator) : '',
      missingTs: info.missing ? info.missing.ts : null,
      // Avaria: motivo como veio no rastreio (vazio = não é avaria) e quem registrou.
      damage: info.damage ? info.damage.reason : '',
      damageOperator: info.damage ? stripId(info.damage.operator) : '',
      noAt: !!info.missing && !at && !info.damage,
      // Estação da AT quando o pacote é de outro XPT (não do hub). Vazio = pacote do hub.
      xpt: !at && info.otherAt ? info.otherAt.station : '',
      atBefore: at ? at.code : '', cage, driverId, driverName,
      note: notes.join('; '),
    };
  }

  // Destino do pacote pelo Sort Code: o último trecho de "SOC-GO2--HUB-LGO-03--XPT-JRU-01" é "XPT-JRU-01";
  // "SOC-GO2--HUB-LGO-03" é "HUB-LGO-03"; só "SOC-GO2" (sem hub) não tem destino.
  function destOf(sortCode) {
    const parts = String(sortCode || '').split('--').map(x => x.trim()).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 1] : '';
  }

  // Quem recebeu o pacote no hub: último evento "Pedido chegou ao Last Mile Hub" (LMHub_Recebido) na estação do hub
  // com operador de pessoa ("[Ops177146]NOME"). E-mails (sistema) não contam. Usado na tela Erros de piso.
  function receivers(resp, opts) {
    const o = { ...DEFAULTS, ...(opts || {}) };
    const atHub = e => e.station === o.stationName || e.stationId === o.stationId;
    return flatten(resp).filter(e => atHub(e) && (e.status === 10 || /chegou ao last mile hub|lmhub_recebido/i.test(e.message))
      && e.operator && !/@/.test(e.operator) && !/^system$/i.test(e.operator))
      .map(r => ({ name: stripId(r.operator), ts: r.ts, operator: r.operator }));
  }
  const receiver = (resp, opts) => receivers(resp, opts).pop() || null;
  // Avarias: quem recebeu o pacote PELA PRIMEIRA VEZ no hub. No rastreio (do mais antigo para o mais novo): o 1º evento
  // na estação do hub e, a partir dele, o 1º "LMHub_Recebido" ("Pedido chegou ao Last Mile Hub") no hub. O operador desse
  // recebimento é o responsável (ele deveria ter visto a avaria antes de receber). Sem passagem pelo hub ou sem
  // recebimento lá: null. Operador de sistema (e-mail) volta com system: true.
  const RECEIVED_RE = /lmhub_recebido|chegou ao last mile hub/i;
  function firstReceipt(resp, opts) {
    const o = { ...DEFAULTS, ...(opts || {}) };
    const atHub = e => e.station === o.stationName || e.stationId === o.stationId;
    const ev = flatten(resp);
    const k = ev.findIndex(atHub);
    if (k < 0) return null;
    const r = ev.slice(k).find(e => atHub(e) && (e.status === 10 || RECEIVED_RE.test(e.message) || RECEIVED_RE.test(e.statusText)));
    if (!r) return { hubTs: ev[k].ts, name: '', operator: '', ts: null, system: false };
    return { hubTs: ev[k].ts, name: stripId(r.operator), operator: r.operator, ts: r.ts, system: !r.operator || /@/.test(r.operator) || /^system$/i.test(r.operator) };
  }
  // Janela de recebimento do turno da noite: de "inicio" (HH:MM) da véspera até "fim" (HH:MM) do dia do erro (fuso do hub).
  // Recebido antes da janela = backlog; só depois da janela (ou nunca) = não recebido; dentro = operador do recebimento.
  // win: { inicio, fim, backlogAntes? }. Janela que vira a noite (inicio > fim) começa na véspera. Com backlogAntes,
  // backlog é só o que foi bipado antes desse horário do dia (entre ele e o início da janela = não recebido).
  function receiverInWindow(resp, dayIso, win, opts) {
    const o = { ...DEFAULTS, ...(opts || {}) };
    const off = o.tzOffsetMin * 60;
    const at = (iso, hhmm, plusDays = 0) => { const [y, m, d] = iso.split('-').map(Number), [h, mi] = hhmm.split(':').map(Number); return Date.UTC(y, m - 1, d + plusDays, h, mi) / 1000 - off; };
    const from = at(dayIso, win.inicio, win.inicio > win.fim ? -1 : 0), to = at(dayIso, win.fim);
    const backlogTo = win.backlogAntes ? at(dayIso, win.backlogAntes) : from;
    const all = receivers(resp, opts);
    const inside = all.filter(r => r.ts >= from && r.ts <= to).pop();
    if (inside) return { classe: 'etiq', ...inside, from, to };
    const before = all.filter(r => r.ts < backlogTo).pop();
    if (before) return { classe: 'backlog', ...before, from, to };
    const gap = all.filter(r => r.ts >= backlogTo && r.ts < from).pop();
    if (gap) return { classe: 'naorec', ...gap, from, to };
    return { classe: 'naorec', ...(all.filter(r => r.ts > to).pop() || {}), from, to };
  }

  return { DEFAULTS, CODE_RE, parseTable, receiver, receivers, firstReceipt, receiverInWindow, flatten, extract, rowOf, stripId, destOf };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ParcelCore;
else window.ParcelCore = ParcelCore;
