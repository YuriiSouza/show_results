// Painéis regionais: KPIs que os analistas acompanham na planilha regional (Parcel Sweeper, Outra Rota, Leftover, tempo de
// conferência, produtividade, Auto Add, expedição, aging > 24 h e o Painel HSE).
// - Colar (Ferramentas): o analista copia a guia inteira do painel no Google Sheets e cola aqui; o app separa os valores de
//   cada hub e grava na guia Indicadores da planilha de cada hub (só os hubs que a conta tem; vale a gravação mais recente).
// - Por hub (Qualidade → Painéis regionais): os números do hub escolhido no período do filtro.
// - Consolidado dos hubs: tabela de todos os hubs e o Painel HSE (js/consol.js chama consolHtml/consolCharts).
window.Regional = (() => {
  const R = window.RegionalCore;
  const H = window.Charts;
  const esc = H.esc, f = H.fmt;
  const CT = () => window.Central;
  const B = () => window.Base;
  const api = () => window.hubApi || null;
  const $ = id => document.getElementById(id);
  const clean = err => String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const brDate = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const ls = {
    get(k, d) { try { const v = localStorage.getItem('hub.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('hub.' + k, JSON.stringify(v)); } catch (e) { /* sem espaço */ } },
  };

  // ---------- Formatação ----------
  const fmtv = (v, type) => (v == null ? '—' : type === 'pct' ? f.pct(v, 2) : type === 'dur' ? R.fmtDur(v) : type === 'clock' ? R.fmtClock(v)
    : type === 'int' || Number.isInteger(v) ? f.int(v) : f.dec(v, v >= 100 ? 0 : 1));
  // Nome legível de cada valor na prévia da colagem.
  const NAMES = { pct: '%', qtd: 'Pacotes', ib: 'IB', ob: 'OB', arrived: 'Arrived', transported: 'Transported', received: 'Received', assigning: 'Assigning',
    assigned: 'Assigned', packing: 'Packing', packed: 'Packed', nonRouted: 'Non routed', hubMissing: 'Hub missing', returnedOnHold: 'Returned on hold',
    giro: 'Giro de AT', tempo: 'Tempo médio', deslocamento: 'Deslocamento', operacao: 'Operação', setup: 'Setup', auditoria: 'Auditoria', finalizacao: 'Finalização',
    ociosidade: 'Ociosidade', pacMin: 'Pac/min', phd: 'PHD', dw: 'DW', aderDw: 'Ader. DW', phdRec: 'PHD rec.', pacotes: 'Pacotes', media7: 'Média 7 dias',
    amIni: 'Início AM', amFim: 'Fim AM', pmIni: 'Início PM', pmFim: 'Fim PM', vol: 'Volume', spi: 'SPI', dds: 'DDS', gl: 'Ginástica', ca: 'Cuidado ativo',
    sw: 'Safety Walk', opa: 'OPA', opaRes: 'Resolução OPAs' };

  // =====================================================================================================
  // Colar painéis
  // =====================================================================================================
  const st = { text: '', res: null, err: '', date: '', busy: false, msg: '', log: [] };
  let ui = null, bound = false;

  // Hubs cadastrados (com o nome da estação SPX) e os nomes aprendidos de painéis que trazem código e nome.
  const hubList = () => CT().hubs().filter(h => h.status !== 'inativo').map(h => ({ id: h.id, names: [((h.cfg || {}).PARCEL || {}).stationName].filter(Boolean) }));
  const mine = () => new Set(CT().myHubs().map(h => h.id));

  function parseNow() {
    st.res = null; st.err = '';
    if (!st.text.trim()) return;
    try {
      const res = R.parse(st.text, { hubs: hubList(), names: ls.get('regNames', {}) });
      if (Object.keys(res.learned).length) ls.set('regNames', { ...ls.get('regNames', {}), ...res.learned });
      st.res = res; st.date = res.date || '';
    } catch (e) { st.err = clean(e); }
  }
  const current = () => (st.res && !st.res.dated && st.date && st.date !== st.res.date ? R.withDate(st.res, st.date) : st.res);

  function renderImport(ctx) {
    ui = ctx;
    bindOnce();
    draw();
  }
  function draw() {
    const res = current();
    const my = mine();
    const rows = res ? res.rows : [];
    const can = rows.filter(r => my.has(r.hubId) && r.values.length);
    const kinds = R.PANELS.map(p => p.title).join(' · ');
    ui.main.innerHTML = ui.head('Colar painéis regionais', 'Os valores de cada hub vão para a planilha do hub') + `
      <section class="card rg-paste">
        <ol class="rg-steps">
          <li>Na planilha regional, abra a guia do painel e escolha o dia no campo <b>Data</b> (no Painel HSE, a semana).</li>
          <li>Clique numa célula, aperte <b>Ctrl+A</b> e depois <b>Ctrl+C</b>.</li>
          <li>Clique na caixa abaixo e aperte <b>Ctrl+V</b>. Confira a prévia e clique em <b>Salvar</b>.</li>
        </ol>
        <textarea id="rgText" class="rg-text" rows="6" spellcheck="false" placeholder="Cole aqui a guia inteira do painel (Ctrl+V)…">${esc(st.text)}</textarea>
        <div class="muted small">Painéis reconhecidos: ${esc(kinds)}.</div>
        ${st.err ? `<div class="settings-msg err">${esc(st.err)}</div>` : ''}
      </section>
      ${res ? previewHtml(res, my, can) : ''}
      ${st.log.length ? `<section class="card"><div class="card-title">Gravações desta sessão</div><ul class="rg-log">${st.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul></section>` : ''}`;
  }
  function previewHtml(res, my, can) {
    const panel = R.PANELS.find(p => p.id === res.panel);
    const dayTxt = res.dated ? `${[...new Set(res.rows.flatMap(r => r.values.map(v => v.iso)))].sort().map(d => brDate(d).slice(0, 5)).join(', ')} (todos os dias do painel)`
      : panel.hse ? `${esc(res.week.label)} — gravado no dia ${brDate(res.date)}` : '';
    const paths = [...new Set(res.rows.flatMap(r => r.values.map(v => v.path)))];
    const show = paths.filter(p => !/\.meta$/.test(p)).slice(0, 7);
    const label = p => { const k = p.replace(/^reg\.[^.]+\.?/, '').replace(/^hse\./, ''); return NAMES[k] || k || res.title; };
    const sample = r => { const at = res.dated ? r.values.reduce((m, v) => (v.iso > m ? v.iso : m), '') : null; return show.map(p => { const v = r.values.find(x => x.path === p && (!at || x.iso === at)); const t = typeOf(p); return `<td>${v ? esc(fmtv(v.v, t)) : '<span class="muted">—</span>'}</td>`; }).join(''); };
    const stat = r => (!my.has(r.hubId) ? '<span class="pill neutral">sem acesso</span>' : !r.values.length ? '<span class="pill neutral">sem valores</span>' : '<span class="pill good">vai gravar</span>');
    return `<section class="card rg-prev">
        <div class="card-head"><div><div class="card-title">${esc(res.title)}</div>
          <div class="card-sub">${res.rows.length} hub(s) no painel · ${can.length} da sua conta com valores</div></div></div>
        <div class="au-bar rg-actions">
          ${res.dated || panel.hse ? `<span class="au-period">📅 ${dayTxt}</span>` : `<label>Dia do painel <input type="date" id="rgDate" value="${esc(st.date)}"></label>
            ${res.dateOptions.length > 1 ? `<span class="muted small">detectado: ${brDate(res.date)}${st.date !== res.date ? ' (alterado)' : ''}</span>` : ''}`}
          <div class="au-bar-right"><button class="btn-primary solid" data-rg="save" ${st.busy || !can.length || (!res.dated && !st.date) ? 'disabled' : ''}>${st.busy ? 'Gravando…' : `Salvar em ${can.length} hub(s)`}</button></div>
        </div>
        ${st.msg ? `<div class="settings-msg ${/erro|falh/i.test(st.msg) ? 'err' : 'ok'}">${esc(st.msg)}</div>` : ''}
        ${res.warnings.map(w => `<div class="settings-msg err">${esc(w)}</div>`).join('')}
        ${res.notRegistered.length ? `<div class="rg-warn">⚠ ${res.notRegistered.length} hub(s) do painel não estão cadastrados no app e ficam de fora: ${res.notRegistered.map(esc).join(', ')}.
          <span class="muted">Para guardar os números deles, o administrador cadastra o hub e a planilha de dados em Usuários e hubs (o ID é o código sem "HUB-", ex.: HUB-LGO-03 → LGO03).</span></div>` : ''}
        ${res.unmatched.length ? `<div class="rg-warn">⚠ ${res.unmatched.length} linha(s) com nome de hub que o app ainda não conhece: ${res.unmatched.map(esc).join(', ')}.
          <span class="muted">Este painel só traz o nome. Cole antes um painel com código e nome (ex.: Outra Rota ou Produtividade) para o app aprender os nomes, ou informe o nome da estação SPX no cadastro do hub.</span></div>` : ''}
        <div class="table-wrap"><table class="pc-table"><thead><tr><th class="left">Hub</th><th class="left">Situação</th>${show.map(p => `<th>${esc(label(p))}</th>`).join('')}<th>Valores</th></tr></thead><tbody>
          ${res.rows.map(r => `<tr><td class="left"><b>${esc(r.hubId)}</b> <span class="muted small">${esc(r.name || r.code)}</span></td><td class="left">${stat(r)}</td>${sample(r)}<td>${r.values.length}</td></tr>`).join('')}
        </tbody></table></div>
      </section>`;
  }
  const typeOf = p => { const k = R.KPIS.find(x => x.path === p); if (k) return k.type; const e = R.KPIS.flatMap(x => x.extra || []).find(x => x[0] === p); if (e) return e[2]; const h = R.HSE.find(x => x.path === p); if (h) return h.type;
    return /\.(pct|meta|dw|aderDw|media7|nonRouted|hubMissing|returnedOnHold)$|^reg\.(sweeper|outraRota|aging24)$/.test(p) ? 'pct' : /conf\.(?!giro|pacMin)/.test(p) || /exp\.setup/.test(p) ? 'dur' : /exp\.(am|pm)/.test(p) ? 'clock' : 'num'; };

  // Grava em cada hub: lê a guia Indicadores dele, acrescenta só o que mudou (mesma regra dos lançamentos).
  async function save() {
    const res = current();
    if (!res || st.busy) return;
    if (CT().readOnly()) return ui.toast('Seu acesso é só de consulta.', true);
    const my = mine();
    const rows = res.rows.filter(r => my.has(r.hubId) && r.values.length);
    st.busy = true; st.msg = ''; draw();
    const who = await B().ensureUser().catch(e => { st.msg = clean(e); return null; });
    if (!who) { st.busy = false; return draw(); }
    const at = new Date().toISOString(), origem = `Painel regional · ${res.title}`;
    let n = 0, hubsOk = 0; const errors = [];
    // Cota do Google: cerca de 60 leituras e 60 gravações por minuto por pessoa. Cada hub custa 1 leitura (só a guia
    // Indicadores) e 1 gravação, com uma pausa entre os hubs; se o Google pedir pausa mesmo assim, o app espera 1 minuto
    // e continua do mesmo hub (até 3 vezes).
    const PACE_MS = 1500, WAIT_S = 65;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const quota = e => /limitou|quota|429|rate/i.test(clean(e));
    async function waitQuota(hubId, k) {
      for (let s = WAIT_S; s > 0; s--) { st.msg = `O Google pediu uma pausa (muitos acessos). Continua sozinho em ${s} s · ${hubId}, tentativa ${k + 1} de 3…`; if (s % 5 === 0 || s < 5) draw(); await sleep(1000); }
    }
    for (const [i, r] of rows.entries()) {
      const hub = CT().hubs().find(h => h.id === r.hubId);
      // Um painel pode ter dias de anos diferentes (virada do ano): uma planilha por ano.
      const byYear = new Map();
      r.values.forEach(v => { const y = v.iso.slice(0, 4); byYear.set(y, [...(byYear.get(y) || []), v]); });
      for (let k = 0; ; k++) {
        try {
          for (const [ano, list] of byYear) {
            const file = CT().dataFile(hub, ano);
            if (!file || file.ano !== ano) throw new Error(`sem planilha de ${ano}`);
            st.msg = `Gravando ${r.hubId} (${i + 1} de ${rows.length})…`; draw();
            const ind = await api().baseReadTab(file.id, 'Indicadores');
            const existing = B().parseExisting({ indicadores: ind });
            const add = B().indDiff(existing.indic, list, who, at, origem);
            if (add.length) {
              // Planilha sem a guia Indicadores (raro): cria as guias do app e grava de novo.
              try { await api().baseAppend(file.id, 'Indicadores', add); }
              catch (e) { if (quota(e)) throw e; await api().baseEnsure(file.id); await api().baseAppend(file.id, 'Indicadores', add); }
            }
            n += add.length;
            byYear.delete(ano);                        // não regrava este ano se precisar tentar de novo
          }
          hubsOk++;
          break;
        } catch (e) {
          if (quota(e) && k < 2) { await waitQuota(r.hubId, k); continue; }
          errors.push(`${r.hubId}: ${clean(e)}`);
          break;
        }
      }
      if (i < rows.length - 1) await sleep(PACE_MS);
    }
    st.busy = false;
    st.msg = `${res.title}: ${n} valor(es) novo(s) ou alterado(s) em ${hubsOk} hub(s)${errors.length ? ` · erro em ${errors.length}: ${errors.join('; ')}` : ''}.`;
    st.log.unshift(`${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${st.msg}`);
    if (window.Consol && window.Consol.clear) window.Consol.clear();
    // O hub aberto no app relê a planilha para mostrar os números novos.
    const curHub = CT().hub();
    if (curHub && rows.some(r => r.hubId === curHub.id) && B().load) B().load(true).catch(() => {});
    ui.toast(st.msg, !!errors.length);
    draw();
  }

  function bindOnce() {
    if (bound) return;
    bound = true;
    const main = ui.main;
    let t = null;
    main.addEventListener('input', e => {
      if (!ui.isActive() || e.target.id !== 'rgText') return;
      st.text = e.target.value;
      clearTimeout(t);
      t = setTimeout(() => { parseNow(); st.msg = ''; const pos = e.target.selectionStart; draw(); const n = $('rgText'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250);
    });
    main.addEventListener('change', e => { if (ui.isActive() && e.target.id === 'rgDate') { st.date = e.target.value; draw(); } });
    main.addEventListener('click', e => { if (ui.isActive() && e.target.closest('[data-rg="save"]')) save(); });
  }

  // As telas (hub e consolidado) ficam em js/regional-views.js.
  return { renderImport, renderHub: ctx => window.RegionalViews.renderHub(ctx), _: { st } };
})();
