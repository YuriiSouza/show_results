// Telas dos painéis regionais (os números que os analistas colam da planilha regional; ver js/regional.js).
// Duas visões com as mesmas abas: o hub escolhido (Qualidade → Painéis regionais), no tempo; e todos os hubs
// (Consolidado dos hubs), lado a lado. Abas: Visão geral · Leftover · Conferência · Produtividade · Expedição e Auto Add
// · Inventário e qualidade · HSE.
window.RegionalViews = (() => {
  const R = window.RegionalCore;
  const H = window.Charts;
  const esc = H.esc, f = H.fmt;
  const CT = () => window.Central;

  // ---------- Datas ----------
  const isoAdd = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const days = (from, to) => { const out = []; for (let d = from; d <= to; d = isoAdd(d, 1)) out.push(d); return out; };
  const br = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const brs = iso => br(iso).slice(0, 5);
  const weekTxt = iso => (iso ? `${brs(isoAdd(iso, -6))} a ${brs(iso)}` : '');

  // ---------- Campos gravados (rótulo, tipo, se maior é melhor, meta do painel ou faixa) ----------
  // th: [bom, atenção] para os indicadores sem meta no painel (maior é melhor).
  const FX = {
    'reg.sweeper': { l: 'Parcel Sweeper', s: '% do inventário realizado', t: 'pct', up: true, th: [0.95, 0.9] },
    'reg.outraRota': { l: 'Outra rota', s: '% de pacotes de outra rota', t: 'pct', up: false, meta: 'reg.outraRota.meta' },
    'reg.aging24': { l: 'Aging > 24 h', s: '% do inventário acima de 24 h', t: 'pct', up: false, meta: 'reg.aging24.meta' },
    'reg.aging24.vol': { l: 'Pacotes > 24 h', t: 'int', up: false },
    'reg.leftover.pct': { l: 'Leftover', s: '% (S/XPT/SOC)', t: 'pct', up: false, meta: 'reg.leftover.meta' },
    'reg.leftover.qtd': { l: 'Leftover (pacotes)', t: 'int', up: false },
    'reg.leftover.ib': { l: 'Leftover IB', t: 'int', up: false }, 'reg.leftover.ob': { l: 'Leftover OB', t: 'int', up: false },
    'reg.leftover.arrived': { l: 'Arrived', t: 'int' }, 'reg.leftover.transported': { l: 'Transported', t: 'int' }, 'reg.leftover.received': { l: 'Received', t: 'int' },
    'reg.leftover.assigning': { l: 'Assigning', t: 'int' }, 'reg.leftover.assigned': { l: 'Assigned', t: 'int' },
    'reg.leftover.packing': { l: 'Packing', t: 'int' }, 'reg.leftover.packed': { l: 'Packed', t: 'int' },
    'reg.leftover.nonRouted': { l: 'Non routed', t: 'pct', up: false }, 'reg.leftover.hubMissing': { l: 'Hub missing', t: 'pct', up: false },
    'reg.leftover.returnedOnHold': { l: 'Returned on hold', t: 'pct', up: false },
    'reg.conf.giro': { l: 'Giro de AT', t: 'num', up: true }, 'reg.conf.tempo': { l: 'Tempo médio de conferência', s: 'YMS, por AT', t: 'dur', up: false },
    'reg.conf.deslocamento': { l: 'Deslocamento até a bancada', t: 'dur', up: false }, 'reg.conf.operacao': { l: 'Operação em bancada', t: 'dur', up: false },
    'reg.conf.setup': { l: 'Setup de gaiola', t: 'dur', up: false }, 'reg.conf.auditoria': { l: 'Auditoria de pacotes', t: 'dur', up: false },
    'reg.conf.finalizacao': { l: 'Tempo até a finalização', t: 'dur', up: false }, 'reg.conf.ociosidade': { l: 'Ociosidade (sem driver)', t: 'dur', up: false },
    'reg.conf.pacMin': { l: 'Pacotes por minuto', t: 'num', up: true },
    'reg.prod.phd': { l: 'PHD', s: 'Produtividade LM', t: 'num', up: true, meta: 'reg.prod.meta' }, 'reg.prod.meta': { l: 'Meta PHD', t: 'num' },
    'reg.prod.dw': { l: 'DW', s: '% de diaristas', t: 'pct' }, 'reg.prod.aderDw': { l: 'Aderência DW', t: 'pct', up: true }, 'reg.prod.phdRec': { l: 'PHD recebimento', t: 'num', up: true },
    'reg.autoAdd.pct': { l: 'Auto Add', s: '% do dia', t: 'pct', up: true, th: [0.95, 0.9] }, 'reg.autoAdd.pacotes': { l: 'Auto Add (pacotes)', t: 'int' },
    'reg.autoAdd.media7': { l: 'Auto Add · média 7 dias', t: 'pct', up: true, th: [0.95, 0.9] },
    'reg.exp.pct': { l: 'Expedição (Ops clock)', s: '% no horário', t: 'pct', up: true, th: [0.98, 0.9] },
    'reg.exp.amIni': { l: 'Início onda AM', t: 'clock' }, 'reg.exp.amFim': { l: 'Fim onda AM', t: 'clock' }, 'reg.exp.pmIni': { l: 'Início onda PM', t: 'clock' }, 'reg.exp.pmFim': { l: 'Fim onda PM', t: 'clock' },
    'reg.exp.setup': { l: 'Tempo de setup', t: 'dur', up: false },
    'hse.spi': { l: 'SPI', t: 'pct', up: true, th: [0.9, 0.6] }, 'hse.dds': { l: 'DDS', t: 'pct', up: true, th: [0.9, 0.6] },
    'hse.gl': { l: 'Ginástica laboral', t: 'pct', up: true, th: [0.9, 0.6] }, 'hse.ca': { l: 'Cuidado ativo', t: 'pct', up: true, th: [0.9, 0.6] },
    'hse.sw': { l: 'Safety Walk', t: 'pct', up: true, th: [0.9, 0.6] }, 'hse.opa': { l: 'OPA (qtd)', t: 'int', up: true },
    'hse.opaRes': { l: 'Resolução OPAs', t: 'pct', up: true, th: [0.9, 0.6] },
  };
  const lab = p => (FX[p] || {}).l || p;
  const typ = p => (FX[p] || {}).t || 'num';
  function fmtv(v, t) {
    if (v == null || (typeof v === 'number' && isNaN(v))) return '—';
    return t === 'pct' ? f.pct(v, 2) : t === 'dur' ? R.fmtDur(v) : t === 'clock' ? R.fmtClock(v) : t === 'int' || Number.isInteger(v) ? f.int(v) : f.dec(v, v >= 100 ? 0 : 1);
  }
  const fmtp = (p, v) => fmtv(v, typ(p));
  // Formato de eixo dos gráficos.
  const axis = t => (t === 'pct' ? v => f.pct(v, 1) : t === 'dur' ? v => R.fmtDur(v) : t === 'clock' ? v => R.fmtClock(v) : v => f.int(v));
  // good / warn / bad pela meta do dia (quando há) ou pela faixa do indicador.
  function tone(p, v, meta) {
    const x = FX[p];
    if (!x || v == null) return '';
    if (meta != null && x.up != null) return (x.up ? v >= meta : v <= meta) ? 'good' : 'bad';
    if (x.th) return v >= x.th[0] ? 'good' : v >= x.th[1] ? 'warn' : 'bad';
    return '';
  }
  const pill = tn => (tn === 'good' ? '<span class="pill good">✓</span>' : tn === 'warn' ? '<span class="pill warn">●</span>' : tn === 'bad' ? '<span class="pill bad">⚠</span>' : '');
  const mean = a => { const v = a.filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const sum = a => { const v = a.filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) : null; };

  // ---------- Fonte de dados ----------
  // hubs: [{ h, get(iso, path) }]. Datas do período (filtro do topo).
  function source(hubs, rg) {
    const ds = days(rg.from, rg.to);
    const v = (x, d, p) => x.get(d, p);
    // Último dia do período com valor (de um hub ou de qualquer hub).
    const lastOf = (x, p) => { for (let i = ds.length - 1; i >= 0; i--) if (v(x, ds[i], p) != null) return ds[i]; return null; };
    const refDay = p => hubs.map(x => lastOf(x, p)).filter(Boolean).sort().pop() || null;
    const prevDay = (p, d) => { for (let i = ds.indexOf(d) - 1; i >= 0; i--) if (hubs.some(x => v(x, ds[i], p) != null)) return ds[i]; return null; };
    const at = (d, p) => hubs.map(x => (d ? v(x, d, p) : null));
    const meta = (x, d, p) => (FX[p] && FX[p].meta && d ? v(x, d, FX[p].meta) : null);
    // Dias do período em que algum hub tem algum dos caminhos.
    const daysWith = paths => ds.filter(d => hubs.some(x => paths.some(p => v(x, d, p) != null)));
    return { hubs, ds, v, lastOf, refDay, prevDay, at, meta, daysWith, rg };
  }

  // ---------- Componentes ----------
  const jobs = [];
  const chart = (id, spec) => jobs.push(() => H.render(id, spec));
  // Ranking em barras (HTML): rótulo · barra (com o traço da meta) · valor.
  function rank(items, p, { max, note } = {}) {
    const list = items.filter(x => x.v != null);
    if (!list.length) return '<div class="empty rk-empty">Sem dados no período.</div>';
    const up = FX[p] ? FX[p].up !== false : true;
    list.sort((a, b) => (up ? b.v - a.v : a.v - b.v));
    const top = max != null ? max : Math.max(...list.map(x => Math.max(x.v, x.meta || 0))) || 1;
    return `<div class="rk">${list.map((x, i) => {
      const tn = x.tone != null ? x.tone : tone(p, x.v, x.meta);
      const w = Math.max(0, Math.min(1, x.v / top)) * 100, m = x.meta != null ? Math.max(0, Math.min(1, x.meta / top)) * 100 : null;
      return `<div class="rk-row" title="${esc(x.title || '')}"><span class="rk-n">${i + 1}</span><span class="rk-l"><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>
        <span class="rk-t"><span class="rk-f ${tn}" style="width:${w}%"></span>${m != null ? `<span class="rk-m" style="left:${m}%" title="meta ${esc(fmtp(p, x.meta))}"></span>` : ''}</span>
        <span class="rk-v ${tn}">${esc(fmtp(p, x.v))}${x.extra ? `<small>${esc(x.extra)}</small>` : ''}</span></div>`;
    }).join('')}</div>${note ? `<div class="muted small rk-note">${note}</div>` : ''}`;
  }
  // Matriz de calor: linhas × colunas, cada célula com o seu tom.
  function heat(rows, cols, { first = 'Hub' } = {}) {
    if (!rows.length || !cols.length) return '<div class="empty">Sem dados no período.</div>';
    return `<div class="table-wrap full"><table class="pc-table hm"><thead><tr><th class="left">${esc(first)}</th>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>
      ${rows.map(r => `<tr class="${r.cls || ''}"><td class="left"><b>${esc(r.label)}</b>${r.sub ? ` <span class="muted small">${esc(r.sub)}</span>` : ''}</td>${r.cells.map(c => `<td class="hm-c ${c.tone || ''}" title="${esc(c.title || '')}">${c.v == null ? '<span class="muted">·</span>' : esc(c.txt)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
  }
  // Barras empilhadas horizontais (HTML): composição de um total (ex.: tempo de conferência por etapa).
  function stack(rows, parts, { pct = false, fmt = v => f.int(v) } = {}) {
    const ok = rows.filter(r => parts.some(([p]) => r.vals[p] != null));
    if (!ok.length) return '<div class="empty">Sem dados no período.</div>';
    const tot = r => parts.reduce((s, [p]) => s + (r.vals[p] || 0), 0);
    const top = pct ? 1 : Math.max(...ok.map(tot)) || 1;
    return `<div class="sb-legend">${parts.map(([p, l], i) => `<span><i class="sb-${i}"></i>${esc(l || lab(p))}</span>`).join('')}</div>
      <div class="sb">${ok.map(r => { const t = tot(r) || 1; return `<div class="sb-row"><span class="sb-l"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>
        <span class="sb-t">${parts.map(([p, l], i) => { const v = r.vals[p] || 0; const w = (pct ? v / t : v / top) * 100; return w > 0 ? `<span class="sb-${i}" style="width:${w}%" title="${esc(l || lab(p))}: ${esc(fmt(v))}${pct ? ` (${f.pct(v / t, 0)})` : ''}">${w > 13 ? esc(pct ? f.pct(v / t, 0) : fmt(v)) : ''}</span>` : ''; }).join('')}</span>
        <span class="sb-v">${esc(r.total != null ? r.total : fmt(tot(r)))}</span></div>`; }).join('')}</div>`;
  }
  // Linha do tempo do dia (0h–24h): ondas de expedição de cada hub (ou de cada dia).
  function gantt(rows) {
    const ok = rows.filter(r => r.segs.some(s => s.from != null && s.to != null));
    if (!ok.length) return '<div class="empty">Sem horários de expedição no período.</div>';
    const lo = Math.max(0, Math.floor(Math.min(...ok.flatMap(r => r.segs.filter(s => s.from != null).map(s => s.from))) / 60) - 1) * 60;
    const hi = Math.min(24, Math.ceil(Math.max(...ok.flatMap(r => r.segs.filter(s => s.to != null).map(s => Math.max(s.to, s.from)))) / 60) + 1) * 60;
    const pos = m => ((m - lo) / (hi - lo)) * 100;
    const ticks = []; for (let h = lo; h <= hi; h += 120) ticks.push(h);
    return `<div class="gt"><div class="gt-axis"><span></span><span class="gt-scale">${ticks.map(t => `<i style="left:${pos(t)}%">${String(t / 60).padStart(2, '0')}h</i>`).join('')}</span><span></span></div>
      ${ok.map(r => `<div class="gt-row"><span class="gt-l"><b>${esc(r.label)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span>
        <span class="gt-t">${ticks.map(t => `<i style="left:${pos(t)}%"></i>`).join('')}${r.segs.filter(s => s.from != null && s.to != null).map(s => `<span class="gt-s ${s.cls}" style="left:${pos(s.from)}%;width:${Math.max(0.8, pos(Math.max(s.to, s.from)) - pos(s.from))}%" title="${esc(s.title)}">${esc(s.txt || '')}</span>`).join('')}</span>
        <span class="gt-v">${r.value ? esc(r.value) : ''}</span></div>`).join('')}
      <div class="sb-legend"><span><i class="gt-am"></i>Onda AM</span><span><i class="gt-pm"></i>Onda PM</span></div></div>`;
  }
  // Nome da estação SPX do hub (ex.: LM Hub_GO_Anápolis); sem ela, o nome cadastrado.
  const hubName = h => ((h.cfg || {}).PARCEL || {}).stationName || h.nome || '';
  const sortCode = id => { const m = String(id).match(/^([A-Z]+)(\d+)$/); return m ? `HUB-${m[1]}-${m[2].padStart(2, '0')}` : id; };
  const sec = (title, sub = '') => `<div class="section-sub pc-sec rv-sec">${esc(title)}${sub ? ` <span class="muted small">· ${sub}</span>` : ''}</div>`;
  // Variação contra o dia anterior com dado (seta e cor pela direção boa do indicador).
  function delta(p, cur, prev, prevIso) {
    if (cur == null || prev == null) return '';
    const d = cur - prev, x = FX[p] || {};
    if (Math.abs(d) < 1e-9) return `<span class="muted">= ${brs(prevIso)}</span>`;
    const good = x.up == null ? null : x.up ? d > 0 : d < 0;
    const amt = typ(p) === 'pct' ? `${f.dec(Math.abs(d) * 100, 2)} p.p.` : typ(p) === 'dur' ? R.fmtDur(Math.abs(d)) : f.dec(Math.abs(d), Math.abs(d) >= 100 ? 0 : 1);
    return `<span class="delta ${d > 0 ? 'up' : 'down'} ${good == null ? '' : good ? 'rv-good' : 'rv-bad'}">${esc(amt)}</span><span class="muted">vs ${brs(prevIso)}</span>`;
  }

  // ---------- Abas ----------
  const TABS = [['geral', 'Visão geral'], ['left', 'Leftover'], ['conf', 'Conferência'], ['prod', 'Produtividade'], ['exp', 'Expedição e Auto Add'], ['inv', 'Inventário e qualidade'], ['hse', 'HSE']];
  const MAIN = ['reg.sweeper', 'reg.outraRota', 'reg.leftover.pct', 'reg.conf.tempo', 'reg.prod.phd', 'reg.autoAdd.pct', 'reg.exp.pct', 'reg.aging24'];
  const HSEP = R.HSE.map(x => x.path);
  const ls = { get(k, d) { try { const v = localStorage.getItem('hub.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hub.' + k, JSON.stringify(v)); } catch (e) { /* sem espaço */ } } };
  const tabsHtml = (cur, attr, extra = []) => `<div class="pc-tabs rv-tabs" role="tablist">${[...extra, ...TABS].map(([k, l]) => `<button role="tab" class="${k === cur ? 'active' : ''}" ${attr}="${k}">${esc(l)}</button>`).join('')}</div>`;

  // Tile de um indicador no dia de referência: todos os hubs (média) ou um hub.
  function tileAll(ctx, S, p, { agg = 'mean', label } = {}) {
    const d = S.refDay(p);
    if (!d) return ctx.kpi(esc(label || lab(p)), '—', ['<span>sem dado no período</span>']);
    const vals = S.at(d, p), val = agg === 'sum' ? sum(vals) : mean(vals);
    const pd = S.prevDay(p, d), pv = pd ? (agg === 'sum' ? sum(S.at(pd, p)) : mean(S.at(pd, p))) : null;
    const tones = S.hubs.map((x, i) => tone(p, vals[i], S.meta(x, d, p))).filter(Boolean);
    const ok = tones.filter(t => t === 'good').length;
    return ctx.kpi(esc(label || lab(p)), esc(fmtp(p, val)), [
      tones.length ? `<span class="pill ${ok === tones.length ? 'good' : ok >= tones.length / 2 ? 'warn' : 'bad'}">${ok} de ${tones.length} hub(s) ✓</span>` : '',
      `<span>${brs(d)} · ${agg === 'sum' ? 'soma' : 'média'} de ${vals.filter(v => v != null).length} hub(s)</span>`, delta(p, val, pv, pd)]);
  }
  function tileHub(ctx, S, p, { label } = {}) {
    const x = S.hubs[0], d = S.lastOf(x, p);
    if (!d) return ctx.kpi(esc(label || lab(p)), '—', ['<span>sem dado no período</span>']);
    const v = S.v(x, d, p), m = S.meta(x, d, p), tn = tone(p, v, m);
    const pd = S.prevDay(p, d), pv = pd ? S.v(x, pd, p) : null;
    const vals = S.ds.map(dd => S.v(x, dd, p)).filter(z => z != null);
    return ctx.kpi(esc(label || lab(p)), esc(fmtp(p, v)), [
      m != null ? `<span class="pill ${tn}">${tn === 'good' ? '✓' : '⚠'} meta ${esc(fmtp(p, m))}</span>` : tn ? pill(tn) : '',
      `<span>${brs(d)}${vals.length > 1 ? ` · média ${esc(fmtp(p, mean(vals)))}` : ''}</span>`, delta(p, v, pv, pd)]);
  }
  // Card do PERÍODO (Visão geral): média dos dias com valor no período, comparada com a média da meta nesses dias.
  function tilePeriod(ctx, S, p, { label } = {}) {
    const x = S.hubs[0], on = S.ds.filter(d => S.v(x, d, p) != null);
    if (!on.length) return ctx.kpi(esc(label || lab(p)), '—', ['<span>sem dado no período</span>']);
    const v = mean(on.map(d => S.v(x, d, p))), m = mean(on.map(d => S.meta(x, d, p))), tn = tone(p, v, m);
    return ctx.kpi(esc(label || lab(p)), esc(fmtp(p, v)), [
      m != null ? `<span class="pill ${tn}">${tn === 'good' ? '✓' : '⚠'} meta ${esc(fmtp(p, m))}</span>` : tn ? pill(tn) : '',
      `<span>média de ${on.length} ${on.length === 1 ? 'dia' : 'dias'} do período</span>`]);
  }
  // Ranking dos hubs num indicador (dia de referência), com a meta de cada hub.
  function rankAll(S, p, extra) {
    const d = S.refDay(p);
    return { d, html: rank(S.hubs.map(x => ({ label: x.h.id, sub: x.h.cidade || '', v: S.v(x, d, p), meta: S.meta(x, d, p), extra: extra ? extra(x, d) : '' })), p) };
  }
  // Matriz hubs × dias (todos os hubs) ou dias × um hub.
  function heatAll(S, p, maxDays = 31) {
    const ds = S.daysWith([p]).slice(-maxDays);
    return heat(S.hubs.filter(x => ds.some(d => S.v(x, d, p) != null)).map(x => ({ label: x.h.id, sub: '', cells: ds.map(d => { const v = S.v(x, d, p); return { v, txt: fmtp(p, v), tone: tone(p, v, S.meta(x, d, p)), title: `${x.h.id} · ${br(d)}` }; }) })), ds.map(brs));
  }
  function dayTable(S, paths) {
    const x = S.hubs[0], ds = S.daysWith(paths).reverse();
    return heat(ds.map(d => ({ label: br(d), sub: '', cells: paths.map(p => { const v = S.v(x, d, p); return { v, txt: fmtp(p, v), tone: tone(p, v, S.meta(x, d, p)), title: lab(p) }; }) })), paths.map(lab), { first: 'Dia' });
  }
  // Série por dia: média dos hubs (todos) ou o valor do hub.
  const serie = (S, p, all, agg = mean) => S.ds.map(d => (all ? agg(S.at(d, p)) : S.v(S.hubs[0], d, p)));
  const labels = S => S.ds.map(brs);
  function trend(ctx, S, id, paths, all, { title, sub, w = 6, metaP, agg = mean, bars = false } = {}) {
    const t = typ(paths[0]);
    if (!paths.some(p => serie(S, p, all, agg).some(v => v != null))) return '';
    chart(id, { labels: labels(S), yFormat: axis(t), tooltipFormat: v => fmtv(v, t), datasets: [
      ...paths.map((p, i) => (bars ? H.bar(lab(p), serie(S, p, all, agg), H.color(i + 1)) : H.line(lab(p), serie(S, p, all, agg), H.color(i + 1), { spanGaps: true }))),
      ...(metaP ? (() => { const m = serie(S, metaP, all); return m.some(v => v != null) ? [H.line('Meta', m, H.css('--bad'), { borderDash: [6, 4], pointRadius: 0, spanGaps: true })] : []; })() : []),
    ], stacked: bars && paths.length > 1 });
    return ctx.card(id, title || lab(paths[0]), sub || (all ? 'Média dos hubs por dia' : 'Por dia'), { w });
  }

  // =====================================================================================================
  // Conteúdo de cada aba (all = todos os hubs; senão, um hub)
  // =====================================================================================================
  const TAB = {
    geral(ctx, S, all) {
      const tiles = MAIN.map(p => (all ? tileAll(ctx, S, p) : tileHub(ctx, S, p))).join('');
      let body = '';
      if (all) {
        // Placar: cada hub × cada indicador, no último dia com valor.
        const ps = MAIN.filter(p => S.refDay(p));
        const score = x => { const t = ps.map(p => { const d = S.lastOf(x, p); return d ? tone(p, S.v(x, d, p), S.meta(x, d, p)) : ''; }).filter(Boolean); return t.length ? t.filter(z => z === 'good').length / t.length : null; };
        const hubs = S.hubs.slice().sort((a, b) => (score(b) || 0) - (score(a) || 0));
        body += sec('Placar dos hubs', 'último dia com valor de cada indicador · verde = na meta ou na faixa boa');
        body += heat([...hubs.map(x => ({ label: x.h.id, sub: hubName(x.h), cells: [
          { v: score(x), txt: score(x) == null ? '' : f.pct(score(x), 0), tone: score(x) == null ? '' : score(x) >= 0.75 ? 'good' : score(x) >= 0.5 ? 'warn' : 'bad', title: '% dos indicadores na meta' },
          ...ps.map(p => { const d = S.lastOf(x, p), v = d ? S.v(x, d, p) : null; return { v, txt: fmtp(p, v), tone: tone(p, v, d ? S.meta(x, d, p) : null), title: d ? `${lab(p)} · ${br(d)}${S.meta(x, d, p) != null ? ` · meta ${fmtp(p, S.meta(x, d, p))}` : ''}` : '' }; })] })),
          { label: 'Regional', sub: 'média dos hubs', cls: 'rg-total', cells: [{ v: null }, ...ps.map(p => { const v = mean(S.at(S.refDay(p), p)); return { v, txt: fmtp(p, v), tone: '' }; })] }],
          ['Na meta', ...ps.map(lab)]);
        // Destaques: melhor e pior hub em cada indicador.
        body += sec('Destaques', 'melhor e pior hub no dia de referência de cada indicador');
        body += `<div class="rv-hl">${ps.map(p => {
          const d = S.refDay(p), l = S.hubs.map(x => ({ id: x.h.id, v: S.v(x, d, p) })).filter(z => z.v != null);
          if (l.length < 2) return '';
          const up = FX[p].up !== false; l.sort((a, b) => (up ? b.v - a.v : a.v - b.v));
          return `<div class="rv-hl-c"><div class="rv-hl-t">${esc(lab(p))} <span class="muted small">${brs(d)}</span></div>
            <div class="rv-hl-r good">▲ <b>${esc(l[0].id)}</b> ${esc(fmtp(p, l[0].v))}</div><div class="rv-hl-r bad">▼ <b>${esc(l[l.length - 1].id)}</b> ${esc(fmtp(p, l[l.length - 1].v))}</div></div>`;
        }).join('')}</div>`;
      } else {
        body += sec('Dia a dia', 'cor pela meta do painel ou pela faixa do indicador');
        body += dayTable(S, MAIN);
      }
      body += sec('Evolução no período');
      body += `<div class="grid">${MAIN.map((p, i) => trend(ctx, S, `rv_g${i}`, [p], all, { w: 6, metaP: FX[p].meta })).join('')}</div>`;
      return `<div class="kpis rg-kpis">${tiles}</div>${body}`;
    },

    left(ctx, S, all) {
      const P = ['reg.leftover.pct', 'reg.leftover.qtd', 'reg.leftover.ib', 'reg.leftover.ob', 'reg.leftover.nonRouted', 'reg.leftover.hubMissing', 'reg.leftover.returnedOnHold'];
      const ST = [['reg.leftover.arrived'], ['reg.leftover.transported'], ['reg.leftover.received'], ['reg.leftover.assigning'], ['reg.leftover.assigned'], ['reg.leftover.packing'], ['reg.leftover.packed']];
      const tiles = P.map(p => (all ? tileAll(ctx, S, p, { agg: typ(p) === 'int' ? 'sum' : 'mean' }) : tileHub(ctx, S, p))).join('');
      let body = '';
      if (all) {
        const r = rankAll(S, 'reg.leftover.pct', (x, d) => { const q = S.v(x, d, 'reg.leftover.qtd'); return q != null ? `${f.int(q)} pac.` : ''; });
        body += `<div class="grid">${ctx.card('', 'Leftover por hub', `${br(r.d)} · traço = meta do hub · menor é melhor`, { w: 6, body: r.html })}
          ${ctx.card('', 'IB × OB por hub', `${br(r.d)} · pacotes de leftover na entrada (IB) e na saída (OB)`, { w: 6, body: stack(S.hubs.map(x => ({ label: x.h.id, sub: '', vals: { a: S.v(x, r.d, 'reg.leftover.ib'), b: S.v(x, r.d, 'reg.leftover.ob') } })).sort((a, b) => ((b.vals.a || 0) + (b.vals.b || 0)) - ((a.vals.a || 0) + (a.vals.b || 0))), [['a', 'Leftover IB'], ['b', 'Leftover OB']]) })}</div>`;
        body += sec('Por status', `${br(r.d)} · onde o leftover está parado em cada hub`);
        body += `<div class="card">${stack(S.hubs.map(x => ({ label: x.h.id, sub: x.h.cidade, vals: Object.fromEntries(ST.map(([p]) => [p, S.v(x, r.d, p)])) })).sort((a, b) => Object.values(b.vals).reduce((s, v) => s + (v || 0), 0) - Object.values(a.vals).reduce((s, v) => s + (v || 0), 0)), ST)}</div>`;
        body += sec('Impacto OB', `${br(r.d)} · % dos pacotes`);
        body += heat(S.hubs.filter(x => S.v(x, r.d, 'reg.leftover.pct') != null).map(x => ({ label: x.h.id, sub: hubName(x.h), cells: P.map(p => { const v = S.v(x, r.d, p); return { v, txt: fmtp(p, v), tone: tone(p, v, S.meta(x, r.d, p)) }; }) })), P.map(lab));
        body += sec('Leftover % por dia', 'hubs × dias');
        body += heatAll(S, 'reg.leftover.pct');
      } else {
        const x = S.hubs[0], d = S.lastOf(x, 'reg.leftover.pct');
        if (d) body += `<div class="grid">${ctx.card('', 'Por status', `${br(d)} · onde o leftover está parado`, { w: 12, body: stack([{ label: br(d), sub: '', vals: Object.fromEntries(ST.map(([p]) => [p, S.v(x, d, p)])) }], ST) })}</div>`;
        body += sec('Dia a dia');
        body += dayTable(S, P);
      }
      body += `<div class="grid">${trend(ctx, S, 'rv_l1', ['reg.leftover.pct'], all, { metaP: 'reg.leftover.meta' })}
        ${trend(ctx, S, 'rv_l2', ['reg.leftover.ib', 'reg.leftover.ob'], all, { title: 'Leftover em pacotes', sub: all ? 'Soma dos hubs por dia' : 'Por dia', agg: sum, bars: true })}
        ${trend(ctx, S, 'rv_l3', ['reg.leftover.nonRouted', 'reg.leftover.hubMissing', 'reg.leftover.returnedOnHold'], all, { title: 'Impacto OB', w: 12 })}</div>`;
      return `<div class="kpis rg-kpis">${tiles}</div>${body}`;
    },

    conf(ctx, S, all) {
      const P = ['reg.conf.tempo', 'reg.conf.deslocamento', 'reg.conf.operacao', 'reg.conf.ociosidade', 'reg.conf.giro', 'reg.conf.pacMin'];
      const PARTS = [['reg.conf.deslocamento', 'Deslocamento'], ['reg.conf.setup', 'Setup de gaiola'], ['reg.conf.auditoria', 'Auditoria de pacotes'], ['reg.conf.finalizacao', 'Até a finalização'], ['reg.conf.ociosidade', 'Ociosidade']];
      const tiles = P.map(p => (all ? tileAll(ctx, S, p) : tileHub(ctx, S, p))).join('');
      let body = '';
      if (all) {
        const d = S.refDay('reg.conf.tempo');
        body += sec('Para onde vai o tempo de cada AT', `${br(d)} · deslocamento + operação em bancada (setup, auditoria, finalização) + ociosidade`);
        body += `<div class="card">${stack(S.hubs.map(x => ({ label: x.h.id, sub: x.h.cidade, total: R.fmtDur(S.v(x, d, 'reg.conf.tempo')), vals: Object.fromEntries(PARTS.map(([p]) => [p, S.v(x, d, p)])) })).sort((a, b) => Object.values(b.vals).reduce((s, v) => s + (v || 0), 0) - Object.values(a.vals).reduce((s, v) => s + (v || 0), 0)), PARTS, { fmt: v => R.fmtDur(v) })}</div>`;
        const a = rankAll(S, 'reg.conf.pacMin'), b = rankAll(S, 'reg.conf.giro'), c = rankAll(S, 'reg.conf.tempo');
        body += `<div class="grid">${ctx.card('', 'Tempo médio por AT', `${br(c.d)} · menor é melhor`, { w: 4, body: c.html })}${ctx.card('', 'Pacotes por minuto', `${br(a.d)} · na auditoria`, { w: 4, body: a.html })}${ctx.card('', 'Giro de AT', `${br(b.d)}`, { w: 4, body: b.html })}</div>`;
        body += sec('Tempo médio por dia', 'hubs × dias');
        body += heatAll(S, 'reg.conf.tempo');
      } else {
        body += sec('Para onde vai o tempo de cada AT', 'por dia');
        const x = S.hubs[0];
        body += `<div class="card">${stack(S.daysWith(['reg.conf.tempo']).reverse().map(d => ({ label: br(d), sub: '', total: R.fmtDur(S.v(x, d, 'reg.conf.tempo')), vals: Object.fromEntries(PARTS.map(([p]) => [p, S.v(x, d, p)])) })), PARTS, { fmt: v => R.fmtDur(v) })}</div>`;
        body += sec('Dia a dia');
        body += dayTable(S, [...P, 'reg.conf.setup', 'reg.conf.auditoria', 'reg.conf.finalizacao']);
      }
      body += `<div class="grid">${trend(ctx, S, 'rv_c1', ['reg.conf.tempo', 'reg.conf.operacao'], all, { title: 'Tempo médio e operação em bancada' })}
        ${trend(ctx, S, 'rv_c2', ['reg.conf.ociosidade', 'reg.conf.deslocamento'], all, { title: 'Ociosidade e deslocamento' })}
        ${trend(ctx, S, 'rv_c3', ['reg.conf.pacMin'], all)}${trend(ctx, S, 'rv_c4', ['reg.conf.giro'], all)}</div>`;
      return `<div class="kpis rg-kpis">${tiles}</div>${body}`;
    },

    prod(ctx, S, all) {
      const P = ['reg.prod.phd', 'reg.prod.phdRec', 'reg.prod.dw', 'reg.prod.aderDw'];
      const ating = (x, d) => { const v = S.v(x, d, 'reg.prod.phd'), m = S.v(x, d, 'reg.prod.meta'); return v != null && m ? v / m : null; };
      const tiles = P.map(p => (all ? tileAll(ctx, S, p) : tileHub(ctx, S, p))).join('');
      let body = '';
      if (all) {
        const r = rankAll(S, 'reg.prod.phd', (x, d) => { const a = ating(x, d); return a != null ? `${f.pct(a, 0)} da meta` : ''; });
        const meanAt = mean(S.hubs.map(x => ating(x, r.d)));
        body = `<div class="kpis rg-kpis">${tiles}${ctx.kpi('Atingimento da meta', esc(f.pct(meanAt, 0)), [`<span>${brs(r.d)} · média de PHD ÷ meta</span>`])}</div>`;
        body += `<div class="grid">${ctx.card('', 'PHD por hub', `${br(r.d)} · traço = meta do hub`, { w: 6, body: r.html })}
          ${ctx.card('', 'Atingimento da meta', `${br(r.d)} · PHD ÷ meta`, { w: 6, body: rank(S.hubs.map(x => ({ label: x.h.id, sub: x.h.cidade || '', v: ating(x, r.d), tone: ating(x, r.d) == null ? '' : ating(x, r.d) >= 1 ? 'good' : ating(x, r.d) >= 0.9 ? 'warn' : 'bad' })), 'reg.prod.dw', { max: 1.3, note: 'Verde ≥ 100% · amarelo 90–100% · vermelho < 90%' }) })}</div>`;
        body += sec('Detalhe por hub', br(r.d));
        body += heat(S.hubs.filter(x => S.v(x, r.d, 'reg.prod.phd') != null).map(x => ({ label: x.h.id, sub: hubName(x.h), cells: [
          ...['reg.prod.meta', 'reg.prod.phd'].map(p => ({ v: S.v(x, r.d, p), txt: fmtp(p, S.v(x, r.d, p)), tone: p === 'reg.prod.phd' ? tone(p, S.v(x, r.d, p), S.meta(x, r.d, p)) : '' })),
          { v: ating(x, r.d), txt: f.pct(ating(x, r.d), 0), tone: ating(x, r.d) == null ? '' : ating(x, r.d) >= 1 ? 'good' : ating(x, r.d) >= 0.9 ? 'warn' : 'bad' },
          ...['reg.prod.phdRec', 'reg.prod.dw', 'reg.prod.aderDw'].map(p => ({ v: S.v(x, r.d, p), txt: fmtp(p, S.v(x, r.d, p)) }))] })), ['Meta', 'PHD', 'Atingimento', 'PHD rec.', 'DW', 'Ader. DW']);
        body += sec('PHD por dia', 'hubs × dias');
        body += heatAll(S, 'reg.prod.phd');
      } else {
        body = `<div class="kpis rg-kpis">${tiles}</div>` + sec('Dia a dia') + dayTable(S, ['reg.prod.meta', ...P]);
      }
      body += `<div class="grid">${trend(ctx, S, 'rv_p1', ['reg.prod.phd', 'reg.prod.phdRec'], all, { title: 'PHD e PHD de recebimento', metaP: 'reg.prod.meta' })}
        ${trend(ctx, S, 'rv_p2', ['reg.prod.dw', 'reg.prod.aderDw'], all, { title: 'Diaristas (DW) e aderência' })}</div>`;
      return body;
    },

    exp(ctx, S, all) {
      const P = ['reg.exp.pct', 'reg.autoAdd.pct', 'reg.autoAdd.media7', 'reg.autoAdd.pacotes', 'reg.exp.setup'];
      const tiles = P.map(p => (all ? tileAll(ctx, S, p, { agg: p === 'reg.autoAdd.pacotes' ? 'sum' : 'mean' }) : tileHub(ctx, S, p))).join('');
      const segs = (x, d) => [
        { from: S.v(x, d, 'reg.exp.amIni'), to: S.v(x, d, 'reg.exp.amFim'), cls: 'gt-am', txt: 'AM', title: `Onda AM: ${R.fmtClock(S.v(x, d, 'reg.exp.amIni'))} – ${R.fmtClock(S.v(x, d, 'reg.exp.amFim'))}` },
        { from: S.v(x, d, 'reg.exp.pmIni'), to: S.v(x, d, 'reg.exp.pmFim'), cls: 'gt-pm', txt: 'PM', title: `Onda PM: ${R.fmtClock(S.v(x, d, 'reg.exp.pmIni'))} – ${R.fmtClock(S.v(x, d, 'reg.exp.pmFim'))}` }];
      let body = '';
      if (all) {
        const d = S.refDay('reg.exp.amIni') || S.refDay('reg.exp.pct');
        const a = rankAll(S, 'reg.exp.pct'), b = rankAll(S, 'reg.autoAdd.pct', (x, dd) => { const n = S.v(x, dd, 'reg.autoAdd.pacotes'); return n != null ? `${f.int(n)} pac.` : ''; });
        body += sec('Ondas de expedição', `${br(d)} · início e fim das ondas AM e PM de cada hub`);
        body += `<div class="card">${gantt(S.hubs.map(x => ({ label: x.h.id, sub: x.h.cidade, value: fmtp('reg.exp.pct', S.v(x, d, 'reg.exp.pct')), segs: segs(x, d) })).sort((p, q) => ((p.segs[0].from || 9999) - (q.segs[0].from || 9999))))}</div>`;
        body += `<div class="grid">${ctx.card('', 'Expedição (Ops clock)', `${br(a.d)} · % no horário`, { w: 6, body: a.html })}${ctx.card('', 'Auto Add', `${br(b.d)} · % do dia`, { w: 6, body: b.html })}</div>`;
        body += sec('Ops clock por dia', 'hubs × dias') + heatAll(S, 'reg.exp.pct');
        body += sec('Auto Add por dia', 'hubs × dias') + heatAll(S, 'reg.autoAdd.pct');
      } else {
        const x = S.hubs[0];
        body += sec('Ondas de expedição', 'início e fim das ondas AM e PM em cada dia');
        body += `<div class="card">${gantt(S.daysWith(['reg.exp.amIni', 'reg.exp.pmIni']).reverse().map(d => ({ label: br(d), sub: '', value: fmtp('reg.exp.pct', S.v(x, d, 'reg.exp.pct')), segs: segs(x, d) })))}</div>`;
        body += sec('Dia a dia') + dayTable(S, [...P, 'reg.exp.amIni', 'reg.exp.amFim', 'reg.exp.pmIni', 'reg.exp.pmFim']);
      }
      body += `<div class="grid">${trend(ctx, S, 'rv_e1', ['reg.exp.pct'], all)}${trend(ctx, S, 'rv_e2', ['reg.autoAdd.pct', 'reg.autoAdd.media7'], all, { title: 'Auto Add' })}
        ${trend(ctx, S, 'rv_e3', ['reg.autoAdd.pacotes'], all, { title: 'Auto Add em pacotes', sub: all ? 'Soma dos hubs por dia' : 'Por dia', agg: sum, bars: true, w: 12 })}</div>`;
      return `<div class="kpis rg-kpis">${tiles}</div>${body}`;
    },

    inv(ctx, S, all) {
      const P = ['reg.sweeper', 'reg.aging24', 'reg.aging24.vol', 'reg.outraRota'];
      const tiles = P.map(p => (all ? tileAll(ctx, S, p, { agg: p === 'reg.aging24.vol' ? 'sum' : 'mean' }) : tileHub(ctx, S, p))).join('');
      let body = '';
      if (all) {
        const a = rankAll(S, 'reg.sweeper'), b = rankAll(S, 'reg.aging24', (x, d) => { const n = S.v(x, d, 'reg.aging24.vol'); return n != null ? `${f.int(n)} pac.` : ''; }), c = rankAll(S, 'reg.outraRota');
        body += `<div class="grid">${ctx.card('', 'Parcel Sweeper', `${br(a.d)} · % do inventário realizado`, { w: 4, body: a.html })}
          ${ctx.card('', 'Aging > 24 h', `${br(b.d)} · traço = meta · menor é melhor`, { w: 4, body: b.html })}
          ${ctx.card('', 'Outra rota', `${br(c.d)} · traço = meta · menor é melhor`, { w: 4, body: c.html })}</div>`;
        body += sec('Parcel Sweeper por dia', 'hubs × dias · verde ≥ 95% · amarelo 90–95%') + heatAll(S, 'reg.sweeper');
        body += sec('Aging > 24 h por dia', 'hubs × dias · cor pela meta') + heatAll(S, 'reg.aging24');
        body += sec('Outra rota por dia', 'hubs × dias · cor pela meta') + heatAll(S, 'reg.outraRota');
      } else {
        body += sec('Dia a dia') + dayTable(S, P);
      }
      body += `<div class="grid">${trend(ctx, S, 'rv_i1', ['reg.sweeper'], all)}${trend(ctx, S, 'rv_i2', ['reg.aging24'], all, { metaP: 'reg.aging24.meta' })}
        ${trend(ctx, S, 'rv_i3', ['reg.outraRota'], all, { metaP: 'reg.outraRota.meta' })}${trend(ctx, S, 'rv_i4', ['reg.aging24.vol'], all, { title: 'Pacotes acima de 24 h', sub: all ? 'Soma dos hubs por dia' : 'Por dia', agg: sum, bars: true })}</div>`;
      return `<div class="kpis rg-kpis">${tiles}</div>${body}`;
    },

    hse(ctx, S, all) {
      // Semanas com Painel HSE (gravadas no último dia da semana): até 12 semanas antes do fim do período.
      const span = days(isoAdd(S.rg.to, -84), S.rg.to);
      const weeks = span.filter(d => S.hubs.some(x => S.v(x, d, 'hse.spi') != null || S.v(x, d, 'hse.dds') != null));
      if (!weeks.length) return '<div class="empty">Nenhum Painel HSE gravado nas 12 semanas até o fim do período. Cole o Painel HSE em Ferramentas → Colar painéis regionais.</div>';
      const wk = weeks[weeks.length - 1], pw = weeks[weeks.length - 2] || null;
      const at = (d, p) => S.hubs.map(x => S.v(x, d, p));
      const agg = (d, p) => (p === 'hse.opa' ? sum(at(d, p)) : mean(at(d, p)));
      const tiles = HSEP.map(p => {
        const v = all ? agg(wk, p) : S.v(S.hubs[0], wk, p), pv = pw ? (all ? agg(pw, p) : S.v(S.hubs[0], pw, p)) : null, tn = tone(p, v);
        return ctx.kpi(esc(lab(p)), esc(fmtp(p, v)), [p === 'hse.opa' ? `<span>${all ? 'soma dos hubs' : 'na semana'}</span>` : `<span class="pill ${tn}">${tn === 'good' ? '✓ ≥ 90%' : tn === 'warn' ? '● 60–90%' : '⚠ < 60%'}</span>`, delta(p, v, pv, pw)]);
      }).join('');
      let body = `${sec(`Semana de ${weekTxt(wk)}`, `${all ? `${S.hubs.filter(x => S.v(x, wk, 'hse.spi') != null).length} de ${S.hubs.length} hub(s) com o painel` : 'Painel HSE do hub'} · verde ≥ 90% · amarelo 60–90% · vermelho < 60%`)}<div class="kpis rg-kpis">${tiles}</div>`;
      const cell = (p, v) => { const tn = tone(p, v); return { v, txt: fmtp(p, v), tone: tn }; };
      if (all) {
        const rows = S.hubs.filter(x => S.v(x, wk, 'hse.spi') != null).sort((a, b) => (S.v(b, wk, 'hse.spi') || 0) - (S.v(a, wk, 'hse.spi') || 0));
        body += sec('Painel HSE por hub', 'ordenado pelo SPI');
        body += heat([{ label: 'Regional', sub: 'média dos hubs (OPA: soma)', cls: 'rg-total', cells: HSEP.map(p => cell(p, agg(wk, p))) },
          ...rows.map(x => ({ label: sortCode(x.h.id), sub: hubName(x.h), cells: HSEP.map(p => cell(p, S.v(x, wk, p))) })),
          ...S.hubs.filter(x => S.v(x, wk, 'hse.spi') == null).map(x => ({ label: sortCode(x.h.id), sub: `${x.h.nome} · sem o painel desta semana`, cls: 'muted', cells: HSEP.map(() => ({ v: null })) }))],
          HSEP.map(lab), { first: 'Sort code' });
        body += `<div class="grid">${ctx.card('rv_h1', 'SPI por hub', `semana de ${weekTxt(wk)}`, { w: 6 })}${ctx.card('rv_h2', 'OPAs por hub', 'quantidade na semana', { w: 6 })}</div>`;
        chart('rv_h1', { labels: rows.map(x => x.h.id), legend: false, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), datasets: [H.bar('SPI', rows.map(x => S.v(x, wk, 'hse.spi')), H.color(1)), H.ref('90%', 0.9, rows.length, H.css('--good'))] });
        chart('rv_h2', { labels: rows.map(x => x.h.id), datasets: [H.bar('OPA (qtd)', rows.map(x => S.v(x, wk, 'hse.opa')), H.color(2))] });
        body += sec('SPI semana a semana', 'hubs × semanas');
        body += heat(S.hubs.filter(x => weeks.some(d => S.v(x, d, 'hse.spi') != null)).map(x => ({ label: x.h.id, sub: '', cells: weeks.map(d => cell('hse.spi', S.v(x, d, 'hse.spi'))) })), weeks.map(d => `até ${brs(d)}`));
      } else {
        body += sec('Semana a semana');
        body += heat(weeks.slice().reverse().map(d => ({ label: weekTxt(d), sub: '', cells: HSEP.map(p => cell(p, S.v(S.hubs[0], d, p))) })), HSEP.map(lab), { first: 'Semana' });
      }
      const wl = weeks.map(d => `até ${brs(d)}`);
      chart('rv_h3', { labels: wl, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), datasets: ['hse.spi', 'hse.dds', 'hse.gl', 'hse.ca', 'hse.sw', 'hse.opaRes'].map((p, i) => H.line(lab(p), weeks.map(d => (all ? agg(d, p) : S.v(S.hubs[0], d, p))), H.color(i + 1), { spanGaps: true })) });
      body += `<div class="grid">${ctx.card('rv_h3', 'Evolução semanal', all ? 'Média dos hubs' : 'Do hub', { w: 12, h: 'tall' })}</div>`;
      return body;
    },
  };

  // =====================================================================================================
  // Telas
  // =====================================================================================================
  function draw(tab, ctx, S, all) {
    jobs.length = 0;
    const html = (TAB[tab] || TAB.geral)(ctx, S, all);
    return { html, charts: () => { jobs.splice(0).forEach(fn => { try { fn(); } catch (e) { /* gráfico sem canvas */ } }); } };
  }

  // Um hub (Qualidade → Painéis regionais).
  let hubBound = false;
  function renderHub(ctx) {
    const B = window.Base, hub = CT() && CT().hub();
    const rg = ctx.range(), per = rg.from === rg.to ? br(rg.from) : `${br(rg.from)} a ${br(rg.to)}`;
    const get = (d, p) => { const x = B.indicadorGet(d, p); return x ? x.v : null; };
    const S = source([{ h: hub || { id: '', nome: '' }, get }], rg);
    const tab = ls.get('rvHubTab', 'geral');
    const head = ctx.head('Painéis regionais', `${esc((hub || {}).nome || '')} · ${per} (filtro do topo)`);
    const any = [...Object.keys(FX)].some(p => S.lastOf(S.hubs[0], p)) || days(isoAdd(rg.to, -84), rg.to).some(d => get(d, 'hse.spi') != null);
    if (!any) { ctx.main.innerHTML = head + ctx.empty('Nenhum painel regional gravado para este hub no período. Os analistas colam os painéis em Ferramentas → Colar painéis regionais.'); return; }
    const out = draw(tab, ctx, S, false);
    ctx.main.innerHTML = head + tabsHtml(tab, 'data-rv-hub') + out.html;
    out.charts();
    if (!hubBound) {
      hubBound = true;
      ctx.main.addEventListener('click', e => { const b = e.target.closest('[data-rv-hub]'); if (b && ctx.isActive()) { ls.set('rvHubTab', b.dataset.rvHub); H.destroyAll(); renderHub(ctx); } });
    }
  }

  // Bloco da Visão geral (Operação → Visão geral): os indicadores dos painéis regionais do hub e o SPI da semana.
  // Vazio quando o hub ainda não tem nenhum painel colado.
  function overview(ctx) {
    const B = window.Base, hub = CT() && CT().hub();
    if (!B || !B.indicadorGet || !hub) return '';
    const rg = ctx.range();
    const get = (d, p) => { const x = B.indicadorGet(d, p); return x ? x.v : null; };
    const S = source([{ h: hub, get }], rg);
    const ps = MAIN.filter(p => S.lastOf(S.hubs[0], p));
    // Como o resto da Visão geral: valores do PERÍODO do filtro (média dos dias colados), não do último dia.
    const spis = S.ds.map(d => get(d, 'hse.spi')).filter(v => v != null);
    if (!ps.length && !spis.length) return '';
    const spi = mean(spis), tn = tone('hse.spi', spi);
    return `<div class="section-sub pc-sec rv-sec rv-ov">Painéis regionais <span class="muted small">· números da planilha regional colados pelos analistas</span>
        <button class="tool" data-rv-goto="regional">Ver detalhes</button></div>
      <div class="kpis rg-kpis">${ps.map(p => tilePeriod(ctx, S, p)).join('')}
        ${spis.length ? ctx.kpi('SPI (HSE)', esc(fmtp('hse.spi', spi)), [`<span class="pill ${tn}">${tn === 'good' ? '✓ ≥ 90%' : tn === 'warn' ? '● 60–90%' : '⚠ < 60%'}</span>`, `<span>média de ${spis.length} semana(s) do período</span>`]) : ''}</div>`;
  }
  // "Ver detalhes" leva para a tela Painéis regionais.
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-rv-goto]');
    if (!b) return;
    const nav = document.querySelector(`#tabs [data-tab="${b.dataset.rvGoto}"]`);
    if (nav) nav.click();
  });

  // Todos os hubs (Consolidado dos hubs). list: [{ h, get }]. Devolve { html, charts }.
  const consolTab = () => ls.get('rvConsolTab', 'ops');
  const setConsolTab = t => ls.set('rvConsolTab', t);
  function consol(tab, list, rg, ctx) { return draw(tab, ctx, source(list, rg), true); }

  return { renderHub, overview, consol, consolTab, setConsolTab, tabsHtml, TABS, _: { source, tone, FX } };
})();
