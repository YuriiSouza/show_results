// Estratificação dos dashboards (Avarias, Parcel e Mapa de piso): os mesmos registros vistos por qualquer campo.
// - Dimensão ("dim"): { k: chave, l: nome na tela, get: x => valor, order: [valores em ordem fixa], fixed: ordem pela chave }.
// - Filtros: { chave da dim: [valores] }; dentro da dim vale qualquer um, entre dims valem todas.
// - Clique numa barra, linha, coluna ou célula liga/desliga o filtro; o ranking de uma dim ignora o filtro dela mesma,
//   para dar para marcar mais de um valor.
// - `uid` (opcional): conta registros distintos (Mapa de piso: a pessoa conta 1× por turno, mesmo em duas vagas).
// As regras (filter, rank, pareto, cross, buckets, prevRange) não usam a tela e são testadas em test/estrat.test.js.
const Estrat = (() => {
  const U = (typeof window !== 'undefined' && window.Util) || require('./util.js');
  const { addDays, brShort, DIAS_SEMANA, MESES_CURTOS } = U;
  const esc = U.escHtml;
  const VAZIO = '(vazio)';
  const OUTROS = 'Outros';
  const MAX_ROWS = 15;     // linhas da tabela cruzada; o resto vira "Outros"
  const MAX_COLS = 8;      // colunas da tabela cruzada quando a dim não tem ordem fixa
  const MAX_BARS = 8;      // barras de um ranking antes do "mais N"
  const MAX_SERIES = 5;    // cores da evolução; o resto vira "Outros" em cinza
  const DAYS_MAX = 31;     // até aqui a evolução é por dia…
  const WEEKS_MAX = 120;   // …até aqui por semana; acima, por mês
  const PARETO = 0.8;      // "N valores concentram 80%"

  // ---------- Regras (sem tela) ----------
  const val = (dim, x) => { const v = dim.get(x); return v == null || v === '' ? dim.empty || VAZIO : String(v); };
  const dimOf = (dims, k) => dims.find(d => d.k === k);
  /** Registros que passam nos filtros; `except` = dim cujo filtro é ignorado (ranking dela mesma). */
  function filter(list, dims, f, except) {
    const on = dims.filter(d => d.k !== except && ((f || {})[d.k] || []).length).map(d => [d, new Set(f[d.k])]);
    return on.length ? list.filter(x => on.every(([d, s]) => s.has(val(d, x)))) : list;
  }
  const size = (list, uid) => (uid ? new Set(list.map(uid)).size : list.length);
  const byText = (a, b) => String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  /** [[valor, quantidade], …]: ordem fixa da dim (dias, turnos, horas) ou do maior para o menor. */
  function rank(list, dim, uid) {
    const m = new Map();
    list.forEach(x => { const v = val(dim, x); if (!m.has(v)) m.set(v, []); m.get(v).push(x); });
    const out = [...m.entries()].map(([v, l]) => [v, size(l, uid)]);
    const pos = v => { const i = (dim.order || []).indexOf(v); return i < 0 ? 1e6 : i; };
    if (dim.order && dim.fixed) return out.sort((a, b) => pos(a[0]) - pos(b[0]) || byText(a[0], b[0]));
    if (dim.fixed) return out.sort((a, b) => byText(a[0], b[0]));
    return out.sort((a, b) => b[1] - a[1] || pos(a[0]) - pos(b[0]) || byText(a[0], b[0]));
  }
  /** Quantos valores do ranking somam 80% do total: { n, share }. */
  function pareto(rk) {
    const s = rk.map(x => x[1]).sort((a, b) => b - a), t = s.reduce((a, b) => a + b, 0);
    let n = 0, acc = 0;
    while (n < s.length && acc < t * PARETO) acc += s[n++];
    return { n, share: t ? acc / t : 0 };
  }
  /** Tabela cruzada: { rows, cols, at(r, c), rowTot(r), colTot(c), total, max }. O excedente vai para "Outros". */
  function cross(list, row, col, uid) {
    const cut = (dim, max) => { const all = rank(list, dim, uid).map(x => x[0]); return dim.fixed || all.length <= max + 1 ? [all, null] : [[...all.slice(0, max), OUTROS], new Set(all.slice(0, max))]; };
    const [rows, rk] = cut(row, MAX_ROWS), [cols, ck] = cut(col, MAX_COLS);
    const cells = new Map(), rt = new Map(), ct = new Map();
    const put = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
    list.forEach(x => {
      const a = val(row, x), b = val(col, x), r = rk && !rk.has(a) ? OUTROS : a, c = ck && !ck.has(b) ? OUTROS : b;
      put(cells, JSON.stringify([r, c]), x); put(rt, r, x); put(ct, c, x);
    });
    const n = l => (l ? size(l, uid) : 0), at = (r, c) => n(cells.get(JSON.stringify([r, c])));
    return { rows, cols, at, rowTot: r => n(rt.get(r)), colTot: c => n(ct.get(c)), total: size(list, uid),
      max: Math.max(0, ...[...cells.values()].map(n)) };
  }
  const weekOf = iso => addDays(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));   // segunda-feira da semana
  /** Divisões do tempo entre dois dias: por dia, semana (segunda) ou mês, conforme o tamanho: { unit, keys, keyOf, label }. */
  function buckets(from, to) {
    const n = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
    const unit = n <= DAYS_MAX ? 'dia' : n <= WEEKS_MAX ? 'semana' : 'mes';
    const keyOf = unit === 'dia' ? d => d : unit === 'semana' ? weekOf : d => d.slice(0, 7);
    const keys = [];
    for (let d = from; d <= to; d = addDays(d, 1)) { const k = keyOf(d); if (keys[keys.length - 1] !== k) keys.push(k); }
    return { unit, keys, keyOf, label: k => (unit === 'mes' ? `${MESES_CURTOS[+k.slice(5) - 1]}/${k.slice(2, 4)}` : unit === 'semana' ? `sem. ${brShort(k)}` : k) };
  }
  /** Período anterior do mesmo tamanho, logo antes. */
  function prevRange({ from, to }) { const n = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1; return { from: addDays(from, -n), to: addDays(from, -1) }; }
  /** Registros do período anterior, ou null quando o histórico não cobre o período inteiro (a comparação enganaria). */
  function prevList(all, rg) {
    const p = prevRange(rg), first = all.reduce((a, x) => (!a || x.date < a ? x.date : a), '');
    return first && first <= p.from ? all.filter(x => x.date >= p.from && x.date <= p.to) : null;
  }
  /** Dimensões de tempo comuns a todas as telas (a data do registro é `x.date`). */
  const timeDims = () => [
    { k: 'dow', l: 'Dia da semana', fixed: true, order: [...DIAS_SEMANA.slice(1), DIAS_SEMANA[0]], get: x => DIAS_SEMANA[new Date(x.date + 'T12:00:00Z').getUTCDay()] },
    { k: 'semana', l: 'Semana', fixed: true, get: x => weekOf(x.date), show: v => `sem. ${brShort(v)}` },
    { k: 'mes', l: 'Mês', fixed: true, get: x => x.date.slice(0, 7), show: v => `${MESES_CURTOS[+v.slice(5) - 1]}/${v.slice(2, 4)}` },
  ];
  const show = (dim, v) => (v === VAZIO || v === OUTROS || !dim.show ? v : dim.show(v));

  // ---------- Tela ----------
  // Cada dashboard se registra com um "dono": { store: { f, row, col, cor, pct }, redraw, toggle? }. Um só ouvinte de clique para todos.
  const owners = new Map();
  let bound = false;
  /** Registra (ou atualiza) um dashboard. `store` guarda filtros e escolhas; `toggle(k, v)` troca o filtro padrão (Parcel usa o dele). */
  function register(id, o) { o.store.f = o.store.f || {}; owners.set(id, o); if (!bound) { bound = true; bind(); } return o.store; }
  function toggle(f, k, v) { const s = new Set(f[k] || []); if (!s.delete(v)) s.add(v); if (s.size) f[k] = [...s]; else delete f[k]; }
  function apply(o) {
    // Redesenhar troca o HTML inteiro: devolve a rolagem para a pessoa não perder o lugar.
    const se = document.scrollingElement, main = document.getElementById('main'), y = se.scrollTop, y2 = main ? main.scrollTop : 0;
    o.redraw(); se.scrollTop = y; if (main) main.scrollTop = y2;
  }
  function bind() {
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-es]'); if (!t || t.matches('select')) return;
      const o = owners.get(t.dataset.es), d = t.dataset; if (!o) return;
      const s = o.store;
      if (d.esClear != null) { if (o.clear) o.clear(); else s.f = {}; }
      else if (d.esPct != null) s.pct = !s.pct;
      else if (d.esSwap != null) [s.row, s.col] = [d.esCol, d.esRow];
      else if (d.esR != null) {   // célula: filtra a linha e a coluna juntas; clicar de novo solta as duas
        const only = (k, v) => (s.f[k] || []).length === 1 && s.f[k][0] === v;
        if (only(d.esRow, d.esR) && only(d.esCol, d.esC)) { delete s.f[d.esRow]; delete s.f[d.esCol]; } else { s.f[d.esRow] = [d.esR]; s.f[d.esCol] = [d.esC]; }
      } else if (d.esK) { if (o.toggle) o.toggle(d.esK, d.esV); else toggle(s.f, d.esK, d.esV); }
      apply(o);
    });
    document.addEventListener('change', e => {
      const t = e.target.closest('select[data-es]'); if (!t) return;
      const o = owners.get(t.dataset.es), d = t.dataset; if (!o) return;
      const s = o.store;
      if (d.esAdd) { if (t.value) toggle(s.f, d.esAdd, t.value); }
      else {   // linha/coluna iguais não dizem nada: a outra assume o valor antigo
        if (d.esSel === 'row' && t.value === d.esOther) s.col = d.esCur;
        if (d.esSel === 'col' && t.value === d.esOther) s.row = d.esCur;
        s[d.esSel] = t.value;
      }
      apply(o);
    });
  }

  /** Barra de filtros: um seletor por dim rápida (com as quantidades) e os filtros ligados como etiquetas. */
  function filterBar(id, { list, dims, quick, uid }) {
    const f = owners.get(id).store.f;
    const sel = quick.map(k => dimOf(dims, k)).map(d => `<select data-es="${id}" data-es-add="${d.k}" aria-label="Filtrar por ${esc(d.l)}"><option value="">${esc(d.l)}</option>
      ${rank(filter(list, dims, f, d.k), d, uid).map(([v, n]) => `<option value="${esc(v)}">${(f[d.k] || []).includes(v) ? '✓ ' : ''}${esc(show(d, v))} (${n})</option>`).join('')}</select>`).join('');
    const on = dims.flatMap(d => (f[d.k] || []).map(v => `<button class="es-chip" data-es="${id}" data-es-k="${d.k}" data-es-v="${esc(v)}" title="Tirar este filtro">${esc(d.l)}: <b>${esc(show(d, v))}</b> ✕</button>`)).join('');
    return `<div class="es-bar">${sel}${on}${on ? `<button class="tool" data-es="${id}" data-es-clear>Limpar filtros</button>` : '<span class="es-hint">Clique em qualquer barra ou número para filtrar tudo</span>'}</div>`;
  }
  /** Variação contra o período anterior. better: 'down' (menos é melhor), 'up' ou null (sem cor). */
  function delta(cur, prev, better = 'down') {
    if (prev == null || cur == null) return '';
    if (!prev) return cur ? '<span class="es-delta">nenhum no período anterior</span>' : '';
    const d = (cur - prev) / prev;
    if (Math.abs(d) < 0.005) return '<span class="es-delta">= período anterior</span>';
    const cls = !better ? '' : (d < 0) === (better === 'down') ? 'good' : 'bad';
    return `<span class="es-delta ${cls}" title="Período anterior do mesmo tamanho: ${prev.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}">${d > 0 ? '▲' : '▼'} ${Math.abs(d * 100).toFixed(0)}% <small>vs. anterior</small></span>`;
  }
  /** Ranking em barras deitadas (clicável). `prev` = registros do período anterior já filtrados. */
  function bars(id, { list, prev, dims, k, uid, better = 'down', max = MAX_BARS, tone = 1, click = true }) {
    const d = dimOf(dims, k), f = (owners.get(id) || { store: { f: {} } }).store.f, sel = new Set(f[k] || []);
    const base = filter(list, dims, f, k), rk = rank(base, d, uid), tot = size(base, uid);
    if (!rk.length) return '<div class="empty">Nada para mostrar com esses filtros.</div>';
    const cut = d.fixed ? rk : rk.filter(([v], i) => i < max || sel.has(v)), top = Math.max(...rk.map(x => x[1])), rest = rk.length - cut.length;
    const pv = prev ? new Map(rank(filter(prev, dims, f, k), d, uid)) : null;
    const row = ([v, n]) => {
      const p = pv ? n - (pv.get(v) || 0) : 0, on = sel.has(v), tag = click ? 'button' : 'div';
      return `<${tag} class="es-row ${on ? 'on' : sel.size ? 'off' : ''}" ${click ? `data-es="${id}" data-es-k="${k}" data-es-v="${esc(v)}" aria-pressed="${on}"` : ''} title="${esc(show(d, v))}: ${n} (${(n / (tot || 1) * 100).toFixed(1)}%)${pv ? ` · período anterior: ${pv.get(v) || 0}` : ''}">
        <span class="es-l">${esc(show(d, v))}</span><span class="es-track"><i style="width:${n / top * 100}%;background:var(--s${tone})"></i></span>
        <b>${n.toLocaleString('pt-BR')}</b><small>${(n / (tot || 1) * 100).toFixed(0)}%</small>${pv ? `<em class="${!p || !better ? '' : (p < 0) === (better === 'down') ? 'good' : 'bad'}">${p ? `${p > 0 ? '▲' : '▼'}${Math.abs(p)}` : '='}</em>` : ''}</${tag}>`;
    };
    const pr = pareto(rk);
    const note = !d.fixed && rk.length > 3 && pr.n < rk.length * 0.6 ? `<p class="es-note"><b>${pr.n}</b> de ${rk.length} concentram ${(pr.share * 100).toFixed(0)}%</p>` : '';
    return `<div class="es-bars ${pv ? 'has-prev' : ''}">${cut.map(row).join('')}</div>${rest ? `<p class="es-note">mais ${rest} com ${rk.filter(x => !cut.includes(x)).reduce((a, x) => a + x[1], 0)}</p>` : ''}${note}`;
  }
  /** Tabela em mapa de calor genérica. cell(r, c) -> { t: texto, p: 0–1 (força da cor), cls, title, attrs }. */
  function heat({ corner = '', rows, cols, rowL = r => r, colL = c => c, cell, end = null, foot = null }) {
    return `<div class="table-wrap es-heat-wrap"><table class="es-heat"><thead><tr><th class="left">${corner}</th>${cols.map(c => `<th>${colL(c)}</th>`).join('')}${end ? `<th>${end.l}</th>` : ''}</tr></thead>
      <tbody>${rows.map(r => `<tr><th class="left" scope="row">${rowL(r)}</th>${cols.map(c => { const x = cell(r, c); return `<td class="${x.cls || ''}" ${x.p ? `style="--p:${(8 + x.p * 47).toFixed(0)}%"` : ''} title="${esc(x.title || '')}">${x.attrs ? `<button ${x.attrs}>${x.t}</button>` : x.t}</td>`; }).join('')}${end ? `<td class="es-tot">${end.v(r)}</td>` : ''}</tr>`).join('')}</tbody>
      ${foot ? `<tfoot><tr><th class="left">Total</th>${cols.map(c => `<td>${foot(c)}</td>`).join('')}${end ? `<td class="es-tot">${end.t}</td>` : ''}</tr></tfoot>` : ''}</table></div>`;
  }
  /** Cartão "Estratificar": escolhe linha e coluna, mostra a tabela cruzada. `list` já filtrada. */
  function crossCard(id, { list, dims, row, col, uid, unit, note = '', click = true }) {
    const s = owners.get(id).store, has = k => k && dimOf(dims, k);
    let rk = has(s.row) ? s.row : row, ck = has(s.col) ? s.col : col;
    if (rk === ck) ck = rk === col ? row : col;
    const R = dimOf(dims, rk), C = dimOf(dims, ck), x = cross(list, R, C, uid);
    const pick = (which, cur, other) => `<select data-es="${id}" data-es-sel="${which}" data-es-cur="${cur}" data-es-other="${other}">${dims.map(d => `<option value="${d.k}" ${d.k === cur ? 'selected' : ''}>${esc(d.l)}</option>`).join('')}</select>`;
    const pct = (a, b) => (b ? `${(a / b * 100).toFixed(0)}%` : '—');
    const lab = (dim, v) => (click && v !== OUTROS ? `<button data-es="${id}" data-es-k="${dim.k}" data-es-v="${esc(v)}" title="Filtrar ${esc(show(dim, v))}">${esc(show(dim, v))}</button>` : esc(show(dim, v)));
    const table = heat({ corner: esc(R.l), rows: x.rows, cols: x.cols, rowL: r => lab(R, r), colL: c => lab(C, c),
      cell: (r, c) => {
        const n = x.at(r, c), rt = x.rowTot(r);
        return !n ? { t: '·', cls: 'zero' } : { t: s.pct ? pct(n, rt) : n.toLocaleString('pt-BR'), p: s.pct ? n / rt : n / (x.max || 1), title: `${show(R, r)} × ${show(C, c)}: ${n} (${pct(n, rt)} da linha)`,
          attrs: click && r !== OUTROS && c !== OUTROS ? `data-es="${id}" data-es-row="${rk}" data-es-col="${ck}" data-es-r="${esc(r)}" data-es-c="${esc(c)}"` : '' };
      },
      end: { l: 'Total', v: r => `<b>${x.rowTot(r).toLocaleString('pt-BR')}</b> <small>${pct(x.rowTot(r), x.total)}</small>`, t: `<b>${x.total.toLocaleString('pt-BR')}</b>` },
      foot: c => (s.pct ? pct(x.colTot(c), x.total) : x.colTot(c).toLocaleString('pt-BR')) });
    return `<section class="card w12 es-cross"><div class="card-head"><div><div class="card-title">Estratificar</div><div class="card-sub">${esc(unit)} por ${esc(R.l.toLowerCase())} e ${esc(C.l.toLowerCase())}; cor mais forte = mais ${esc(unit.toLowerCase())}${note ? ` · ${esc(note)}` : ''}</div></div>
      <div class="card-tools es-pick"><label>Linhas ${pick('row', rk, ck)}</label><button class="tool" data-es="${id}" data-es-swap data-es-row="${rk}" data-es-col="${ck}" title="Trocar linhas e colunas" aria-label="Trocar linhas e colunas">⇄</button><label>Colunas ${pick('col', ck, rk)}</label>
        <button class="chip ${s.pct ? 'active' : ''}" data-es="${id}" data-es-pct aria-pressed="${!!s.pct}">% da linha</button></div></div>${table}</section>`;
  }
  /** Seletor "Separar por" da evolução. */
  const colorPick = (id, dims, keys, def) => { const s = owners.get(id).store, cur = keys.includes(s.cor) ? s.cor : def;
    return `<label class="es-pick">Separar por <select data-es="${id}" data-es-sel="cor">${keys.map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(dimOf(dims, k).l)}</option>`).join('')}</select></label>`; };
  /** Desenha a evolução empilhada no canvas. `all` = registros sem filtro (a cor de cada valor não muda ao filtrar). `only` = só estes dias existem. */
  function evolution(id, canvas, { list, all, dims, keys, def, from, to, uid, only }) {
    const H = window.Charts, s = owners.get(id).store, d = dimOf(dims, keys.includes(s.cor) ? s.cor : def), b = buckets(from, to);
    const rk = rank(all, d, uid), top = rk.map(x => x[0]), PAL = [1, 2, 3, 4, 5, 6];
    // Mais valores que cores: ficam os maiores, na ordem da dim, e o resto vira "Outros" (duas séries nunca têm a mesma cor).
    const big = new Set([...rk].sort((a, b) => b[1] - a[1]).slice(0, top.length > PAL.length ? MAX_SERIES : PAL.length).map(x => x[0])), named = top.filter(v => big.has(v));
    const have = only ? new Set(only.map(b.keyOf)) : null, ks = b.keys.filter(k => !have || have.has(k));
    const color = (v, i) => (d.colors && d.colors[v] ? H.css(d.colors[v]) : i < PAL.length ? H.color(PAL[i]) : H.css('--muted'));
    const serie = (l, test, c) => ({ l, c, data: ks.map(k => size(list.filter(x => b.keyOf(x.date) === k && test(val(d, x))), uid) || null) });
    const S = named.map((v, i) => serie(show(d, v), y => y === v, color(v, i)));
    if (top.length > named.length) S.push(serie(OUTROS, y => !named.includes(y), H.css('--muted')));
    H.render(canvas, { labels: ks.map(k => (b.unit === 'dia' ? H.dayLabel(k) : b.label(k))), stacked: true, totals: true, datasets: S.filter(x => x.data.some(Boolean)).map(x => H.bar(x.l, x.data, x.c)) });
  }
  /** Barra de composição (partes de um total) para dentro de tabelas: [[rótulo, n, var css], …]. */
  const parts = ps => { const t = ps.reduce((a, p) => a + p[1], 0); return `<span class="es-parts" title="${esc(ps.filter(p => p[1]).map(p => `${p[0]}: ${p[1]}`).join(' · '))}">${ps.filter(p => p[1]).map(p => `<i style="width:${p[1] / (t || 1) * 100}%;background:var(${p[2]})"></i>`).join('')}</span>`; };

  return { VAZIO, OUTROS, filter, rank, pareto, cross, buckets, prevRange, prevList, timeDims, weekOf, register, toggle, filterBar, delta, bars, heat, crossCard, colorPick, evolution, parts };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Estrat;
if (typeof window !== 'undefined') window.Estrat = Estrat;
