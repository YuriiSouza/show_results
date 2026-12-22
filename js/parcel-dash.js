// Gráficos do Parcel com estratificação (js/estrat.js): relatório de contagem, resultado do rastreio e histórico salvo.
// Só desenha: os dados, os filtros do relatório e a consulta ao SPX ficam em js/parcel.js.
window.ParcelDash = (() => {
  const H = window.Charts, U = window.Util, E = window.Estrat;
  const esc = H.esc;
  const { TZ, todayIso, brShort } = U;
  // Situação do pacote: [chave, rótulo, cor].
  const SIT = [['ok', 'Com AT no dia', '--good'], ['noat', 'Sem AT no dia', '--bad'], ['avaria', 'Avaria', '--s4'], ['xpt', 'Outro XPT', '--s2'], ['nomiss', 'Sem missing', '--muted']];
  const sitL = s => (SIT.find(x => x[0] === s) || ['', s])[1];
  // Campos de um pacote salvo na guia Parcel (c, s, op, mt, at, cage, dn, di, dest, dmg).
  const pkgDims = () => [
    { k: 's', l: 'Situação', order: SIT.map(x => x[1]), colors: Object.fromEntries(SIT.map(x => [x[1], x[2]])), get: x => sitL(x.s) },
    { k: 'op', l: 'Operador do missing', empty: 'Sem operador', get: x => x.op },
    { k: 'dn', l: 'Motorista', empty: 'Sem motorista', get: x => x.dn },
    { k: 'cage', l: 'Gaiola', empty: 'Sem gaiola', get: x => x.cage },
    { k: 'letra', l: 'Letra da gaiola', fixed: true, empty: 'Sem gaiola', get: x => (/^([A-Z]{1,2})-?\d/i.exec(x.cage || '') || ['', ''])[1].toUpperCase() },
    { k: 'dest', l: 'Destino (outro XPT)', empty: 'Do hub', get: x => x.dest },
    { k: 'dmg', l: 'Tipo de avaria', empty: 'Sem avaria', get: x => x.dmg },
    { k: 'hora', l: 'Hora do missing', fixed: true, empty: 'Sem hora', get: x => (x.mt ? `${new Date(x.mt * 1000).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit' }).slice(0, 2)}h` : '') },
  ];
  const HIST_COR = ['s', 'letra', 'dmg'];
  const histDims = () => [...pkgDims(), { k: 'by', l: 'Salvo por', get: x => x.by }, ...E.timeDims()];

  // ---------- Relatório de contagem ----------
  const DASH_PREF = [/count type/i, /^destino$/i, /final status/i, /^operator$/i, /next step/i, /scanned status/i];
  const REP_CARDS = 4;   // rankings do relatório
  // Colunas que servem como categoria: nem data/hora, nem quase sem repetição.
  function repCols({ headers, distinct, rows }) {
    const isTime = c => { const v = distinct[c].slice(0, 20).map(x => x[0]).filter(Boolean); return v.length > 0 && v.filter(x => /\d{1,4}[\/-]\d{1,2}[\/-]\d{1,4}|\d{1,2}:\d{2}/.test(x)).length >= v.length * 0.6; };
    const ok = c => distinct[c] && distinct[c].length > 1 && !isTime(c) && distinct[c].length <= Math.max(2, rows.length * 0.7);
    const pref = DASH_PREF.map(re => headers.findIndex((h, i) => re.test(h) && ok(i))).filter(c => c >= 0);
    return [...new Set([...pref, ...headers.map((_, c) => c).filter(ok)])];
  }
  /** Relatório importado. O clique usa os filtros de coluna da própria tela (`setFilter(coluna, valores)`), que valem também para a consulta. */
  function report({ ui, kpis, grid, data, store, setFilter, redraw }) {
    const cols = repCols(data), dims = cols.map(c => ({ k: `c${c}`, l: data.headers[c], get: r => r[c] }));
    const raw = v => (v === E.VAZIO ? '' : v), f = {};
    Object.entries(data.filters).forEach(([c, s]) => { if (s.size) f[`c${c}`] = [...s].map(v => v || E.VAZIO); });
    store.f = f;
    // Os filtros moram no Parcel: depois do clique, o que mudou em store.f volta para lá.
    E.register('pcrel', { store, clear: () => { store.f = {}; }, redraw: () => { cols.forEach(c => setFilter(c, (store.f[`c${c}`] || []).map(raw))); redraw(); } });
    const view = data.view.map(i => data.rows[i]);
    if (!dims.length) { kpis.innerHTML = ui.kpi('Linhas', H.fmt.int(view.length)); grid.innerHTML = ''; return; }
    // Ranking de uma coluna ignora o filtro dela: parte das linhas da busca, não só das filtradas.
    const q = data.search.trim().toLowerCase(), base = q ? data.rows.filter(r => r[data.codeCol].toLowerCase().includes(q)) : data.rows;
    // Filtro numa coluna sem gráfico (ex.: data) também precisa valer nos rankings.
    const others = Object.entries(data.filters).filter(([c, s]) => s.size && !cols.includes(+c)), list = others.length ? base.filter(r => others.every(([c, s]) => s.has(r[c]))) : base;
    const main = E.rank(view, dims[0]);
    kpis.innerHTML = [ui.kpi('Linhas', H.fmt.int(view.length), [`<span>de ${H.fmt.int(data.rows.length)} no arquivo</span>`]),
      ...(main.length > 8 ? [] : main).slice(0, 5).map(([v, n]) => ui.kpi(esc(`${dims[0].l}: ${v}`), H.fmt.int(n), [`<span>${H.fmt.pct(n / (view.length || 1), 0)} das linhas filtradas</span>`]))].join('');
    const show = dims.slice(0, REP_CARDS), w = show.length === 1 ? 12 : show.length === 3 ? 4 : 6;
    grid.innerHTML = (dims.length > 1 ? E.crossCard('pcrel', { list: view, dims, row: dims[1].k, col: dims[0].k, unit: 'Pacotes' }) : '')
      + show.map((d, i) => ui.card('', esc(d.l), 'Clique para filtrar as linhas', { w, body: E.bars('pcrel', { list, dims, k: d.k, tone: i % 2 ? 2 : 1 }) })).join('');
  }

  // ---------- Resultado do rastreio ----------
  /** Cartões do resultado (sem clique: a tabela logo abaixo tem os filtros dela). items = pacotes no formato da guia Parcel. */
  function results({ ui, items, store, redraw }) {
    E.register('pcres', { store, redraw }); store.f = {};
    const dims = pkgDims(), ok = items.filter(x => x.s === 'ok'), xpt = items.filter(x => x.s === 'xpt'), op = items.filter(x => x.op);
    const card = (title, sub, list, k, tone, w = 4) => ui.card('', title, sub, { w, body: E.bars('pcres', { list, dims, k, tone, click: false }) });
    return E.crossCard('pcres', { list: items, dims, row: 'op', col: 's', unit: 'Pacotes', click: false })
      + card('Motorista', 'Pacotes com AT no dia', ok, 'dn', 1) + card('Gaiola', 'Pacotes com AT no dia', ok, 'cage', 2) + card('Operador do missing', 'Quem marcou o missing', op, 'op', 3)
      + (xpt.length ? card('Pacotes de outro XPT ou estação', 'Destino pelo Sort Code', xpt, 'dest', 5, 12) : '');
  }

  // ---------- Histórico ----------
  /** Pacotes do histórico que passam nos filtros do dashboard (a lista e a tabela da tela usam os mesmos). */
  const histFilter = (items, store) => E.filter(items, histDims(), store.f || {});
  /** Dashboard do histórico (HTML). Depois de pôr na tela, chamar `after()` para a evolução. */
  function hist({ ui, items, all, store, redraw }) {
    E.register('pchist', { store, redraw });
    const dims = histDims(), rg = ui.range(), to = rg.to > todayIso() && rg.from <= todayIso() ? todayIso() : rg.to;
    const bar = E.filterBar('pchist', { list: items, dims, quick: ['s', 'op', 'dn', 'cage'] });
    const L = E.filter(items, dims, store.f);
    if (!L.length) return { html: bar + ui.empty('Nenhum pacote com esses filtros.'), after() {} };
    const prev = E.prevList(all, { from: rg.from, to }), P = prev && E.filter(prev, dims, store.f);
    const n = (l, s) => l.filter(x => x.s === s).length, days = new Set(L.map(x => x.date)).size;
    const ops = E.rank(L.filter(x => x.op), dims[1]), pr = E.pareto(ops), noat = n(L, 'noat');
    const card = (k, title, sub, w, tone, list = items) => ui.card('', title, sub, { w, body: E.bars('pchist', { list, prev, dims, k, tone, better: k === 's' ? null : 'down' }) });
    const html = bar + `<div class="kpis">${[
        ui.kpi('Pacotes', H.fmt.int(L.length), [E.delta(L.length, P && P.length), `<span>${days} dia(s) salvos</span>`]),
        ui.kpi('Sem AT no dia', H.fmt.int(noat), [`<span class="pill ${noat ? 'bad' : 'good'}">${H.fmt.pct(noat / L.length, 0)} dos pacotes</span>`, E.delta(noat, P && n(P, 'noat'))]),
        ui.kpi('Com AT no dia', H.fmt.int(n(L, 'ok')), [`<span>${H.fmt.pct(n(L, 'ok') / L.length, 0)} saíram com motorista</span>`]),
        ui.kpi('Avarias', H.fmt.int(n(L, 'avaria')), [E.delta(n(L, 'avaria'), P && n(P, 'avaria')) || '<span>no rastreio</span>']),
        ui.kpi('Outro XPT', H.fmt.int(n(L, 'xpt')), ['<span>destino não é o hub</span>']),
        ui.kpi('Operadores envolvidos', H.fmt.int(ops.length), [ops.length ? `<span>${pr.n} concentra${pr.n === 1 ? '' : 'm'} ${H.fmt.pct(pr.share, 0)}</span>` : '']),
      ].join('')}</div>
      <div class="grid">
        ${ui.card('pcEvo', 'Evolução', rg.from === to ? brShort(to) : `${brShort(rg.from)} a ${brShort(to)}`, { w: 8, tools: E.colorPick('pchist', dims, HIST_COR, 's') })}
        ${card('s', 'Situação', 'Resultado do rastreio', 4, 1)}
        ${E.crossCard('pchist', { list: L, dims, row: 'op', col: 's', unit: 'Pacotes' })}
        ${card('dn', 'Motorista', 'Pacotes que saíram em AT', 4, 1, items.filter(x => x.dn))}
        ${card('cage', 'Gaiola', 'De onde o pacote saiu', 4, 2, items.filter(x => x.cage))}
        ${card('hora', 'Hora do missing', 'Quando foi marcado', 4, 3, items.filter(x => x.mt))}
      </div>`;
    return { html, after: () => E.evolution('pchist', 'pcEvo', { list: L, all: items, dims, keys: HIST_COR, def: 's', from: rg.from, to, only: items.map(x => x.date) }) };
  }
  /** Barrinha com a composição das situações de um operador ({ok, noat, …}). */
  const composition = o => E.parts(SIT.map(([k, l, c]) => [l, o[k] || 0, c]));
  return { report, results, hist, histFilter, composition };
})();
