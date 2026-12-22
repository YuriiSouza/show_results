// Dashboard do Mapa de piso (mapas salvos), com estratificação (js/estrat.js). Saiu do js/piso.js, que passa as regras do
// mapa (vagas, versões, quadro) em `k`. Unidade: pessoa-turno, ou seja, cada pessoa conta 1× por turno em cada recorte.
const PisoDash = (() => {
  const U = (typeof window !== 'undefined' && window.Util) || require('./util.js');
  const E = (typeof window !== 'undefined' && window.Estrat) || require('./estrat.js');
  const esc = U.escHtml;
  const { TURNOS, addDays, brShort } = U;
  const ID = 'pz';
  const FL = ['ind', 'rec', 'sort', 's2', 'aud', 'desc', 'xpt', 's5', 'gaio'];
  const COVER_OK = 0.95, COVER_WARN = 0.8;   // cobertura das vagas: verde, amarelo; abaixo, vermelho
  const FIXED_MIN = 3;                       // turnos no período para dizer que a pessoa está sempre na mesma função
  const FIXED_ROWS = 10;
  const uid = x => `${x.map}|${x.pk}`;

  // Pessoas e vagas de um mapa: registros {pessoa, função, local}, diaristas, intervalos e cobertura no início do turno.
  function facts(r, k) {
    const recs = new Map(), intv = new Set(), mesa = Object.fromEntries((((r.map.layout || {}).mesas) || k.DEFAULT_LAYOUT.mesas).map(m => [m.id, m.nome]));
    let dw = 0;
    const add = (name, f, local) => { if (!name || f === 'int' || k.isDw(name)) return; const pk = k.nk(name); recs.set(`${pk}|${f}|${local}`, { map: `${r.date}|${r.turno}`, date: r.date, turno: r.turno, pk, pessoa: name, f, func: k.FUNCS[f], local }); };
    k.sortedVers(r.map).forEach(v => {
      Object.entries(v.slots || {}).forEach(([key, n]) => { const p = key.split('.'); if (p[0] === 'int') { if (n) intv.add(k.nk(n)); } else add(n, k.funcOf(key), p[0] === 's2' || p[0] === 'aud' ? `Letra ${p[1]}` : mesa[p[0]] || ''); });
      dw = Math.max(dw, Object.values(v.slots || {}).filter(n => n && k.isDw(n)).length);
    });
    const b = r.map.board || {};
    ['s2', 'aud'].forEach(f => (b[f] || []).forEach(e => { if (e.to === 'int') intv.add(k.nk(e.n)); else if (e.to && e.to !== 'pool') add(e.n, f, `Letra ${e.to}`); }));
    const dwBoard = new Set(['s2', 'aud'].flatMap(f => (b[f] || []).filter(e => k.isDw(e.n)).map(e => k.nk(e.n))));
    const v0 = r.map.versions[0] || { slots: {} }, cover = {};
    k.slotsOf(r.map.layout && r.map.layout.mesas ? r.map.layout : k.DEFAULT_LAYOUT, v0).forEach(sl => { if (sl.func === 's2' || sl.func === 'aud') return; const c = cover[sl.func] || (cover[sl.func] = [0, 0]); c[1]++; if (v0.slots[sl.key]) c[0]++; });
    return { r, recs: [...recs.values()], dw: dw + dwBoard.size, intv, cover };
  }
  // Função de cada pessoa no início do turno: vagas da mudança "Início" + onde estava no quadro do 2º Sorting /
  // Auditoria no primeiro horário com movimento (o "Disponíveis" não conta como função).
  function startFuncs(r, k) {
    const out = new Map(), v0 = k.sortedVers(r.map)[0] || { slots: {} };
    Object.entries(v0.slots || {}).forEach(([key, n]) => { const f = k.funcOf(key); if (n && f !== 'int' && !k.isDw(n) && !out.has(k.nk(n))) out.set(k.nk(n), f); });
    const b = r.map.board || {};
    ['s2', 'aud'].forEach(f => {
      const ev = b[f] || [];
      if (!ev.length) return;
      k.bStateAt(ev, ev.map(e => e.t || '').sort()[0]).forEach((x, key) => { if (x.to && x.to !== 'pool' && x.to !== 'int' && !k.isDw(x.n) && !out.has(key)) out.set(key, f); });
    });
    return out;
  }
  // Rodízio: função no INÍCIO do turno comparada com o início do mesmo turno no dia anterior (que pode estar fora do
  // período do filtro; sem mapa no dia anterior, o dia não entra). ok(pessoa, função, função de antes) = passa nos filtros.
  function rotation(maps, all, k, ok) {
    let comp = 0, mudou = 0;
    maps.forEach(r => {
      const prev = all.find(x => x.turno === r.turno && x.date === addDays(r.date, -1) && x.map);
      if (!prev) return;
      const a = startFuncs(prev, k);
      startFuncs(r, k).forEach((f, key) => { const p = a.get(key); if (p && ok(key, f, p)) { comp++; if (p !== f) mudou++; } });
    });
    return { comp, mudou };
  }
  // Uma linha por pessoa: turnos, turnos em cada função, função mais frequente e intervalos.
  function people(recs, intvOf) {
    const m = new Map();
    recs.forEach(x => {
      const o = m.get(x.pk) || { pk: x.pk, nome: x.pessoa, maps: new Set(), f: {}, int: 0 };
      if (!o.maps.has(x.map) && intvOf(x.map).has(x.pk)) o.int++;
      o.maps.add(x.map); (o.f[x.f] = o.f[x.f] || new Set()).add(x.map); m.set(x.pk, o);
    });
    return [...m.values()].map(o => { const fs = Object.entries(o.f).map(([f, s]) => [f, s.size]).sort((a, b) => b[1] - a[1]); return { ...o, turnos: o.maps.size, f: Object.fromEntries(fs), poli: fs.length, main: fs[0][0], mainPct: fs[0][1] / o.maps.size }; })
      .sort((a, b) => b.turnos - a.turnos || a.nome.localeCompare(b.nome, 'pt-BR'));
  }
  const dimsOf = k => [
    { k: 'func', l: 'Função', fixed: true, order: FL.map(f => k.FUNCS[f]), get: x => x.func },
    { k: 'turno', l: 'Turno', fixed: true, order: TURNOS, get: x => x.turno },
    { k: 'local', l: 'Mesa ou letra', fixed: true, empty: 'Sem mesa/letra', get: x => x.local },
    { k: 'pessoa', l: 'Pessoa', get: x => x.pessoa },
    ...E.timeDims(),
  ];

  /** Desenha o dashboard em `el`. maps = todos os mapas salvos; k = regras do js/piso.js. */
  function draw({ ui, el, maps, store, redraw, k }) {
    const H = window.Charts, rg = ui.range(), per = rg.from === rg.to ? brShort(rg.from) : `${brShort(rg.from)} a ${brShort(rg.to)}`;
    E.register(ID, { store, redraw });
    const dims = dimsOf(k), inPer = maps.filter(r => r.date >= rg.from && r.date <= rg.to && r.map);
    if (!inPer.length) { el.innerHTML = ui.empty(`Nenhum mapa salvo em ${per}. Mude o período no filtro do topo.`); return; }
    const fs = inPer.map(r => facts(r, k)), base = fs.flatMap(x => x.recs), bar = E.filterBar(ID, { list: base, dims, quick: ['turno', 'func', 'local', 'pessoa'], uid });
    const L = E.filter(base, dims, store.f);
    if (!L.length) { el.innerHTML = bar + ui.empty('Ninguém no mapa com esses filtros.'); return; }
    const on = new Set(L.map(x => x.map)), F = fs.filter(x => on.has(`${x.r.date}|${x.r.turno}`)), byMap = new Map(F.map(x => [`${x.r.date}|${x.r.turno}`, x]));
    const rows = people(L, m => byMap.get(m).intv), pt = new Set(L.map(uid)).size, dates = [...new Set(L.map(x => x.date))].sort();
    const fSel = store.f.func ? new Set(store.f.func) : null, has = new Set(L.map(x => x.pk));
    const rot = rotation(F.map(x => x.r), maps, k, (pk, f, p) => has.has(pk) && (!fSel || fSel.has(k.FUNCS[f]) || fSel.has(k.FUNCS[p])));
    const ints = rows.reduce((a, o) => a + o.int, 0), dw = F.reduce((a, x) => a + x.dw, 0), fixed = rows.filter(o => o.poli === 1 && o.turnos >= FIXED_MIN);
    const matrixMax = Math.max(...rows.flatMap(o => Object.values(o.f)));
    el.innerHTML = bar + `<div class="kpis">${[
        ui.kpi('Turnos com mapa', H.fmt.int(F.length), [`<span>${dates.length} dia(s) · ${per}</span>`]),
        ui.kpi('Pessoas diferentes', H.fmt.int(rows.length), [`<span>média de ${H.fmt.dec(pt / F.length, 1)} por turno</span>`]),
        ui.kpi('Rodízio', rot.comp ? H.fmt.pct(rot.mudou / rot.comp, 0) : '—', [rot.comp ? `<span>${rot.mudou} de ${rot.comp} mudaram de função em relação ao dia anterior</span>` : '<span>precisa do mapa do mesmo turno no dia anterior</span>']),
        ui.kpi('Funções por pessoa', H.fmt.dec(rows.reduce((a, o) => a + o.poli, 0) / rows.length, 1), [fixed.length ? `<span class="pill warn">${fixed.length} sempre na mesma</span>` : '<span>ninguém preso a uma função</span>']),
        ui.kpi('Diaristas', H.fmt.int(dw), [`<span>média de ${H.fmt.dec(dw / F.length, 1)} por turno</span>`]),
        ui.kpi('Intervalos registrados', H.fmt.int(ints), [`<span>${H.fmt.pct(ints / Math.max(1, pt), 0)} das pessoas-turno</span>`]),
      ].join('')}</div>
      <div class="grid">
        ${ui.card('pzEvo', 'Pessoas no piso', 'Cada pessoa conta uma vez por turno em cada função que fez', { w: 8, tools: E.colorPick(ID, dims, ['func', 'turno'], 'func') })}
        ${ui.card('', 'Cobertura das vagas', 'Vagas preenchidas no início do turno', { w: 4, body: coverTable(F, k, fSel) })}
        ${E.crossCard(ID, { list: L, dims, row: 'func', col: 'turno', uid, unit: 'Pessoas-turno', note: 'quem fez duas funções aparece nas duas e uma vez no total' })}
        ${ui.card('', 'Função', 'Pessoas-turno', { w: 4, body: E.bars(ID, { list: base, dims, k: 'func', uid, better: null }) })}
        ${ui.card('', 'Mesa ou letra', 'Onde as pessoas ficaram', { w: 4, body: E.bars(ID, { list: base.filter(x => x.local), dims, k: 'local', uid, better: null, tone: 2 }) })}
        ${ui.card('', 'Sempre na mesma função', `${FIXED_MIN} turnos ou mais · candidatos ao rodízio`, { w: 4, body: fixedList(fixed, k) })}
        ${ui.card('', 'Pessoas × funções', `${rows.length} pessoa(s) · turnos em cada função no período`, { w: 12, tools: '<input class="search" id="pdQ" type="search" placeholder="Buscar pessoa…">',
          body: `<div class="table-wrap"><table class="pc-table pd-matrix"><thead><tr><th class="left">Pessoa</th><th>Turnos</th>${FL.map(f => `<th>${esc(k.FUNCS[f])}</th>`).join('')}<th>Funções</th><th class="left">Mais frequente</th><th>Intervalos</th></tr></thead><tbody>
            ${rows.map(o => `<tr data-pdrow="${esc(o.pk)}"><td class="left"><button class="link" data-es="${ID}" data-es-k="pessoa" data-es-v="${esc(o.nome)}" title="Filtrar esta pessoa">${esc(o.nome)}</button></td><td><b>${o.turnos}</b></td>
              ${FL.map(f => `<td class="${o.f[f] ? 'es-cell' : 'muted'}" ${o.f[f] ? `style="--p:${(8 + o.f[f] / matrixMax * 47).toFixed(0)}%"` : ''}>${o.f[f] || '·'}</td>`).join('')}
              <td>${o.poli}</td><td class="left">${esc(k.FUNCS[o.main])} <span class="muted small">${H.fmt.pct(o.mainPct, 0)}</span></td><td>${o.int || '·'}</td></tr>`).join('')}
          </tbody></table></div>` })}
      </div>`;
    E.evolution(ID, 'pzEvo', { list: L, all: base, dims, keys: ['func', 'turno'], def: 'func', from: dates[0], to: dates[dates.length - 1], uid, only: dates });
    const q = document.getElementById('pdQ');
    if (q) q.addEventListener('input', e => { const key = k.nk(e.target.value); el.querySelectorAll('[data-pdrow]').forEach(tr => { tr.hidden = !!key && !tr.dataset.pdrow.includes(key); }); });
  }
  // Cobertura por função e turno: % das vagas do layout com alguém no início do turno.
  function coverTable(F, k, fSel) {
    const tt = TURNOS.filter(t => F.some(x => x.r.turno === t)), fl = FL.filter(f => (!fSel || fSel.has(k.FUNCS[f])) && F.some(x => x.cover[f]));
    if (!fl.length) return '<div class="empty">O 2º Sorting e a Auditoria não têm número fixo de vagas.</div>';
    const sum = (f, t) => F.filter(x => x.r.turno === t && x.cover[f]).reduce((a, x) => [a[0] + x.cover[f][0], a[1] + x.cover[f][1]], [0, 0]);
    return E.heat({ corner: 'Função', rows: fl, cols: tt, rowL: f => esc(k.FUNCS[f]), cell: (f, t) => {
      const [a, b] = sum(f, t); if (!b) return { t: '·', cls: 'zero' };
      const p = a / b; return { t: `${(p * 100).toFixed(0)}%`, cls: p >= COVER_OK ? 'good' : p >= COVER_WARN ? 'warn' : 'bad', title: `${a} de ${b} vagas preenchidas` };
    } });
  }
  const fixedList = (fixed, k) => (!fixed.length ? '<div class="empty">✓ Todos passaram por mais de uma função.</div>'
    : `<div class="es-old">${fixed.slice(0, FIXED_ROWS).map(o => `<button data-es="${ID}" data-es-k="pessoa" data-es-v="${esc(o.nome)}" title="Filtrar esta pessoa"><span>${esc(U.shortName(o.nome))}</span><span>${esc(k.FUNCS[o.main])}</span><b>${o.turnos} turnos</b></button>`).join('')}</div>${fixed.length > FIXED_ROWS ? `<p class="es-note">mais ${fixed.length - FIXED_ROWS}</p>` : ''}`);
  return { draw, _: { facts, startFuncs, rotation, people, dimsOf, uid } };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PisoDash;
if (typeof window !== 'undefined') window.PisoDash = PisoDash;
