// Consolidado dos hubs (multi-hub): para quem acompanha vários hubs (Admin, Gerente, Qualidade), os principais números
// de cada hub no período do filtro, lidos da planilha de dados de cada hub (só leitura). Cada hub só aparece se a conta
// tiver acesso à planilha dele no Google Drive.
window.Consol = (() => {
  const H = window.Charts;
  const esc = H.esc, f = H.fmt;
  const CT = () => window.Central;
  const api = () => window.hubApi || null;
  const TTL = 3 * 60e3;
  const cache = new Map();   // fileId -> { at, data | error }
  let ui = null, busy = false;

  async function read(file, force) {
    const c = cache.get(file.id);
    if (!force && c && Date.now() - c.at < TTL) return c;
    try { const data = await api().baseRead(file.id); const v = { at: Date.now(), data }; cache.set(file.id, v); return v; }
    catch (e) { const v = { at: Date.now(), error: String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }; cache.set(file.id, v); return v; }
  }

  // Última linha de cada chave (coluna k) com a data de gravação na coluna atCol.
  const latest = (rows, key, atCol) => {
    const m = new Map();
    (rows || []).forEach(r => { const k = key(r); if (!k) return; const cur = m.get(k); if (!cur || String(r[atCol] || '') >= String(cur[atCol] || '')) m.set(k, r); });
    return [...m.values()];
  };
  const inR = (iso, rg) => iso >= rg.from && iso <= rg.to;

  // Números de um hub no período: o modelo do período (séries por dia), as somas usadas nos indicadores (acc) e o que
  // vem das guias próprias (avarias, erros de piso, Parcel). As taxas saem de derive(acc), igual para o hub e para a rede.
  function summarize(data, rg) {
    const B = window.Base, ex = B.parseExisting(data);
    const rows = [];
    ex.indic.forEach((x, k) => { if (x.v == null) return; const [iso, path] = k.split('|'); if (inR(iso, rg)) rows.push({ iso, path, v: x.v }); });
    const m = window.modelFromRows(rows, { from: rg.from, to: rg.to });
    const av = latest(data.avarias, r => String(r[0] || ''), 14).filter(r => r[12] !== 'excluido' && inR(String(r[1]), rg));
    const er = latest(data.erros, r => String(r[0] || ''), 10).filter(r => r[8] !== 'excluido' && inR(String(r[1]), rg));
    const pc = latest(data.parcel, r => String(r[0] || ''), 3).filter(r => r[1] !== 'excluido' && inR(String(r[0]), rg));
    const n = m.dates.length, acc = accOf(m);
    acc.avarias = av.length; acc.avAbertas = av.filter(r => r[9] !== 'Concluído').length; acc.erros = er.length;
    acc.parcelPac = pc.reduce((t, r) => t + (Number(r[5]) || 0), 0); acc.semAt = pc.reduce((t, r) => t + (Number(r[7]) || 0), 0);
    return { m, n, acc, k: derive(acc), odd: oddDays(m), get: (iso, p) => { const x = ex.indic.get(`${iso}|${p}`); return x ? x.v : null; } };
  }

  // Lançamentos fora do padrão (ex.: volume digitado no campo de HC): HC presente de um turno 3× acima da mediana do
  // hub no período e acima de 100 pessoas. Não corrige nada: só avisa, para o hub acertar em Lançar indicadores.
  function oddDays(m) {
    const out = [];
    [['am', 'AM'], ['pm', 'PM']].forEach(([t, l]) => {
      const v = m.hc[t].presente, pos = v.filter(x => x > 0).sort((a, b) => a - b);
      if (!pos.length) return;
      const med = pos[Math.floor(pos.length / 2)];
      v.forEach((x, i) => { if (x > 100 && x > med * 3) out.push(`${m.dates[i].slice(0, 5)} HC presente ${l} = ${f.int(x)}`); });
    });
    return out;
  }

  // Somas do período (numeradores e denominadores), para tirar taxas ponderadas e somar hubs na rede.
  function accOf(m) {
    const a = { vol: 0, volDays: 0, projVol: 0, proj: 0, phdVol: 0, phdPpl: 0, phdDw: 0, hcSum: 0, hcDays: 0, abs: 0, presTot: 0, dw: 0, xpt: 0,
      rotas: 0, sprSum: 0, sprN: 0, dsSum: 0, dsN: 0, ds0Sum: 0, ds0N: 0, invSum: 0, invDays: 0, inv3: 0, invTot: 0, aging: [0, 0, 0, 0, 0],
      onHold: 0, retSoc: 0, avHub: 0, avSoc: 0 };
    const r = m.rec, hc = m.hc, t = hc.total, inv = m.inv, tr = m.tr, rv = m.rev;
    m.dates.forEach((_, i) => {
      if (r.total[i] > 0) { a.vol += r.total[i]; a.volDays++; if (r.projetado[i]) { a.projVol += r.total[i]; a.proj += r.projetado[i]; } }
      a.xpt += r.packedXpt[i] || 0;
      const den = m.phd.people[i] + m.phd.dw[i];
      if (r.total[i] && den) { a.phdVol += r.total[i]; a.phdPpl += den; a.phdDw += m.phd.dw[i]; }
      if (hc.presente[i] > 0) { a.hcSum += hc.presente[i]; a.hcDays++; }
      a.abs += t.abs[i] || 0; a.presTot += t.presente[i] || 0; a.dw += t.diaristas[i] || 0;
      a.rotas += tr.rotas[i] || 0;
      if (tr.spr[i] > 0) { a.sprSum += tr.spr[i]; a.sprN++; }
      if (tr.ds[i] != null) { a.dsSum += tr.ds[i]; a.dsN++; }
      if (tr.dsD0[i] != null) { a.ds0Sum += tr.dsD0[i]; a.ds0N++; }
      if (inv.total[i] > 0) {
        a.invSum += inv.total[i]; a.invDays++; a.invTot += inv.total[i];
        inv.aging.forEach((g, k) => { a.aging[k] += g.data[i] || 0; if (k >= 2) a.inv3 += g.data[i] || 0; });
      }
      a.onHold += rv.onHold[i] || 0; a.retSoc += rv.retornoSoc[i] || 0; a.avHub += rv.avariaHub[i] || 0; a.avSoc += rv.avariaSoc[i] || 0;
    });
    return a;
  }
  const div = (a, b) => (b ? a / b : null);
  const hasData = a => !!(a.vol || a.rotas || a.hcDays || a.invDays || a.avarias || a.erros || a.parcelPac);
  // Indicadores a partir das somas: fluxos somam; HC e inventário são médias por dia; proporções são soma ÷ soma.
  const derive = a => ({
    volume: a.vol, media: div(a.vol, a.volDays), ader: div(a.projVol, a.proj), xptPct: div(a.xpt, a.vol),
    phd: a.phdPpl ? Math.round(a.phdVol / a.phdPpl) : null, phdDw: a.phdDw,
    hc: div(a.hcSum, a.hcDays), absPct: div(a.abs, a.presTot), dwPct: div(a.dw, a.presTot),
    rotas: a.rotas, spr: div(a.sprSum, a.sprN), ds: div(a.dsSum, a.dsN), ds0: div(a.ds0Sum, a.ds0N),
    inv: div(a.invSum, a.invDays), inv3: div(a.inv3, a.invTot), onHold: a.onHold, retSoc: a.retSoc, av10k: a.vol ? (a.avHub + a.avSoc) / a.vol * 1e4 : null,
    avarias: a.avarias, avAbertas: a.avAbertas, erros: a.erros, semAt: a.semAt, parcelPac: a.parcelPac,
  });
  // Rede = soma das somas de cada hub; HC e inventário da rede = soma das médias de cada hub (pessoas / pacotes no total).
  function network(list) {
    const a = {};
    list.forEach(x => Object.entries(x.acc).forEach(([k, v]) => { a[k] = Array.isArray(v) ? (a[k] || v.map(() => 0)).map((s, i) => s + v[i]) : (a[k] || 0) + v; }));
    const k = derive(a);
    k.hc = list.reduce((t, x) => t + (x.k.hc || 0), 0) || null;
    k.inv = list.reduce((t, x) => t + (x.k.inv || 0), 0) || null;
    return { acc: a, k };
  }

  async function render(ctx, force = false) {
    ui = ctx;
    const hubs = CT().myHubs();
    const rg = ui.range();
    const per = rg.from === rg.to ? rg.from.split('-').reverse().join('/') : `${rg.from.split('-').reverse().join('/')} a ${rg.to.split('-').reverse().join('/')}`;
    const head = ui.head('Consolidado dos hubs', `${hubs.length} hub(s) · ${per} (filtro do topo)`);
    if (!busy) ui.main.innerHTML = head + ui.empty(`Lendo a planilha de ${hubs.length} hub(s)…`);
    busy = true;
    const res = [];
    for (const h of hubs) {
      const file = CT().dataFile(h, rg.to.slice(0, 4));
      if (!file) { res.push({ h, error: 'sem planilha de dados' }); continue; }
      const r = await read(file, force);
      res.push(r.error ? { h, error: r.error } : { h, s: summarize(r.data, rg) });
    }
    busy = false;
    if (!ui.isActive()) return;
    const ok = res.filter(x => x.s);
    // Abas: Operação (lançamentos de cada hub) e as abas dos painéis regionais colados pelos analistas (js/regional-views.js).
    const V = window.RegionalViews;
    const tab = V ? V.consolTab() : 'ops';
    const bar = `<div class="cs-top">${V ? V.tabsHtml(tab, 'data-cs-tab', [['ops', 'Operação']]) : ''}<button class="tool" data-cs="reload" title="Ler de novo a planilha de cada hub">↻ Ler de novo</button></div>
      ${res.some(x => x.error) ? `<div class="rg-warn">⚠ ${res.filter(x => x.error).length} hub(s) sem leitura: ${res.filter(x => x.error).map(x => `${esc(x.h.id)} (${esc(x.error)})`).join(' · ')}</div>` : ''}`;
    if (V && tab !== 'ops') {
      const out = V.consol(tab, ok.map(x => ({ h: x.h, get: x.s.get })), rg, ui);
      ui.main.innerHTML = head + bar + out.html;
      out.charts();
      return;
    }
    // Hubs sem nenhum lançamento no período ficam fora dos números e gráficos (aparecem só no placar, apagados).
    const act = ok.filter(x => hasData(x.s.acc));
    ui.main.innerHTML = head + bar + opsHtml(res, act, hubs);
    opsCharts(act);
  }

  // ---------- Aba Operação ----------
  // Metas de cada hub (configuração do hub na Central); sem meta própria, vale a do app.
  const metasOf = h => ({ ...(window.APP_CONFIG.METAS || {}), ...((h.cfg && h.cfg.METAS) || {}) });
  // Colunas do placar: [chave, rótulo, formato, regra de cor (hub, valor) -> good/warn/bad, "maior é melhor"].
  const COLS = [
    ['volume', 'Volume', v => f.int(v), null, true],
    ['media', 'Média/dia', v => f.int(v), null, true],
    ['ader', 'Aderência', v => f.pct(v, 0), (M, v) => (M.aderenciaMin ? (v >= M.aderenciaMin ? 'good' : 'bad') : ''), true],
    ['phd', 'PHD', v => f.int(v), (M, v) => (M.phd ? (v >= M.phd ? 'good' : v >= M.phd * 0.9 ? 'warn' : 'bad') : ''), true],
    ['hc', 'HC médio', v => f.int(v), null, null],
    ['absPct', '% ABS', v => f.pct(v), (M, v) => (M.absMax ? (v <= M.absMax ? 'good' : v <= M.absMax * 1.5 ? 'warn' : 'bad') : ''), false],
    ['dwPct', '% DW', v => f.pct(v), null, false],
    ['rotas', 'Rotas', v => f.int(v), null, true],
    ['spr', 'SPR', v => f.dec(v), null, true],
    ['ds', 'DS', v => f.pct(v, 2), (M, v) => (M.dsMin ? (v >= M.dsMin ? 'good' : v >= M.dsMin - 0.01 ? 'warn' : 'bad') : ''), true],
    ['ds0', 'DS D0', v => f.pct(v, 2), (M, v) => (M.dsD0Min ? (v >= M.dsD0Min ? 'good' : v >= M.dsD0Min - 0.02 ? 'warn' : 'bad') : ''), true],
    ['inv', 'Inventário', v => f.int(v), null, false],
    ['inv3', '% 3+ dias', v => f.pct(v), (_M, v) => (v <= 0.02 ? 'good' : v <= 0.05 ? 'warn' : 'bad'), false],
    ['onHold', 'On Hold', v => f.int(v), null, false],
    ['av10k', 'Avarias /10 mil', v => f.dec(v, 1), null, false],
    ['avarias', 'Avarias reg.', v => f.int(v), null, false],
    ['erros', 'Erros de piso', v => f.int(v), null, false],
    ['semAt', 'Parcel sem AT', v => f.int(v), (_M, v) => (v ? 'warn' : 'good'), false],
  ];
  let sortBy = 'volume', sortDesc = true;

  function opsHtml(res, ok, hubs) {
    if (!ok.length) return ui.empty('Nenhum hub com lançamentos no período.');
    const net = network(ok.map(x => x.s)), N = net.k, M = window.APP_CONFIG.METAS || {};
    // Melhor e pior hub num indicador (só hubs com valor).
    const ext = (key, up) => {
      const v = ok.filter(x => x.s.k[key] != null).sort((a, b) => (up ? b.s.k[key] - a.s.k[key] : a.s.k[key] - b.s.k[key]));
      return v.length > 1 ? `<span>melhor ${esc(v[0].h.id)} · pior ${esc(v[v.length - 1].h.id)}</span>` : '';
    };
    const pill = (good, txt) => `<span class="pill ${good ? 'good' : 'bad'}">${good ? '✓' : '⚠'} ${txt}</span>`;
    const kpis = [
      ui.kpi('Volume da rede', f.int(N.volume), [`<span>Média ${f.int(N.media)}/dia por hub</span>`, N.ader != null && M.aderenciaMin ? pill(N.ader >= M.aderenciaMin, `${f.pct(N.ader)} do projetado`) : '']),
      ui.kpi('PHD da rede', f.int(N.phd), [M.phd && N.phd != null ? pill(N.phd >= M.phd, `meta ${M.phd}`) : '', ext('phd', true)]),
      ui.kpi('HC presente (média)', f.int(N.hc), [`<span>pessoas por dia, somando os hubs</span>`, N.absPct != null && M.absMax ? pill(N.absPct <= M.absMax, `ABS ${f.pct(N.absPct)}`) : '']),
      ui.kpi('Rotas', f.int(N.rotas), [`<span>SPR médio ${f.dec(N.spr)}</span>`]),
      ui.kpi('DS (média)', f.pct(N.ds, 2), [N.ds != null && M.dsMin ? pill(N.ds >= M.dsMin, `meta ${f.pct(M.dsMin, 0)}`) : '', ext('ds', true)]),
      ui.kpi('DS D0 (média)', f.pct(N.ds0, 2), [N.ds0 != null && M.dsD0Min ? pill(N.ds0 >= M.dsD0Min, `meta ${f.pct(M.dsD0Min, 0)}`) : '', ext('ds0', true)]),
      ui.kpi('Inventário TDP (média)', f.int(N.inv), [`<span>${f.pct(N.inv3)} com 3+ dias</span>`]),
      ui.kpi('On Hold', f.int(N.onHold), [`<span>Retorno SOC ${f.int(N.retSoc)} · avarias ${f.dec(N.av10k, 1)}/10 mil</span>`]),
      ui.kpi('Avarias registradas', f.int(N.avarias), [N.avAbertas ? `<span class="pill warn">${f.int(N.avAbertas)} em aberto</span>` : '<span class="pill good">✓ nenhuma em aberto</span>']),
      ui.kpi('Erros de piso', f.int(N.erros), [ext('erros', false)]),
      ui.kpi('Parcel sem AT', f.int(N.semAt), [`<span>de ${f.int(N.parcelPac)} pacote(s) consultados</span>`]),
    ];
    // Placar: uma linha por hub, cores pelas metas do próprio hub, linha da rede no fim; clique no título ordena.
    const col = COLS.find(c => c[0] === sortBy) || COLS[0];
    const rows = res.slice().sort((a, b) => {
      const da = !!(a.s && hasData(a.s.acc)), db = !!(b.s && hasData(b.s.acc));
      if (!da || !db) return da ? -1 : db ? 1 : 0;
      const x = a.s.k[col[0]], y = b.s.k[col[0]];
      if (x == null || y == null) return x == null ? 1 : -1;
      return sortDesc ? y - x : x - y;
    });
    const cell = (c, h, v) => { const tn = c[3] && v != null ? c[3](metasOf(h), v) : ''; return `<td class="hm-c ${tn}">${v == null ? '<span class="muted">·</span>' : esc(c[2](v))}</td>`; };
    const table = `<div class="table-wrap full"><table class="pc-table hm cs-table cs-score"><thead><tr><th class="left">Hub</th>
      ${COLS.map(c => `<th><button class="cs-sort ${c[0] === sortBy ? 'on' : ''}" data-cs-sort="${c[0]}" title="Ordenar por ${esc(c[1])}">${esc(c[1])}${c[0] === sortBy ? (sortDesc ? ' ↓' : ' ↑') : ''}</button></th>`).join('')}</tr></thead><tbody>
      ${rows.map(({ h, s, error }) => s && !hasData(s.acc)
        ? `<tr class="muted"><td class="left"><b>${esc(h.id)}</b> <span class="muted small">${esc(h.nome || '')}</span></td><td colspan="${COLS.length}" class="left">sem lançamentos no período</td></tr>`
        : s
        ? `<tr><td class="left"><b>${esc(h.id)}</b> <span class="muted small">${esc(h.nome || '')}</span></td>${COLS.map(c => cell(c, h, s.k[c[0]])).join('')}</tr>`
        : `<tr class="muted"><td class="left"><b>${esc(h.id)}</b> <span class="muted small">${esc(h.nome || '')}</span></td><td colspan="${COLS.length}" class="left"><span class="pill warn">${esc(error)}</span></td></tr>`).join('')}
      <tr class="cs-net"><td class="left"><b>Rede</b> <span class="muted small">${ok.length} de ${hubs.length} hub(s) com lançamentos</span></td>${COLS.map(c => cell(c, { cfg: {} }, N[c[0]])).join('')}</tr>
      </tbody></table></div>`;
    // Mapas de calor hub × dia (volume e PHD), para ver de uma vez os dias fora do padrão.
    const dates = ok[0].s.m.dates;
    const heat = (title, sub, get, fmt, tn) => `<section class="card w12"><div class="card-head"><div><div class="card-title">${title}</div><div class="card-sub">${sub}</div></div></div>
      <div class="table-wrap full"><table class="pc-table hm cs-heat"><thead><tr><th class="left">Hub</th>${dates.map(d => `<th>${esc(d.slice(0, 5))}</th>`).join('')}</tr></thead><tbody>
      ${ok.map(x => `<tr><td class="left"><b>${esc(x.h.id)}</b></td>${dates.map((_, i) => { const v = get(x.s.m, i); return `<td class="hm-c ${v != null && tn ? tn(metasOf(x.h), v) : ''}">${v == null ? '<span class="muted">·</span>' : esc(fmt(v))}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div></section>`;
    const phdDay = (m, i) => { const den = m.phd.people[i] + m.phd.dw[i]; return m.rec.total[i] && den ? Math.round(m.rec.total[i] / den) : null; };
    const odd = ok.filter(x => x.s.odd.length);
    const oddHtml = odd.length ? `<div class="rg-warn">⚠ Possível erro de lançamento (distorce PHD e HC): ${odd.map(x => `<b>${esc(x.h.id)}</b> ${esc(x.s.odd.join(', '))}`).join(' · ')}
      <span class="muted">Confira em Ferramentas → Lançar indicadores do hub.</span></div>` : '';
    return `${oddHtml}<div class="kpis">${kpis.join('')}</div>
      <div class="grid">
        <section class="card w12"><div class="card-head"><div><div class="card-title">Placar dos hubs</div>
          <div class="card-sub">Período do filtro · cores pelas metas de cada hub · clique no título da coluna para ordenar · HC e inventário são médias por dia</div></div></div>${table}</section>
        ${ui.card('csVolDia', 'Volume recebido por dia', 'Empilhado por hub · número acima = total da rede', { w: 12, h: 'tall' })}
        ${ui.card('csPhd', 'PHD por hub', 'Pacotes ÷ (presentes + diaristas) no período · tracejado = meta', { w: 6 })}
        ${ui.card('csDs', 'DS e DS D0 por hub', 'Médias do período · tracejado = metas', { w: 6 })}
        ${ui.card('csPhdDia', 'PHD por dia', 'Uma linha por hub · tracejado = meta', { w: 6 })}
        ${ui.card('csDsDia', 'DS por dia', 'Uma linha por hub · tracejado = meta', { w: 6 })}
        ${ui.card('csAbs', '% ABS e % DW por hub', 'Ausências e diaristas ÷ presentes · tracejado = meta de ABS', { w: 6 })}
        ${ui.card('csAder', 'Aderência à projeção por hub', 'Volume real ÷ projetado · tracejado = meta', { w: 6 })}
        ${ui.card('csAging', 'Inventário por aging', 'Composição do inventário de cada hub no período (%)', { w: 6 })}
        ${ui.card('csRev', 'Qualidade por hub', 'Avarias (reversa) por 10 mil recebidos, avarias registradas e erros de piso', { w: 6 })}
        ${heat('Volume por dia', 'Hubs × dias do período', (m, i) => m.rec.total[i] || null, v => f.compact(v), null)}
        ${heat('PHD por dia', 'Verde = na meta do hub · amarelo = até 10% abaixo · vermelho = abaixo disso', phdDay, v => f.int(v), (Mh, v) => (Mh.phd ? (v >= Mh.phd ? 'good' : v >= Mh.phd * 0.9 ? 'warn' : 'bad') : ''))}
      </div>`;
  }

  function opsCharts(ok) {
    if (!ok.length) return;
    const M = window.APP_CONFIG.METAS || {};
    const lab = ok.map(x => x.h.id), n = lab.length, c = i => H.color((i % 6) + 1);
    const dates = ok[0].s.m.dates, days = dates.map(d => H.dayLabel(d));
    H.render('csVolDia', { labels: days, stacked: true, totals: true, datasets: ok.map((x, i) => H.bar(x.h.id, x.s.m.rec.total.map(v => v || null), c(i))) });
    H.render('csPhd', { labels: lab, legend: false, datasets: [H.bar('PHD', ok.map(x => x.s.k.phd), H.color(1)), ...(M.phd ? [H.ref(`Meta ${M.phd}`, M.phd, n)] : [])] });
    H.render('csDs', { labels: lab, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), yMin: Math.max(0, Math.floor((Math.min(...ok.flatMap(x => [x.s.k.ds, x.s.k.ds0]).filter(v => v != null), M.dsD0Min || 1) - 0.02) * 50) / 50), yMax: 1,
      datasets: [H.bar('DS', ok.map(x => x.s.k.ds), H.color(2)), H.bar('DS D0', ok.map(x => x.s.k.ds0), H.color(1)),
        ...(M.dsMin ? [H.ref(`Meta DS ${f.pct(M.dsMin, 0)}`, M.dsMin, n, H.color(2))] : []), ...(M.dsD0Min ? [H.ref(`Meta D0 ${f.pct(M.dsD0Min, 0)}`, M.dsD0Min, n, H.color(1))] : [])] });
    const phdDay = m => m.dates.map((_, i) => { const den = m.phd.people[i] + m.phd.dw[i]; return m.rec.total[i] && den ? Math.round(m.rec.total[i] / den) : null; });
    H.render('csPhdDia', { labels: days, datasets: [...ok.map((x, i) => H.line(x.h.id, phdDay(x.s.m), c(i), { spanGaps: true })), ...(M.phd ? [H.ref(`Meta ${M.phd}`, M.phd, dates.length)] : [])] });
    H.render('csDsDia', { labels: days, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), yMax: 1,
      yMin: Math.max(0, Math.floor((Math.min(...ok.flatMap(x => x.s.m.tr.ds).filter(v => v != null), M.dsMin || 1) - 0.02) * 50) / 50),
      datasets: [...ok.map((x, i) => H.line(x.h.id, x.s.m.tr.ds, c(i), { spanGaps: true })), ...(M.dsMin ? [H.ref(`Meta ${f.pct(M.dsMin, 0)}`, M.dsMin, dates.length)] : [])] });
    H.render('csAbs', { labels: lab, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 1),
      datasets: [H.bar('% ABS', ok.map(x => x.s.k.absPct), H.color(3)), H.bar('% DW', ok.map(x => x.s.k.dwPct), H.color(4)), ...(M.absMax ? [H.ref(`Meta ABS ${f.pct(M.absMax, 0)}`, M.absMax, n)] : [])] });
    H.render('csAder', { labels: lab, legend: false, yFormat: v => f.pct(v, 0), datasets: [H.bar('Aderência', ok.map(x => x.s.k.ader), H.color(2)), ...(M.aderenciaMin ? [H.ref(`Meta ${f.pct(M.aderenciaMin, 0)}`, M.aderenciaMin, n)] : [])] });
    H.render('csAging', { labels: lab, stacked: true, horizontal: true, yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 1), yMax: 1,
      datasets: window.AGING_NAMES.map((name, k) => H.bar(name, ok.map(x => (x.s.acc.invTot ? x.s.acc.aging[k] / x.s.acc.invTot : null)), H.seq(k + 1))) });
    H.render('csRev', { labels: lab, datasets: [H.bar('Avarias /10 mil (reversa)', ok.map(x => x.s.k.av10k), H.color(1)), H.bar('Avarias registradas', ok.map(x => x.s.k.avarias || null), H.color(3)), H.bar('Erros de piso', ok.map(x => x.s.k.erros || null), H.color(5))] });
  }

  document.addEventListener('click', e => {
    if (e.target.closest('[data-cs="reload"]') && ui && ui.isActive()) render(ui, true);
    const so = e.target.closest('[data-cs-sort]');
    if (so && ui && ui.isActive()) { const k = so.dataset.csSort; sortDesc = k === sortBy ? !sortDesc : true; sortBy = k; H.destroyAll(); render(ui); }
    const t = e.target.closest('[data-cs-tab]');
    // Trocar de aba usa o que já foi lido (cache de 3 min): não consulta as planilhas de novo.
    if (t && ui && ui.isActive() && window.RegionalViews) { window.RegionalViews.setConsolTab(t.dataset.csTab); H.destroyAll(); render(ui); }
  });

  return { render, clear: () => cache.clear() };
})();
