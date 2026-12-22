// Dashboard das Avarias: estratificação por qualquer campo do registro (js/estrat.js). Só leitura dos registros da guia Avarias.
window.AvariasDash = (() => {
  const H = window.Charts, U = window.Util, E = window.Estrat;
  const esc = H.esc;
  const { TZ, todayIso, brShort, addDays } = U;
  const ID = 'av';
  const OLD_MAX = 6;                 // avarias em aberto mais antigas listadas
  const LATE_DAYS = 7;               // em aberto há mais que isso = atrasada
  // Idade das tratativas em aberto, em dias desde a ocorrência.
  const AGES = [['até 2 dias', 0, 2, 'good'], ['3 a 7 dias', 3, LATE_DAYS, 'warn'], ['8 a 15 dias', LATE_DAYS + 1, 15, 'bad'], ['mais de 15 dias', 16, Infinity, 'bad']];
  const DIMS = ({ ORIGENS, TIPOS, SETORES, TRATS }) => [
    { k: 'origem', l: 'Origem', order: ORIGENS, get: a => a.origem },
    { k: 'tipo', l: 'Tipo', order: TIPOS, get: a => a.tipo },
    { k: 'setor', l: 'Setor', order: SETORES, get: a => a.setor },
    { k: 'resp', l: 'Responsável', empty: 'Sem responsável', get: a => a.resp },
    { k: 'trat', l: 'Tratativa', fixed: true, order: TRATS, colors: { Aberto: '--bad', 'Em análise': '--warn', Concluído: '--good' }, get: a => a.trat },
    { k: 'hora', l: 'Hora do registro', fixed: true, get: a => (a.at ? `${new Date(a.at).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit' }).slice(0, 2)}h` : '') },
    { k: 'user', l: 'Registrado por', get: a => a.user },
    ...E.timeDims(),
  ];
  const COR = ['origem', 'tipo', 'setor', 'trat'];
  const ageOf = a => Math.round((Date.parse(todayIso()) - Date.parse(a.date)) / 864e5);

  /** Desenha o dashboard. `head` = título e sub-abas; `all` = todas as avarias salvas; `store` = filtros guardados no aparelho. */
  function draw({ ui, head, all, lists, store, redraw, baseOn }) {
    E.register(ID, { store, redraw });
    const dims = DIMS(lists), rg = ui.range(), to = rg.to > todayIso() && rg.from <= todayIso() ? todayIso() : rg.to;
    const per = rg.from === to ? brShort(rg.from) : `${brShort(rg.from)} a ${brShort(to)}`;
    const base = all.filter(a => a.date >= rg.from && a.date <= to);
    if (!base.length) { ui.main.innerHTML = head(per) + ui.empty(baseOn ? `Nenhuma avaria registrada em ${per}. Mude o período no filtro do topo.` : 'Entre com a conta Google para ver o dashboard.'); return; }
    const bar = E.filterBar(ID, { list: base, dims, quick: ['origem', 'tipo', 'setor', 'resp', 'trat'] });
    const L = E.filter(base, dims, store.f);
    if (!L.length) { ui.main.innerHTML = head(per) + bar + ui.empty('Nenhuma avaria com esses filtros.'); return; }
    const prevAll = E.prevList(all, { from: rg.from, to }), P = prevAll && E.filter(prevAll, dims, store.f);
    const open = L.filter(a => a.trat !== 'Concluído').sort((a, b) => a.date.localeCompare(b.date)), late = open.filter(a => ageOf(a) > LATE_DAYS).length;
    const vol = U.volumeByIso(ui.model()), sumVol = (a, b) => { let t = 0; for (let d = a; d <= b; d = addDays(d, 1)) t += vol.get(d) || 0; return t; };   // só dias com volume lançado
    // Mesma conta da Visão geral: só Hub e SOC (a avaria de XPT não passa pelo recebimento do hub).
    const rate = (list, v) => (v ? list.filter(a => a.origem !== 'XPT' && vol.has(a.date)).length / v * 10000 : null);
    const pr = E.prevRange({ from: rg.from, to }), r = rate(L, sumVol(rg.from, to)), r0 = P ? rate(P, sumVol(pr.from, pr.to)) : null;
    const byDay = E.rank(L, { get: a => a.date }), top = k => { const x = E.rank(L, dims.find(d => d.k === k))[0]; return x; };
    const setor = top('setor'), n = (k, v) => L.filter(a => a[k] === v).length;
    const card = (k, title, sub, w, tone, list = base) => ui.card('', title, sub, { w, body: E.bars(ID, { list, prev: prevAll, dims, k, tone }) });
    ui.main.innerHTML = head(per) + bar + `<div class="kpis">${[
        ui.kpi('Avarias', H.fmt.int(L.length), [E.delta(L.length, P && P.length)]),
        ui.kpi('Por 10 mil recebidos', r == null ? '—' : H.fmt.dec(r, 1), [r == null ? '<span>sem volume lançado nesses dias</span>' : E.delta(r, r0) || '<span>origem Hub e SOC</span>']),
        ui.kpi('Setor com mais avarias', esc(setor[0]), [`<span>${setor[1]} · ${H.fmt.pct(setor[1] / L.length, 0)} do total</span>`]),
        ui.kpi('Pior dia', brShort(byDay[0][0]), [`<span>${byDay[0][1]} avaria(s) · média ${H.fmt.dec(L.length / byDay.length, 1)} por dia com avaria</span>`]),
        ui.kpi('Líquidas / cortantes', `${n('tipo', 'Líquida')} / ${n('tipo', 'Cortante')}`, [`<span>${H.fmt.pct(n('tipo', 'Líquida') / L.length, 0)} são líquidas</span>`]),
        ui.kpi('Tratativas em aberto', H.fmt.int(open.length), [late ? `<span class="pill bad">${late} há mais de ${LATE_DAYS} dias</span>` : open.length ? '<span class="pill warn">nenhuma atrasada</span>' : '<span class="pill good">✓ todas concluídas</span>']),
      ].join('')}</div>
      <div class="grid">
        ${ui.card('avEvo', 'Evolução', per, { w: 8, tools: E.colorPick(ID, dims, COR, 'origem') })}
        ${ui.card('', 'Tratativas em aberto', open.length ? `${open.length} · por tempo desde a ocorrência` : 'Tudo concluído no período', { w: 4, body: openBody(open) })}
        ${E.crossCard(ID, { list: L, dims, row: 'setor', col: 'tipo', unit: 'Avarias' })}
        ${card('setor', 'Setor', 'Onde a avaria foi identificada', 4, 1)}
        ${card('origem', 'Origem', 'Hub, XPT ou SOC', 4, 2)}
        ${card('tipo', 'Tipo', 'Líquida, cortante ou outra', 4, 3)}
        ${card('resp', 'Responsável', 'Quem recebeu no hub ou a estação que enviou avariado', 8, 1, base.filter(a => a.resp))}
        ${card('dow', 'Dia da semana', 'Quando mais acontece', 4, 5)}
      </div>`;
    E.evolution(ID, 'avEvo', { list: L, all: base, dims, keys: COR, def: 'origem', from: rg.from, to });
  }
  function openBody(open) {
    if (!open.length) return '<div class="empty">✓ Nenhuma tratativa em aberto.</div>';
    const ages = AGES.map(([l, a, b, cls]) => [l, open.filter(x => ageOf(x) >= a && ageOf(x) <= b).length, cls]);
    return `<div class="es-ages">${ages.map(([l, n, cls]) => `<div class="${n ? cls : ''}"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
      <div class="es-old"><div class="es-note">Mais antigas primeiro</div>${open.slice(0, OLD_MAX).map(a => `<button data-av-goto="${esc(a.id)}" title="Abrir a tratativa no Histórico"><span class="pc-code">${esc(a.br)}</span><span>${esc(a.setor)} · ${esc(a.tipo)}</span><b>${ageOf(a)} d</b></button>`).join('')}</div>`;
  }
  return { draw };
})();
