// Reuniões: o usuário monta uma apresentação com os indicadores que sempre leva para uma reunião (ex.: volume, PHD e
// DS) e um período padrão (ontem, últimos 7 dias, semana passada…). Na hora da reunião escolhe os dias e apresenta:
// tabela com os dias lado a lado, um gráfico por indicador e o modo apresentação (tela cheia: capa, resumo, um slide por
// indicador e a tabela; tudo proporcional ao tamanho da tela, para ler de longe na TV ou no projetor).
// As reuniões ficam na guia Reunioes da planilha do hub (js/base.js), para toda a equipe; sem planilha, no aparelho.
window.Reunioes = (() => {
  const H = window.Charts, f = H.fmt;
  const esc = window.Util.escHtml;
  const B = () => window.Base;
  const shared = () => !!(B() && B().enabled());
  const canEdit = () => !(window.Central && window.Central.on() && window.Central.readOnly());
  const LS = 'hub.reunioes';

  // ---------- Indicadores disponíveis ----------
  // agg: como o período é resumido (sum = soma; avg = média dos dias; last = último dia; fn = conta própria, ponderada).
  // Painéis regionais (reg.*) e HSE (hse.*): não estão no modelo do app; vêm da guia Indicadores do hub (js/base.js).
  const isReg = path => /^(reg|hse)\./.test(path);
  const regGet = (iso, path) => { const x = B() && B().indicadorGet ? B().indicadorGet(iso, path) : null; return x ? x.v : null; };
  let memo = new Map();   // séries regionais já montadas; zera a cada desenho (selection)
  const regSeries = (m, path) => { const c = memo.get(path); if (c && c.m === m) return c.a; const a = m.dates.map(d => regGet(isoOf(d), path)); memo.set(path, { m, a }); return a; };
  const at = (m, path) => (isReg(path) ? regSeries(m, path) : path.split('.').reduce((o, k) => (o == null ? o : o[k]), m) || []);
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
  // Indicadores dos painéis regionais: nome, formato, direção e meta são os da tela Painéis regionais (RegionalViews.FX).
  // Estoques (leftover, aging) valem pelo último dia; Auto Add em pacotes soma; o resto é a média dos dias. O HSE é por semana.
  const RV = window.RegionalViews || {}, RC = window.RegionalCore || {};
  const dur = x => RC.fmtDur(x), clock = x => RC.fmtClock(x);
  const REG_AREA = [[/^hse\./, 'HSE (por semana)'], [/^reg\.leftover/, 'Leftover'], [/^reg\.conf/, 'Conferência'], [/^reg\.prod/, 'Produtividade'],
    [/^reg\.(exp|autoAdd)/, 'Expedição e Auto Add'], [/./, 'Inventário e qualidade']];
  const REG_NAME = { 'reg.prod.phd': 'PHD (painel regional)', 'reg.prod.phdRec': 'PHD de recebimento', 'reg.prod.dw': 'DW (% de diaristas)', 'reg.leftover.pct': 'Leftover %' };
  Object.entries(RV.FX || {}).forEach(([key, x]) => {
    if (key === 'reg.prod.meta') return;
    const weekly = key.startsWith('hse.'), status = /^reg\.leftover\.(arrived|transported|received|assigning|assigned|packing|packed)$/.test(key);
    CATALOG.push({ key, reg: true, weekly, area: `Painéis · ${REG_AREA.find(([re]) => re.test(key))[1]}`, label: REG_NAME[key] || (status ? `Leftover ${x.l}` : x.l),
      fmt: x.t === 'pct' ? pct2 : x.t === 'dur' ? dur : x.t === 'clock' ? clock : x.t === 'num' ? z => RV.fmtp(key, z) : undefined,
      agg: key === 'hse.opa' || key === 'reg.autoAdd.pacotes' ? 'sum' : weekly || x.t === 'int' ? 'last' : 'avg',
      better: x.up == null ? null : x.up ? 'up' : 'down', metaPath: x.meta, dir: x.up ? 'min' : 'max' });
  });
  const BY_KEY = Object.fromEntries(CATALOG.map(c => [c.key, c]));
  const fmtOf = c => c.fmt || f.int;
  const aggLabel = c => (c.weekly ? (c.agg === 'sum' ? 'Total das semanas' : 'Última semana') : c.agg === 'sum' ? 'Total' : c.agg === 'last' ? 'Último dia' : 'Média');
  function aggregate(c, m, idx) {
    if (typeof c.agg === 'function') return c.agg(m, idx);
    const arr = at(m, c.key);
    if (c.agg === 'sum') return sumIdx(arr, idx);
    if (c.agg === 'last') { for (let k = idx.length - 1; k >= 0; k--) if (arr[idx[k]] != null) return arr[idx[k]]; return null; }
    const v = idx.map(i => arr[i]).filter(x => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  // Meta do painel regional: a mais recente colada até o fim do período (é por hub).
  function regMeta(c) {
    const k = `meta|${c.key}`;
    if (!memo.has(k)) { let v = null; for (let i = 0, d = st.to; i < 60 && v == null && d; i++, d = addDays(d, -1)) v = regGet(d, c.metaPath); memo.set(k, v == null ? null : { v, dir: c.dir }); }
    return memo.get(k);
  }
  const metaOf = c => { if (c.reg) return c.metaPath ? regMeta(c) : null; const M = (window.APP_CONFIG && window.APP_CONFIG.METAS) || {}; const r = c.meta ? c.meta(M) : null; return r && r.v != null ? r : null; };
  const okMeta = (c, v) => { const mt = metaOf(c); if (!mt || v == null) return null; return mt.dir === 'min' ? v >= mt.v : v <= mt.v; };

  // ---------- Período ----------
  const PERIODOS = [
    ['ontem', 'Ontem'], ['hoje', 'Hoje'], ['ult7', 'Últimos 7 dias (até ontem)'], ['semana', 'Semana passada (seg a dom)'],
    ['semanaAtual', 'Esta semana (seg até ontem)'], ['mes', 'Mês atual (até ontem)'], ['mesAnt', 'Mês anterior'], ['escolher', 'Escolher na hora'],
  ];
  const { todayIso, addDays } = window.Util;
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
  const brOf = window.Util.brDate;
  const WD = window.Util.DIAS_SEMANA;
  const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 120; d = addDays(d, 1)) out.push(d); return out; };

  // ---------- Armazenamento ----------
  const lsGet = () => window.Util.readJson(LS, []) || [];
  const lsSet = v => window.Util.writeJson(LS, v);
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
    // Os painéis regionais só existem no multi-hub (ficam na planilha do hub).
    const multi = !!(window.Central && window.Central.on());
    const areas = [...new Set(CATALOG.filter(c => multi || !c.reg || e.itens.includes(c.key)).map(c => c.area))];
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
  const betterOf = c => (c.reg ? c.better : BETTER.up.includes(c.key) ? 'up' : BETTER.down.includes(c.key) ? 'down' : null);
  const isRate = c => c.fmt === pct || c.fmt === pct2 || c.agg === 'avg' || c.key === 'phd.phd';
  const MES = window.Util.MESES_CURTOS;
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
    memo = new Map();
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

  const CTX_DAYS = 14;
  const CTX_BACK = 90;     // dias para trás em que ainda procura lançamentos quando os últimos 14 estão quase vazios
  const FEW_POINTS = 3;    // até aqui, um gráfico por dia vira um ponto perdido: mostra barras comparando com a meta
  // Dias do gráfico num período curto: os últimos 14 ou, se quase não têm lançamento (painel colado de vez em quando),
  // os últimos 14 dias COM lançamento.
  function ctxPoints(c, sel, on) {
    const get = (a, b) => daysBetween(a, b).map(d => ({ d, v: cellOf(c, sel.m, sel.pos.get(d)), ctx: !on.has(d) }));
    const near = get(addDays(st.to, 1 - CTX_DAYS), st.to);
    if (near.filter(p => p.v != null).length > FEW_POINTS) return near;
    return get(addDays(st.to, 1 - CTX_BACK), st.to).filter(p => p.v != null).slice(-CTX_DAYS);
  }
  // Tudo o que um indicador mostra: total do período, anterior, variação, meta, melhor/pior dia e dias fora da meta.
  // HSE: um valor por semana, gravado no domingo. Entram as semanas que tocam o período; se nenhuma tem painel ainda
  // (ex.: "Ontem" no meio da semana), vale a mais recente. O gráfico mostra até 12 semanas.
  function weeks(c) {
    const all = daysBetween(addDays(st.to, -83), addDays(st.to, 6)).map(d => ({ d, v: regGet(d, c.key) })).filter(x => x.v != null);
    const inPer = all.filter(x => x.d >= st.from && addDays(x.d, -6) <= st.to), vals = inPer.length ? inPer : all.slice(-1);
    const on = new Set(vals.map(x => x.d)), first = all.findIndex(x => on.has(x.d));
    const prevW = first > 0 ? all.slice(Math.max(0, first - (c.agg === 'sum' ? vals.length : 1)), first) : [];
    // Para a última semana, compara com a imediatamente anterior a ela.
    const prevL = vals.length > 1 ? vals[vals.length - 2] : prevW[prevW.length - 1];
    const tot = !vals.length ? null : c.agg === 'sum' ? vals.reduce((a, x) => a + x.v, 0) : vals[vals.length - 1].v;
    const prev = c.agg === 'sum' ? (prevW.length === vals.length && prevW.length ? prevW.reduce((a, x) => a + x.v, 0) : null) : prevL ? prevL.v : null;
    const lastW = vals.length ? vals[vals.length - 1].d : null, wk = d => rangeTxt(addDays(d, -6), d);
    return { vals, tot, prev, pts: all.slice(-12).map(x => ({ ...x, ctx: !on.has(x.d) })), short: all.slice(-12).some(x => !on.has(x.d)),
      perTxt: !lastW ? '' : c.agg === 'sum' && vals.length > 1 ? `Total de ${vals.length} semanas` : `Semana de ${wk(lastW)}`,
      prevTxt: c.agg === 'sum' && vals.length > 1 ? `${vals.length} semanas anteriores` : prevL ? wk(prevL.d) : '' };
  }
  function stats(c, sel) {
    const F = fmtOf(c), mt = metaOf(c), better = betterOf(c), W = c.weekly ? weeks(c) : null;
    const vals = W ? W.vals : sel.on.map(d => ({ d, v: cellOf(c, sel.m, sel.pos.get(d)) }));
    const have = vals.filter(x => x.v != null);
    // Pontos do gráfico. Período curto (ex.: "Ontem") sozinho não diz nada: entram os dias anteriores, apagados (ctx).
    const short = W ? W.short : sel.on.length < 4, on = new Set(sel.on);
    const pts = W ? W.pts : !short ? vals : ctxPoints(c, sel, on);
    const tot = W ? W.tot : aggregate(c, sel.m, sel.idx), prev = W ? W.prev : sel.prevIdx.length ? aggregate(c, sel.m, sel.prevIdx) : null;
    let delta = null;
    if (tot != null && prev != null && prev !== 0) {
      const hour = c.fmt === clock, diff = hour || (isRate(c) && (c.fmt === pct || c.fmt === pct2)) ? tot - prev : (tot - prev) / Math.abs(prev);
      const pp = isRate(c) && (c.fmt === pct || c.fmt === pct2);
      const up = diff > 0, flat = Math.abs(diff) < (hour ? 1 : pp ? 0.0005 : 0.005);
      const abs = hour ? `${f.int(Math.abs(diff))} min` : pp ? `${f.dec(Math.abs(diff) * 100, 1)} p.p.` : f.pct(Math.abs(diff), 1);
      delta = { up, flat, abs, txt: flat ? 'estável' : `${up ? '▲' : '▼'} ${abs}`,
        tone: flat || !better ? 'neutral' : (up === (better === 'up') ? 'good' : 'bad'), prev: F(prev) };
    }
    const best = have.length ? have.reduce((a, b) => ((better === 'down' ? b.v < a.v : b.v > a.v) ? b : a)) : null;
    const worst = have.length ? have.reduce((a, b) => ((better === 'down' ? b.v > a.v : b.v < a.v) ? b : a)) : null;
    const off = mt ? have.filter(x => okMeta(c, x.v) === false) : [];
    return { F, mt, better, vals, have, pts, short, weekly: !!W, perTxt: W && W.perTxt, prevTxt: W && W.prevTxt, tot, prev, delta, ok: okMeta(c, tot), best, worst, off };
  }
  const deltaHtml = s => (s.delta ? `<span class="ru-delta ${s.delta.tone}" title="Período anterior: ${esc(s.delta.prev)}">${s.delta.txt}</span>` : '');
  const metaPill = s => (s.mt && s.ok != null ? `<span class="ru-meta ${s.ok ? 'good' : 'bad'}">${s.ok ? '✓ na meta' : '⚠ fora da meta'} · ${s.F(s.mt.v)}</span>` : '');
  // Frases do slide: situação da meta e comparação com o período anterior.
  const goalTxt = s => (s.mt && s.ok != null ? `${s.ok ? 'Na meta' : 'Fora da meta'}, ${s.mt.dir === 'min' ? 'mínimo' : 'máximo'} de ${s.F(s.mt.v)}` : '');
  const goalHtml = s => (goalTxt(s) ? `<span class="ap-goal ${s.ok ? 'good' : 'bad'}">${s.ok ? '✓' : '✕'} ${goalTxt(s)}</span>` : '');
  const compareHtml = (s, selPrev, prevTxt = s.prevTxt || selPrev) => (!s.delta ? '' : s.delta.flat ? `<span>Estável em relação a ${prevTxt}</span>`
    : `<span><b class="${s.delta.tone}">${s.delta.txt}</b> em relação a ${prevTxt} (${esc(s.delta.prev)})</span>`);
  // Até 4 fatos no rodapé do slide: [rótulo, valor, detalhe].
  function facts(c, s) {
    const out = [], day = d => (s.weekly ? `até ${dShort(d)}` : `${WD[dow(d)]} ${dShort(d)}`), un = s.weekly ? 'semana' : 'dia';
    const base = s.short ? s.pts.filter(x => x.v != null) : s.have;
    if (base.length > 1) {
      const hi = base.reduce((a, b) => (b.v > a.v ? b : a)), lo = base.reduce((a, b) => (b.v < a.v ? b : a));
      const nm = s.better === 'up' ? [`Melhor ${un}`, `Pior ${un}`] : s.better === 'down' ? [`Pior ${un}`, `Melhor ${un}`] : c.fmt === clock ? ['Mais tarde', 'Mais cedo'] : [`Maior ${un}`, `Menor ${un}`];
      out.push([nm[0], s.F(hi.v), day(hi.d)]);
      if (lo.d !== hi.d) out.push([nm[1], s.F(lo.v), day(lo.d)]);
      if (s.better === 'down') out.reverse();
      if (s.short || c.agg === 'sum') out.push([s.short || s.weekly ? `Média de ${base.length} ${un}s` : 'Média por dia', s.F(base.reduce((a, x) => a + x.v, 0) / base.length), s.short || s.weekly ? `${s.weekly ? 'as semanas' : 'os dias'} do gráfico` : `${base.length} dias com lançamento`]);
    }
    if (s.mt && !s.short && s.have.length) out.push(['Dias fora da meta', `${s.off.length} de ${s.have.length}`, s.off.length ? s.off.slice(0, 4).map(x => dShort(x.d)).join(', ') + (s.off.length > 4 ? '…' : '') : 'nenhum']);
    const miss = s.vals.length - s.have.length;
    if (miss && out.length < 4) out.push(['Sem lançamento', `${miss} dia${miss > 1 ? 's' : ''}`, 'não entra na conta']);
    return out.slice(0, 4);
  }
  // Título do resumo: já diz o que precisa de conversa.
  function summaryTitle(its, S) {
    const withGoal = S.filter(s => s.ok != null).length, off = its.filter((_, n) => S[n].ok === false).map(c => c.label);
    if (!withGoal) return 'Resumo do período';
    if (!off.length) return withGoal === 1 ? `${its.find((_, n) => S[n].ok != null).label} na meta` : `Os ${withGoal} indicadores com meta estão na meta`;
    const names = off.length === 1 ? off[0] : `${off.slice(0, -1).join(', ')} e ${off[off.length - 1]}`;
    return off.length <= 3 ? `Fora da meta: ${names}` : `${off.length} de ${withGoal} indicadores fora da meta`;
  }

  // Gráfico em SVG (desenhado aqui, sem Chart.js): colunas finas com ponta arredondada, ou linha com pontos para
  // taxas e médias; grade em linhas finas; meta tracejada com rótulo; dias fora da meta em vermelho; valor escrito em
  // todos os dias quando cabe, senão só no maior, no menor e no último. Passar o mouse mostra o valor de cada dia.
  // scale aumenta o desenho inteiro (textos e traços) junto com a tela, no modo apresentação.
  const niceStep = span => { const raw = span / 4, p = 10 ** Math.floor(Math.log10(raw || 1)), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
  // Poucos valores: uma barra deitada por dia (o mais novo em cima) e a da meta, na mesma escala, a partir do zero.
  function fewBars(c, s) {
    const have = s.pts.filter(p => p.v != null).reverse();
    if (!have.length || (have.length < 2 && !s.mt)) return '';
    const max = Math.max(...have.map(p => p.v), s.mt ? s.mt.v : 0) || 1;
    const row = (cls, l, v) => `<div class="ru-few-r ${cls}"><span>${l}</span><div><i style="width:${Math.max(0, v / max * 100)}%"></i></div><b>${s.F(v)}</b></div>`;
    return `<div class="ru-few">${have.map(p => row(`${p.ctx ? 'ctx' : ''} ${okMeta(c, p.v) === false ? 'off' : ''}`, s.weekly ? `até ${dShort(p.d)}` : `${WD[dow(p.d)]} ${dShort(p.d)}`, p.v)).join('')}${s.mt ? row('goal', 'Meta', s.mt.v) : ''}</div>`;
  }
  function svgChart(c, s, { big = false, W = 1000, H, scale = 1 } = {}) {
    W = Math.max(280, Math.round(W / scale)); if (H) H /= scale;
    const Hh = Math.max(200, Math.round(H || (big ? 420 : 280))), L = 64, R = s.mt ? 96 : 24, T = 28, Bm = 48;
    const pts = s.pts, n = pts.length, have = pts.filter(p => p.v != null);
    if (!n || !have.length) return '<div class="ru-empty">Sem valores lançados nesses dias</div>';
    if (have.length <= FEW_POINTS) return fewBars(c, s) || `<div class="ru-empty">Só há ${s.weekly ? 'uma semana lançada' : 'um dia lançado'}. O gráfico aparece a partir ${s.weekly ? 'da segunda' : 'do segundo'}.</div>`;
    const nums = have.map(x => x.v).concat(s.mt ? [s.mt.v] : []);
    const rate = isRate(c), isPct = c.fmt === pct || c.fmt === pct2;
    let lo = rate ? Math.min(...nums) : 0, hi = Math.max(...nums);
    if (rate) { const pad = (hi - lo) * 0.25 || Math.abs(hi) * 0.05 || 1; lo -= pad; hi += pad; if (isPct) { lo = Math.max(0, lo); if (Math.max(...nums) <= 1) hi = Math.min(hi, 1); } if (!isPct && lo < 0) lo = 0; }
    // Tempo e horário: passos redondos no relógio (segundos / minutos do dia).
    const time = c.fmt === dur || c.fmt === clock, stepOf = sp => (time ? [15, 30, 60, 120, 180, 300, 600, 900, 1800, 3600, 7200].find(x => x >= sp / 5) || 14400 : niceStep(sp));
    const step = stepOf(hi - lo); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step || step;
    const y = v => T + (Hh - T - Bm) * (1 - (v - lo) / (hi - lo));
    const band = (W - L - R) / n, x = i => L + band * (i + 0.5);
    const tickF = time ? s.F : isPct ? v => f.pct(v, c.fmt === pct2 ? 1 : 0) : v => (Math.abs(v) >= 10000 ? f.compact(v) : f.int(v));
    let g = '';
    for (let v = lo; v <= hi + step / 2; v += step) g += `<line class="ru-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ru-tick" x="${L - 10}" y="${y(v) + 4}" text-anchor="end">${tickF(v)}</text>`;
    const cls = p => `${p.ctx ? 'ctx' : ''} ${okMeta(c, p.v) === false ? 'off' : ''}`;
    const fits = Math.max(...have.map(p => s.F(p.v).length)) * 7.6 + 6 < band;
    const label = new Set(fits ? have.map(p => p.d) : [have.reduce((a, b) => (b.v > a.v ? b : a)).d, have.reduce((a, b) => (b.v < a.v ? b : a)).d, have[have.length - 1].d]);
    const tip = p => `${s.weekly ? 'Semana até' : WD[dow(p.d)]} ${dShort(p.d)}: ${s.F(p.v)}`;
    let marks = '';
    if (!rate) {
      const bw = Math.min(band * (big ? 0.66 : 0.56), big ? 72 : 28);
      pts.forEach((p, i) => {
        if (p.v == null) return;
        const top = y(Math.max(p.v, lo)), base = y(lo), h = Math.max(base - top, 1), r = Math.min(5, h / 2, bw / 2), cx = x(i), x0 = cx - bw / 2;
        marks += `<path class="ru-bar ${cls(p)}" style="--i:${i}" d="M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${base} Z"><title>${tip(p)}</title></path>`;
        if (label.has(p.d)) marks += `<text class="ru-val ${p.ctx ? 'ctx' : ''}" x="${cx}" y="${top - 8}" text-anchor="middle">${s.F(p.v)}</text>`;
      });
    } else {
      const seg = []; let cur = [];
      pts.forEach((p, i) => { if (p.v == null) { if (cur.length) seg.push(cur); cur = []; } else cur.push([x(i), y(p.v), p]); });
      if (cur.length) seg.push(cur);
      seg.forEach(sg => {
        const dl = sg.map(([a, b], k) => `${k ? 'L' : 'M'}${a},${b}`).join(' ');
        if (sg.length > 1) marks += `<path class="ru-area" d="${dl} L${sg[sg.length - 1][0]},${y(lo)} L${sg[0][0]},${y(lo)} Z"/>`;
        marks += `<path class="ru-line ${s.short ? 'ctx' : ''}" d="${dl}"/>`;
      });
      pts.forEach((p, i) => {
        if (p.v == null) return;
        marks += `<circle class="ru-dot ${cls(p)}" cx="${x(i)}" cy="${y(p.v)}" r="${big ? 6 : 5}"><title>${tip(p)}</title></circle>`;
        if (label.has(p.d)) {
          // Rótulo acima do ponto, ou abaixo quando o ponto é um vale (a linha passaria por cima do número);
          // troca de lado se for bater na linha da meta ou sair do gráfico.
          const nb = [pts[i - 1], pts[i + 1]].filter(q => q && q.v != null), up = y(p.v) - 14, dn = y(p.v) + 24;
          const bad = v => (s.mt && Math.abs(v - 4 - y(s.mt.v)) < 12) || v < 12 || v > y(lo) - 2;
          let ly = nb.length && nb.every(q => q.v > p.v) ? dn : up;
          if (bad(ly) && !bad(ly === up ? dn : up)) ly = ly === up ? dn : up;
          marks += `<text class="ru-val ${p.ctx ? 'ctx' : ''}" x="${x(i)}" y="${ly}" text-anchor="middle">${s.F(p.v)}</text>`;
        }
      });
    }
    const metaLine = s.mt && s.mt.v >= lo && s.mt.v <= hi ? `<line class="ru-goal" x1="${L}" x2="${W - R}" y1="${y(s.mt.v)}" y2="${y(s.mt.v)}"/><text class="ru-goal-t" x="${W - R + 8}" y="${y(s.mt.v) + 4}">Meta ${s.F(s.mt.v)}</text>` : '';
    const every = Math.max(1, Math.ceil(38 / band));   // datas que cabem sem encostar
    const xl = pts.map((p, i) => (i % every ? '' : `<text class="ru-x" x="${x(i)}" y="${Hh - Bm + 20}" text-anchor="middle">${dShort(p.d)}</text>${every === 1 ? `<text class="ru-x2" x="${x(i)}" y="${Hh - Bm + 36}" text-anchor="middle">${s.weekly ? 'semana' : WD[dow(p.d)]}</text>` : ''}`)).join('');
    const kd = rate ? 'dot' : '', someOff = have.some(p => okMeta(c, p.v) === false);
    const keys = [s.short ? `<span><i class="k ${kd}"></i>Período da reunião</span><span><i class="k ctx ${kd}"></i>${s.weekly ? 'Semanas anteriores' : 'Dias anteriores'}</span>` : s.mt ? `<span><i class="k ${kd}"></i>${esc(c.label)}</span>` : '',
      someOff ? `<span><i class="k off ${kd}"></i>Fora da meta</span>` : '', s.mt ? '<span><i class="k goal"></i>Meta</span>' : ''].join('');
    const legend = keys ? `<div class="ru-legend">${keys}</div>` : '';
    return `${legend}<svg class="ru-svg" viewBox="0 0 ${W} ${Hh}" width="${W * scale}" height="${Hh * scale}" role="img" aria-label="${esc(c.label)} por dia">${g}${metaLine}${marks}<line class="ru-axis" x1="${L}" x2="${W - R}" y1="${y(lo)}" y2="${y(lo)}"/>${xl}</svg>`;
  }
  function spark(c, s) {
    const v = s.pts.map(p => p.v), have = v.filter(x => x != null);
    if (have.length < 2) return '';
    const lo = Math.min(...have), hi = Math.max(...have), W = 160, Hh = 36;
    const pts = v.map((a, i) => (a == null ? null : [(W - 8) * (i / (v.length - 1 || 1)) + 4, Hh - 4 - (Hh - 8) * ((a - lo) / ((hi - lo) || 1))])).filter(Boolean);
    const last = pts[pts.length - 1];
    return `<svg class="ru-spark" viewBox="0 0 ${W} ${Hh}" aria-hidden="true"><path d="${pts.map((p, k) => `${k ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')}"/><circle cx="${last[0]}" cy="${last[1]}" r="3.5"/></svg>`;
  }
  function tile(c, s, n) {
    return `<div class="ru-tile" style="--i:${n}"><div class="ru-tile-l">${esc(c.label)}</div>
      <div class="ru-tile-v">${s.F(s.tot)}</div><div class="ru-tile-sub">${s.perTxt || aggLabel(c)}${s.delta ? ` · ${deltaHtml(s)}` : ''}</div>
      <div class="ru-tile-foot">${metaPill(s)}${spark(c, s)}</div></div>`;
  }
  function tableHtml(sel, its, big = false) {
    const { m, on, pos } = sel;
    return `<div class="reu-table-wrap"><table class="reu-table"><thead><tr><th>Indicador</th>
      ${on.map(d => `<th>${dShort(d)}<small>${WD[dow(d)]}</small></th>`).join('')}<th class="reu-agg">Período</th></tr></thead>
      <tbody>${its.map(c => {
        const F = fmtOf(c), tot = stats(c, sel).tot, ok = okMeta(c, tot);
        return `<tr><td>${esc(c.label)}</td>${on.map(d => { const v = cellOf(c, m, pos.get(d)), o = okMeta(c, v);
          return `<td class="${o == null ? '' : o ? 'good' : 'bad'}">${v == null ? '<span class="muted">—</span>' : `${o === false && !big ? '⚠ ' : ''}${F(v)}`}</td>`; }).join('')}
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
            <div class="card-sub">${s.perTxt || `${aggLabel(c)} no período`}: <b>${s.F(s.tot)}</b> ${deltaHtml(s)}</div></div><div class="card-tools">${metaPill(s)}</div></div>
            <div class="ru-chart" data-ci="${its.indexOf(c)}"></div></section>`; }).join('')}
        </div>`}`;
    if (its.length && sel.idx.length) mountCharts(ui.main, its, its.map(c => stats(c, sel)));
  }
  // Os gráficos são desenhados na largura real da caixa (texto sempre no mesmo tamanho, sem esticar).
  function mountCharts(root, its, S) {
    root.querySelectorAll('.ru-chart').forEach(el => {
      const k = +el.dataset.ci, big = el.dataset.big === '1';
      el.innerHTML = svgChart(its[k], S[k], big ? { big, W: el.clientWidth || 600, H: Math.max(el.clientHeight - (S[k].mt || S[k].short ? 3.2 : 0) * unit(), 200), scale: Math.max(1, unit() / 7.4) } : { W: el.clientWidth || 600, H: 280 });
    });
  }

  // Unidade da apresentação (a mesma do --u no CSS): 1/160 da largura ou 1/90 da altura, o que for menor.
  const unit = () => Math.max(5, Math.min(window.innerWidth / 160, window.innerHeight / 90));
  // Capa: os últimos 28 dias do primeiro indicador de quantidade (sem nenhum, o volume recebido), em colunas brancas; o período da reunião fica cheio.
  function coverBars(sel, its) {
    const days = daysBetween(addDays(st.to, -27), st.to), on = new Set(sel.on);
    for (const c of [...its, BY_KEY['rec.total']]) {
      if (c.weekly || c.fmt) continue;
      const v = days.map(d => cellOf(c, sel.m, sel.pos.get(d))), have = v.filter(x => x != null && x > 0);
      if (have.length < 8 || (isRate(c) && c.agg !== 'avg')) continue;
      const top = Math.max(...have);
      return `<div class="ap-cover-bars" aria-hidden="true">${v.map((x, i) => `<i class="${on.has(days[i]) ? 'on' : ''}" style="--h:${x ? (x / top).toFixed(3) : 0};--i:${i}"></i>`).join('')}</div>
        <p class="ap-cover-cap">${esc(c.label)} por dia, ${rangeTxt(days[0], st.to)}${sel.on.length < 28 ? '. Em branco cheio, o período da reunião' : ''}</p>`;
    }
    return '';
  }
  // Mini-gráfico do resumo: a mesma leitura do slide do indicador (colunas ou linha, vermelho = fora da meta), sem
  // textos; estica para o tamanho da caixa.
  function mini(c, s) {
    const have = s.pts.filter(p => p.v != null), n = s.pts.length;
    if (have.length < 2) return '';
    const rate = isRate(c), hi = Math.max(...have.map(p => p.v)), mn = Math.min(...have.map(p => p.v)), lo = rate ? mn - (hi - mn) * 0.15 : 0;
    const y = v => 97 - 92 * ((v - lo) / ((hi - lo) || 1)), cls = p => `${p.ctx ? 'ctx' : ''} ${okMeta(c, p.v) === false ? 'off' : ''}`;
    const xy = s.pts.map((p, i) => ({ p, x: (i + 0.5) * 100 / n }));
    const draw = !rate ? xy.map(({ p, x }) => (p.v == null ? '' : `<rect class="ru-bar ${cls(p)}" x="${x - 36 / n}" width="${72 / n}" y="${y(p.v)}" height="${Math.max(97 - y(p.v), 0.6)}"/>`)).join('')
      : `<path class="ru-line ${s.short ? 'ctx' : ''}" d="${xy.filter(q => q.p.v != null).map((q, k) => `${k ? 'L' : 'M'}${q.x},${y(q.p.v)}`).join(' ')}"/>`
        + xy.map(({ p, x }) => (p.v == null || (p.ctx && s.short) ? '' : `<path class="ap-pt ${cls(p)}" d="M${x},${y(p.v)}h0"/>`)).join('');
    return `<svg class="ap-mini" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${draw}</svg>`;
  }
  function sumCell(c, s, wide) {
    const few = wide && s.pts.filter(p => p.v != null).length <= FEW_POINTS;
    return `<div class="ap-cell ${s.ok === false ? 'off' : ''}"><div class="ap-cell-t"><h3>${esc(c.label)}</h3><div class="ap-cell-v">${s.F(s.tot)}</div>
      <div class="ap-cell-m">${s.mt && s.ok != null ? `<span class="ap-goal ${s.ok ? 'good' : 'bad'}">${s.ok ? '✓' : '✕'} meta ${s.F(s.mt.v)}</span>` : `<span>${s.weekly ? s.perTxt : s.vals.length > 1 ? aggLabel(c) : 'No dia'}</span>`}${deltaHtml(s)}</div></div>${few ? fewBars(c, s) : mini(c, s)}</div>`;
  }

  // Modo apresentação: tela cheia com capa, resumo, um slide por indicador e a tabela dia a dia. ← → (ou espaço, ou
  // arrastar o dedo) trocam o slide, Home/End vão às pontas, Esc sai. Os botões somem quando o mouse para.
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
    const N = its.length, cols = N <= 3 ? 1 : N === 4 ? 2 : N <= 6 ? 3 : N <= 12 ? 4 : N <= 20 ? 5 : 6, rows = Math.ceil(N / cols);
    // Tabela: a letra diminui o necessário para todos os dias e indicadores caberem (até um mínimo; depois rola).
    const tf = Math.max(1.15, Math.min(2.1, 122 / (sel.on.length + 1.4) / 5, 62 / (N + 1.6) / 2.1)).toFixed(2);
    const rp = Math.max(0.4, Math.min(1.1, (55 / (N + 1.4) / tf - 1.8) / 2)).toFixed(2);
    const slides = [
      () => `<div class="ap-cover"><p class="ap-cover-hub">${esc(hubTxt())}</p><h1>${esc(st.cur.nome)}</h1><p class="ap-cover-per">${periodoTxt}</p>${coverBars(sel, its)}</div>`,
      () => `<div class="ap-pad"><header class="ap-head"><h2>${esc(summaryTitle(its, S))}</h2><p>${periodoTxt}, comparado com ${sel.prevTxt}</p></header>
          <div class="ap-board ${N <= 3 ? 'wide' : rows >= 4 ? 'dense' : ''}" style="--cols:${cols};--rows:${rows}">${its.map((c, n) => sumCell(c, S[n], N <= 3)).join('')}</div></div>`,
      ...its.map((c, n) => () => { const s = S[n], fx = facts(c, s);
        // Um valor só, sem meta nem histórico: não há o que comparar, o número é o slide.
        if (s.pts.filter(p => p.v != null).length === 1 && !s.mt) return `<div class="ap-pad ap-solo"><h2>${esc(c.label)}</h2><div class="ap-solo-v">${s.F(s.tot)}</div><p>${s.weekly ? s.perTxt : periodoTxt}</p></div>`;
        return `<div class="ap-pad ap-ind"><header class="ap-ind-head"><div><h2>${esc(c.label)}</h2><p>${goalHtml(s)}${compareHtml(s, sel.prevTxt)}</p></div>
            <div class="ap-num ${s.ok === false ? 'off' : ''}">${s.F(s.tot)}<small>${s.weekly ? s.perTxt : sel.on.length > 1 ? `${aggLabel(c)} de ${periodoTxt}` : periodoTxt}</small></div></header>
          <div class="ru-chart ap-chart" data-ci="${n}" data-big="1"></div>
          ${fx.length ? `<dl class="ap-facts">${fx.map(([k, v, d]) => `<div><dt>${k}</dt><dd>${v}<small>${d}</small></dd></div>`).join('')}</dl>` : ''}</div>`; }),
      // Um dia só: a tabela repetiria o resumo.
      ...(sel.on.length < 2 ? [] : [() => `<div class="ap-pad"><header class="ap-head"><h2>Dia a dia</h2><p>${periodoTxt}</p></header><div class="ap-table" style="--tf:${tf};--rp:${rp}">${tableHtml(sel, its, true)}</div></div>`]),
    ];
    const total = slides.length, names = ['Capa', 'Resumo', ...its.map(c => c.label), ...(sel.on.length < 2 ? [] : ['Dia a dia'])];
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', st.cur.nome);
    box.innerHTML = `<div class="ap-stage" id="ruSlideBox"></div>
      <div class="ap-bar"><span class="ap-bar-t">${esc(st.cur.nome)}</span>
        <div class="ap-steps">${names.map((t, k) => `<button data-rs="go" data-k="${k}" title="${esc(t)}" aria-label="${esc(t)}"><i></i></button>`).join('')}</div>
        <span class="ap-count" id="ruCount"></span>
        <div class="ap-btns"><button data-rs="prev" title="Anterior (←)" aria-label="Slide anterior">←</button><button data-rs="next" title="Próximo (→)" aria-label="Próximo slide">→</button><button data-rs="close" title="Sair (Esc)">Sair</button></div></div>`;
    let dir = 1, idle = 0;
    const wake = () => { box.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => box.classList.add('idle'), 2500); };
    const paint = () => {
      const k = st.slide, sb = box.querySelector('#ruSlideBox');
      sb.innerHTML = `<div class="ru-anim ${dir > 0 ? 'fwd' : 'back'}">${slides[k]()}</div>`;
      box.classList.toggle('on-cover', k === 0);
      mountCharts(sb, its, S);
      // A altura estimada da tabela pode passar do slide: aperta as linhas (até 0.4) e depois a letra (até 1.15); daí em diante rola.
      const tb = sb.querySelector('.ap-table'), over = () => tb && tb.scrollHeight > tb.clientHeight;
      for (let r = +rp; r > 0.4 && over();) { r = Math.max(0.4, r - 0.05); tb.style.setProperty('--rp', r); }
      for (let t = +tf; t > 1.15 && over();) { t = Math.max(1.15, t - 0.05); tb.style.setProperty('--tf', t); }
      box.querySelector('#ruCount').textContent = `${k + 1} de ${total}`;
      box.querySelectorAll('.ap-steps button').forEach((el, j) => { el.classList.toggle('done', j < k); el.toggleAttribute('aria-current', j === k); });
      box.querySelector('[data-rs="prev"]').disabled = k === 0;
      box.querySelector('[data-rs="next"]').disabled = k === total - 1;
    };
    const close = () => { clearTimeout(idle); box.remove(); document.body.classList.remove('reu-showing'); document.removeEventListener('keydown', onKey, true); fullscreen(false); };
    const go = (d, abs) => { const n = abs != null ? abs : Math.max(0, Math.min(total - 1, st.slide + d)); if (n !== st.slide) { dir = n > st.slide ? 1 : -1; st.slide = n; paint(); } };
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); } else if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); } else if (e.key === 'Home') { e.preventDefault(); go(0, 0); } else if (e.key === 'End') { e.preventDefault(); go(0, total - 1); }
    }
    box.addEventListener('click', e => { const b = e.target.closest('[data-rs]'); if (!b) return; ({ close, prev: () => go(-1), next: () => go(1), go: () => go(0, +b.dataset.k) })[b.dataset.rs](); });
    // Celular/tablet: arrastar para o lado troca o slide (menos em cima da tabela, que rola).
    let tx = null, ty = 0;
    box.addEventListener('touchstart', e => { const t = e.touches[0]; tx = e.touches.length === 1 && !e.target.closest('.reu-table-wrap') ? t.clientX : null; ty = t.clientY; }, { passive: true });
    box.addEventListener('touchend', e => { if (tx == null) return; const t = e.changedTouches[0], dx = t.clientX - tx; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(t.clientY - ty)) go(dx < 0 ? 1 : -1); tx = null; }, { passive: true });
    box.addEventListener('pointermove', wake); box.addEventListener('pointerdown', wake);
    document.addEventListener('keydown', onKey, true);
    st.slide = 0; paint(); wake();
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

  return { render, CATALOG, periodRange, aggregate, _: { st, stats, facts, summaryTitle } };
})();
