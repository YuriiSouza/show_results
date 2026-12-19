// Reports de turno (Parcial T1/T3, Fechamento T1/T3 e Geral) para o dia do filtro.
// T1 = colunas PM das guias; T3 = colunas AM; o Geral é o acumulado do dia.
// Todo campo é editável: o valor inicial vem das guias de dados
// e o que não existe fica vazio, marcado com um * discreto. Edições ficam salvas por dia.
// As guias "Report T1/T3/All" da planilha NÃO são usadas.
window.Reports = (() => {
  const H = window.Charts;
  const f = H.fmt;
  const esc = H.esc;
  const C = window.APP_CONFIG;
  const S = C.SHEETS;
  const api = window.hubApi || null;
  // Origem dos valores: na 2.0 (multi-hub) tudo vem dos Lançamentos do app (guia Indicadores da planilha do hub);
  // sem multi-hub, das guias da planilha mensal.
  const multi = () => !!(window.Central && window.Central.on && window.Central.on());
  const G = name => (multi() ? 'Lançamentos do dia' : `Guia ${name}`);

  let ui = null;
  let bound = false;
  let seq = 0;
  let current = null; // { kind, iso, fields: Map(id -> field), sections }

  const KINDS = {
    rpP1: { type: 'parcial', turno: 'T1', name: 'Report parcial · Turno T1 (PM)' },
    rpF1: { type: 'fech', turno: 'T1', name: 'Fechamento de turno · T1 (PM)' },
    rpP3: { type: 'parcial', turno: 'T3', name: 'Report parcial · Turno T3 (AM)' },
    rpF3: { type: 'fech', turno: 'T3', name: 'Fechamento de turno · T3 (AM)' },
    rpAll: { type: 'geral', name: 'Report geral do dia · T1 + T3' },
  };
  const SHIFT = { T1: 'pm', T3: 'am' };
  const STATUS_OPTS = ['Em andamento', 'Finalizado'];
  // Texto livre da guia de report -> opção do Status.
  const confStatus = c => c && src(c.ok === c.total ? 'Finalizado' : 'Em andamento', 'auto', `${c.how}: Finalizado quando todas as ATs estão validadas (${c.ok}/${c.total})`);

  // ---------- Valores digitados (um arquivo por dia) ----------
  const LS_KEY = d => `hub.rp.${d}`;
  const store = {
    async get(iso) {
      if (api && api.reportGet) return (await api.reportGet(iso)) || {};
      try { return JSON.parse(localStorage.getItem(LS_KEY(iso)) || '{}'); } catch (e) { return {}; }
    },
    async set(iso, data) {
      if (api && api.reportSet) return api.reportSet(iso, data);
      try { localStorage.setItem(LS_KEY(iso), JSON.stringify(data)); } catch (e) { /* sem espaço */ }
    },
  };

  // ---------- Auxiliares ----------
  const empty = v => v == null || v === '' || (typeof v === 'number' && !isFinite(v));
  // src: auto (guias de dados) · calc (calculado)
  const src = (v, s, how, fmt = f.int) => (empty(v) ? null : { v: typeof v === 'number' ? fmt(v) : String(v).trim(), src: s, how });
  const firstOf = (...xs) => xs.find(Boolean) || null;
  const toIso = d => d.split('/').reverse().join('-');
  const longDate = d => {
    const [dd, mm, yy] = d.split('/').map(Number);
    return new Date(yy, mm - 1, dd).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
  };
  const num = v => window.Parser.num(v);
  // PHD = pacotes ÷ pessoas (presentes + diaristas). Sem pacotes ou sem ninguém presente, fica sem valor.
  // Diarista em branco conta como 0; HC em branco também (o turno pode não ter tido pessoas do quadro).
  const phdOf = (pac, people, how) => {
    const p = num(pac), den = people.reduce((s, x) => s + (num(x) || 0), 0);
    return p && den ? src(Math.round(p / den), 'calc', how) : null;
  };
  // Duração "mm:ss" ou "h:mm:ss" (tempo médio por AT) -> minutos.
  const durMin = t => { const p = String(t || '').trim().split(':').map(Number); if (p.some(isNaN) || p.length < 2) return null; return p.length === 3 ? p[0] * 60 + p[1] + p[2] / 60 : p[0] + p[1] / 60; };
  const dmyIso = iso => iso.split('-').reverse().join('/');

  // Conferência do turno: Audit importado do dia; senão a guia Missing, se for do mesmo dia.
  async function conference(m, d, turno) {
    const sh = C.REPORT.auditShift[turno];
    const rep = window.Audit && await window.Audit.getSaved(toIso(d), sh);
    if (rep && rep.s && rep.s.ats) {
      const x = rep.s;
      // Missing do report = soma da coluna Missorted Orders do relatório Audit do turno (T3 = AM, T1 = PM1).
      return { total: x.ats, ok: x.ats - (x.notValidated || 0), pct: (x.ats - (x.notValidated || 0)) / x.ats, missing: x.missorted, how: `Relatório Audit ${sh} de ${d}` };
    }
    return null;
  }

  // Recebimento por hora salvo do turno (guia RecebimentoHora). O turno fica no dia em que começou: se o líder pôs o
  // início à noite (a partir das 18:00), o turno da madrugada do report está salvo no dia anterior.
  function recebHora(iso, turno) {
    const B = window.Base;
    if (!B || !B.enabled || !B.enabled() || !B.recebGet) return null;
    const [y, mo, dd] = iso.split('-').map(Number);
    const prev = new Date(Date.UTC(y, mo - 1, dd - 1)).toISOString().slice(0, 10);
    const night = x => !!x && +String(x.inicio || '').split(':')[0] >= 18;
    const cur = B.recebGet(iso, turno), before = B.recebGet(prev, turno);
    const x = cur && !night(cur) ? cur : night(before) ? before : null;
    if (!x) return null;
    // Só as horas dentro da janela de recebimento do turno (salvamentos antigos tinham horas depois dela).
    const res = window.Receb && window.Receb.clip ? window.Receb.clip(x.res, x.date, x.turno) : x.res;
    const saved = x.at ? new Date(x.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
    return { ...x, res, saved };
  }
  // Gráfico pequeno do Parcial (SVG, acompanha a escala do report): recebido em cada hora do turno e o acumulado.
  function recebChart(rh, total) {
    const hours = ((rh && rh.res && rh.res.hours) || []).filter(h => h && h.ts);
    if (!hours.length) return `<section class="rs rpx-chart"><h3>📈 Recebimento do turno</h3><div class="muted small rpx-chart-empty">Sem Recebimento por hora salvo para este turno. Consulte e salve na tela <b>Recebimento por hora</b>.</div></section>`;
    const hm = ts => new Date(ts * 1000).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
    const W = 880, Hh = 120, padB = 18, padT = 14, n = hours.length, bw = Math.min(56, (W - 8) / n - 6);
    const max = Math.max(1, ...hours.map(h => Number(h.total) || 0));
    let acc = 0;
    const accs = hours.map(h => (acc += Number(h.total) || 0));
    const accMax = Math.max(acc, Number(total) || 0, 1);
    const x = i => 4 + (i + 0.5) * ((W - 8) / n);
    const bars = hours.map((h, i) => { const v = Number(h.total) || 0, bh = (Hh - padB - padT) * v / max, y = Hh - padB - bh;
      return `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" class="rc-bar"/>
        <text x="${x(i).toFixed(1)}" y="${(y - 3).toFixed(1)}" class="rc-v">${f.int(v)}</text>
        <text x="${x(i).toFixed(1)}" y="${Hh - 4}" class="rc-l">${hm(h.ts)}</text>`; }).join('');
    const line = accs.map((v, i) => `${x(i).toFixed(1)},${(Hh - padB - (Hh - padB - padT) * v / accMax).toFixed(1)}`).join(' ');
    const pct = total ? ` de ${f.int(total)} (${f.pct(acc / total, 0)})` : '';
    const ritmo = rh.res.ritmo ? ` · ritmo ${f.int(Math.round(rh.res.ritmo))}/h` : '';
    return `<section class="rs rpx-chart"><h3>📈 Recebimento do turno <span class="rs-sum">${f.int(acc)}${pct}${ritmo} · ${esc(rh.turno)} até ${hm(hours[n - 1].ts + 3600)}</span></h3>
      <svg viewBox="0 0 ${W} ${Hh}" class="rc-svg" role="img" aria-label="Recebido por hora no turno">${bars}
        <polyline points="${line}" class="rc-acc"/></svg>
      <div class="rc-leg"><span class="rc-k bar"></span> recebido na hora <span class="rc-k acc"></span> acumulado${total ? ' (topo = Total)' : ''}</div></section>`;
  }

  // ---------- Dia do report (setas + calendário) ----------
  // Qualquer dia pode ser aberto, mesmo sem dados nas guias: os campos ficam vazios para preencher à mão.
  const pad = n => String(n).padStart(2, '0');
  const dmy = dt => `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()}`;
  const toDate = d => { const [dd, mm, yy] = d.split('/').map(Number); return new Date(yy, mm - 1, dd); };
  const addDays = (d, n) => { const x = toDate(d); x.setDate(x.getDate() + n); return dmy(x); };
  const today = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  const dayLabel = d => `${toDate(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').replace(/^./, c => c.toUpperCase())}, ${d}`;
  const cal = { open: false, view: null }; // view = 1º dia do mês mostrado
  function calHtml(sel) {
    const m = ui.model(), vol = m.rec.total;
    const withData = new Set(m.dates.filter((_, i) => vol[i] != null && vol[i] !== 0));
    const mm = cal.view.getMonth(), yy = cal.view.getFullYear(), days = new Date(yy, mm + 1, 0).getDate(), now = today();
    const cells = [];
    for (let k = 0; k < cal.view.getDay(); k++) cells.push('<span></span>');
    for (let dd = 1; dd <= days; dd++) {
      const key = `${pad(dd)}/${pad(mm + 1)}/${yy}`;
      const cls = ['cd', key === sel ? 'start end' : '', withData.has(key) ? 'data' : '', key === now ? 'today' : ''].join(' ');
      cells.push(`<button class="${cls}" data-rp-pick="${key}" title="${key}${withData.has(key) ? '' : (multi() ? ' · sem volume lançado' : ' · sem volume nas guias')}">${dd}</button>`);
    }
    const name = cal.view.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
    return `<div class="cal-month"><div class="cal-nav">
        <button class="cal-arrow" data-rp-cal="-1" aria-label="Mês anterior">‹</button>
        <div class="cal-title">${name}</div>
        <button class="cal-arrow" data-rp-cal="1" aria-label="Próximo mês">›</button>
      </div><div class="cal-grid">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(w => `<span class="wd">${w}</span>`).join('')}${cells.join('')}</div></div>
      <div class="rp-cal-foot"><span class="range-hint"><span class="dot-data"></span> = dia com volume ${multi() ? 'lançado' : 'nas guias'}</span>
        <button class="tool" data-rp-pick="${now}">Hoje</button></div>`;
  }
  function openCal(on) {
    const pop = document.getElementById('rpCal'), btn = document.querySelector('[data-rp-calbtn]');
    cal.open = !!(on && pop && current);
    if (!pop) return;
    if (cal.open) { const x = toDate(current.day.d); cal.view = new Date(x.getFullYear(), x.getMonth(), 1); pop.innerHTML = calHtml(current.day.d); }
    pop.hidden = !cal.open;
    if (btn) btn.setAttribute('aria-expanded', String(cal.open));
  }

  // ---------- Definição dos campos de cada report ----------
  // Campo: { id, label, icon, auto, area, hint }. auto = valor inicial com origem (ou null).
  async function build(kind, day) {
    const m = ui.model();
    const i = m.dates.indexOf(day.d);
    const k = KINDS[kind];
    const d = day.d;
    const F = (id, label, auto, extra = {}) => ({ id, label, auto: auto || null, ...extra });
    const sec = (id, icon, title, fields, extra = {}) => { fields.forEach(fd => { fd.sec = fd.sec || title; }); return { id, icon, title, fields, ...extra }; };
    const g = (arr, how, fmt) => (i >= 0 ? src(arr[i], 'auto', how, fmt) : null);

    if (k.type === 'parcial') {
      const t = k.turno, s = SHIFT[t], S2 = s.toUpperCase();
      // Parcial = um momento no meio do turno: Recebido vem do Recebimento por hora salvo (T3 = AM, T1 = PM1); Total = Volume
      // projetado dos Lançamentos. (O Fechamento usa o Recebimento confirmado nos Lançamentos.)
      const rh = recebHora(toIso(d), C.REPORT.auditShift[t]);
      const rhHow = rh && `Recebimento por hora · ${rh.turno} de ${dmyIso(rh.date)} (último salvamento ${rh.saved})`;
      const rhRec = rh && rh.res && rh.res.recebido != null ? src(Number(rh.res.recebido), 'auto', `${rhHow}: recebido no turno`) : null;
      const projTotal = g(m.rec.projetado, `${G(S.recebimento)} · Volume projetado`);
      const total = firstOf(projTotal, rh && rh.meta != null && !isNaN(rh.meta) ? src(rh.meta, 'auto', `${rhHow}: pacotes a receber`) : null);
      // Total só na linha Recebimento; o % de cada linha é o Recebido dela ÷ Total de Recebimento.
      const rows = ['Recebimento', 'LM', 'XPT', 'Backlog'].map(l => {
        const id = l.toLowerCase();
        return { label: l, fields: [
          l === 'Recebimento' ? F(`${id}_total`, 'Total', total) : null,
          F(`${id}_rec`, 'Recebido', l === 'Recebimento' ? firstOf(rhRec, g(m.rec[s], `${G(S.recebimento)} · Recebimento ${S2} (turno ${t})`)) : null),
          F(`${id}_pct`, '% Recebido', null, { calc: vals => {
            const a = num(vals.recebimento_total), b = num(vals[`${id}_rec`]);
            return a && b != null ? src(f.pct(b / a, 1), 'calc', `${l} recebido ÷ Total de Recebimento`) : null;
          } }),
        ].map(fd => (fd ? { ...fd, sec: `Volumes · ${l}` } : null)) };
      });
      return {
        title: `Report parcial de turno ${t}`, sub: `Turno ${t} · ${S2}`,
        layout: 'parcial', rh,
        table: { title: 'Volumes', icon: '📦', cols: ['Total', 'Recebido', '% Recebido'], rows },
        sections: [
          sec('hor', '🕒', 'Horários', [
            F('h_descarga', 'Início descarga', null, { hint: 'hh:mm' }),
            F('h_receb', 'Início recebimento', null, { hint: 'hh:mm' }),
            F('h_sort1', 'Início 1º sorting', null, { hint: 'hh:mm' }),
            F('h_sort2', 'Início 2º sorting', null, { hint: 'hh:mm' }),
          ]),
          sec('qtd', '👥', 'Quantidade', [
            F('abs_hc', 'ABS HC', g(m.hc[s].abs, `${G(S.hc)} · bloco HC ${S2} · ABS (turno ${t})`)),
            F('falta_inj', 'Falta injustificada', null),
            F('atestado', 'Atestado', null),
          ]),
        ],
        obs: F('obs', 'Observação', null, { area: true }),
      };
    }

    const maFields = () => [['total', 'Total'], ['backlog', 'Backlog'], ['emRota', 'Em rota'], ['enviadoSoc', 'Enviado ao SOC'], ['semRastreio', 'Sem rastreio'], ['lost', 'Lost confirmado']];

    if (k.type === 'fech') {
      const t = k.turno, s = SHIFT[t], S2 = s.toUpperCase();
      const conf = await conference(m, d, t);
      const hc = m.hc[s];
      // Expedição do turno: Audit de gestão do turno do dia (T3 = AM, T1 = PM1), como no Report geral.
      const sh = C.REPORT.auditShift[t], iso = toIso(d);
      const au = window.Audit && window.Audit.daySummary ? await window.Audit.daySummary(iso, [sh]) : null;
      const auHow = `Audit de gestão ${dmyIso(iso)} · ${sh}`;
      return {
        title: `Fechamento de turno ${t}`, sub: `Turno ${t} · ${multi() ? `valores ${S2} dos Lançamentos` : `colunas ${S2} das guias`}`,
        layout: 'cols',
        sections: [
          sec('vol', '📦', 'Volumetria', [
            F('rec', `Recebimento ${S2}`, g(m.rec[s], `${G(S.recebimento)} · Recebimento ${S2}`)),
            // Packed XPT D+1 só existe no T1; o T3 não tem.
            ...(t === 'T1' ? [F('packed', 'Packed XPT D+1', g(m.rec.packedXpt, `${G(S.recebimento)} · Packed XPT`))] : []),
            // PHD do turno: recebido do turno ÷ (HC presente do turno + diaristas do turno), com os valores do próprio report.
            F('phd', 'PHD do turno', null, { calc: v => phdOf(v.rec, [v.hc, v.dw], `Recebimento ${S2} ÷ (HC ${S2} + Diaristas ${S2})`) }),
          ]),
          sec('xpt', '🚚', 'Carregamento XPT', [
            // Planejados: sempre 4 carregamentos de XPT por turno (dá para editar no dia que for diferente).
            F('xpt_plan', 'Planejados', src(4, 'calc', 'Valor padrão: 4 carregamentos XPT planejados. Edite se o turno for diferente')),
            F('xpt_done', 'Carregados', g(m.rec.xptCarregado, `${G(S.recebimento)} · Xpt carregado`)),
          ], { summary: v => (v.xpt_done !== '' && v.xpt_plan !== '' ? `${v.xpt_done} / ${v.xpt_plan}` : '') }),
          sec('hc', '👥', 'HC', [
            F('hc', `HC ${S2}`, g(hc.presente, `${G(S.hc)} · HC ${S2} · TOTAL`)),
            F('dw', `Diaristas ${S2}`, g(t === 'T1' ? m.hc.dwPM : m.hc.dwAM, `${G(S.hc)} · Diaristas ${S2}`)),
            F('abs', 'ABS', g(hc.abs, `${G(S.hc)} · HC ${S2} · ABS`)),
          ]),
          sec('faltas', '🩺', 'Faltas', [
            F('atestado', 'Atestado', null),
            F('ferias', 'Férias', g(hc.ferias, `${G(S.hc)} · HC ${S2} · FERIAS`)),
            F('dsr', 'DSR', g(hc.dsr, `${G(S.hc)} · HC ${S2} · DSR`)),
          ]),
          sec('conf', '🔢', `Conferência ${S2}`, [
            F('conf_status', 'Status', confStatus(conf), { options: STATUS_OPTS }),
            F('missing', `Missing ${t}`, conf && src(conf.missing, 'auto', `${conf.how}: soma de Missorted Orders`)),
          ]),
          sec('exp', '🚗', 'Expedição', [
            F('rotas', 'Rotas do turno', au && src(au.ats, 'auto', `${auHow}: ATs validadas`)),
            F('noshow', 'NoShow', au && au.noshow != null ? src(au.noshow, 'auto', `${auHow}: ATs sem pacote escaneado (coluna E vazia ou 0)`) : null),
            F('carregamento', `Carregamento ${t}`, au && au.avgMin != null ? src(window.Audit.fmtDur(au.avgMin), 'auto', `${auHow}: tempo médio por AT`) : null, { hint: 'mm:ss' }),
          ]),
          sec('ma', '📦', `Macro Aging ${t}`, maFields().map(([key, l]) => F(`ma_${key}`, l, g(m.inv.ma[t][key], `${G(S.inventario)} · MA ${t} · ${l}`)))),
          // Os Lançamentos têm só o total do dia: o fechamento já vem com ele; edite se o turno for diferente.
          sec('rev', '↩️', 'Reversa do turno', [['onHold', 'On hold'], ['avariaHub', 'Avaria HUB'], ['avariaSoc', 'Avaria SOC'], ['retornoSoc', 'Retorno SOC']]
            .map(([key, l]) => F(`rev_${key}`, l, g(m.rev[key], `${G(S.reversa)} · ${l} (total do dia; edite se o turno for diferente)`)))),
        ],
        obs: F('obs', 'Observação', null, { area: true }),
      };
    }

    // ---- Geral: acumulado do dia (T1 + T3) ----
    const [c1, c3] = [await conference(m, d, 'T1'), await conference(m, d, 'T3')];
    const shiftVal = (kind2, id) => {
      const v = day.all[kind2] && day.all[kind2][id];
      return v != null && v !== '' ? v : (day.eff[kind2] && day.eff[kind2][id]) || '';
    };
    const sumShifts = (id, label) => {
      const a = num(shiftVal('rpF1', id)), b = num(shiftVal('rpF3', id));
      return a != null && b != null ? src(a + b, 'calc', `${label}: Fechamento T1 + Fechamento T3`) : null;
    };
    const fromShift = (kind2, id, label) => { const v = shiftVal(kind2, id); return v ? src(v, 'calc', `Valor do ${label}`) : null; };
    const t = m.hc.total;
    // Audit de gestão do dia: AM = T3; PM = T1 (PM1 + PM2); geral = os três turnos.
    const A = window.Audit, iso = toIso(d);
    const [auAM, auPM, auAll] = A && A.daySummary ? [await A.daySummary(iso, ['AM']), await A.daySummary(iso, ['PM1', 'PM2']), await A.daySummary(iso, ['AM', 'PM1', 'PM2'])] : [null, null, null];
    const auHow = (a, lbl) => `Audit de gestão ${dmyIso(iso)} · ${lbl} (${a.shifts.join(' + ')})`;
    // Status da conferência: rotas conferidas / total de rotas - % (conferida = AT com pacote escaneado; noshow não conta).
    const confTxt = (a, lbl) => {
      if (!a || a.noshow == null) return null;
      const ok = a.ats - a.noshow;
      return src(`${ok}/${a.ats} - ${f.pct(ok / a.ats, 1)}`, 'auto', `${auHow(a, lbl)}: rotas conferidas / total de ATs (noshow = coluna E vazia ou 0)`);
    };
    const durTxt = (a, lbl) => (a && a.avgMin != null ? src(A.fmtDur(a.avgMin), 'auto', `${auHow(a, lbl)}: tempo médio por AT`) : null);
    return {
      title: 'Report geral do dia', sub: 'Acumulado do dia · T1 (PM) + T3 (AM)',
      layout: 'cols',
      sections: [
        sec('vol', '📦', 'Volumetria', [
          F('rec_am', 'Recebimento AM', g(m.rec.am, `${G(S.recebimento)} · Recebimento AM`)),
          F('rec_pm', 'Recebimento PM', g(m.rec.pm, `${G(S.recebimento)} · Recebimento PM`)),
          F('rec_total', 'Total recebido', g(m.rec.total, `${G(S.recebimento)} · Total`)),
          // PHD geral do dia: total recebido ÷ (HC AM + HC PM + diaristas AM + PM), com os valores do próprio report.
          F('phd', 'PHD geral', null, { calc: v => phdOf(v.rec_total, [v.hc_am, v.hc_pm, v.dw_am, v.dw_pm], 'Total recebido ÷ (HC AM + HC PM + Diaristas AM + PM)') }),
        ]),
        sec('hc', '👥', 'HC', [
          F('hc_am', 'HC AM', g(m.hc.am.presente, `${G(S.hc)} · HC AM · TOTAL`)),
          F('hc_pm', 'HC PM', g(m.hc.pm.presente, `${G(S.hc)} · HC PM · TOTAL`)),
          F('dw_am', 'Diaristas AM', g(m.hc.dwAM, `${G(S.hc)} · Diaristas AM`)),
          F('dw_pm', 'Diaristas PM', g(m.hc.dwPM, `${G(S.hc)} · Diaristas PM`)),
          F('abs', 'ABS', g(t.abs, `${G(S.hc)} · HC TOTAL · ABS`)),
        ]),
        sec('faltas', '🩺', 'Faltas', [
          F('atestado', 'Atestado', sumShifts('atestado', 'Atestado')),
          F('ferias', 'Férias', g(t.ferias, `${G(S.hc)} · HC TOTAL · FERIAS`)),
          F('dsr', 'DSR', g(t.dsr, `${G(S.hc)} · HC TOTAL · DSR`)),
        ]),
        sec('conf', '🔢', 'Conferência', [
          F('conf_am', 'Status AM (T3)', confTxt(auAM, 'AM'), { hint: 'conferidas/total - %' }),
          F('conf_pm', 'Status PM (T1)', confTxt(auPM, 'PM'), { hint: 'conferidas/total - %' }),
          F('conf_all', 'Status geral', confTxt(auAll, 'dia'), { hint: 'conferidas/total - %' }),
        ]),
        sec('erros', '❌', 'Erros operacionais', [
          F('missing_t1', 'Missing T1', firstOf(c1 && src(c1.missing, 'auto', `${c1.how}: soma de Missorted Orders`), fromShift('rpF1', 'missing', 'Fechamento T1'))),
          F('missing_t3', 'Missing T3', firstOf(c3 && src(c3.missing, 'auto', `${c3.how}: soma de Missorted Orders`), fromShift('rpF3', 'missing', 'Fechamento T3'))),
          F('missing_all', 'Missing total', null, { calc: v => { const a = num(v.missing_t1), b = num(v.missing_t3); return a != null && b != null ? src(a + b, 'calc', 'Missing T1 + Missing T3') : null; } }),
        ]),
        sec('exp', '🚗', 'Expedição', [
          F('rotas', 'Rotas do dia', firstOf(auAll && src(auAll.ats, 'auto', `${auHow(auAll, 'dia')}: ATs validadas`), g(m.tr.rotas, `${G(S.transporte)} · Rotas`))),
          F('noshow', 'NoShow', auAll && auAll.noshow != null ? src(auAll.noshow, 'auto', `${auHow(auAll, 'dia')}: ATs sem pacote escaneado (coluna E vazia ou 0)`) : null),
          F('carr_t1', 'Carregamento T1', durTxt(auPM, 'PM'), { hint: 'mm:ss' }),
          F('carr_t3', 'Carregamento T3', durTxt(auAM, 'AM'), { hint: 'mm:ss' }),
          F('carr_all', 'Carregamento médio', null, { hint: 'mm:ss', calc: v => { const a = durMin(v.carr_t1), b = durMin(v.carr_t3); return a != null && b != null ? src(A.fmtDur((a + b) / 2), 'calc', 'Média do tempo médio por AT do AM e do PM') : null; } }),
        ]),
        sec('xpt', '🚚', 'XPT', [
          F('xpt_plan', 'Carregamentos planejados', firstOf(fromShift('rpF3', 'xpt_plan', 'Fechamento T3'), fromShift('rpF1', 'xpt_plan', 'Fechamento T1'))),
          F('xpt_done', 'Carregamentos realizados', g(m.rec.xptCarregado, `${G(S.recebimento)} · Xpt carregado`)),
          F('packed', 'Packed XPT D+1', g(m.rec.packedXpt, `${G(S.recebimento)} · Packed XPT`)),
        ], { summary: v => (v.xpt_done !== '' && v.xpt_plan !== '' ? `${v.xpt_done} / ${v.xpt_plan}` : '') }),
        sec('ma', '📦', 'Macro Aging', maFields().map(([key, l]) => F(`ma_${key}`, l, g(m.inv.ma.T1[key], `${G(S.inventario)} · MA T1 · ${l}`)))),
        sec('stuck', '⏳', 'Stucks (inventário)', m.inv.aging.map(a => F(`st_${a.name}`, a.name === '15+ dias' ? 'Acima de 15 dias' : a.name, g(a.data, `${G(S.inventario)} · ${a.name}`)))),
        sec('rev', '↩️', 'Reversa do dia', [['onHold', 'On hold'], ['avariaHub', 'Avaria HUB'], ['avariaSoc', 'Avaria SOC'], ['retornoSoc', 'Retorno SOC']]
          .map(([key, l]) => F(`rev_${key}`, l, g(m.rev[key], `${G(S.reversa)} · ${l}`)))),
      ],
      obs: F('obs', 'Observação', null, { area: true }),
    };
  }

  // Valores efetivos: digitado > calculado > automático; e o estado de cada campo.
  function resolve(def, edits) {
    const all = [...(def.table ? def.table.rows.flatMap(r => r.fields).filter(Boolean) : []), ...def.sections.flatMap(s => s.fields), def.obs];
    const vals = {};
    const state = {};
    const pass = calcOnly => all.forEach(fd => {
      if (!!fd.calc !== calcOnly) return;
      const a = fd.calc ? fd.calc(vals) : fd.auto;
      fd.autoNow = a;
      if (Object.prototype.hasOwnProperty.call(edits, fd.id)) {
        vals[fd.id] = edits[fd.id];
        state[fd.id] = edits[fd.id] === '' ? 'missing' : 'edited';
      } else if (a) { vals[fd.id] = a.v; state[fd.id] = a.src; }
      else { vals[fd.id] = ''; state[fd.id] = fd.area ? 'optional' : 'missing'; }
    });
    pass(false); pass(true);
    return { all, vals, state };
  }

  // ---------- Tela ----------
  const STATE_TXT = { auto: 'Das guias', calc: 'Calculado', edited: 'Digitado no app', missing: 'Sem valor', optional: '' };

  const howText = (fd, r) => {
    const st = r.state[fd.id];
    return st === 'edited' ? `${whoTxt(r.meta && r.meta[fd.id])}${fd.autoNow ? ` · valor das guias: ${fd.autoNow.v} (${fd.autoNow.how})` : ''}`
      : fd.autoNow ? `${STATE_TXT[fd.autoNow.src]}: ${fd.autoNow.how}` : (fd.hint ? `Sem dado nas guias (${fd.hint}).` : 'Sem dado nas guias.');
  };
  function fieldHtml(fd, r) {
    const v = r.vals[fd.id], st = r.state[fd.id];
    const how = howText(fd, r);
    const control = fd.options
      ? `<select id="rf-${fd.id}" class="rf-in rf-select" data-fid="${fd.id}" title="${esc(how)}">
          <option value=""${v ? '' : ' selected'}>—</option>${fd.options.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}
          ${v && !fd.options.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`
      : `<input id="rf-${fd.id}" class="rf-in" data-fid="${fd.id}" value="${esc(v)}" placeholder="" title="${esc(how)}" autocomplete="off">`;
    return `<div class="rf st-${st}" data-row="${fd.id}"><label for="rf-${fd.id}">${esc(fd.label)}</label>
      <div class="rf-box">${control}</div></div>`;
  }

  function reportHtml(def, r, day, flow) {
    const secHtml = (s, idx) => `<section class="rs" data-sec="${idx}"><h3>${s.icon} ${esc(s.title)}${s.summary ? `<span class="rs-sum">${esc(s.summary(r.vals) || '')}</span>` : ''}</h3>
      <div class="rs-rows">${s.fields.map(fd => fieldHtml(fd, r)).join('')}</div></section>`;
    const table = def.table ? `<section class="rs rs-table"><h3>${def.table.icon} ${esc(def.table.title)}</h3>
      <div class="rs-rows"><div class="rt-row rt-head"><span></span>${def.table.cols.map(c => `<span>${c}</span>`).join('')}</div>
      ${def.table.rows.map(row => `<div class="rt-row"><span class="rt-l">${esc(row.label)}</span>${row.fields.map(fd => {
        if (!fd) return '<span></span>';
        const st = r.state[fd.id];
        const how = st === 'edited' ? whoTxt(r.meta && r.meta[fd.id]) : fd.autoNow ? `${STATE_TXT[fd.autoNow.src]}: ${fd.autoNow.how}` : 'Sem dado nas guias.';
        return `<div class="rf st-${st}" data-row="${fd.id}"><div class="rf-box"><input class="rf-in" data-fid="${fd.id}" value="${esc(r.vals[fd.id])}" placeholder="" title="${esc(how)}" aria-label="${esc(row.label + ' ' + fd.label)}" autocomplete="off"></div></div>`;
      }).join('')}</div>`).join('')}</div></section>` : '';
    const obs = def.obs;
    const obsHtml = `<div class="rpx-obs rf st-${r.state[obs.id]}" data-row="${obs.id}"><label for="rf-obs">📝 Observação</label>
        <textarea id="rf-obs" class="rf-in" data-fid="${obs.id}" rows="2" placeholder="Escreva a observação do turno…">${esc(r.vals[obs.id])}</textarea></div>`;

    let body;
    if (def.layout === 'parcial') {
      // Grade 2x2: Volumes | Horários / Quantidade | Observação — cada linha com a mesma altura.
      const [hor, qtd] = def.sections;
      const tot = num(r.vals.recebimento_total);
      body = `<div class="rpx-body rpx-grid2">${table}${secHtml(hor, 0)}${secHtml(qtd, 1)}${obsHtml.replace('rpx-obs', 'rpx-obs rs')}${recebChart(def.rh, tot)}</div>`;
    } else {
      // Distribui as seções em colunas de altura parecida; os blocos esticam até o fim da coluna.
      const n = 4;
      const cols = Array.from({ length: n }, () => ({ h: 0, items: [] }));
      def.sections.forEach((sec, idx) => {
        const c = cols.reduce((a, b) => (b.h < a.h ? b : a));
        c.items.push(secHtml(sec, idx));
        c.h += sec.fields.length + 1.6;
      });
      // Tela estreita (celular): uma coluna só, na ordem do report, com rolagem.
      body = flow ? `<div class="rpx-body">${def.sections.map(secHtml).join('')}</div>${obsHtml}`
        : `<div class="rpx-body rpx-colgrid" style="grid-template-columns: repeat(${n}, minmax(0, 1fr))">${cols.map(c => `<div class="rcol">${c.items.join('')}</div>`).join('')}</div>${obsHtml}`;
    }
    return `<div class="rpx rpx-${def.layout}">
      <div class="rpx-head"><div><div class="rpx-title"><span class="rpx-saved" id="rpSavedDot" hidden title="Report salvo"></span>${esc(def.title)} · ${esc(C.HUB_NAME)}</div><div class="rpx-sub">${esc(def.sub)}</div></div>
        <div class="rpx-date">${esc(longDate(day.d))}</div></div>
      ${body}
    </div>`;
  }

  function counts(r) {
    const c = { missing: 0, edited: 0, auto: 0, calc: 0 };
    Object.values(r.state).forEach(s => { if (c[s] != null) c[s]++; });
    return c;
  }
  function legendHtml(r) {
    const c = counts(r);
    return `${c.auto ? '' : '<span class="rp-nodata" title="Este dia não tem dados lançados nas guias: preencha os campos à mão">📭 Dia sem dados nas guias</span>'}
      ${c.missing ? `<button class="rp-missing" data-rp-next title="Ir para o primeiro campo sem valor">* ${c.missing} sem valor</button>` : '<span class="rp-done">✓ Report completo</span>'}
      <span class="lg lg-auto"><i></i>das guias</span><span class="lg lg-calc"><i></i>calculado</span><span class="lg"><b class="req">*</b> sem valor</span>`;
  }

  // Ajusta o report ao espaço livre (sem rolagem).
  function fit() {
    const stage = document.getElementById('rpStage');
    const rp = stage && stage.querySelector('.rpx');
    if (!rp) return;
    if (stage.classList.contains('flow')) { rp.style.transform = ''; rp.style.left = ''; stage.style.height = ''; return; }
    rp.style.transform = 'none';
    const availW = stage.clientWidth;
    const availH = Math.max(220, window.innerHeight - stage.getBoundingClientRect().top - 12);
    const w = rp.offsetWidth, h = rp.offsetHeight;
    const sc = Math.min(availW / w, availH / h, 1.35);
    rp.style.transform = `scale(${sc})`;
    stage.style.height = `${Math.ceil(h * sc)}px`;
    rp.style.left = `${Math.max(0, (availW - w * sc) / 2)}px`;
  }

  // Planilha-base compartilhada (js/base.js) quando disponível; senão, só neste aparelho.
  const shared = () => window.Base && window.Base.enabled();

  // Rascunho: alterações ainda não salvas, por dia e report ({ campo: valor | null = voltar ao valor das guias }).
  // Fica guardado no aparelho até o usuário clicar em Salvar.
  const DRAFT_KEY = 'hub.rpDraft';
  const drafts = (() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}'); } catch (e) { return {}; } })();
  const saveDrafts = () => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts)); } catch (e) { /* sem espaço */ } };
  const draftOf = (iso, kind) => drafts[`${iso}|${kind}`] || {};
  const merged = (saved, draft) => {
    const out = { ...(saved || {}) };
    Object.entries(draft || {}).forEach(([f, v]) => { if (v == null) delete out[f]; else out[f] = v; });
    return out;
  };

  async function loadDay(d) {
    const iso = toIso(d);
    let saved, meta = {};
    if (shared()) {
      // Só busca na planilha se ainda não buscou; o resto vem do botão Atualizar do topo.
      if (!window.Base.loadedAt()) await window.Base.load(true);
      ({ vals: saved, meta } = window.Base.reportDay(iso));
    } else saved = await store.get(iso);
    const all = {};
    Object.keys(KINDS).forEach(k => { all[k] = merged(saved[k], draftOf(iso, k)); });
    return { d, iso, saved, all, meta, eff: {} };
  }
  const whoTxt = x => (x ? `Digitado por ${x.user || 'sem nome'} em ${new Date(x.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Digitado no app');
  function lastEdit(meta) {
    let last = null;
    Object.values(meta || {}).forEach(x => { if (!last || x.at > last.at) last = x; });
    return last;
  }
  function syncHtml(meta) {
    if (!shared()) return '<span class="rp-sync off" title="Sem planilha-base: o que for digitado fica só neste aparelho">💾 Só neste aparelho</span>';
    const st = window.Base.status, last = lastEdit(meta);
    const icon = { ok: '☁️', sync: '⏳', pending: '⏳', error: '⚠️' }[st.state] || '☁️';
    const txt = st.state === 'error' ? 'Erro ao sincronizar' : st.state === 'pending' ? 'Envio pendente' : st.state === 'sync' ? 'Sincronizando…' : 'Salvo na planilha-base';
    return `<span class="rp-sync ${st.state}" title="${esc(st.msg || txt)}">${icon} ${txt}${last ? ` · última edição: ${esc(last.user || 'sem nome')} ${new Date(last.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>`;
  }

  async function render(kind, ctx) {
    ui = ctx;
    bindOnce();
    const my = ++seq;
    const m = ui.model();
    if (!m) { ui.main.innerHTML = ui.empty('Sem dados.'); return; }
    const d = ui.day();
    const day = await loadDay(d);
    // O Geral usa os valores efetivos dos fechamentos T1 e T3 do mesmo dia.
    if (KINDS[kind].type === 'geral') {
      for (const k2 of ['rpF1', 'rpF3']) day.eff[k2] = resolve(await build(k2, day), day.all[k2] || {}).vals;
    }
    const def = await build(kind, day);
    if (my !== seq || !ui.isActive(kind)) return;
    const edits = day.all[kind] || {};
    const r = resolve(def, edits);
    r.meta = (day.meta || {})[kind] || {};
    const flow = isFlow();
    current = { kind, day, def, r, flow };
    cal.open = false;
    ui.main.innerHTML = `
      <div class="rp-toolbar ${flow ? 'flow' : ''}">
        <div class="rp-day">
          <button class="cal-arrow" data-rp-day="-1" aria-label="Dia anterior">‹</button>
          <button class="rp-day-btn" data-rp-calbtn aria-haspopup="dialog" aria-expanded="false" aria-controls="rpCal" title="Escolher o dia no calendário">
            <span class="range-cap">Dia do report</span><b>${esc(dayLabel(d))} <span class="rp-day-caret">▾</span></b></button>
          <button class="cal-arrow" data-rp-day="1" aria-label="Próximo dia">›</button>
          <div class="range-pop rp-cal" id="rpCal" role="dialog" aria-label="Escolher o dia do report" hidden></div>
        </div>
        <div class="rp-legend" id="rpLegend">${legendHtml(r)}</div>
        <div id="rpSync">${syncHtml(r.meta)}</div>
        <div class="rp-tools">
          ${flow ? '' : `<span class="rp-unsaved" id="rpUnsaved"></span>
          <button class="btn-primary solid rp-save" data-rp-save id="rpSave" disabled>Salvar</button>`}
          <button class="tool" data-rp-sources>Fontes</button>
          <button class="tool" data-rp-clear title="Voltar todos os campos aos valores das guias (vale depois de Salvar)">Limpar edições</button>
        </div>
      </div>
      <div class="rp-stage ${flow ? 'flow' : ''}" id="rpStage">${reportHtml(def, r, day, flow)}</div>
      ${flow ? `<div class="rp-savebar" id="rpSavebar" hidden><span class="rp-unsaved" id="rpUnsaved"></span>
        <button class="btn-primary solid" data-rp-save id="rpSave">Salvar</button></div>` : ''}`;
    updateUnsaved();
    obsResizable();
    requestAnimationFrame(fit);
  }

  // Observação: o usuário arrasta a borda de baixo para aumentar a caixa. A altura fica lembrada no aparelho
  // e, ao soltar, o report é reajustado à tela.
  const OBS_H = 'hub.rp.obsH';
  let obsRO = null, obsT = 0;
  function obsResizable() {
    const ta = document.getElementById('rf-obs');
    if (obsRO) { obsRO.disconnect(); obsRO = null; }
    if (!ta) return;
    try { const h = +localStorage.getItem(OBS_H); if (h >= 44 && h <= 1200) ta.style.height = `${h}px`; } catch (e) { /* sem armazenamento */ }
    if (!window.ResizeObserver) return;
    let first = true;
    obsRO = new ResizeObserver(() => {
      if (first) { first = false; return; }
      clearTimeout(obsT);
      obsT = setTimeout(() => {
        if (!ta.isConnected || !ta.style.height) return;
        try { localStorage.setItem(OBS_H, String(parseInt(ta.style.height, 10))); } catch (e) { /* sem armazenamento */ }
        fit();
      }, 250);
    });
    obsRO.observe(ta);
  }

  function updateUnsaved() {
    if (!current) return;
    const n = Object.keys(draftOf(current.day.iso, current.kind)).length;
    const el = document.getElementById('rpUnsaved'), btn = document.getElementById('rpSave');
    if (el) el.textContent = n ? `● ${n} alteração(ões) não salva(s)` : '';
    if (btn) btn.disabled = !n;
    const bar = document.getElementById('rpSavebar');
    if (bar) bar.hidden = !n;
    // Ponto verde no cabeçalho: o report deste dia já foi salvo e não há alteração pendente.
    const dot = document.getElementById('rpSavedDot');
    if (dot) dot.hidden = !!n || !Object.keys(current.day.saved[current.kind] || {}).length;
  }
  const isFlow = () => ui.main.clientWidth < 760;

  // Guarda a alteração no rascunho (não grava na planilha) e atualiza o report sem perder o foco.
  function setValue(id, value) {
    if (!current) return;
    const { kind, day, def } = current;
    const fd = current.r.all.find(x => x.id === id);
    const auto = fd && fd.autoNow ? String(fd.autoNow.v).trim() : '';
    const savedV = (day.saved[kind] || {})[id];
    const v = value == null ? null : String(value).trim();
    const key = `${day.iso}|${kind}`;
    const draft = { ...(drafts[key] || {}) };
    // Valor final desejado: null = sem edição (fica o valor das guias).
    const want = v === null || v === auto ? null : v;
    if ((want === null && savedV === undefined) || (want !== null && want === savedV)) delete draft[id];
    else draft[id] = want;
    if (Object.keys(draft).length) drafts[key] = draft; else delete drafts[key];
    saveDrafts();
    day.all[kind] = merged(day.saved[kind], draft);
    const r = resolve(def, day.all[kind]);
    r.meta = (day.meta || {})[kind] || {};
    current.r = r;
    patch(r);
  }

  async function saveDraft() {
    if (!current) return;
    const { kind, day } = current;
    const key = `${day.iso}|${kind}`;
    const draft = drafts[key];
    if (!draft || !Object.keys(draft).length) return;
    if (shared()) await window.Base.saveFields(day.iso, kind, draft);
    else await store.set(day.iso, { ...(await store.get(day.iso)), [kind]: merged((await store.get(day.iso))[kind], draft) });
    delete drafts[key];
    saveDrafts();
    ui.toast(shared() ? `${Object.keys(draft).length} alteração(ões) salva(s) na planilha-base` : 'Alterações salvas neste aparelho');
    render(kind, ui);
  }

  function patch(r) {
    const stage = document.getElementById('rpStage');
    if (!stage) return;
    r.all.forEach(fd => {
      const row = stage.querySelector(`[data-row="${fd.id}"]`);
      if (!row) return;
      const input = row.querySelector('.rf-in');
      const st = r.state[fd.id];
      row.className = row.className.replace(/\bst-\w+/, `st-${st}`);
      if (input && document.activeElement !== input) input.value = r.vals[fd.id];
      if (input) input.title = howText(fd, r);
    });
    stage.querySelectorAll('.rs[data-sec]').forEach(el => {
      const s = current.def.sections[+el.dataset.sec];
      const sum = el.querySelector('.rs-sum');
      if (s && s.summary && sum) sum.textContent = s.summary(r.vals);
    });
    document.getElementById('rpLegend').innerHTML = legendHtml(r);
    const sync = document.getElementById('rpSync');
    if (sync) sync.innerHTML = syncHtml(r.meta);
    updateUnsaved();
  }

  function showSources() {
    if (!current) return;
    const { r } = current;
    const order = ['missing', 'edited', 'calc', 'auto', 'optional'];
    const rows = [...r.all].sort((a, b) => order.indexOf(r.state[a.id]) - order.indexOf(r.state[b.id]));
    document.getElementById('rpSourcesBody').innerHTML = `<div class="table-wrap"><table><thead><tr><th>Campo</th><th class="left">Valor</th><th class="left">Origem</th></tr></thead><tbody>
      ${rows.map(fd => { const st = r.state[fd.id]; return `<tr><td>${esc(fd.sec ? fd.sec + ' · ' : '')}${esc(fd.label)}</td><td class="left">${esc(r.vals[fd.id] || '—')}</td>
        <td class="left src-cell"><b class="src-${st}">${STATE_TXT[st] || 'Opcional'}</b><br><span class="muted">${esc(st === 'edited' ? whoTxt(r.meta && r.meta[fd.id]) : fd.autoNow ? fd.autoNow.how : (fd.hint || 'Não existe nas guias de dados'))}</span></td></tr>`; }).join('')}
      </tbody></table></div>`;
    document.getElementById('rpSources').showModal();
  }

  function bindOnce() {
    if (bound) return;
    bound = true;
    const active = () => Object.keys(KINDS).find(k => ui.isActive(k));
    ui.main.addEventListener('click', async e => {
      const kind = active();
      if (!kind) return;
      const day = e.target.closest('[data-rp-day]');
      if (day) { ui.setDay(addDays(ui.day(), Number(day.dataset.rpDay))); return; }
      if (e.target.closest('[data-rp-calbtn]')) { openCal(!cal.open); return; }
      const pick = e.target.closest('[data-rp-pick]');
      if (pick) { ui.setDay(pick.dataset.rpPick); return; }
      const nav = e.target.closest('[data-rp-cal]');
      if (nav && current) {
        cal.view = new Date(cal.view.getFullYear(), cal.view.getMonth() + Number(nav.dataset.rpCal), 1);
        document.getElementById('rpCal').innerHTML = calHtml(current.day.d);
        return;
      }
      if (e.target.closest('[data-rp-sources]')) { showSources(); return; }
      if (e.target.closest('[data-rp-save]')) { await saveDraft(); return; }
      if (e.target.closest('[data-rp-next]')) {
        const first = document.querySelector('#rpStage .st-missing .rf-in');
        if (first) { first.scrollIntoView({ block: 'center' }); first.focus(); }
        return;
      }
      if (e.target.closest('[data-rp-clear]') && current) {
        if (!(await uiConfirm('Voltar todos os campos deste report aos valores das guias? (as alterações só valem depois de Salvar)', { ok: 'Voltar' }))) return;
        const key = `${current.day.iso}|${current.kind}`;
        const draft = {};
        Object.keys(current.day.saved[current.kind] || {}).forEach(f => { draft[f] = null; });
        if (Object.keys(draft).length) drafts[key] = draft; else delete drafts[key];
        saveDrafts();
        render(kind, ui);
      }
    });
    ui.main.addEventListener('change', e => {
      const id = e.target.dataset && e.target.dataset.fid;
      if (id && active()) setValue(id, e.target.value);
    });
    ui.main.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || !e.target.dataset.fid) return;
      e.preventDefault();
      const inputs = [...document.querySelectorAll('#rpStage .rf-in')];
      const next = inputs[inputs.indexOf(e.target) + 1];
      e.target.blur();
      if (next) next.focus();
    });
    // Fora do calendário: fecha. (O clique num dia redesenha a tela, então o alvo pode já ter saído dela.)
    document.addEventListener('click', e => { if (cal.open && e.target.isConnected && !e.target.closest('.rp-day')) openCal(false); });
    window.addEventListener('resize', () => {
      const kind = active();
      if (!kind) return;
      if (current && current.flow !== isFlow()) render(kind, ui); else fit();
    });
    if (window.Base) window.Base.onChange(() => { const el = document.getElementById('rpSync'); if (el && current) el.innerHTML = syncHtml(current.r.meta); });
    document.getElementById('rpSourcesClose').addEventListener('click', () => document.getElementById('rpSources').close());
  }

  return { render, KINDS };
})();
