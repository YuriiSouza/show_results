// Painéis regionais (lógica pura, sem tela): o analista copia a guia inteira de um painel regional no Google Sheets
// (Ctrl+A, Ctrl+C) e cola no app. Aqui o texto colado vira valores por hub e por dia, prontos para a guia Indicadores
// da planilha de cada hub. Roda no app (window.RegionalCore) e no Node (testes em test/).
//
// Painéis reconhecidos: Parcel Sweeper, Outra Rota, Leftover, Tempo de conferência/ociosidade, Produtividade, Auto Add,
// Expedição (Ops clock), Aging do inventário (>24 h) e o Painel HSE (SPI, DDS, ginástica, cuidado ativo, safety walk, OPA).
const RegionalCore = (() => {
  // ---------- Texto ----------
  const norm = v => String(v == null ? '' : v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9%/>]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Colagem do Google Sheets = valores separados por tabulação (célula com quebra de linha vem entre aspas).
  function tsv(text) {
    text = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && cell === '') q = true;
      else if (ch === '\t') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(c => c.trim()));
  }

  // ---------- Números ----------
  const EMPTY = /^(-|—|–|n\/a|#n\/a|#div\/0!|#ref!|#value!)?$/i;
  // "67.08%" / "0,80%" -> 0.6708 / 0.008. "2.5" / "1.234,5" / "1,234.5". "-" ou vazio -> null.
  function num(raw) {
    let s = String(raw == null ? '' : raw).replace(/[\s ]/g, '').replace(/[^\d.,%\-+]/g, '');
    if (EMPTY.test(s) || !/\d/.test(s)) return null;
    const pct = s.endsWith('%');
    s = s.replace(/%/g, '');
    const dot = s.lastIndexOf('.'), com = s.lastIndexOf(',');
    if (dot >= 0 && com >= 0) s = dot > com ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if (com >= 0) s = /^-?\d{1,3}(,\d{3})+$/.test(s) && !pct ? s.replace(/,/g, '') : s.replace(',', '.');
    const n = Number(s);
    if (!isFinite(n)) return null;
    return pct ? Math.round(n * 1e4) / 1e6 : n;
  }
  // "0:21:14" -> 1274 s · "5:49" -> 349 min (horário do dia). "0:00" vale como vazio quando zeroIsEmpty.
  function dur(raw) {
    const m = String(raw || '').trim().match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
    if (!m) return null;
    return +m[1] * 3600 + +m[2] * 60 + (m[3] ? +m[3] : 0);
  }
  function clock(raw, zeroIsEmpty = true) {
    const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!m) return null;
    const v = +m[1] * 60 + +m[2];
    return zeroIsEmpty && v === 0 ? null : v;
  }
  // "16738 / 1831" -> [16738, 1831]
  const pair = raw => String(raw || '').split('/').map(x => num(x));

  // ---------- Datas ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
  };
  const year4 = y => (y < 100 ? 2000 + y : y);
  // Cabeçalho de coluna no formato brasileiro (08/12/2026) -> ISO.
  function brDate(raw) {
    const m = String(raw || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return m ? iso(+m[3], +m[2], +m[1]) : null;
  }
  // Campo "Data:" do painel: "2026-12-08", "12/8/2026" (planilha em formato americano), "12/08/26"...
  // Devolve as leituras possíveis (dia/mês e mês/dia) para escolher a que bate com as colunas do painel.
  function fieldDates(raw) {
    const s = String(raw || '').trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return [iso(+m[1], +m[2], +m[3])].filter(Boolean);
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:\s|$)/);
    if (!m) return [];
    const a = +m[1], b = +m[2], y = year4(+m[3]);
    return [...new Set([iso(y, a, b), iso(y, b, a)].filter(Boolean))];   // mês/dia primeiro (formato da planilha)
  }

  // ---------- Hubs ----------
  // Código do hub: "HUB-LGO-03" -> "LGO03" (o ID do hub no app).
  const codeId = raw => { const m = String(raw || '').trim().toUpperCase().match(/^HUB-([A-Z]{2,4})-(\d{1,3})$/); return m ? m[1] + m[2] : ''; };
  const isHubName = raw => /^lm\s*hub[\s_]/i.test(String(raw || '').trim());
  const nameKey = raw => norm(raw).replace(/ /g, '');

  // ---------- Painéis ----------
  // col: [chave, rótulos aceitos (normalizados, igualdade exata), tipo, n-ésima ocorrência (padrão 1)]
  // tipo: pct · num · int · dur (segundos) · clock (minutos do dia) · pair (dois números "a / b")
  const PANELS = [
    { id: 'hse', title: 'Painel HSE', test: t => /\bspi\b/.test(t) && /safety walk/.test(t), hse: true, cols: [
      ['spi', ['spi'], 'pct'], ['dds', ['dds'], 'pct'], ['gl', ['ginastica laboral'], 'pct'], ['ca', ['cuidado ativo'], 'pct'],
      ['sw', ['safety walk'], 'pct'], ['opa', ['opa qtd', 'opa'], 'int'], ['opaRes', ['resolucao opas', 'resolucao opa'], 'pct']] },
    { id: 'sweeper', title: 'Parcel Sweeper (% inventário realizado)', test: t => /parcel sweeper|inventario realizado/.test(t), dated: 'pct' },
    { id: 'outraRota', title: 'Outra Rota', test: t => /outra rota/.test(t), dated: 'pct' },
    { id: 'aging24', title: 'Aging do inventário (> 24 h)', test: t => /aging inventario|acima de 24/.test(t), dated: 'pct', volume: true },
    { id: 'leftover', title: 'Leftover', test: t => /leftover/.test(t), cols: [
      ['meta', ['meta hubee'], 'pct'], ['pct', ['leftover %'], 'pct'], ['qtd', ['leftover'], 'int'], ['ib', ['leftover ib'], 'int'], ['ob', ['leftover ob'], 'int'],
      ['arrived', ['arrived'], 'int'], ['transported', ['transported'], 'int'], ['received', ['received'], 'int'],
      [['assigning', 'assigned'], ['assigning/ assigned', 'assigning/assigned', 'assigning / assigned'], 'pair'],
      [['packing', 'packed'], ['packing / packed', 'packing/packed', 'packing/ packed'], 'pair'],
      ['nonRouted', ['non routed'], 'pct'], ['hubMissing', ['hub missing'], 'pct'], ['returnedOnHold', ['returned onhold total', 'returned onhold'], 'pct']] },
    { id: 'conf', title: 'Tempo de conferência e ociosidade', test: t => /tempo de conferencia|ociosidade/.test(t), cols: [
      ['giro', ['giro de at'], 'num'], ['tempo', ['tempo medio'], 'dur'], ['deslocamento', ['deslocamento ate bancada'], 'dur'],
      ['operacao', ['operacao em bancada'], 'dur'], ['setup', ['setup de gaiola'], 'dur'], ['auditoria', ['auditoria de pacotes'], 'dur'],
      ['finalizacao', ['tempo ate finalizacao'], 'dur'], ['ociosidade', ['ociosidade sem driver', 'ociosidade'], 'dur'], ['pacMin', ['pacotes / minuto', 'pacotes/minuto', 'pacotes minuto'], 'num']] },
    { id: 'prod', title: 'Produtividade LM', test: t => /produtividade/.test(t) && /\bphd\b/.test(t), cols: [
      ['meta', ['meta'], 'num'], ['phd', ['phd'], 'num'], ['dw', ['dw %'], 'pct'], ['aderDw', ['ader dw %'], 'pct'], ['phdRec', ['phd rec'], 'num']] },
    { id: 'autoAdd', title: 'Auto Add', test: t => /auto add/.test(t), cols: [
      ['pct', ['total'], 'pct'], ['pacotes', ['total pacotes'], 'int'], ['media7', ['aderencia'], 'pct']] },
    { id: 'exp', title: 'Expedição (Ops clock)', test: t => /ops clock|expedicao/.test(t), cols: [
      ['pct', ['expedicao'], 'pct'], ['amIni', ['inicio'], 'clock', 1], ['amFim', ['final'], 'clock', 1], ['pmIni', ['inicio'], 'clock', 2], ['pmFim', ['final'], 'clock', 2],
      ['setup', ['tempo de setup'], 'dur']] },
  ];
  const conv = (raw, type) => (type === 'pct' ? num(raw) : type === 'int' || type === 'num' ? num(raw) : type === 'dur' ? dur(raw) : type === 'clock' ? clock(raw) : null);

  // ---------- Leitura de uma colagem ----------
  // hubs: [{ id, names: [nome da estação, ...] }]. names: { nomeNormalizado: id } aprendidos de outros painéis.
  // Devolve { panel, title, date, dateOptions, week, rows: [{ hubId, label, code, name, values: [{ iso, path, v }] }],
  //           unmatched: [rótulos], learned: { nomeNormalizado: id }, warnings: [] }
  function parse(text, { hubs = [], names = {} } = {}) {
    const grid = tsv(text).filter(r => r.some(Boolean));
    const flat = norm(grid.map(r => r.join(' ')).join(' '));
    const panel = PANELS.find(p => p.test(flat));
    if (!panel) throw new Error('Não reconheci o painel. Copie a guia inteira (Ctrl+A, Ctrl+C) de um dos painéis regionais e cole aqui.');

    // Linhas de hub: código HUB-XXX-NN ou nome "LM Hub_..." em alguma célula.
    const hubCell = r => { const c = r.findIndex(x => codeId(x)); const n = r.findIndex(isHubName); return { c, n }; };
    const dataRows = grid.map((r, i) => ({ r, i, ...hubCell(r) })).filter(x => x.c >= 0 || x.n >= 0);
    if (!dataRows.length) throw new Error(`Achei o painel ${panel.title}, mas nenhuma linha de hub (código HUB-… ou nome LM Hub_…).`);
    const first = dataRows[0].i;

    // Cabeçalho: a linha acima dos dados com o título da coluna do hub; mais as linhas só de texto entre ela e os dados
    // (o Painel HSE tem os nomes dos indicadores numa segunda linha).
    let h = -1;
    for (let i = first - 1; i >= Math.max(0, first - 6); i--) if (grid[i].some(c => /^(hub|unidade|station_name|code|station_code|sort code)$/i.test(c))) { h = i; break; }
    if (h < 0) throw new Error('Não achei a linha de títulos das colunas acima dos hubs.');
    const textOnly = r => !r.some(c => num(c) != null && /\d/.test(c) && !brDate(c));
    const headRows = [grid[h], ...grid.slice(h + 1, first).filter(textOnly)];
    const width = Math.max(...grid.slice(h, first + 1).map(r => r.length), ...dataRows.map(x => x.r.length));
    // Títulos de cada coluna em cada linha de cabeçalho (célula mesclada fica só na primeira coluna da mescla).
    const labels = Array.from({ length: width }, (_, c) => headRows.map(r => norm(r[c] || '')).filter(Boolean));

    // Datas: campo "Data:" (pode haver mais de um) e colunas com data no cabeçalho ou logo acima.
    const fields = [];
    grid.slice(0, first).forEach(r => r.forEach((c, k) => { if (/^data:?$/i.test(c)) { const v = r.slice(k + 1).find(Boolean); if (v) fields.push(v); } }));
    const colDates = new Map();   // coluna -> ISO
    grid.slice(Math.max(0, h - 2), first).forEach(r => r.forEach((c, k) => { const d = brDate(c); if (d) colDates.set(k, d); }));
    const colIsos = [...new Set(colDates.values())];
    const cands = fields.flatMap(fieldDates);
    const isoFields = fields.filter(v => /^\d{4}-\d{2}-\d{2}/.test(v)).flatMap(fieldDates);
    const date = cands.find(d => colIsos.includes(d)) || isoFields[0] || (colIsos.length === 1 ? colIsos[0] : null) || cands[0] || null;
    const warnings = [];

    // HSE: a semana do painel ("Sem 49 (30/11 a 06/12)") dentro da largura da tabela; o mês, o número logo abaixo de "Mês".
    let week = null;
    if (panel.hse) {
      const lastCol = Math.max(...labels.map((l, k) => (l.length ? k : -1)));
      outer: for (const r of grid.slice(0, first)) for (let k = 0; k <= lastCol && k < r.length; k++) {
        const m = String(r[k]).match(/sem\.?\s*(\d{1,2})\s*\((\d{1,2})\/(\d{1,2})\s*a\s*(\d{1,2})\/(\d{1,2})\)/i);
        if (m) { week = { n: +m[1], from: [+m[2], +m[3]], to: [+m[4], +m[5]], label: r[k] }; break outer; }
      }
      if (!week) throw new Error('Painel HSE: não achei a semana (ex.: "Sem 49 (30/11 a 06/12)").');
    }

    // Colunas de cada indicador.
    const colOf = (alts, nth = 1) => { let seen = 0; for (let k = 0; k < labels.length; k++) if (labels[k].some(l => alts.includes(l)) && ++seen === nth) return k; return -1; };
    const specs = [];
    if (panel.dated) {
      // Uma coluna por dia (e, no aging, a coluna "Volume" logo depois de cada dia).
      colDates.forEach((d, k) => {
        specs.push({ k, iso: d, path: `reg.${panel.id}`, type: panel.dated });
        if (panel.volume && (labels[k + 1] || []).some(l => /volume/.test(l))) specs.push({ k: k + 1, iso: d, path: `reg.${panel.id}.vol`, type: 'int' });
      });
      if (!specs.length) throw new Error(`${panel.title}: não achei as colunas com as datas (ex.: 08/12/2026).`);
    } else {
      panel.cols.forEach(([key, alts, type, nth]) => {
        const k = colOf(alts, nth);
        if (k < 0) { warnings.push(`Coluna não encontrada: ${alts[0]}`); return; }
        specs.push({ k, key, type });
      });
      if (!specs.length) throw new Error(`${panel.title}: não achei as colunas dos indicadores.`);
    }

    // Data do HSE: o último dia da semana do painel (o ano vem da data de hoje ou da colagem).
    let hseIso = null;
    if (week) {
      const ref = date || new Date().toISOString().slice(0, 10);
      let y = +ref.slice(0, 4);
      if (week.to[1] === 12 && +ref.slice(5, 7) === 1) y--;          // semana de dezembro colada em janeiro
      hseIso = iso(y, week.to[1], week.to[0]);
    }
    const metaField = (() => { for (const r of grid.slice(0, first)) { const k = r.findIndex(c => /^meta:?$/i.test(c)); if (k >= 0) { const v = r.slice(k + 1).find(Boolean); const n = num(v); if (n != null) return n; } } return null; })();

    // Hubs: pelo código; sem código, pelo nome (estação cadastrada no hub ou aprendida de outro painel colado).
    const byName = new Map(Object.entries(names));
    hubs.forEach(hb => (hb.names || []).forEach(n => n && byName.set(nameKey(n), hb.id)));
    const known = new Set(hubs.map(hb => hb.id));
    const learned = {};
    const rows = [], unmatched = [], notRegistered = [];
    dataRows.forEach(({ r, c, n }) => {
      const code = c >= 0 ? r[c] : '', name = n >= 0 ? r[n] : '';
      let id = codeId(code);
      if (id && name) learned[nameKey(name)] = id;
      if (!id && name) id = byName.get(nameKey(name)) || '';
      if (!id) { unmatched.push(name || code); return; }                          // nome que o app ainda não conhece
      if (known.size && !known.has(id)) { notRegistered.push(id); return; }     // hub que não está cadastrado no app
      const values = [];
      const push = (isoD, path, v) => { if (v != null && isoD) values.push({ iso: isoD, path, v }); };
      if (panel.dated) specs.forEach(s => push(s.iso, s.path, conv(r[s.k], s.type)));
      else specs.forEach(s => {
        const base = panel.hse ? 'hse' : `reg.${panel.id}`, at = panel.hse ? hseIso : date;
        if (s.type === 'pair') { const [a, b] = pair(r[s.k]); push(at, `${base}.${s.key[0]}`, a); push(at, `${base}.${s.key[1]}`, b); }
        else push(at, `${base}.${s.key}`, conv(r[s.k], s.type));
      });
      if (metaField != null && !panel.hse) {
        const days = panel.dated ? [...new Set(specs.map(s => s.iso))] : [date];
        days.forEach(d => push(d, `reg.${panel.id}.meta`, metaField));
      }
      rows.push({ hubId: id, code, name, values });
    });
    if (!panel.dated && !panel.hse && !date) warnings.push('Não achei a data do painel (campo "Data:"). Escolha o dia antes de salvar.');
    return { panel: panel.id, title: panel.title, date: panel.hse ? hseIso : date, dateOptions: [...new Set([...cands, ...colIsos])].filter(Boolean),
      dated: !!panel.dated, week, rows, unmatched, notRegistered, learned, warnings };
  }

  // Troca o dia de um painel de dia único (quando a data detectada estiver errada).
  function withDate(res, isoD) {
    if (res.dated) return res;
    return { ...res, date: isoD, rows: res.rows.map(r => ({ ...r, values: r.values.map(v => ({ ...v, iso: isoD })) })) };
  }

  // ---------- O que mostrar (cada indicador: rótulo, tipo e se maior é melhor) ----------
  const KPIS = [
    { path: 'reg.sweeper', label: 'Parcel Sweeper', sub: '% do inventário realizado', type: 'pct', up: true },
    { path: 'reg.outraRota', label: 'Outra rota', sub: '% de pacotes de outra rota', type: 'pct', up: false, meta: 'reg.outraRota.meta' },
    { path: 'reg.leftover.pct', label: 'Leftover', sub: '% (S/XPT/SOC)', type: 'pct', up: false, meta: 'reg.leftover.meta', extra: [['reg.leftover.qtd', 'pacotes', 'int']] },
    { path: 'reg.conf.tempo', label: 'Tempo médio de conferência', sub: 'YMS', type: 'dur', up: false, extra: [['reg.conf.ociosidade', 'ociosidade', 'dur'], ['reg.conf.pacMin', 'pac/min', 'num']] },
    { path: 'reg.prod.phd', label: 'Produtividade (PHD)', sub: 'Produtividade LM', type: 'num', up: true, meta: 'reg.prod.meta', extra: [['reg.prod.dw', 'DW', 'pct']] },
    { path: 'reg.autoAdd.pct', label: 'Auto Add', sub: '% do dia', type: 'pct', up: true, extra: [['reg.autoAdd.media7', 'média 7 dias', 'pct']] },
    { path: 'reg.exp.pct', label: 'Expedição (Ops clock)', sub: '% no horário', type: 'pct', up: true, extra: [['reg.exp.amFim', 'fim onda AM', 'clock']] },
    { path: 'reg.aging24', label: 'Aging > 24 h', sub: '% do inventário', type: 'pct', up: false, meta: 'reg.aging24.meta', extra: [['reg.aging24.vol', 'pacotes', 'int']] },
  ];
  const HSE = [
    { path: 'hse.spi', label: 'SPI', type: 'pct' }, { path: 'hse.dds', label: 'DDS', type: 'pct' }, { path: 'hse.gl', label: 'Ginástica laboral', type: 'pct' },
    { path: 'hse.ca', label: 'Cuidado ativo', type: 'pct' }, { path: 'hse.sw', label: 'Safety Walk', type: 'pct' }, { path: 'hse.opa', label: 'OPA (qtd)', type: 'int' },
    { path: 'hse.opaRes', label: 'Resolução OPAs', type: 'pct' },
  ];
  const fmtDur = s => (s == null ? '—' : `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(Math.round(s % 60))}`);
  const fmtClock = m => (m == null ? '—' : `${pad(Math.floor(m / 60))}:${pad(Math.round(m % 60))}`);

  return { tsv, num, dur, clock, brDate, fieldDates, codeId, nameKey, parse, withDate, PANELS, KPIS, HSE, fmtDur, fmtClock };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = RegionalCore;
else window.RegionalCore = RegionalCore;
