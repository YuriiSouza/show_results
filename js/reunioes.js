// Reuniões: o usuário monta uma apresentação com os indicadores que sempre leva para uma reunião (ex.: volume, PHD e
// DS) e um período padrão (ontem, últimos 7 dias, semana passada…). Na hora da reunião escolhe os dias e apresenta:
// tabela com os dias lado a lado, um gráfico por indicador e o modo apresentação (tela cheia, um slide por indicador).
// As reuniões ficam na guia Reunioes da planilha do hub (js/base.js), para toda a equipe; sem planilha, no aparelho.
window.Reunioes = (() => {
  const H = window.Charts, f = H.fmt;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const B = () => window.Base;
  const shared = () => !!(B() && B().enabled());
  const canEdit = () => !(window.Central && window.Central.on() && window.Central.readOnly());
  const LS = 'hub.reunioes';

  // ---------- Indicadores disponíveis ----------
  // agg: como o período é resumido (sum = soma; avg = média dos dias; last = último dia; fn = conta própria, ponderada).
  const at = (m, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), m) || [];
  const sumIdx = (arr, idx) => { const v = idx.map(i => arr[i]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const ratio = (num, den) => (m, idx) => { const n = sumIdx(at(m, num), idx), d = sumIdx(at(m, den), idx); return n != null && d ? n / d : null; };
  const pct = v => f.pct(v, 1), pct2 = v => f.pct(v, 2), dec = v => f.dec(v, 2);
  const CATALOG = [
    { key: 'rec.total', area: 'Recebimento', label: 'Volume recebido', agg: 'sum' },
    { key: 'rec.am', area: 'Recebimento', label: 'Recebimento AM', agg: 'sum' },
    { key: 'rec.pm', area: 'Recebimento', label: 'Recebimento PM', agg: 'sum' },
    { key: 'rec.projetado', area: 'Recebimento', label: 'Volume projetado', agg: 'sum' },
    { key: 'rec.aderencia', area: 'Recebimento', label: 'Aderência ao projetado', fmt: pct, agg: ratio('rec.total', 'rec.projetado'), meta: M => ({ v: M.aderenciaMin, dir: 'min' }) },
    { key: 'rec.packedXpt', area: 'Recebimento', label: 'Packed XPT', agg: 'sum' },
    { key: 'rec.pctXpt', area: 'Recebimento', label: '% XPT do volume', fmt: pct, agg: ratio('rec.packedXpt', 'rec.total') },
    { key: 'hc.presente', area: 'HC & PHD', label: 'HC presente (AM + PM)', agg: 'avg' },
    { key: 'hc.am.presente', area: 'HC & PHD', label: 'HC presente AM', agg: 'avg' },
    { key: 'hc.pm.presente', area: 'HC & PHD', label: 'HC presente PM', agg: 'avg' },
    { key: 'hc.total.pctAbs', area: 'HC & PHD', label: '% ABS', fmt: pct, agg: ratio('hc.total.abs', 'hc.total.presente'), meta: M => ({ v: M.absMax, dir: 'max' }) },
    { key: 'hc.total.diaristas', area: 'HC & PHD', label: 'Diaristas', agg: 'sum' },
    { key: 'phd.phd', area: 'HC & PHD', label: 'PHD', meta: M => ({ v: M.phd, dir: 'min' }),
      agg: (m, idx) => { const v = sumIdx(m.rec.total, idx), p = sumIdx(m.phd.people, idx), d = sumIdx(m.phd.dw, idx); return v && (p || 0) + (d || 0) ? Math.round(v / ((p || 0) + (d || 0))) : null; } },
    { key: 'tr.rotas', area: 'Transporte', label: 'Rotas', agg: 'sum' },
    { key: 'tr.spr', area: 'Transporte', label: 'SPR', fmt: dec, agg: 'avg' },
    { key: 'tr.ats', area: 'Transporte', label: 'ATs no piso', agg: 'sum' },
    { key: 'tr.ds', area: 'Transporte', label: 'DS', fmt: pct2, agg: 'avg', meta: M => ({ v: M.dsMin, dir: 'min' }) },
    { key: 'tr.dsD0', area: 'Transporte', label: 'DS D0', fmt: pct2, agg: 'avg', meta: M => ({ v: M.dsD0Min, dir: 'min' }) },
    { key: 'inv.total', area: 'Inventário', label: 'Inventário TDP', agg: 'last' },
    { key: 'inv.ma.T1.total', area: 'Inventário', label: 'Macro Aging T1', agg: 'last' },
    { key: 'inv.ma.T3.total', area: 'Inventário', label: 'Macro Aging T3', agg: 'last' },
    { key: 'rev.onHold', area: 'Reversa', label: 'On Hold', agg: 'last' },
    { key: 'rev.avariaHub', area: 'Reversa', label: 'Avaria HUB', agg: 'sum' },
    { key: 'rev.avariaSoc', area: 'Reversa', label: 'Avaria SOC', agg: 'sum' },
    { key: 'rev.avariaXpt', area: 'Reversa', label: 'Avaria XPT', agg: 'sum' },
    { key: 'rev.retornoSoc', area: 'Reversa', label: 'Retorno SOC', agg: 'sum' },
  ];
  const BY_KEY = Object.fromEntries(CATALOG.map(c => [c.key, c]));
  const fmtOf = c => c.fmt || f.int;
  const aggLabel = c => (c.agg === 'sum' ? 'Total' : c.agg === 'last' ? 'Último dia' : 'Média');
  function aggregate(c, m, idx) {
    if (typeof c.agg === 'function') return c.agg(m, idx);
    const arr = at(m, c.key);
    if (c.agg === 'sum') return sumIdx(arr, idx);
    if (c.agg === 'last') { for (let k = idx.length - 1; k >= 0; k--) if (arr[idx[k]] != null) return arr[idx[k]]; return null; }
    const v = idx.map(i => arr[i]).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  const metaOf = c => { const M = (window.APP_CONFIG && window.APP_CONFIG.METAS) || {}; const r = c.meta ? c.meta(M) : null; return r && r.v != null ? r : null; };
  const okMeta = (c, v) => { const mt = metaOf(c); if (!mt || v == null) return null; return mt.dir === 'min' ? v >= mt.v : v <= mt.v; };

  // ---------- Período ----------
  const PERIODOS = [
    ['ontem', 'Ontem'], ['hoje', 'Hoje'], ['ult7', 'Últimos 7 dias (até ontem)'], ['semana', 'Semana passada (seg a dom)'],
    ['semanaAtual', 'Esta semana (seg até ontem)'], ['mes', 'Mês atual (até ontem)'], ['mesAnt', 'Mês anterior'], ['escolher', 'Escolher na hora'],
  ];
  const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dow = iso => new Date(`${iso}T12:00:00Z`).getUTCDay();   // 0 = domingo
  function periodRange(kind, today = todayIso()) {
    const ontem = addDays(today, -1);
    const segunda = iso => addDays(iso, -((dow(iso) + 6) % 7));
    switch (kind) {
      case 'hoje': return { from: today, to: today };
      case 'ult7': return { from: addDays(ontem, -6), to: ontem };
      case 'semana': { const s = addDays(segunda(today), -7); return { from: s, to: addDays(s, 6) }; }
      case 'semanaAtual': { const s = segunda(today); return s > ontem ? { from: addDays(s, -7), to: ontem } : { from: s, to: ontem }; }
      case 'mes': return { from: `${ontem.slice(0, 7)}-01`, to: ontem };
      case 'mesAnt': { const first = `${today.slice(0, 7)}-01`, last = addDays(first, -1); return { from: `${last.slice(0, 7)}-01`, to: last }; }
      default: return { from: ontem, to: ontem };
    }
  }
  const isoOf = d => d.split('/').reverse().join('-');
  const brOf = iso => iso.split('-').reverse().join('/');
  const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 120; d = addDays(d, 1)) out.push(d); return out; };

  // ---------- Armazenamento ----------
  const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) { return []; } };
  const lsSet = v => { try { localStorage.setItem(LS, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } };
  const list = () => (shared() ? B().reuniaoList().map(r => ({ id: r.id, nome: r.nome, ...r.cfg, user: r.user, at: r.at })) : lsGet());
  async function save(r) {
    const cfg = { periodo: r.periodo, itens: r.itens };
    if (shared()) return B().reuniaoSave(r.id, r.nome, cfg);
    lsSet([...lsGet().filter(x => x.id !== r.id), { id: r.id, nome: r.nome, ...cfg }]);
  }
  async function remove(id) {
    if (shared()) return B().reuniaoDelete(id);
    lsSet(lsGet().filter(x => x.id !== id));
  }
  const newId = () => `R${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // ---------- Estado da tela ----------
  let ui = null;
  const st = { view: 'list', edit: null, cur: null, from: '', to: '', off: new Set(), slide: 0 };

  function render(ctx) {
    ui = ctx;
    draw();
    if (shared()) B().load().then(() => { if (ui.isActive()) draw(); });
  }
  function draw() {
    if (st.view === 'edit' && st.edit) return drawEdit();
    if (st.view === 'show' && st.cur) return drawShow();
    drawList();
  }

  // ---------- Lista ----------
  function drawList() {
    const items = list().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const perLabel = k => (PERIODOS.find(p => p[0] === k) || PERIODOS[0])[1];
    ui.main.innerHTML = `${ui.head('Reuniões', canEdit() ? '<button class="btn-primary solid" data-ru="new">＋ Nova reunião</button>' : '')}
      <p class="muted reu-intro">Monte uma vez os indicadores que você sempre apresenta numa reunião. Na hora, escolha os dias e clique em <b>Apresentar</b>.
        ${shared() ? 'As reuniões ficam na planilha do hub e aparecem para toda a equipe.' : 'Sem planilha do hub conectada, as reuniões ficam só neste aparelho.'}</p>
      ${items.length ? `<div class="reu-list">${items.map(r => `
        <section class="card reu-item">
          <div class="reu-item-head"><div><div class="card-title">${esc(r.nome)}</div>
            <div class="card-sub">${(r.itens || []).length} indicador(es) · ${esc(perLabel(r.periodo))}${r.user ? ` · por ${esc(r.user)}` : ''}</div></div></div>
          <div class="reu-chips">${(r.itens || []).filter(k => BY_KEY[k]).map(k => `<span class="pill">${esc(BY_KEY[k].label)}</span>`).join('')}</div>
          <div class="reu-actions">
            <button class="btn-primary solid" data-ru="show" data-id="${esc(r.id)}">▶ Apresentar</button>
            ${canEdit() ? `<button class="tool" data-ru="edit" data-id="${esc(r.id)}">Editar</button>
            <button class="tool" data-ru="dup" data-id="${esc(r.id)}">Duplicar</button>
            <button class="tool danger" data-ru="del" data-id="${esc(r.id)}">Excluir</button>` : ''}
          </div>
        </section>`).join('')}</div>`
      : ui.empty(canEdit() ? 'Nenhuma reunião ainda. Clique em <b>＋ Nova reunião</b> e escolha os indicadores.' : 'Nenhuma reunião cadastrada no hub.')}`;
  }

  // ---------- Editor ----------
  function drawEdit() {
    const e = st.edit;
    const areas = [...new Set(CATALOG.map(c => c.area))];
    ui.main.innerHTML = `${ui.head(e.isNew ? 'Nova reunião' : 'Editar reunião', '<button class="tool" data-ru="back">← Voltar</button>')}
      <section class="card reu-edit">
        <div class="reu-form">
          <label>Nome da reunião<input id="ruNome" type="text" maxlength="80" placeholder="Ex.: Reunião semanal com a gerência" value="${esc(e.nome)}"></label>
          <label>Período padrão<select id="ruPer">${PERIODOS.map(([k, l]) => `<option value="${k}" ${k === e.periodo ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <div class="reu-pick">
          <div><h3>Indicadores disponíveis</h3>
            ${areas.map(a => `<div class="reu-area"><div class="reu-area-t">${a}</div>${CATALOG.filter(c => c.area === a).map(c => {
              const on = e.itens.includes(c.key);
              return `<button class="reu-opt ${on ? 'on' : ''}" data-ru="toggle" data-key="${c.key}">${on ? '✓' : '＋'} ${esc(c.label)}</button>`;
            }).join('')}</div>`).join('')}</div>
          <div><h3>Na apresentação, nesta ordem (${e.itens.length})</h3>
            ${e.itens.length ? `<ol class="reu-sel">${e.itens.map((k, n) => `<li><span>${esc(BY_KEY[k].label)}</span>
              <button class="tool" data-ru="up" data-n="${n}" ${n ? '' : 'disabled'} title="Subir">↑</button>
              <button class="tool" data-ru="down" data-n="${n}" ${n < e.itens.length - 1 ? '' : 'disabled'} title="Descer">↓</button>
              <button class="tool" data-ru="toggle" data-key="${k}" title="Tirar">×</button></li>`).join('')}</ol>`
              : '<p class="muted">Clique nos indicadores ao lado para incluir.</p>'}
          </div>
        </div>
        <div class="reu-actions"><button class="btn-primary solid" data-ru="save">Salvar reunião</button><button class="tool" data-ru="back">Cancelar</button></div>
      </section>`;
  }
  function syncForm() {
    const n = document.getElementById('ruNome'), p = document.getElementById('ruPer');
    if (n) st.edit.nome = n.value;
    if (p) st.edit.periodo = p.value;
  }

  // ---------- Apresentação ----------
  // Melhor para cima (up) ou para baixo (down): dá a cor da variação contra o período anterior.
  const BETTER = { up: ['rec.total', 'rec.aderencia', 'rec.packedXpt', 'phd.phd', 'tr.rotas', 'tr.ds', 'tr.dsD0', 'hc.presente', 'hc.am.presente', 'hc.pm.presente'],
    down: ['hc.total.pctAbs', 'tr.ats', 'inv.total', 'inv.ma.T1.total', 'inv.ma.T3.total', 'rev.onHold', 'rev.avariaHub', 'rev.avariaSoc', 'rev.avariaXpt', 'rev.retornoSoc'] };
  const betterOf = c => (BETTER.up.includes(c.key) ? 'up' : BETTER.down.includes(c.key) ? 'down' : null);
  const isRate = c => c.fmt === pct || c.fmt === pct2 || c.agg === 'avg' || c.key === 'phd.phd';
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const dShort = iso => `${iso.slice(8)}/${iso.slice(5, 7)}`;
  const dLong = iso => `${+iso.slice(8)} ${MES[+iso.slice(5, 7) - 1]}`;
  const rangeTxt = (a, b) => (a === b ? `${dLong(a)} ${a.slice(0, 4)}` : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)} a ${dLong(b)} ${b.slice(0, 4)}` : `${dLong(a)} a ${dLong(b)} ${b.slice(0, 4)}`);

  function openShow(r) {
    st.cur = r; st.view = 'show'; st.off = new Set(); st.slide = 0;
    const rg = periodRange(r.periodo === 'escolher' ? 'ontem' : r.periodo);
    st.from = rg.from; st.to = rg.to;
    draw();
  }
  function selection() {
    const m = ui.model();
    const pos = new Map(m.dates.map((d, i) => [isoOf(d), i]));
    const days = daysBetween(st.from, st.to);
    const on = days.filter(d => !st.off.has(d));
    // Período anterior do mesmo tamanho, logo antes (para a variação ▲▼).
    const n = days.length, pFrom = addDays(st.from, -n), pTo = addDays(st.from, -1);
    const prevIdx = daysBetween(pFrom, pTo).map(d => pos.get(d)).filter(i => i != null);
    return { m, days, on, idx: on.map(d => pos.get(d)).filter(i => i != null), pos, prevIdx, prevTxt: rangeTxt(pFrom, pTo) };
  }
  const cellOf = (c, m, i) => (i == null ? null : at(m, c.key)[i]);

  // Tudo o que um indicador mostra: total do período, anterior, variação, meta, melhor/pior dia e dias fora da meta.
  function stats(c, sel) {
    const F = fmtOf(c), mt = metaOf(c), better = betterOf(c);
    const vals = sel.on.map(d => ({ d, v: cellOf(c, sel.m, sel.pos.get(d)) }));
    const have = vals.filter(x => x.v != null);
    const tot = aggregate(c, sel.m, sel.idx), prev = sel.prevIdx.length ? aggregate(c, sel.m, sel.prevIdx) : null;
    let delta = null;
    if (tot != null && prev != null && prev !== 0) {
      const diff = isRate(c) && (c.fmt === pct || c.fmt === pct2) ? tot - prev : (tot - prev) / Math.abs(prev);
      const pts = isRate(c) && (c.fmt === pct || c.fmt === pct2);
      const up = diff > 0, flat = Math.abs(diff) < (pts ? 0.0005 : 0.005);
      delta = { up, flat, txt: flat ? 'estável' : `${up ? '▲' : '▼'} ${pts ? `${f.dec(Math.abs(diff) * 100, 1)} p.p.` : f.pct(Math.abs(diff), 1)}`,
        tone: flat || !better ? 'neutral' : (up === (better === 'up') ? 'good' : 'bad'), prev: F(prev) };
    }
    const best = have.length ? have.reduce((a, b) => ((better === 'down' ? b.v < a.v : b.v > a.v) ? b : a)) : null;
    const worst = have.length ? have.reduce((a, b) => ((better === 'down' ? b.v > a.v : b.v < a.v) ? b : a)) : null;
    const off = mt ? have.filter(x => (mt.dir === 'min' ? x.v < mt.v : x.v > mt.v)) : [];
    return { F, mt, better, vals, have, tot, prev, delta, ok: okMeta(c, tot), best, worst, off };
  }
  const deltaHtml = s => (s.delta ? `<span class="ru-delta ${s.delta.tone}" title="Período anterior: ${esc(s.delta.prev)}">${s.delta.txt}</span>` : '');
  const metaPill = s => (s.mt && s.ok != null ? `<span class="ru-meta ${s.ok ? 'good' : 'bad'}">${s.ok ? '✓ na meta' : '⚠ fora da meta'} · ${s.F(s.mt.v)}</span>` : '');
  function insights(c, s) {
    const out = [];
    if (s.best && s.have.length > 1) out.push(`<b>Melhor dia:</b> ${WD[dow(s.best.d)]} ${dShort(s.best.d)} · ${s.F(s.best.v)}`);
    if (s.worst && s.have.length > 1 && s.worst.d !== s.best.d) out.push(`<b>Pior dia:</b> ${WD[dow(s.worst.d)]} ${dShort(s.worst.d)} · ${s.F(s.worst.v)}`);
    if (s.mt) out.push(s.off.length ? `<b>${s.off.length} de ${s.have.length} dia(s)</b> fora da meta (${s.F(s.mt.v)})` : `<b>Todos os dias</b> dentro da meta (${s.F(s.mt.v)})`);
    if (c.agg === 'sum' && s.have.length > 1) out.push(`<b>Média por dia:</b> ${s.F(s.tot / s.have.length)}`);
    if (s.delta) out.push(`<b>Período anterior:</b> ${s.delta.prev}`);
    if (s.have.length < s.vals.length) out.push(`${s.vals.length - s.have.length} dia(s) sem lançamento`);
    return out;
  }

  // Gráfico em SVG (desenhado aqui, sem Chart.js): colunas finas com ponta arredondada, ou linha com pontos para
  // taxas e médias; grade em linhas finas; meta tracejada com rótulo; dias fora da meta em vermelho; valor escrito só
  // no maior, no menor e no último dia. Passar o mouse mostra o valor de cada dia.
  const niceStep = span => { const raw = span / 4, p = 10 ** Math.floor(Math.log10(raw || 1)), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
  function svgChart(c, s, { big = false, W = 1000, H } = {}) {
    W = Math.max(280, Math.round(W));
    const Hh = Math.max(200, Math.round(H || (big ? 420 : 280))), L = 64, R = s.mt ? 96 : 24, T = 28, Bm = 48;
    const pts = s.vals, n = pts.length;
    if (!n || !s.have.length) return '<div class="ru-empty">Sem valores lançados nesses dias</div>';
    const nums = s.have.map(x => x.v).concat(s.mt ? [s.mt.v] : []);
    const rate = isRate(c), isPct = c.fmt === pct || c.fmt === pct2;
    let lo = rate ? Math.min(...nums) : 0, hi = Math.max(...nums);
    if (rate) { const pad = (hi - lo) * 0.25 || Math.abs(hi) * 0.05 || 1; lo -= pad; hi += pad; if (isPct) { lo = Math.max(0, lo); if (Math.max(...nums) <= 1) hi = Math.min(hi, 1); } if (!isPct && lo < 0) lo = 0; }
    const step = niceStep(hi - lo); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step || step;
    const y = v => T + (Hh - T - Bm) * (1 - (v - lo) / (hi - lo));
    const band = (W - L - R) / n, x = i => L + band * (i + 0.5);
    const tickF = isPct ? v => f.pct(v, c.fmt === pct2 ? 1 : 0) : v => (Math.abs(v) >= 10000 ? f.compact(v) : f.int(v));
    let g = '';
    for (let v = lo; v <= hi + step / 2; v += step) g += `<line class="ru-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ru-tick" x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${tickF(v)}</text>`;
    const offSet = new Set(s.off.map(o => o.d));
    const label = new Set();
    if (s.have.length) { label.add(s.have.reduce((a, b) => (b.v > a.v ? b : a)).d); label.add(s.have.reduce((a, b) => (b.v < a.v ? b : a)).d); label.add(s.have[s.have.length - 1].d); }
    let marks = '';
    if (!rate) {
      const bw = Math.min(band * 0.56, big ? 40 : 28);
      pts.forEach((p, i) => {
        if (p.v == null) return;
        const top = y(Math.max(p.v, lo)), base = y(lo), h = Math.max(base - top, 1), r = Math.min(5, h / 2, bw / 2), cx = x(i), x0 = cx - bw / 2;
        marks += `<path class="ru-bar ${offSet.has(p.d) ? 'off' : ''}" d="M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${base} Z"><title>${WD[dow(p.d)]} ${dShort(p.d)}: ${s.F(p.v)}</title></path>`;
        if (label.has(p.d)) marks += `<text class="ru-val" x="${cx}" y="${top - 8}" text-anchor="middle">${s.F(p.v)}</text>`;
      });
    } else {
      const seg = []; let cur = [];
      pts.forEach((p, i) => { if (p.v == null) { if (cur.length) seg.push(cur); cur = []; } else cur.push([x(i), y(p.v), p]); });
      if (cur.length) seg.push(cur);
      seg.forEach(sg => {
        const dl = sg.map(([a, b], k) => `${k ? 'L' : 'M'}${a},${b}`).join(' ');
        if (sg.length > 1) marks += `<path class="ru-area" d="${dl} L${sg[sg.length - 1][0]},${y(lo)} L${sg[0][0]},${y(lo)} Z"/>`;
        marks += `<path class="ru-line" d="${dl}"/>`;
      });
      pts.forEach((p, i) => {
        if (p.v == null) return;
        marks += `<circle class="ru-dot ${offSet.has(p.d) ? 'off' : ''}" cx="${x(i)}" cy="${y(p.v)}" r="${big ? 6 : 5}"><title>${WD[dow(p.d)]} ${dShort(p.d)}: ${s.F(p.v)}</title></circle>`;
        if (label.has(p.d)) {
          // Rótulo acima do ponto; se for bater na linha da meta (ou no topo), vai para baixo dele.
          let ly = y(p.v) - 14;
          if ((s.mt && Math.abs(ly - 4 - y(s.mt.v)) < 14) || ly < T) ly = y(p.v) + 24;
          marks += `<text class="ru-val" x="${x(i)}" y="${ly}" text-anchor="middle">${s.F(p.v)}</text>`;
        }
      });
    }
    const metaLine = s.mt && s.mt.v >= lo && s.mt.v <= hi ? `<line class="ru-goal" x1="${L}" x2="${W - R}" y1="${y(s.mt.v)}" y2="${y(s.mt.v)}"/><text class="ru-goal-t" x="${W - R + 8}" y="${y(s.mt.v) + 4}">Meta ${s.F(s.mt.v)}</text>` : '';
    const every = n > 16 ? Math.ceil(n / 16) : 1;
    const xl = pts.map((p, i) => (i % every ? '' : `<text class="ru-x" x="${x(i)}" y="${Hh - Bm + 20}" text-anchor="middle">${dShort(p.d)}</text>${n <= 16 ? `<text class="ru-x2" x="${x(i)}" y="${Hh - Bm + 36}" text-anchor="middle">${WD[dow(p.d)]}</text>` : ''}`)).join('');
    const legend = s.mt ? `<div class="ru-legend"><span><i class="k ${rate ? 'dot' : ''}"></i>${esc(c.label)}</span><span><i class="k off ${rate ? 'dot' : ''}"></i>Fora da meta</span><span><i class="k goal"></i>Meta</span></div>` : '';
    return `${legend}<svg class="ru-svg" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="${esc(c.label)} por dia">${g}${metaLine}${marks}<line class="ru-axis" x1="${L}" x2="${W - R}" y1="${y(lo)}" y2="${y(lo)}"/>${xl}</svg>`;
  }
  function spark(c, s) {
    const v = s.vals.map(p => p.v), have = v.filter(x => x != null);
    if (have.length < 2) return '';
    const lo = Math.min(...have), hi = Math.max(...have), W = 160, Hh = 36;
    const pts = v.map((a, i) => (a == null ? null : [(W - 8) * (i / (v.length - 1 || 1)) + 4, Hh - 4 - (Hh - 8) * ((a - lo) / ((hi - lo) || 1))])).filter(Boolean);
    const last = pts[pts.length - 1];
    return `<svg class="ru-spark" viewBox="0 0 ${W} ${Hh}" aria-hidden="true"><path d="${pts.map((p, k) => `${k ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')}"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5"/></svg>`;
  }
  function tile(c, s, n) {
    return `<div class="ru-tile" style="--i:${n}"><div class="ru-tile-l">${esc(c.label)}</div>
      <div class="ru-tile-v">${s.F(s.tot)}</div><div class="ru-tile-sub">${aggLabel(c)}${s.delta ? ` · ${deltaHtml(s)}` : ''}</div>
      <div class="ru-tile-foot">${metaPill(s)}${spark(c, s)}</div></div>`;
  }
  function tableHtml(sel, its) {
    const { m, on, pos } = sel;
    return `<div class="reu-table-wrap"><table class="reu-table"><thead><tr><th>Indicador</th>
      ${on.map(d => `<th>${dShort(d)}<small>${WD[dow(d)]}</small></th>`).join('')}<th class="reu-agg">Período</th></tr></thead>
      <tbody>${its.map(c => {
        const F = fmtOf(c), tot = aggregate(c, m, sel.idx), ok = okMeta(c, tot);
        return `<tr><td>${esc(c.label)}</td>${on.map(d => { const v = cellOf(c, m, pos.get(d)), o = okMeta(c, v);
          return `<td class="${o == null ? '' : o ? 'good' : 'bad'}">${v == null ? '<span class="muted">—</span>' : `${o === false ? '⚠ ' : ''}${F(v)}`}</td>`; }).join('')}
          <td class="reu-agg ${ok == null ? '' : ok ? 'good' : 'bad'}"><b>${F(tot)}</b><small>${aggLabel(c)}</small></td></tr>`;
      }).join('')}</tbody></table></div>`;
  }
  const items = () => (st.cur.itens || []).map(k => BY_KEY[k]).filter(Boolean);
  const hubTxt = () => { const C = window.APP_CONFIG || {}; return [C.HUB_NAME, C.HUB_CITY].filter(Boolean).join(' · '); };

  function drawShow() {
    const r = st.cur, sel = selection(), its = items();
    const periodoTxt = rangeTxt(st.from, st.to);
    ui.main.innerHTML = `${ui.head(esc(r.nome), `<button class="tool" data-ru="back">← Reuniões</button>`)}
      <div class="reu-bar card">
        <label>Período<select id="ruShowPer">${PERIODOS.filter(p => p[0] !== 'escolher').map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}<option value="" selected>Escolher datas…</option></select></label>
        <label>De<span class="reu-date"><input type="date" id="ruFrom" value="${st.from}"></span></label>
        <label>Até<span class="reu-date"><input type="date" id="ruTo" value="${st.to}"></span></label>
        <button class="btn-primary solid" data-ru="present" ${its.length && sel.idx.length ? '' : 'disabled'}>⛶ Modo apresentação</button>
      </div>
      <div class="reu-days" title="Clique num dia para tirar ou pôr de volta na apresentação">${sel.days.map(d => `<button class="reu-day ${st.off.has(d) ? 'off' : ''} ${sel.pos.has(d) ? '' : 'nodata'}" data-ru="day" data-d="${d}">${dShort(d)} <small>${WD[dow(d)]}</small></button>`).join('')}</div>
      ${!its.length ? ui.empty('Esta reunião não tem indicadores. Clique em Editar para escolher.')
        : !sel.idx.length ? ui.empty(`Nenhum dia com dados lançados em ${periodoTxt}.`)
        : `<div class="ru-tiles">${its.map((c, n) => tile(c, stats(c, sel), n)).join('')}</div>
        <p class="muted small ru-cmp">Variação ▲▼ contra o período anterior do mesmo tamanho (${sel.prevTxt}). Verde = melhorou, vermelho = piorou.</p>
        <div class="grid">
          ${ui.card('ruTbl', 'Dia a dia', `${periodoTxt} · ${sel.on.length} dia(s)`, { w: 12, body: tableHtml(sel, its) })}
          ${its.map(c => { const s = stats(c, sel); return `<section class="card w${its.length === 1 ? 12 : 6} ru-card"><div class="card-head"><div><div class="card-title">${esc(c.label)}</div>
            <div class="card-sub">${aggLabel(c)} no período: <b>${s.F(s.tot)}</b> ${deltaHtml(s)}</div></div><div class="card-tools">${metaPill(s)}</div></div>
            <div class="ru-chart" data-ci="${its.indexOf(c)}"></div></section>`; }).join('')}
        </div>`}`;
    if (its.length && sel.idx.length) mountCharts(ui.main, its, its.map(c => stats(c, sel)));
  }
  // Os gráficos são desenhados na largura real da caixa (texto sempre no mesmo tamanho, sem esticar).
  function mountCharts(root, its, S) {
    root.querySelectorAll('.ru-chart').forEach(el => {
      const k = +el.dataset.ci, big = el.dataset.big === '1';
      el.innerHTML = svgChart(its[k], S[k], { big, W: el.clientWidth || 600, H: big ? Math.min(Math.max(el.clientHeight - 30, 260), 520) : 280 });
    });
  }

  // Modo apresentação: tela cheia com capa, resumo em cards, um slide por indicador e a tabela dia a dia.
  // ← → (ou espaço) trocam o slide, Esc sai; a barra de cima mostra em que parte está.
  function present() {
    const sel = selection(), its = items();
    if (!its.length || !sel.idx.length) return;
    document.querySelector('.reu-show')?.remove();
    const box = document.createElement('div');
    box.className = 'reu-show';
    document.body.appendChild(box);
    document.body.classList.add('reu-showing');
    fullscreen(true);
    const S = its.map(c => stats(c, sel));
    const periodoTxt = rangeTxt(st.from, st.to);
    const slides = [
      () => `<div class="ru-cover"><div class="ru-cover-brand">${esc(hubTxt())}</div><h1>${esc(st.cur.nome)}</h1>
          <div class="ru-cover-per">${periodoTxt}<span>${sel.on.length} dia(s) · comparado com ${sel.prevTxt}</span></div>
          <div class="ru-cover-chips">${its.map(c => `<span>${esc(c.label)}</span>`).join('')}</div></div>`,
      () => `<div class="ru-slide-pad"><div class="ru-kicker">Resumo do período</div><h2>${periodoTxt}</h2>
          <div class="ru-tiles big" style="--cols:${its.length <= 3 ? its.length : its.length === 4 ? 2 : its.length <= 6 ? 3 : 4}">${its.map((c, n) => tile(c, S[n], n)).join('')}</div></div>`,
      ...its.map((c, n) => () => { const s = S[n];
        return `<div class="ru-slide-pad ru-ind"><div class="ru-ind-side"><div class="ru-kicker">${esc(c.area)}</div><h2>${esc(c.label)}</h2>
            <div class="ru-hero">${s.F(s.tot)}</div><div class="ru-hero-sub">${aggLabel(c)} no período ${deltaHtml(s)}</div>
            ${metaPill(s)}<ul class="ru-insights">${insights(c, s).map(t => `<li>${t}</li>`).join('')}</ul></div>
          <div class="ru-ind-chart ru-chart" data-ci="${n}" data-big="1"></div></div>`; }),
      () => `<div class="ru-slide-pad"><div class="ru-kicker">Detalhe</div><h2>Dia a dia</h2>${tableHtml(sel, its)}</div>`,
    ];
    const total = slides.length;
    box.innerHTML = `<div class="ru-progress">${slides.map((_, k) => `<i data-rs="go" data-k="${k}"></i>`).join('')}</div>
      <div class="reu-show-top"><span>${esc(st.cur.nome)} · ${periodoTxt}</span><span class="muted" id="ruCount"></span><button class="tool" data-rs="close">Sair (Esc)</button></div>
      <div class="reu-slide" id="ruSlideBox"></div>
      <div class="reu-show-nav"><button class="tool" data-rs="prev">← Anterior</button><button class="btn-primary solid" data-rs="next">Próximo →</button></div>`;
    let dir = 1;
    const paint = () => {
      const k = st.slide, sb = box.querySelector('#ruSlideBox');
      sb.innerHTML = `<div class="ru-anim ${dir > 0 ? 'fwd' : 'back'}">${slides[k]()}</div>`;
      mountCharts(sb, its, S);
      box.querySelector('#ruCount').textContent = `${k + 1} / ${total}`;
      box.querySelectorAll('.ru-progress i').forEach((el, j) => el.classList.toggle('on', j <= k));
      box.querySelector('[data-rs="prev"]').disabled = k === 0;
      box.querySelector('[data-rs="next"]').disabled = k === total - 1;
    };
    const close = () => { box.remove(); document.body.classList.remove('reu-showing'); document.removeEventListener('keydown', onKey, true); fullscreen(false); };
    const go = (d, abs) => { const n = abs != null ? abs : Math.max(0, Math.min(total - 1, st.slide + d)); if (n !== st.slide) { dir = n > st.slide ? 1 : -1; st.slide = n; paint(); } };
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); } else if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); }
    }
    box.addEventListener('click', e => { const b = e.target.closest('[data-rs]'); if (!b) return; ({ close, prev: () => go(-1), next: () => go(1), go: () => go(0, +b.dataset.k) })[b.dataset.rs](); });
    document.addEventListener('keydown', onKey, true);
    st.slide = 0; paint();
  }
  function fullscreen(on) {
    const a = window.hubApi;
    if (a && a.setFullscreen) return a.setFullscreen(on).catch(() => {});
    if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // ---------- Eventos ----------
  let rzT = 0;
  window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => {
    const show = document.querySelector('.reu-show');
    if (show && st.cur) { const sel = selection(), its = items(); mountCharts(show, its, its.map(c => stats(c, sel))); }
    else if (ui && ui.isActive() && st.view === 'show' && st.cur) { const sel = selection(), its = items(); if (its.length && sel.idx.length) mountCharts(ui.main, its, its.map(c => stats(c, sel))); }
  }, 150); });
  function init() {
    document.addEventListener('click', async e => {
      if (!ui || !ui.isActive()) return;
      const b = e.target.closest('[data-ru]');
      if (!b || !ui.main.contains(b)) return;
      const act = b.dataset.ru, find = () => list().find(x => x.id === b.dataset.id);
      if (act === 'new') { st.edit = { id: newId(), nome: '', periodo: 'ontem', itens: [], isNew: true }; st.view = 'edit'; return draw(); }
      if (act === 'edit' || act === 'dup') {
        const r = find(); if (!r) return;
        st.edit = act === 'dup' ? { id: newId(), nome: `${r.nome} (cópia)`, periodo: r.periodo, itens: [...(r.itens || [])], isNew: true } : { id: r.id, nome: r.nome, periodo: r.periodo, itens: [...(r.itens || [])] };
        st.view = 'edit'; return draw();
      }
      if (act === 'del') {
        const r = find(); if (!r) return;
        if (!(await window.uiConfirm(`Excluir a reunião "${r.nome}"? Ela some para toda a equipe.`, { ok: 'Excluir' }))) return;
        await remove(r.id); ui.toast('Reunião excluída'); return draw();
      }
      if (act === 'show') { const r = find(); if (r) openShow(r); return; }
      if (act === 'back') { st.view = 'list'; st.edit = null; st.cur = null; return draw(); }
      if (act === 'toggle') { syncForm(); const k = b.dataset.key, it = st.edit.itens; st.edit.itens = it.includes(k) ? it.filter(x => x !== k) : [...it, k]; return draw(); }
      if (act === 'up' || act === 'down') {
        syncForm(); const n = +b.dataset.n, j = act === 'up' ? n - 1 : n + 1, it = st.edit.itens;
        if (j < 0 || j >= it.length) return; [it[n], it[j]] = [it[j], it[n]]; return draw();
      }
      if (act === 'save') {
        syncForm();
        const r = st.edit; r.nome = r.nome.trim();
        if (!r.nome) return ui.toast('Dê um nome para a reunião.', true);
        if (!r.itens.length) return ui.toast('Escolha pelo menos um indicador.', true);
        try { await save(r); } catch (err) { return ui.toast(err.message, true); }
        ui.toast('Reunião salva'); st.view = 'list'; st.edit = null; return draw();
      }
      if (act === 'day') { const d = b.dataset.d; if (st.off.has(d)) st.off.delete(d); else st.off.add(d); return draw(); }
      if (act === 'present') return present();
    });
    document.addEventListener('change', e => {
      if (!ui || !ui.isActive() || st.view !== 'show') return;
      if (e.target.id === 'ruShowPer' && e.target.value) { const rg = periodRange(e.target.value); st.from = rg.from; st.to = rg.to; st.off = new Set(); return draw(); }
      if (e.target.id === 'ruFrom' || e.target.id === 'ruTo') {
        const a = document.getElementById('ruFrom').value, b = document.getElementById('ruTo').value;
        if (!a || !b) return;
        st.from = a <= b ? a : b; st.to = a <= b ? b : a; st.off = new Set();
        if (daysBetween(st.from, st.to).length >= 120) ui.toast('Mostrando no máximo 120 dias.', true);
        draw();
      }
    });
  }
  init();

  return { render, CATALOG, periodRange, aggregate };
})();
