// Parte de baixo da Visão geral: semáforo das metas, gráficos e resumo do período por área. Saiu do js/app.js.
// As regras (metrics, value, previous, lights, posted) não usam a tela e são testadas em test/visao.test.js.
const VisaoDash = (() => {
  const U = (typeof window !== 'undefined' && window.Util) || require('./util.js');
  const E = (typeof window !== 'undefined' && window.Estrat) || require('./estrat.js');
  const SPARK_W = 96, SPARK_H = 24;   // mini-gráfico do resumo, em px
  const TICK_MAX = 22;                // meia largura máxima do traço do projetado, em px
  const PREV_MIN = 0.5;               // só compara se o período anterior tiver ao menos metade dos dias lançados do atual
  const PP_MIN = 0.0005;              // diferença menor que 0,05 ponto conta como "igual"

  const iso = d => d.split('/').reverse().join('-');
  // Dia lançado: tem volume ou gente presente. As fórmulas deixam 0 nos dias futuros, que não podem entrar na média.
  const posted = (m, k) => (m.rec.total[k] || 0) > 0 || (m.hc.total.presente[k] || 0) > 0;

  /** Indicadores do resumo, por área. kind: sum (soma), avg (média dos dias com valor), ratio (soma ÷ soma nos dias com os dois). */
  function metrics(m) {
    const t = m.hc.total, r = m.rec, v = m.rev, tr = m.tr, ppl = m.phd.people.map((p, i) => (p || 0) + (m.phd.dw[i] || 0));
    const sum = (l, a, better = null) => ({ l, kind: 'sum', a, better, fmt: 'int' });
    return [
      { title: 'Recebimento', tab: 'recebimento', rows: [
        sum('Volume', r.total), sum('Vol projetado', r.projetado),
        { l: '% do projetado', kind: 'ratio', a: r.total, b: r.projetado, better: 'up', fmt: 'pct' },
        sum('Packed XPT', r.packedXpt)] },
      { title: 'Pessoas', tab: 'pessoas', rows: [
        { l: 'HC presente (média)', kind: 'avg', a: m.hc.presente, pos: true, better: null, fmt: 'int' },
        sum('ABS', t.abs, 'down'), { l: '% ABS', kind: 'ratio', a: t.abs, b: t.presente, better: 'down', fmt: 'pct' },
        sum('DW', t.diaristas), { l: '% DW', kind: 'ratio', a: t.diaristas, b: t.presente, better: null, fmt: 'pct' },
        { l: 'PHD', kind: 'ratio', a: r.total, b: ppl, better: 'up', fmt: 'int' }] },
      { title: 'Transporte', tab: 'transporte', rows: [
        sum('Rotas', tr.rotas), sum('ATs no piso', tr.ats, 'down'),
        { l: 'SPR (média)', kind: 'avg', a: tr.spr, pos: true, better: null, fmt: 'dec' },
        { l: 'DS (média)', kind: 'avg', a: tr.ds, better: 'up', fmt: 'pct2' },
        { l: 'DS D0 (média)', kind: 'avg', a: tr.dsD0, better: 'up', fmt: 'pct2' }] },
      { title: 'Reversa e avarias', tab: 'reversa', rows: [
        sum('On Hold', v.onHold, 'down'), sum('Retorno SOC', v.retornoSoc),
        sum('Avaria HUB', v.avariaHub, 'down'), sum('Avaria SOC', v.avariaSoc, 'down'), sum('Avaria XPT', v.avariaXpt, 'down')] },
    ];
  }
  /** Valor de um indicador nos dias `days` (índices do modelo); null sem lançamento. */
  function value(x, days) {
    const on = days.filter(k => x.a[k] != null && (x.kind !== 'ratio' || (x.b[k] > 0 && (x.fmt !== 'int' || x.a[k] > 0))) && (!x.pos || x.a[k] > 0));
    if (!on.length) return null;
    const s = on.reduce((t, k) => t + x.a[k], 0);
    return x.kind === 'sum' ? s : x.kind === 'avg' ? s / on.length : s / on.reduce((t, k) => t + x.b[k], 0);
  }
  /** Dias do período anterior do mesmo tamanho, ou null quando não há histórico suficiente. */
  function previous(m, days) {
    const n = days.length, from = days[0] - n;
    if (!n || from < 0) return null;
    const prev = days.map(k => k - n), on = l => l.filter(k => posted(m, k)).length;
    return on(prev) && on(prev) >= on(days) * PREV_MIN ? prev : null;
  }
  /** Valor para comparar períodos: o que soma vira média por dia lançado (mês em andamento não "cai" por ter menos dias). */
  function rate(m, x, days) {
    const v = value(x, days);
    return x.kind === 'sum' && v != null ? v / (days.filter(k => posted(m, k)).length || 1) : v;
  }
  /** Semáforo: cada meta por dia (período longo: por semana ou mês). tone: good | warn | bad. */
  function lights(m, days, meta, phdState) {
    const by = {};
    metrics(m).forEach(g => g.rows.forEach(x => { by[x.l] = x; }));
    const B = E.buckets(iso(m.dates[days[0]]), iso(m.dates[days[days.length - 1]]));
    const groups = B.keys.map(k => ({ k, days: days.filter(i => B.keyOf(iso(m.dates[i])) === k) }));
    const row = (l, goal, x, tone, show) => {
      const cells = groups.map(g => { const v = value(x, g.days); return { k: g.k, v, tone: v == null ? null : tone(v, g.days), show: v == null ? '' : show(v) }; });
      const on = cells.filter(c => c.tone);
      return { l, goal, cells, on: on.length, ok: on.filter(c => c.tone === 'good').length, bad: on.filter(c => c.tone === 'bad').length };
    };
    const min = g => v => (v >= g ? 'good' : 'bad'), n1 = v => (Math.floor(v * 1000 + 1e-9) / 10).toLocaleString('pt-BR');
    const p0 = v => Math.round(v * 100) + '%';
    const rows = [
      row('% do projetado', `≥ ${p0(meta.aderenciaMin)}`, by['% do projetado'], min(meta.aderenciaMin), v => String(Math.floor(v * 100 + 1e-9))),
      row('% ABS', `≤ ${p0(meta.absMax)}`, by['% ABS'], v => (v <= meta.absMax ? 'good' : 'bad'), v => (Math.max(0, Math.ceil(v * 1000 - 1e-9)) / 10).toLocaleString('pt-BR')),
      row('PHD', `≥ ${meta.phd}`, by.PHD, (v, ds) => phdState(Math.round(v), ds.reduce((s, k) => s + (m.phd.dw[k] || 0), 0)), v => String(Math.round(v))),
      row('DS', `≥ ${p0(meta.dsMin)}`, by['DS (média)'], min(meta.dsMin), n1),
      row('DS D0', `≥ ${p0(meta.dsD0Min)}`, by['DS D0 (média)'], min(meta.dsD0Min), n1),
    ];
    return { unit: B.unit, keys: B.keys, label: B.label, rows };
  }

  // ---------- Tela ----------
  const esc = U.escHtml, FORA = { bad: 'fora da meta', good: 'na meta', warn: 'atenção' };
  const show = (f, x, v) => (x.fmt === 'pct2' ? f.pct(v, 2) : f[x.fmt](v));
  function spark(vals) {
    const on = vals.map((v, i) => [i, v]).filter(p => p[1] != null);
    if (on.length < 2) return '<span></span>';
    const lo = Math.min(...on.map(p => p[1])), hi = Math.max(...on.map(p => p[1])), n = vals.length - 1;
    const xy = ([i, v]) => [(3 + i / n * (SPARK_W - 6)).toFixed(1), (hi === lo ? SPARK_H / 2 : SPARK_H - 3 - (v - lo) / (hi - lo) * (SPARK_H - 6)).toFixed(1)];
    const pts = on.map(xy), end = pts[pts.length - 1];
    return `<svg class="vg-spark" viewBox="0 0 ${SPARK_W} ${SPARK_H}" aria-hidden="true"><polyline points="${pts.map(p => p.join(',')).join(' ')}"/><circle cx="${end[0]}" cy="${end[1]}" r="2.5"/></svg>`;
  }
  // Percentual compara em pontos ("▼ 1,2 p.p."): "▼ 1%" de um DS de 98% confundiria.
  function change(x, cur, prev) {
    if (!x.fmt.startsWith('pct')) return E.delta(cur, prev, x.better);
    if (cur == null || prev == null) return '';
    const d = cur - prev;
    if (Math.abs(d) < PP_MIN) return '<span class="es-delta">=</span>';
    const cls = !x.better ? '' : (d > 0) === (x.better === 'up') ? 'good' : 'bad';
    return `<span class="es-delta ${cls}">${d > 0 ? '▲' : '▼'} ${Math.abs(d * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} p.p.</span>`;
  }
  function lightsCard(ui, L) {
    const un = { dia: ['dia', 'dias'], semana: ['semana', 'semanas'], mes: ['mês', 'meses'] }[L.unit];
    const head = k => (L.unit === 'dia' ? `${k.slice(8)}<small>${U.DIAS_SEMANA[new Date(k + 'T12:00').getDay()]}</small>` : esc(L.label(k)));
    const rows = L.rows.filter(r => r.on);
    const body = !rows.length ? '<div class="chart-empty vg-none">Sem valores lançados neste período</div>'
      : `<div class="table-wrap full vg-wrap"><table class="es-heat vg-lights"><thead><tr><th class="left">Meta</th>${L.keys.map(k => `<th>${head(k)}</th>`).join('')}<th>Na meta</th></tr></thead>
      <tbody>${rows.map(r => `<tr><th class="left">${r.l} <small>${r.goal}</small></th>${r.cells.map(c =>
        `<td class="${c.tone || 'zero'}" title="${esc(`${r.l} · ${L.label(c.k)}: ${c.tone ? `${c.show} (${FORA[c.tone]})` : 'sem lançamento'}`)}">${c.tone ? c.show : '·'}</td>`).join('')}
        <td class="es-tot"><b>${r.ok}</b> <small>de ${r.on}</small></td></tr>`).join('')}</tbody></table></div>`;
    const worst = [...rows].sort((a, b) => b.bad / b.on - a.bad / a.on)[0];
    const sub = worst && worst.bad ? `Mais fora da meta: <b>${worst.l}</b>, em ${worst.bad} de ${worst.on} ${worst.on === 1 ? un[0] : un[1]}` : rows.length ? 'Nenhum indicador no vermelho' : '';
    return ui.card('ovMetas', `Metas ${L.unit === 'dia' ? 'dia a dia' : `por ${un[0]}`}`, sub, { w: 12, body });
  }
  function groupCard(ui, m, g, days, prev, ref) {
    const f = window.Charts.fmt;
    return ui.card('', g.title, '', { w: 6, tools: `<button class="tool" data-rv-goto="${g.tab}">Ver detalhes</button>`, body: `<div class="table-wrap full"><table class="vg-sum">
      <thead><tr><th>Indicador</th><th class="vg-sp"></th><th>Período</th><th>${prev ? 'vs. anterior' : ''}</th><th>${esc(String(m.dates[ref] || '').slice(0, 5))}</th></tr></thead>
      <tbody>${g.rows.map(x => `<tr><td>${x.l}</td><td class="vg-sp">${spark(days.map(k => (posted(m, k) ? value(x, [k]) : null)))}</td><td><b>${show(f, x, value(x, days))}</b></td>
        <td>${prev ? change(x, rate(m, x, days), rate(m, x, prev)) : ''}</td><td>${show(f, x, value(x, [ref]))}</td></tr>`).join('')}</tbody></table></div>` });
  }
  /** HTML da parte de baixo. ctx: {ui: {card, meta}, model, days (índices), ref (dia de referência), phdState}. */
  function html({ ui, model: m, days, ref, phdState }) {
    const prev = previous(m, days), proj = days.filter(k => m.rec.total[k] && m.rec.projetado[k]);
    const low = proj.filter(k => m.rec.total[k] / m.rec.projetado[k] < ui.meta.aderenciaMin).length;
    return `<div class="grid vg">
      ${lightsCard(ui, lights(m, days, ui.meta, phdState))}
      ${ui.card('ovVolume', 'Volume real × projetado', proj.length ? `Traço = projetado · ${low} de ${proj.length} ${proj.length === 1 ? 'dia' : 'dias'} abaixo de ${Math.round(ui.meta.aderenciaMin * 100)}%` : 'Recebimento total por dia', { w: 8 })}
      ${ui.card('ovDs', 'DS e DS D0', 'Linhas tracejadas = metas', { w: 4 })}
      ${ui.card('ovHc', 'HC presente por turno', 'Pessoas presentes (AM + PM)')}
      ${ui.card('ovInv', 'Inventário TDP por aging', 'Mais escuro = mais antigo')}
      <div class="vg-title"><h2>Resumo do período</h2><span>${prev ? 'Setas comparam com o período anterior do mesmo tamanho; o que soma é comparado pela média por dia lançado' : 'Sem histórico suficiente para comparar com o período anterior'}</span></div>
      ${metrics(m).map(g => groupCard(ui, m, g, days, prev, ref)).join('')}
    </div>`;
  }
  /** Desenha os gráficos, depois que o HTML está na tela. */
  function draw({ ui, model: m, days, labels, dsMin, aging }) {
    const H = window.Charts, f = H.fmt, sl = a => days.map(k => (a || [])[k]), n = days.length, meta = ui.meta;
    const tick = c => Math.max(2, Math.min(TICK_MAX, (c.chart.chartArea ? c.chart.chartArea.width : 0) / n / 2 - 2));   // meia largura do dia
    // O projetado é um traço por dia: como linha, os dias sem projeção (0 ou vazio) viravam quedas até o zero.
    H.render('ovVolume', { labels, datasets: [
      H.bar('Vol real', sl(m.rec.total), H.color(1)),
      H.line('Vol projetado', sl(m.rec.projetado).map(v => v || null), H.css('--text'), { showLine: false, pointStyle: 'line', pointRadius: tick, pointHoverRadius: tick, pointBorderColor: H.css('--text'), pointBorderWidth: 3, order: -1 }),
    ] });
    H.render('ovDs', { labels, refLegend: false, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), yMin: dsMin, yMax: 1, datasets: [
      H.line('DS', sl(m.tr.ds), H.color(2), { pointRadius: 2 }), H.line('DS D0', sl(m.tr.dsD0), H.color(1), { pointRadius: 2 }),
      H.ref('Meta DS', meta.dsMin, n, H.color(2)), H.ref('Meta D0', meta.dsD0Min, n, H.color(1)),
    ] });
    H.render('ovHc', { labels, stacked: true, totals: true, datasets: [H.bar('AM', sl(m.hc.am.presente), H.color(2)), H.bar('PM', sl(m.hc.pm.presente), H.color(1))] });
    aging('ovInv');
  }
  return { html, draw, metrics, value, previous, rate, lights };
})();
if (typeof window !== 'undefined') window.VisaoDash = VisaoDash;
if (typeof module !== 'undefined' && module.exports) module.exports = VisaoDash;
