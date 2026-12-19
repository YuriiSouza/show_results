(() => {
  const C = window.APP_CONFIG;
  const META = C.METAS;
  const H = window.Charts;
  const f = H.fmt;
  const esc = H.esc;

  const LS = {
    get(k, d) { try { const v = localStorage.getItem('hub.' + k); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('hub.' + k, v); } catch (e) { /* armazenamento indisponível */ } },
  };

  const state = {
    model: null, sheetName: '', demo: false, updatedAt: null, loading: false,
    from: 0, to: 0, ref: 0,
    tab: LS.get('tab', 'overview'), maMode: 'T1', hseSearch: '', hseMonth: '',
    timer: null, tvTimer: null,
  };

  const ICONS = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    recebimento: '<path d="M1 4h14v12H1zM15 9h4l3 3v4h-7z"/><circle cx="5.5" cy="18" r="2"/><circle cx="18.5" cy="18" r="2"/>',
    pessoas: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3"/>',
    inventario: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>',
    reversa: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    transporte: '<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5"/>',
    audit: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 13l2 2 4-4"/>',
    parcel: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    avarias: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M12 8v4M12 15.5v.5"/>',
    hse: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
    mapa: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12M15 9v12"/>',
    rechora: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M3 20l4-4"/>',
    erros: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    rpP1: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><circle cx="12" cy="15" r="3"/><path d="M12 13.5V15l1 .8"/>',
    rpF1: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 15l2 2 4-4"/>',
    rpAll: '<path d="M4 4h16v16H4z"/><path d="M4 10h16M10 10v10M15 10v10"/>',
    lanc: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/><path d="M14 20h6"/>',
    regional: '<path d="M3 20h18"/><path d="M6 16l4-5 3 3 5-7"/><circle cx="18" cy="7" r="1.5"/>',
    regimport: '<rect x="7" y="3" width="10" height="4" rx="1"/><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><path d="M9 13l2 2 4-4"/>',
    consol: '<rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="7" width="4" height="14" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/>',
    reunioes: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8M7 12l3-3 2 2 4-4"/>',
    admin: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21a7 7 0 0 1 14 0"/><circle cx="18" cy="16" r="2.5"/><path d="M18 11.5v2M18 18.5v2M13.5 16h2M20.5 16h2"/>',
    report: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h6"/>',
  };
  const TABS = [
    { id: 'overview', group: 'Operação', label: 'Visão geral', daily: true, render: renderOverview },
    { id: 'regional', group: 'Operação', label: 'Painéis regionais', daily: true, visible: () => !!(window.Central && window.Central.on() && window.Central.hub()), render: () => window.Regional.renderHub(rgCtx) },
    { id: 'recebimento', group: 'Operação', label: 'Recebimento', daily: true, render: renderRecebimento },
    { id: 'pessoas', group: 'Operação', label: 'HC & PHD', daily: true, render: renderPessoas },
    { id: 'inventario', group: 'Operação', label: 'Inventário', daily: true, render: renderInventario },
    { id: 'reversa', group: 'Operação', label: 'Reversa', daily: true, render: renderReversa },
    { id: 'transporte', group: 'Operação', label: 'Transporte', daily: true, render: renderTransporte },
    { id: 'consol', group: 'Qualidade', label: 'Consolidado dos hubs', daily: true, visible: () => !!(window.Central && window.Central.on() && window.Central.MULTI.includes(window.Central.role()) && window.Central.myHubs().length), render: () => window.Consol.render(csCtx) },
    { id: 'audit', group: 'Qualidade', label: 'Audit de gestão', daily: true, render: () => window.Audit.render(uiCtx) },
    { id: 'parcel', group: 'Qualidade', label: 'Parcel', daily: true, render: () => window.Parcel.render(pcCtx) },
    { id: 'avarias', group: 'Qualidade', label: 'Avarias', daily: true, render: () => window.Avarias.render(avCtx) },
    { id: 'mapa', group: 'Piso', label: 'Mapa de piso', daily: true, render: () => window.Piso.renderMapa(pisoCtx) },
    { id: 'rechora', group: 'Piso', label: 'Recebimento por hora', daily: true, render: () => window.Receb.render(rhCtx) },
    { id: 'erros', group: 'Piso', label: 'Erros de piso', daily: true, render: () => window.Piso.renderErros(pisoCtx) },
    { id: 'hse', group: 'Segurança', label: 'HSE', daily: false, render: renderHSE },
    { id: 'rpP1', group: 'Reports', label: 'Parcial T1', daily: true, report: true, render: () => window.Reports.render('rpP1', rpCtx) },
    { id: 'rpF1', group: 'Reports', label: 'Fechamento T1', daily: true, report: true, render: () => window.Reports.render('rpF1', rpCtx) },
    { id: 'rpP3', group: 'Reports', label: 'Parcial T3', daily: true, report: true, render: () => window.Reports.render('rpP3', rpCtx) },
    { id: 'rpF3', group: 'Reports', label: 'Fechamento T3', daily: true, report: true, render: () => window.Reports.render('rpF3', rpCtx) },
    { id: 'rpAll', group: 'Reports', label: 'Report Geral', daily: true, report: true, render: () => window.Reports.render('rpAll', rpCtx) },
    // Multi-hub: números de todos os hubs da pessoa (Admin, Gerente e Qualidade) e cadastro de usuários e hubs (Admin).
    // Reuniões: apresentações com os indicadores escolhidos e os dias da reunião.
    { id: 'reunioes', group: 'Ferramentas', label: 'Reuniões', daily: false, render: () => window.Reunioes.render(ruCtx) },
    // Painéis regionais: o analista cola a guia do painel e o app grava o número de cada hub na planilha do hub.
    { id: 'regimport', group: 'Ferramentas', label: 'Colar painéis regionais', daily: false, visible: () => !!(window.Central && window.Central.on() && window.Central.myHubs().length && !window.Central.readOnly()), render: () => window.Regional.renderImport(riCtx) },
    // Multi-hub: lançamento dos indicadores do dia (antes, nas planilhas mensais); só para quem pode gravar.
    { id: 'lanc', group: 'Ferramentas', label: 'Lançar indicadores', daily: false, visible: () => !!(window.Central && window.Central.on() && window.Central.hub() && !window.Central.readOnly()), render: () => window.Lanc.render(lcCtx) },
    { id: 'admin', group: 'Ferramentas', label: 'Usuários e hubs', daily: false, visible: () => !!(window.Central && window.Central.on() && window.Central.canManage()), render: () => window.Admin.render(adCtx) },
  ];


  const $ = id => document.getElementById(id);
  const main = $('main');

  // ================= Dados =================
  // No aplicativo desktop, window.hubApi (electron/preload.js) lê a planilha pela API do Google.
  // Fora do app (ex.: navegador), só o modo demonstração está disponível.
  const api = window.hubApi || null;
  const cleanErr = err => String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const ym = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const monthName = key => { const [y, m] = key.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
  const shortMonth = key => { const [y, m] = key.split('-'); return `${MONTHS[+m - 1].slice(0, 3).toLowerCase()}/${y.slice(2)}`; };

  // Links configurados ({ 'AAAA-MM': link }). Um link antigo (antes da lista de meses) vale para o mês atual.
  // Os links padrão do app (config.js) valem para todos; o que o usuário salvar para um mês tem prioridade.
  const visTabs = () => TABS.filter(t => !t.visible || t.visible());
  const configuredMonths = cfg => {
    const months = { ...(C.MONTHLY_SHEETS_IMPORT || {}), ...(cfg.months || {}) };
    if (!Object.keys(cfg.months || {}).length && cfg.spreadsheetUrl) months[ym(new Date())] = cfg.spreadsheetUrl;
    return months;
  };

  // Hub sem planilhas mensais: modelo vazio com os dias do ano até hoje (as telas da planilha-base funcionam normalmente).
  function emptyModel() {
    const m = window.buildModel({ sheets: {} });
    const p = n => String(n).padStart(2, '0'), today = new Date(), dates = [];
    for (let d = new Date(today.getFullYear(), 0, 1); d <= today; d.setDate(d.getDate() + 1)) dates.push(`${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`);
    m.dates = dates;
    return m;
  }

  // Modelo dos indicadores a partir da planilha do hub (com o HSE do mês, mesmo sem indicadores lançados).
  function baseModel() {
    const B = window.Base;
    const model = B.indicadoresModel() || emptyModel();
    if (!model.hseByMonth || !Object.keys(model.hseByMonth).length) { model.hseByMonth = B.hseByMonth(); const ks = Object.keys(model.hseByMonth).sort(); model.hse = ks.length ? model.hseByMonth[ks[ks.length - 1]] : null; }
    return model;
  }

  // Tela de abertura enquanto nada foi carregado: diz o que o app está fazendo e, se demorar, oferece tentar de novo.
  let bootT = 0;
  function bootMsg(text) {
    if (state.model) return;
    if (!document.getElementById('bootMsg')) {
      main.innerHTML = `<div class="boot-load"><div class="boot-spin" aria-hidden="true"></div><p id="bootMsg"></p>
        <div id="bootSlow" hidden><p class="muted">Está demorando mais que o normal (internet lenta ou instável?). O app continua tentando.</p>
        <p><button class="btn-primary solid" data-boot-retry>Tentar de novo</button></p></div></div>`;
      // O botão funciona já aqui: os demais cliques só são ligados (bind) depois da espera pela planilha Central.
      main.querySelector('[data-boot-retry]').addEventListener('click', () => location.reload());
      clearTimeout(bootT);
      bootT = setTimeout(() => { const el = document.getElementById('bootSlow'); if (el) el.hidden = false; }, 20000);
    }
    document.getElementById('bootMsg').textContent = text;
  }

  // Lê uma planilha (um mês).
  async function fetchOne(url) {
    try { return await api.fetchSheets(Object.values(C.SHEETS), { spreadsheetUrl: url }); }
    catch (err) { throw new Error(cleanErr(err)); }
  }

  // Lê todos os meses configurados. Mês atual e anterior sempre vêm da planilha;
  // os demais usam a cópia guardada, a menos que "full" (recarregar tudo) seja pedido.
  async function fetchData({ full = false } = {}) {
    if (!api || LS.get('demo', '') === '1') return { model: window.buildModel(window.SAMPLE_DATA), demo: true, sources: [] };
    const cfg = await api.getConfig();
    const CT = window.Central;
    // Multi-hub: os indicadores vêm da guia Indicadores da planilha do hub (as planilhas mensais não são mais lidas).
    if (CT && CT.on() && cfg.signedIn && CT.hub()) {
      const B = window.Base;
      await B.ready; await B.recheck(); B.setActive(true);
      const f = CT.dataFile();
      const src = ok => [{ month: '', ok: !!ok, name: f ? `${CT.hub().nome || CT.hub().id} ${f.ano}` : '', error: ok ? '' : (B.status.msg || 'Falha ao ler a planilha do hub') }];
      // Primeira leitura desde a abertura: monta a tela já com a última leitura guardada no aparelho e lê a planilha
      // por trás (a planilha do hub pode levar dezenas de segundos numa internet lenta).
      if (!B.loadedAt() && await B.loadCached()) {
        const later = B.load(true).then(ok => ({ model: baseModel(), sources: src(ok) }));
        return { model: baseModel(), demo: false, fromBase: true, sources: src(true), later };
      }
      bootMsg('Lendo os dados do hub…');
      const ok = await B.load(true);
      return { model: baseModel(), demo: false, fromBase: true, sources: src(ok) };
    }
    const months = configuredMonths(cfg);
    const keys = Object.keys(months).sort();
    if (!cfg.signedIn || !keys.length) return { model: window.buildModel(window.SAMPLE_DATA), demo: true, sources: [] };

    const now = new Date();
    const hot = new Set([ym(now), ym(new Date(now.getFullYear(), now.getMonth() - 1, 1))]);
    const sources = [];
    const models = [];
    for (const key of keys) {
      const src = { month: key, url: months[key], ok: false, cached: false, name: '', error: '' };
      let data = null;
      const cached = api.cacheGet ? await api.cacheGet(key) : null;
      const sameLink = cached && cached.url === months[key];
      if (!full && sameLink && !hot.has(key)) { data = cached.data; src.cached = true; }
      else {
        try {
          data = await fetchOne(months[key]);
          if (api.cacheSet) await api.cacheSet(key, { url: months[key], fetchedAt: new Date().toISOString(), data });
        } catch (err) {
          src.error = err.message;
          if (sameLink) { data = cached.data; src.cached = true; }
        }
      }
      if (data) {
        const m = window.buildModel(data);
        m.monthKey = key;
        src.ok = true; src.name = data.spreadsheet || ''; src.days = m.dates.length;
        if (m.dates.length) models.push(m);
      }
      sources.push(src);
    }
    if (!models.length) {
      const e = sources.find(x => x.error);
      throw new Error(e ? `${monthName(e.month)}: ${e.error}` : 'Nenhuma planilha com dados.');
    }
    return { model: window.mergeModels(models), demo: false, sources };
  }

  // Multi-hub: sem cadastro (ou sem hub) o app não carrega nada e explica o que fazer.
  function accessBlock() {
    const CT = window.Central;
    if (!CT || !CT.on()) return '';
    const st = CT.state(), mail = esc(CT.email());
    const box = (t, p) => `<div class="access-block card"><h2>${t}</h2><p>${p}</p><p><button class="btn-primary solid" data-access-retry>Tentar de novo</button></p></div>`;
    if (st === 'nouser') return box('Acesso não liberado', `A conta <b>${mail}</b> não está cadastrada no app. Toque em “Tentar de novo”: o app cadastra o seu e-mail sozinho. Se continuar aparecendo, confira se a planilha Central está compartilhada com a sua conta.`);
    if (st === 'inactive') return box('Acesso desativado', `O acesso da conta <b>${mail}</b> foi desativado. Fale com o administrador.`);
    if (st === 'nohub') {
      const cur = (CT.me() || {}).papel || 'Analista';
      return `<div class="access-block card"><h2>Sem hub liberado</h2>
        <p>A conta <b>${mail}</b> já está cadastrada. Informe a sua função e peça ao seu líder, site líder, gerente ou ao
        administrador para liberar o seu hub em <b>Ferramentas → Usuários e hubs</b>. Depois toque em “Tentar de novo”.</p>
        <p class="access-role"><label>Qual é a sua função? <select id="accRole">${CT.SELF_ROLES.map(r => `<option ${r === cur ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
        <button class="tool" data-access-role>Salvar função</button> <span class="muted small" id="accRoleMsg">Função atual no cadastro: <b>${esc(cur)}</b></span></p>
        <p><button class="btn-primary solid" data-access-retry>Tentar de novo</button></p></div>`;
    }
    if (st === 'error') return box('Não foi possível ler a planilha Central', `${esc(CT.error())}<br>Confira a internet e se a planilha Central está compartilhada com <b>${mail}</b>.`);
    return '';
  }

  // Relê a planilha Central (quem entrou, quem foi liberado) sem segurar a tela: no máximo 8 s de espera.
  async function rereadCentral(force = false) {
    const CT = window.Central;
    if (!CT || !CT.on() || CT.state() === 'off') return;
    if (!force && Date.now() - CT.loadedAt() < 20000) return;
    const before = CT.canManage() ? CT.pending().map(u => u.email).join('|') : '';
    const r = await Promise.race([CT.init(), new Promise(res => setTimeout(() => res(null), 8000))]);
    if (r && r.reload) { location.reload(); return; }
    if (CT.canManage()) {
      const now = CT.pending();
      const novos = now.filter(u => !before.split('|').includes(u.email));
      if (novos.length && before !== now.map(u => u.email).join('|')) toast(`${novos.length === 1 ? `${novos[0].nome || novos[0].email} entrou e aguarda` : `${novos.length} pessoas aguardam`} liberação de hub (Ferramentas → Usuários e hubs).`);
    }
  }
  // Quem está sem hub (ou sem cadastro) espera aqui: o app confere a Central a cada 20 s e entra sozinho quando liberarem.
  let waitT = 0;
  function waitAccess() {
    clearTimeout(waitT);
    waitT = setTimeout(async () => {
      const CT = window.Central;
      if (!accessBlock()) return;
      const was = CT.state();
      await Promise.race([CT.init(), new Promise(res => setTimeout(res, 15000))]).catch(() => {});
      if (!accessBlock()) { location.reload(); return; }
      // Mudou de situação (ex.: o cadastro entrou e agora falta só liberar o hub): mostra a tela nova, sem perder o que está sendo digitado.
      if (CT.state() !== was && !(document.activeElement && document.activeElement.id === 'accRole')) { refresh({ silent: true }); return; }
      waitAccess();
    }, 20000);
  }

  async function refresh({ silent = false, full = false, central = false } = {}) {
    if (state.loading) return;
    const endTimer = window.AppLog ? window.AppLog.timer('refresh', full ? 'Recarregar todos os dados' : 'Atualizar os dados') : () => {};
    if (state.model || central) await rereadCentral(central);
    const blocked = accessBlock();
    if (blocked) {
      main.innerHTML = blocked.replace('</div>', '<p class="muted small">O app confere sozinho a cada 20 segundos e abre assim que o acesso for liberado.</p></div>');
      $('tabs').innerHTML = ''; $('filters').classList.add('hidden'); setStatus('err', 'Sem acesso'); waitAccess(); return;
    }
    state.loading = true;
    setStatus('loading', full ? 'Recarregando todos os meses…' : 'Atualizando…');
    $('btnRefresh').classList.add('loading');
    try {
      const { model, demo, sources, fromBase, later } = await fetchData({ full });
      if (window.Base && !fromBase) { await window.Base.ready; await window.Base.recheck(); window.Base.setActive(!demo); await window.Base.load(true); }
      state.model = model;
      state.demo = demo;
      state.sources = sources;
      state.updatedAt = new Date();
      initRange();
      $('demoBanner').hidden = !demo;
      const okMonths = sources.filter(x => x.ok);
      const bad = sources.filter(x => x.error);
      state.sheetName = demo ? '' : fromBase ? (okMonths[0] || {}).name || '' : okMonths.length === 1 ? okMonths[0].name : `${okMonths.length} meses conectados`;
      setConn(demo ? 'demo' : bad.length ? 'err' : 'ok', demo ? 'Usando dados de exemplo'
        : bad.length ? `${okMonths.length} ok · ${bad.length} com erro` : state.sheetName);
      setStatus(bad.length ? 'err' : 'ok', (bad.length ? 'Atualizado com avisos às ' : 'Atualizado às ') + state.updatedAt.toLocaleTimeString('pt-BR'));
      const span = okMonths.length && !fromBase ? `${shortMonth(okMonths[0].month)} a ${shortMonth(okMonths[okMonths.length - 1].month)}` : '';
      $('footInfo').textContent = demo
        ? `Fonte: dados de exemplo · leitura em ${state.updatedAt.toLocaleString('pt-BR')}`
        : fromBase ? `Fonte: planilha ${state.sheetName || 'do hub'} · ${state.model.dates.length} dias · leitura em ${state.updatedAt.toLocaleString('pt-BR')}`
        : `Fonte: ${okMonths.length} planilha(s) (${span}) · ${state.model.dates.length} dias · leitura em ${state.updatedAt.toLocaleString('pt-BR')}`;
      const typing = document.activeElement && document.activeElement.closest && document.activeElement.closest('#rpStage');
      if (!typing) renderAll();
      endTimer();
      if (bad.length && window.AppLog) window.AppLog.warn('falha', `Atualizar: ${bad.map(x => x.error).join(' · ')}`.slice(0, 400));
      if (bad.length) toast(fromBase ? bad[0].error : `${bad.length} mês(es) com erro: ${bad.map(x => `${monthName(x.month)} — ${x.error}`).join(' · ')}`, true);
      else if (!silent) toast(demo ? 'Dados de exemplo carregados' : full ? 'Todos os meses recarregados' : 'Dados atualizados da planilha');
      // Abriu com a cópia guardada no aparelho: mostra de quando ela é e troca pelos dados da planilha quando chegarem.
      if (later) {
        const when = window.Base.cachedFrom();
        setStatus('loading', `Atualizando com a planilha… (mostrando a leitura de ${when ? new Date(when).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'antes'})`);
        later.then(({ model: m2, sources: s2 }) => {
          state.model = m2; state.sources = s2; state.updatedAt = new Date();
          initRange();
          const okNow = s2.every(x => x.ok);
          setStatus(okNow ? 'ok' : 'err', okNow ? `Atualizado às ${state.updatedAt.toLocaleTimeString('pt-BR')}` : (s2[0].error || 'Falha ao ler a planilha do hub'));
          $('footInfo').textContent = `Fonte: planilha ${state.sheetName || 'do hub'} · ${state.model.dates.length} dias · leitura em ${state.updatedAt.toLocaleString('pt-BR')}`;
          const typing2 = document.activeElement && document.activeElement.closest && document.activeElement.closest('#rpStage, .lanc, form, input, textarea, select');
          if (!typing2 && !document.querySelector('.reu-show, .kiosk')) renderAll();
          if (!okNow) toast(`Não foi possível atualizar com a planilha agora: ${s2[0].error}. Mostrando a última leitura guardada.`, true);
        }).catch(() => {});
      }
    } catch (err) {
      console.error(err);
      setStatus('err', 'Falha ao atualizar');
      setConn('err', 'Erro ao ler a planilha');
      toast(err.message, true);
      if (!state.model) main.innerHTML = `<div class="empty">Não foi possível carregar os dados.<br>${esc(err.message)}<br><br>
        <button class="btn-primary solid" data-open-conn>Conectar planilhas</button></div>`;
    } finally {
      state.loading = false;
      $('btnRefresh').classList.remove('loading');
    }
  }

  // ================= Período =================
  const hasVal = v => v != null && v !== 0;
  // Último dia com dados dentro do intervalo (volume recebido define o "último dia fechado").
  function lastDataIdx(m, lo = 0, hi = m.dates.length - 1) {
    const i = dataIdx(m, lo, hi);
    return i >= 0 ? i : hi;
  }
  // Último dia com dados no intervalo, ou -1 se não houver nenhum.
  function dataIdx(m, lo = 0, hi = m.dates.length - 1) {
    for (const a of [m.rec.total, m.tr.rotas, m.inv.total, m.hc.total.presente])
      for (let i = hi; i >= lo; i--) if (hasVal(a[i])) return i;
    return -1;
  }
  const applyRef = () => { state.ref = lastDataIdx(state.model, state.from, state.to); };

  // O intervalo fica salvo (por data) para continuar igual ao trocar de tela ou reabrir o app.
  function saveRange() {
    const d = state.model.dates;
    LS.set('range', JSON.stringify({ from: d[state.from], to: d[state.to] }));
  }
  function initRange() {
    const d = state.model.dates, n = d.length;
    let saved = null;
    try { saved = JSON.parse(LS.get('range', 'null')); } catch (e) { saved = null; }
    const f = saved ? d.indexOf(saved.from) : -1, t = saved ? d.indexOf(saved.to) : -1;
    if (f >= 0 && t >= f) { state.from = f; state.to = t; }
    else {
      // Padrão: o mês do último dia com dados.
      const last = lastDataIdx(state.model), mY = d[last].slice(3);
      state.from = d.findIndex(x => x.slice(3) === mY);
      state.to = d.length - 1 - [...d].reverse().findIndex(x => x.slice(3) === mY);
    }
    applyRef();
    fillFilters();
  }
  // Setas do filtro: anda o período para trás/para frente pelo próprio tamanho (1 dia → dia a dia; 7 dias → semana a semana).
  function stepRange(dir) {
    const last = state.model.dates.length - 1, n = state.to - state.from + 1;
    let from = state.from + dir * n, to = state.to + dir * n;
    if (from < 0) { from = 0; to = Math.min(last, n - 1); }
    if (to > last) { to = last; from = Math.max(0, last - n + 1); }
    if (from !== state.from || to !== state.to) setRange(from, to);
  }
  function setRange(from, to) {
    state.from = Math.min(from, to); state.to = Math.max(from, to);
    applyRef(); saveRange(); fillFilters(); renderAll();
  }

  // ---- Seletor de intervalo (calendário) ----
  const range = { open: false, pick: null, hover: null, view: null };
  function fillFilters() {
    const d = state.model.dates;
    if (!d.length) return;
    const n = state.to - state.from + 1;
    $('rangeLabel').textContent = `${d[state.from]} – ${d[state.to]}`;
    $('rangeDays').textContent = `${n} ${n === 1 ? 'dia' : 'dias'}`;
    $('rangePrev').disabled = state.from === 0; $('rangeNext').disabled = state.to === d.length - 1;
    $('refInfo').innerHTML = dataIdx(state.model, state.from, state.to) < 0
      ? '<span class="bad">Sem dados lançados no período</span>'
      : `Indicadores do dia <b>${d[state.ref]}</b> <span class="muted">· último dia com dados no período</span>`;
    if (range.open) drawCalendar();
  }
  function drawCalendar() {
    const d = state.model.dates;
    const vol = state.model.rec.total;
    const index = new Map(d.map((x, i) => [x, i]));
    const months = [...new Set(d.map(x => x.slice(3)))];
    if (!months.includes(range.view)) range.view = d[state.to].slice(3);
    const vi = months.indexOf(range.view);
    const lo = range.pick != null ? Math.min(range.pick, range.hover ?? range.pick) : state.from;
    const hi = range.pick != null ? Math.max(range.pick, range.hover ?? range.pick) : state.to;
    const wk = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
    $('rangeCal').innerHTML = [range.view].map(mY => {
      const [mm, yy] = mY.split('/').map(Number);
      const first = new Date(yy, mm - 1, 1), days = new Date(yy, mm, 0).getDate();
      const cells = [];
      for (let k = 0; k < first.getDay(); k++) cells.push('<span></span>');
      for (let dd = 1; dd <= days; dd++) {
        const key = `${String(dd).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${yy}`;
        const i = index.get(key);
        if (i == null) { cells.push(`<span class="cd off">${dd}</span>`); continue; }
        const cls = ['cd', i >= lo && i <= hi ? 'in' : '', i === lo ? 'start' : '', i === hi ? 'end' : '', hasVal(vol[i]) ? 'data' : ''].join(' ');
        cells.push(`<button class="${cls}" data-day="${i}" title="${key}${hasVal(vol[i]) ? '' : ' · sem volume'}">${dd}</button>`);
      }
      const name = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase());
      return `<div class="cal-month"><div class="cal-nav">
          <button class="cal-arrow" data-cal-nav="-1" ${vi <= 0 ? 'disabled' : ''} aria-label="Mês anterior">‹</button>
          <div class="cal-title">${name}</div>
          <button class="cal-arrow" data-cal-nav="1" ${vi >= months.length - 1 ? 'disabled' : ''} aria-label="Próximo mês">›</button>
        </div><div class="cal-grid">${wk.map(w => `<span class="wd">${w}</span>`).join('')}${cells.join('')}</div></div>`;
    }).join('');
    $('rangeHint').innerHTML = range.pick != null
      ? `Início: <b>${d[range.pick]}</b> — agora clique no dia final.`
      : 'Clique no dia inicial e depois no dia final. <span class="dot-data"></span> = dia com volume.';
  }
  function openRange(on) {
    range.open = on; range.pick = null; range.hover = null; range.view = null;
    $('rangePop').hidden = !on;
    $('rangeBtn').setAttribute('aria-expanded', String(on));
    if (on) drawCalendar();
  }
  const idx = () => { const a = []; for (let i = state.from; i <= state.to; i++) a.push(i); return a; };
  const sl = arr => (arr || []).slice(state.from, state.to + 1);
  const labels = () => sl(state.model.dates).map(H.dayLabel);
  const vals = arr => sl(arr).filter(v => v != null);
  const sum = arr => vals(arr).reduce((s, v) => s + v, 0);
  const avgPos = arr => { const v = vals(arr).filter(x => x > 0); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const avg = arr => { const v = vals(arr); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const ratio = (a, b) => (b ? a / b : null);
  const refLabel = () => state.model.dates[state.ref] || '';

  // ================= Componentes =================
  // Telas de operação (Visão geral, Recebimento, HC, Inventário, Reversa, Transporte): os cards são do PERÍODO.
  // Fluxos somam; retratos do dia (HC, inventário) e taxas (DS, SPR) são a média dos dias lançados; proporções são soma ÷ soma.
  function periodRef() {
    $('refInfo').innerHTML = dataIdx(state.model, state.from, state.to) < 0
      ? '<span class="bad">Sem dados lançados no período</span>'
      : 'Indicadores do <b>período selecionado</b> <span class="muted">· somas e médias dos dias lançados</span>';
  }
  const perDays = d => (d ? ` · ${d} ${d === 1 ? 'dia' : 'dias'}` : '');
  // Soma de num ÷ soma de den, só nos dias do período em que os dois têm valor.
  const ratioOn = (num, den) => { const on = idx().filter(k => num[k] != null && den[k]); return ratio(on.reduce((s, k) => s + num[k], 0), on.reduce((s, k) => s + den[k], 0)); };
  function status(ok, text) {
    if (ok == null) return '';
    return `<span class="pill ${ok ? 'good' : 'bad'}">${ok ? '✓' : '⚠'} ${text}</span>`;
  }
  const kpi = (label, value, subs = []) =>
    `<div class="kpi"><div class="kpi-label">${label}</div><div class="kpi-value" title="${esc(value)}">${value}</div>
     <div class="kpi-sub">${subs.filter(Boolean).join('')}</div></div>`;
  const sub = t => `<span>${t}</span>`;

  function card(id, title, subtitle = '', { w = 6, h = '', tools = '', body = null } = {}) {
    const canvas = body == null
      ? `<div class="chart-box ${h}"><canvas id="${id}" role="img" aria-label="${esc(title)}"></canvas></div><div class="data-table" data-for="${id}"></div>`
      : body;
    const tbl = body == null ? `<button class="tool" data-table-toggle="${id}" title="Ver dados em tabela">Tabela</button>` : '';
    return `<section class="card w${w}"><div class="card-head"><div><div class="card-title">${title}</div>
      ${subtitle ? `<div class="card-sub">${subtitle}</div>` : ''}</div><div class="card-tools">${tools}${tbl}</div></div>${canvas}</section>`;
  }
  const head = (title, right = '') => `<div class="section-title"><h1>${title}</h1><div class="muted">${right}</div></div>`;
  const periodText = () => ''; // o período e o dia de referência já aparecem na barra do filtro
  const empty = msg => `<div class="empty">${msg}</div>`;

  // ================= Render =================
  function renderTabs() {
    let group = '';
    $('tabs').innerHTML = visTabs().map(t => {
      const g = t.group !== group ? `<div class="nav-group">${t.group}</div>` : '';
      group = t.group;
      return `${g}<button class="nav-item" data-tab="${t.id}" aria-current="${t.id === state.tab ? 'page' : 'false'}" title="${t.label}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[t.id] || ICONS[{ rpP3: 'rpP1', rpF3: 'rpF1' }[t.id]]}</svg><span class="nav-label">${t.label}</span></button>`;
    }).join('');
  }

  // Contexto usado pelos reports de turno (js/reports.js): o dia do report é o dia de referência do filtro.
  const rpCtx = {
    main, empty, model: () => state.model,
    // Dia do report (dd/mm/aaaa): não depende do filtro de período nem de o dia ter dados nas guias.
    day: () => state.rpDay || (state.rpDay = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })),
    setDay: d => { state.rpDay = d; renderAll(); },
    isActive: id => state.tab === id,
    toast: (...a) => toast(...a),
  };

  // Contexto usado pela aba Audit (js/audit.js).
  const uiCtx = {
    main, kpi, card, head, sub, status, empty, esc, meta: META,
    toast: (...a) => toast(...a), rerender: () => renderAll(), isActive: () => state.tab === 'audit',
    // Período do filtro em AAAA-MM-DD, e atalhos para mudar o filtro a partir da aba Audit.
    range: () => { const d = state.model.dates, iso = x => x.split('/').reverse().join('-'); return { from: iso(d[state.from]), to: iso(d[state.to]) }; },
    setDayIso: iso => uiCtx.setPeriodIso(iso, iso),
    setPeriodIso: (a, b) => {
      const d = state.model.dates.map(x => x.split('/').reverse().join('-'));
      const i = d.findIndex(x => x >= a), j = d.length - 1 - [...d].reverse().findIndex(x => x <= b);
      if (i >= 0 && j >= i) setRange(i, j); else { toast('Esse dia está fora dos meses conectados.', true); renderAll(); }
    },
  };

  // Contexto usado pela aba Parcel (js/parcel.js).
  // Contexto usado pelas telas Mapa de piso e Erros de piso (js/piso.js).
  const pisoCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: id => state.tab === id,
    range: () => uiCtx.range(), model: () => state.model, ym: d => ym(d) };

  // Contexto da tela Recebimento por hora (js/receb.js).
  const rhCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'rechora', range: () => uiCtx.range() };

  const pcCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'parcel', range: () => uiCtx.range() };

  // Contexto da tela Avarias (js/avarias.js).
  const avCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'avarias', range: () => uiCtx.range() };

  // Contexto da Administração (js/admin.js).
  const lcCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'lanc', rebuild: () => refresh({ silent: true }) };
  const rgCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'regional', range: () => uiCtx.range() };
  const riCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'regimport' };
  const csCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'consol', range: () => uiCtx.range() };
  const ruCtx = { main, card, head, empty, kpi, model: () => state.model, toast: (...a) => toast(...a), isActive: () => state.tab === 'reunioes' };
  const adCtx = { main, card, head, empty, kpi, toast: (...a) => toast(...a), isActive: () => state.tab === 'admin', refresh: () => refresh() };

  // Créditos no rodapé de cada tela.
  const CREDITS = {
    avarias: 'Desenvolvido por Flavio Costa e Yuri Peixoto',
    audit: 'Desenvolvido por Raisa Almeida e Yuri Peixoto',
    parcel: 'Desenvolvido por Pablo Diego e Yuri Peixoto',
    mapa: 'Idealizado por Guilherme Nogueira e desenvolvido por Yuri Peixoto',
  };
  function renderAll() {
    if (!state.model) return;
    if (!visTabs().some(t => t.id === state.tab)) state.tab = 'overview';
    renderTabs();
    const tab = visTabs().find(t => t.id === state.tab);
    $('filters').classList.toggle('hidden', !tab.daily || !!tab.report);
    document.body.classList.toggle('report-mode', !!tab.report);
    document.body.classList.toggle('audit-mode', tab.id === 'audit');
    H.destroyAll();
    H.applyDefaults();
    const endRender = window.AppLog ? window.AppLog.timer('render', `Abrir a tela ${tab.label}`) : () => {};
    try { tab.render(); } catch (err) { if (window.AppLog) window.AppLog.error('erro', `Tela ${tab.label}: ${err.message}`, err.stack); throw err; }
    endRender();
    $('footCredit').textContent = CREDITS[tab.id] || 'Desenvolvido por Yuri Peixoto';
    balanceKpis();
    // Período sem nenhum lançamento: avisa e oferece ir para o último dia com dados.
    if (tab.daily && !tab.report && tab.id !== 'audit' && tab.id !== 'consol' && tab.id !== 'parcel' && tab.id !== 'avarias' && tab.id !== 'erros' && tab.id !== 'rechora' && tab.id !== 'mapa' && dataIdx(state.model, state.from, state.to) < 0) {
      const last = dataIdx(state.model);
      main.insertAdjacentHTML('afterbegin', `<div class="no-data"><span>📭 Não há dados lançados nas guias entre <b>${state.model.dates[state.from]}</b> e <b>${state.model.dates[state.to]}</b>.</span>
        ${last >= 0 ? `<button class="btn-primary solid" data-goto-last="${last}">Ver o último dia com dados (${state.model.dates[last]})</button>` : ''}</div>`);
    }
  }

  // ---------- Visão geral ----------
  function renderOverview() {
    const m = state.model, n = idx().length;
    const r = m.rec, t = m.hc.total, tr = m.tr;
    // Todos os cards são do PERÍODO selecionado (não do último dia): fluxos (volume, rotas, on hold) somam;
    // retratos do dia (HC, inventário, macro aging) e taxas (DS, SPR) são a média dos dias lançados;
    // proporções (% do projetado, % XPT, % ABS, PHD) são soma ÷ soma, para cada dia pesar pelo seu volume.
    const per = perDays;
    periodRef();
    const recDays = idx().filter(k => r.total[k]);
    const projOn = recDays.filter(k => r.projetado[k]);   // aderência só nos dias com projetado
    const aderPer = ratio(projOn.reduce((s, k) => s + r.total[k], 0), projOn.reduce((s, k) => s + r.projetado[k], 0));
    const xptOn = idx().filter(k => r.total[k] && r.packedXpt[k] != null);
    const pctXpt = ratio(xptOn.reduce((s, k) => s + r.packedXpt[k], 0), xptOn.reduce((s, k) => s + r.total[k], 0));
    const pctAbs = ratio(sum(t.abs), sum(t.presente));
    // AM e PM pela média dos MESMOS dias do HC presente (domingo sem PM conta como 0), para AM + PM = total.
    const hcOn = idx().filter(k => m.hc.presente[k] > 0);
    const hcAvg = arr => (hcOn.length ? hcOn.reduce((s, k) => s + (arr[k] || 0), 0) / hcOn.length : null);
    const ph = phdPeriod();
    const invOn = idx().filter(k => m.inv.total[k]);
    const tdpAged = ratio(invOn.reduce((s, k) => s + m.inv.aging.slice(2).reduce((a, g) => a + (g.data[k] || 0), 0), 0), invOn.reduce((s, k) => s + m.inv.total[k], 0));
    const ma = m.inv.ma.T1;

    main.innerHTML = head('Visão geral', periodText()) +
      `<div class="kpis">${[
        kpi('Volume recebido', f.int(sum(r.total)), [sub(`Média ${f.int(avgPos(r.total))}/dia${per(recDays.length)}`),
          aderPer != null ? status(aderPer >= META.aderenciaMin, `${f.pct(aderPer)} do projetado`) : '']),
        kpi('Packed XPT', f.int(sum(r.packedXpt)), [sub(`${f.pct(pctXpt)} do volume`)]),
        kpi('HC presente (média)', f.int(hcAvg(m.hc.presente)), [sub(`AM ${f.int(hcAvg(m.hc.am.presente))} · PM ${f.int(hcAvg(m.hc.pm.presente))}${per(hcOn.length)}`),
          pctAbs != null ? status(pctAbs <= META.absMax, `ABS ${f.pct(pctAbs)}`) : '']),
        kpi('PHD', f.int(ph.phd), [phdPill(ph.phd, ph.dw), sub(`${f.int(ph.vol)} pacotes ÷ ${f.int(ph.ppl)} pessoas`)]),
        kpi('Rotas', f.int(sum(tr.rotas)), [sub(`Média ${f.int(avgPos(tr.rotas))}/dia · SPR ${f.dec(avgPos(tr.spr))}`)]),
        kpi('DS (média)', f.pct(avg(tr.ds), 2), [avg(tr.ds) != null ? status(avg(tr.ds) >= META.dsMin, `meta ${f.pct(META.dsMin, 0)}`) : '', sub(per(vals(tr.ds).length).replace(/^ · /, ''))]),
        kpi('DS D0 (média)', f.pct(avg(tr.dsD0), 2), [avg(tr.dsD0) != null ? status(avg(tr.dsD0) >= META.dsD0Min, `meta ${f.pct(META.dsD0Min, 0)}`) : '', sub(per(vals(tr.dsD0).length).replace(/^ · /, ''))]),
        kpi('Inventário TDP (média)', f.int(avgPos(m.inv.total)), [sub(`${f.pct(tdpAged)} com 3+ dias${per(invOn.length)}`)]),
        kpi('Macro Aging T1 (média)', f.int(avgPos(ma.total)), [sub(`Backlog ${f.int(avgPos(ma.backlog))} · Lost ${f.int(avgPos(ma.lost))}`)]),
        kpi('On Hold', f.int(sum(m.rev.onHold)), [sub(`Retorno SOC ${f.int(sum(m.rev.retornoSoc))}`)]),
      ].join('')}</div>
      ${window.RegionalViews && window.Central && window.Central.on() ? window.RegionalViews.overview({ kpi, range: () => uiCtx.range() }) : ''}
      <div class="grid">
        ${card('ovVolume', 'Volume real × projetado', 'Recebimento total por dia', { w: 8 })}
        ${card('ovDs', 'DS e DS D0', 'Linhas tracejadas = metas', { w: 4 })}
        ${card('ovHc', 'HC presente por turno', 'Pessoas presentes (AM + PM)')}
        ${card('ovInv', 'Inventário TDP por aging', 'Mais escuro = mais antigo')}
        ${card('ovResumo', 'Resumo do período', 'Equivalente ao “Acumulado Mês” da guia Gerencial', { w: 12, body: resumoTable() })}
      </div>`;

    H.render('ovVolume', { labels: labels(), totals: false, datasets: [
      H.bar('Vol real', sl(r.total), H.color(1)),
      H.line('Vol projetado', sl(r.projetado), H.color(2)),
    ] });
    H.render('ovDs', { labels: labels(), yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), yMin: dsMin(), yMax: 1, datasets: [
      H.line('DS', sl(tr.ds), H.color(2)),
      H.line('DS D0', sl(tr.dsD0), H.color(1)),
      H.ref(`Meta DS ${f.pct(META.dsMin, 0)}`, META.dsMin, n, H.color(2)),
      H.ref(`Meta D0 ${f.pct(META.dsD0Min, 0)}`, META.dsD0Min, n, H.color(1)),
    ] });
    H.render('ovHc', { labels: labels(), stacked: true, totals: true, datasets: [
      H.bar('AM', sl(m.hc.am.presente), H.color(2)),
      H.bar('PM', sl(m.hc.pm.presente), H.color(1)),
    ] });
    renderAgingChart('ovInv');
  }
  // PHD do período: pacotes do período ÷ (pessoas + diaristas) do período, só nos dias com volume e pessoas
  // (a mesma conta do PHD por semana e das Reuniões). dw = diaristas no período (para o selo da meta).
  function phdPeriod() {
    const m = state.model, o = { vol: 0, ppl: 0, dw: 0 };
    idx().forEach(k => { const den = m.phd.people[k] + m.phd.dw[k]; if (m.rec.total[k] && den) { o.vol += m.rec.total[k]; o.ppl += den; o.dw += m.phd.dw[k]; } });
    return { ...o, phd: o.ppl ? Math.round(o.vol / o.ppl) : null };
  }
  function dsMin() {
    const v = [...vals(state.model.tr.ds), ...vals(state.model.tr.dsD0)];
    const lo = Math.min(...v, META.dsD0Min);
    return Math.max(0, Math.floor((lo - 0.02) * 50) / 50);
  }

  function resumoTable() {
    const m = state.model, i = state.ref, t = m.hc.total;
    const rows = [
      ['Volume', f.int(sum(m.rec.total)), f.int(m.rec.total[i])],
      ['Vol projetado', f.int(sum(m.rec.projetado)), f.int(m.rec.projetado[i])],
      ['Packed XPT', f.int(sum(m.rec.packedXpt)), f.int(m.rec.packedXpt[i])],
      ['% ABS', f.pct(ratio(sum(t.abs), sum(t.presente))), f.pct(ratio(t.abs[i] || 0, t.presente[i]))],
      ['ABS', f.int(sum(t.abs)), f.int(t.abs[i])],
      ['% DW', f.pct(ratio(sum(t.diaristas), sum(t.presente))), f.pct(ratio(t.diaristas[i] || 0, t.presente[i]))],
      ['DW', f.int(sum(t.diaristas)), f.int(t.diaristas[i])],
      ['PHD', f.int(phdPeriod().phd), f.int(m.phd.phd[i])],
      ['ON Hold', f.int(sum(m.rev.onHold)), f.int(m.rev.onHold[i])],
      ['Avaria HUB', f.int(sum(m.rev.avariaHub)), f.int(m.rev.avariaHub[i])],
      ['Avaria SOC', f.int(sum(m.rev.avariaSoc)), f.int(m.rev.avariaSoc[i])],
      ['Avaria XPT', f.int(sum(m.rev.avariaXpt)), f.int(m.rev.avariaXpt[i])],
      ['Retorno SOC', f.int(sum(m.rev.retornoSoc)), f.int(m.rev.retornoSoc[i])],
      ['Rotas', f.int(sum(m.tr.rotas)), f.int(m.tr.rotas[i])],
      ['ATs no piso', f.int(sum(m.tr.ats)), f.int(m.tr.ats[i])],
      ['SPR (média)', f.dec(avgPos(m.tr.spr)), f.dec(m.tr.spr[i])],
      ['DS (média)', f.pct(avg(m.tr.ds), 2), f.pct(m.tr.ds[i], 2)],
      ['DS D0 (média)', f.pct(avg(m.tr.dsD0), 2), f.pct(m.tr.dsD0[i], 2)],
    ];
    return `<div class="table-wrap full"><table><thead><tr><th>Indicador</th><th>Período</th><th>${refLabel()}</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function renderAgingChart(id) {
    const m = state.model;
    H.render(id, { labels: labels(), stacked: true, totals: true,
      datasets: m.inv.aging.map((a, k) => H.bar(a.name, sl(a.data), H.seq(k + 1))) });
  }

  // ---------- Recebimento ----------
  function renderRecebimento() {
    const m = state.model, r = m.rec, n = idx().length;
    periodRef();
    const projDays = idx().filter(k => r.projetado[k]);
    const adPer = ratio(projDays.reduce((s, k) => s + (r.total[k] || 0), 0), projDays.reduce((s, k) => s + r.projetado[k], 0));
    main.innerHTML = head('Recebimento', periodText()) +
      `<div class="kpis">${[
        kpi('Recebido no período', f.int(sum(r.total)), [sub(`Média ${f.int(avgPos(r.total))}/dia${perDays(vals(r.total).filter(v => v > 0).length)}`)]),
        kpi('AM / PM', `${f.compact(sum(r.am))} / ${f.compact(sum(r.pm))}`, [sub(`AM ${f.pct(ratio(sum(r.am), sum(r.am) + sum(r.pm)))} do período`)]),
        kpi('Aderência à projeção', f.pct(adPer), [adPer != null ? status(adPer >= META.aderenciaMin, `meta ${f.pct(META.aderenciaMin, 0)}`) : '', sub(`${projDays.length} dias com projeção`)]),
        kpi('Packed XPT no período', f.int(sum(r.packedXpt)), [sub(`${f.pct(ratio(sum(r.packedXpt), sum(r.total)))} do volume`)]),
        kpi('XPT carregado no período', f.int(sum(r.xptCarregado)), [sub(`Média ${f.dec(avgPos(r.xptCarregado), 1)}/dia`)]),
      ].join('')}</div>
      <div class="grid">
        ${card('rcStack', 'Recebimento AM + PM', 'Volume por turno; número acima da barra = total do dia', { w: 12, h: 'tall' })}
        ${card('rcProj', 'Volume real × projetado')}
        ${card('rcAd', 'Aderência à projeção', `Vol real ÷ Vol projetado · meta ${f.pct(META.aderenciaMin, 0)}`)}
        ${card('rcXpt', 'Packed XPT', 'Pacotes XPT por dia')}
        ${card('rcXptPct', '% XPT D+1', 'Packed XPT ÷ volume recebido')}
      </div>`;
    H.render('rcStack', { labels: labels(), stacked: true, totals: true, datasets: [
      H.bar('Recebimento AM', sl(r.am), H.color(2)),
      H.bar('Recebimento PM', sl(r.pm), H.color(1)),
    ] });
    H.render('rcProj', { labels: labels(), datasets: [
      H.bar('Vol real', sl(r.total), H.color(1)),
      H.line('Vol projetado', sl(r.projetado), H.color(2)),
    ] });
    const ad = sl(r.aderencia);
    const low = v => v != null && v < META.aderenciaMin;
    H.render('rcAd', { labels: labels(), yFormat: v => f.pct(v, 0), stacked: true, datasets: [
      H.bar('Dentro da meta', ad.map(v => low(v) ? null : v), H.color(3)),
      H.bar('Abaixo da meta', ad.map(v => low(v) ? v : null), H.css('--bad')),
      H.ref('100%', 1, n),
      H.ref(`Meta ${f.pct(META.aderenciaMin, 0)}`, META.aderenciaMin, n, H.css('--bad')),
    ] });
    H.render('rcXpt', { labels: labels(), datasets: [H.bar('Packed XPT', sl(r.packedXpt), H.color(5))] });
    H.render('rcXptPct', { labels: labels(), yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2),
      datasets: [H.line('% XPT D+1', sl(r.pctXpt), H.color(3)),
                 H.ref(`Média ${f.pct(ratio(sum(r.packedXpt), sum(r.total)))}`, ratio(sum(r.packedXpt), sum(r.total)), n)] });
  }

  // PHD: meta 457. Verde = na meta sem diaristas; amarelo = na meta com diaristas ou abaixo sem diaristas;
  // vermelho = abaixo da meta com diaristas.
  function phdState(v, dw) {
    if (v == null) return null;
    const ok = v >= META.phd, hasDw = (dw || 0) > 0;
    return ok && !hasDw ? 'good' : !ok && hasDw ? 'bad' : 'warn';
  }
  function phdPill(v, dw) {
    const s = phdState(v, dw);
    if (!s) return '';
    const txt = { good: `✓ meta ${META.phd} · sem diaristas`, bad: `⚠ abaixo de ${META.phd} com diaristas`,
      warn: v >= META.phd ? `na meta ${META.phd} com diaristas` : `abaixo de ${META.phd} · sem diaristas` }[s];
    return `<span class="pill ${s}">${txt}</span>`;
  }

  // ---------- HC & PHD ----------
  function renderPessoas() {
    const m = state.model, t = m.hc.total, n = idx().length;
    periodRef();
    const plan = m.hc.planDia, pres = m.hc.presente;
    const adPer = ratioOn(pres, plan);
    const absPer = ratio(sum(t.abs), sum(t.presente));
    const dwPer = ratio(sum(t.diaristas), sum(t.presente));
    // Médias por dia nos dias com HC presente (AM e PM nos MESMOS dias: domingo sem PM conta 0, para AM + PM = total).
    const hcOn = idx().filter(k => pres[k] > 0);
    const hcAvg = arr => (hcOn.length ? hcOn.reduce((s, k) => s + (arr[k] || 0), 0) / hcOn.length : null);
    const ph = phdPeriod();
    main.innerHTML = head('HC & Produtividade', periodText()) +
      `<div class="kpis">${[
        kpi('HC presente (média)', f.int(hcAvg(pres)), [sub(`AM ${f.int(hcAvg(m.hc.am.presente))} · PM ${f.int(hcAvg(m.hc.pm.presente))}${perDays(hcOn.length)}`),
          adPer != null ? sub(`${f.pct(adPer, 0)} do planejado`) : '']),
        kpi('HC planejado no período', f.int(sum(plan)), [sub(`soma dos ${n} dia(s) do período`)]),
        kpi('HC presente no período', f.int(sum(pres)), [adPer != null ? sub(`${f.pct(adPer, 0)} do planejado`) : '']),
        kpi('% ABS no período', f.pct(absPer), [absPer != null ? status(absPer <= META.absMax, `meta ≤ ${f.pct(META.absMax, 0)}`) : '', sub(`${f.int(sum(t.abs))} ausências`)]),
        kpi('% DW no período', f.pct(dwPer), [sub(`${f.int(sum(t.diaristas))} diárias`)]),
        kpi('PHD do período', f.int(ph.phd), [phdPill(ph.phd, ph.dw), sub(`${f.int(ph.vol)} pacotes ÷ ${f.int(ph.ppl)} pessoas`)]),
        kpi('Quadro (HC, média)', f.int(avgPos(t.hc)), [sub(`Desligados ${f.int(avgPos(t.desligado) || 0)} · Afast. ${f.int(avgPos(t.afastamento) || 0)} (média)`)]),
      ].join('')}</div>
      <div class="grid">
        ${card('hcTurno', 'HC presente por turno', 'AM × PM')}
        ${card('hcAbs', '% ABS diário', `Ausências ÷ HC planejado (como na guia HC) · meta ≤ ${f.pct(META.absMax, 0)}`)}
        ${card('hcComp', 'Composição das ausências', 'HC TOTAL: quem do quadro não estava na operação', { w: 12 })}
        ${card('phd', 'PHD diário', `Pacotes recebidos ÷ (pessoas + diaristas) · meta ${META.phd}`, { w: 8 })}
        ${card('phdWeek', 'PHD por semana', 'Pacotes da semana ÷ pessoas da semana (semanas do período)', { w: 4 })}
        ${card('hcQuadro', 'Quadro × planejado × presente', 'HC do quadro, HC planejado e HC presente (AM + PM) por dia')}
        ${card('hcDw', 'Diaristas', 'Diaristas por turno')}
      </div>`;
    H.render('hcTurno', { labels: labels(), datasets: [
      H.line('AM', sl(m.hc.am.presente), H.color(2)), H.line('PM', sl(m.hc.pm.presente), H.color(1)),
    ] });
    const pa = sl(t.pctAbs);
    const high = v => v != null && v > META.absMax;
    H.render('hcAbs', { labels: labels(), yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), stacked: true, datasets: [
      H.bar('Dentro da meta', pa.map(v => high(v) ? null : v), H.color(3)),
      H.bar('Acima da meta', pa.map(v => high(v) ? v : null), H.css('--bad')),
      H.ref(`Meta ${f.pct(META.absMax, 0)}`, META.absMax, n, H.css('--bad')),
    ] });
    H.render('hcComp', { labels: labels(), stacked: true, totals: true, datasets: [
      H.bar('ABS', sl(t.abs), H.color(1)), H.bar('DSR', sl(t.dsr), H.color(2)), H.bar('Férias', sl(t.ferias), H.color(3)),
      H.bar('Desligado', sl(t.desligado), H.color(4)), H.bar('Afastamento', sl(t.afastamento), H.color(5)),
    ] });
    const pv = sl(m.phd.phd), pd = sl(m.phd.dw);
    const only = st => pv.map((v, k) => (phdState(v, pd[k]) === st ? v : null));
    H.render('phd', { labels: labels(), stacked: true, datasets: [
      H.bar('Na meta, sem diaristas', only('good'), H.css('--good')),
      H.bar('Na meta com diaristas / abaixo sem diaristas', only('warn'), H.color(4)),
      H.bar('Abaixo da meta com diaristas', only('bad'), H.css('--bad')),
      H.ref(`Meta ${META.phd}`, META.phd, n),
    ] });
    // Semanas (segunda a domingo) dentro do período: soma dos pacotes ÷ soma das pessoas.
    const weeks = new Map();
    idx().forEach(k => {
      const [dd, mm, yy] = m.dates[k].split('/').map(Number);
      const d = new Date(yy, mm - 1, dd), mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      const key = mon.toISOString().slice(0, 10);
      const w = weeks.get(key) || { label: `${String(mon.getDate()).padStart(2, '0')}/${String(mon.getMonth() + 1).padStart(2, '0')}`, vol: 0, ppl: 0, dw: 0 };
      const den = m.phd.people[k] + m.phd.dw[k];
      if (m.rec.total[k] && den) { w.vol += m.rec.total[k]; w.ppl += den; w.dw += m.phd.dw[k]; }
      weeks.set(key, w);
    });
    const wk = [...weeks.entries()].sort().map(([, w]) => ({ ...w, phd: w.ppl ? Math.round(w.vol / w.ppl) : null }));
    const wOnly = st => wk.map(w => (phdState(w.phd, w.dw) === st ? w.phd : null));
    H.render('phdWeek', { labels: wk.map(w => 'sem. ' + w.label), stacked: true, legend: false, datasets: [
      H.bar('Na meta, sem diaristas', wOnly('good'), H.css('--good')),
      H.bar('Atenção', wOnly('warn'), H.color(4)),
      H.bar('Abaixo da meta com diaristas', wOnly('bad'), H.css('--bad')),
      H.ref(`Meta ${META.phd}`, META.phd, wk.length),
    ] });
    H.render('hcQuadro', { labels: labels(), datasets: [
      H.line('Quadro (HC)', sl(t.hc), H.color(2)), H.line('Planejado', sl(plan), H.color(3)), H.line('Presente', sl(pres), H.color(1)),
    ] });
    H.render('hcDw', { labels: labels(), stacked: true, datasets: [
      H.bar('Diaristas AM', sl(m.hc.dwAM), H.color(2)), H.bar('Diaristas PM', sl(m.hc.dwPM), H.color(1)),
    ] });
  }

  // ---------- Inventário ----------
  function renderInventario() {
    const m = state.model, inv = m.inv, ma = inv.ma[state.maMode];
    periodRef();
    // Inventário é um retrato de cada dia: os cards mostram a média do período; % = soma ÷ soma nos dias lançados.
    const invOn = idx().filter(k => inv.total[k]);
    const avgOn = arr => (invOn.length ? invOn.reduce((s, k) => s + (arr[k] || 0), 0) / invOn.length : null);
    const totInv = invOn.reduce((s, k) => s + inv.total[k], 0);
    const agedSum = g => invOn.reduce((s, k) => s + g.reduce((a, x) => a + (x.data[k] || 0), 0), 0);
    const aged3 = agedSum(inv.aging.slice(2)), aged3Avg = invOn.length ? aged3 / invOn.length : null;
    const toggle = ['T1', 'T3'].map(k => `<button class="tool ${state.maMode === k ? 'active' : ''}" data-ma="${k}">${k}</button>`).join('');
    main.innerHTML = head('Inventário', periodText()) +
      `<div class="kpis">${[
        kpi('Inventário TDP (média)', f.int(avgOn(inv.total)), [sub(`média por dia${perDays(invOn.length)}`)]),
        kpi('0 dias (média)', f.int(avgOn(inv.aging[0].data)), [sub(`${f.pct(ratio(agedSum([inv.aging[0]]), totInv))} do total`)]),
        kpi('1 - 2 dias (média)', f.int(avgOn(inv.aging[1].data)), [sub(`${f.pct(ratio(agedSum([inv.aging[1]]), totInv))} do total`)]),
        kpi('3+ dias (média)', f.int(aged3Avg), [totInv ? status(aged3 === 0, aged3 === 0 ? 'sem aging' : `${f.pct(ratio(aged3, totInv))} do total`) : '']),
        kpi(`Macro Aging ${state.maMode} (média)`, f.int(avgPos(ma.total)), [sub(`Backlog ${f.int(avgPos(ma.backlog) || 0)} · Em rota ${f.int(avgPos(ma.emRota) || 0)}`)]),
        kpi(`Lost confirmado ${state.maMode}`, f.int(sum(ma.lost)), [sub('soma do período')]),
      ].join('')}</div>
      <div class="grid">
        ${card('invAging', 'TDP inventário por aging', 'Pacotes no HUB por tempo parado · mais escuro = mais antigo', { w: 12, h: 'tall' })}
        ${card('invMa', `Abertura Macro Aging — ${state.maMode}`, 'Pacotes por status', { w: 12, tools: toggle })}
        ${card('invMaCmp', 'Macro Aging total: T1 × T3')}
        ${card('invAged', '% do inventário com 1+ dia', 'Quanto do TDP não saiu no mesmo dia')}
      </div>`;
    renderAgingChart('invAging');
    H.render('invMa', { labels: labels(), stacked: true, totals: true, datasets: [
      H.bar('Backlog', sl(ma.backlog), H.color(2)), H.bar('Em Rota', sl(ma.emRota), H.color(3)),
      H.bar('Enviado ao SOC', sl(ma.enviadoSoc), H.color(4)), H.bar('Sem Rastreio', sl(ma.semRastreio), H.color(5)),
      H.bar('Lost Confirmado', sl(ma.lost), H.color(6)),
    ] });
    H.render('invMaCmp', { labels: labels(), datasets: [
      H.line('MA T1', sl(inv.ma.T1.total), H.color(1)), H.line('MA T3', sl(inv.ma.T3.total), H.color(2)),
    ] });
    H.render('invAged', { labels: labels(), yFormat: v => f.pct(v, 0), datasets: [
      H.line('% com 1+ dia', sl(inv.total.map((tot, k) => tot ? (tot - (inv.aging[0].data[k] || 0)) / tot : null)), H.color(1)),
    ] });
  }

  // ---------- Reversa ----------
  function renderReversa() {
    const m = state.model, rv = m.rev, n = idx().length;
    periodRef();
    const avDays = arr => { const d = vals(arr).filter(v => v > 0).length; return d ? `em ${d} ${d === 1 ? 'dia' : 'dias'}` : 'nenhuma no período'; };
    main.innerHTML = head('Reversa', periodText()) +
      `<div class="kpis">${[
        kpi('On Hold (período)', f.int(sum(rv.onHold)), [sub(`Média ${f.int(avgPos(rv.onHold))}/dia`)]),
        kpi('Retorno SOC (período)', f.int(sum(rv.retornoSoc)), [sub(`${vals(rv.retornoSoc).filter(v => v > 0).length} envios`)]),
        kpi('Avaria HUB (período)', f.int(sum(rv.avariaHub)), [sub(`${avDays(rv.avariaHub)}`)]),
        kpi('Avaria SOC (período)', f.int(sum(rv.avariaSoc)), [sub(`${avDays(rv.avariaSoc)}`)]),
        kpi('Avaria XPT (período)', f.int(sum(rv.avariaXpt)), [sub(`${avDays(rv.avariaXpt)} · categoria à parte`)]),
        kpi('Avarias por 10 mil recebidos', f.dec(ratio(sum(rv.avariaHub) + sum(rv.avariaSoc), sum(m.rec.total)) * 10000, 1), [sub('HUB + SOC ÷ volume (sem XPT)')]),
      ].join('')}</div>
      <div class="grid">
        ${card('rvHold', 'On Hold', 'Pacotes em On Hold por dia · tracejado = média')}
        ${card('rvRet', 'Retorno SOC', 'Pacotes devolvidos ao SOC')}
        ${card('rvAv', 'Avarias: HUB × SOC × XPT', 'Quantidade por dia', { w: 12 })}
      </div>`;
    const mh = avgPos(rv.onHold);
    H.render('rvHold', { labels: labels(), datasets: [H.bar('ON Hold', sl(rv.onHold), H.color(2)), H.ref(`Média ${f.int(mh)}`, mh, n)] });
    H.render('rvRet', { labels: labels(), datasets: [H.bar('Retorno SOC', sl(rv.retornoSoc), H.color(1))] });
    H.render('rvAv', { labels: labels(), datasets: [
      H.bar('Avaria HUB', sl(rv.avariaHub), H.color(2)), H.bar('Avaria SOC', sl(rv.avariaSoc), H.color(1)), H.bar('Avaria XPT', sl(rv.avariaXpt), H.color(4)),
    ] });
  }

  // ---------- Transporte ----------
  function renderTransporte() {
    const m = state.model, tr = m.tr, n = idx().length;
    periodRef();
    const mr = avgPos(tr.rotas);
    main.innerHTML = head('Transporte', periodText()) +
      `<div class="kpis">${[
        kpi('Rotas no período', f.int(sum(tr.rotas)), [sub(`Média ${f.int(mr)}/dia${perDays(vals(tr.rotas).filter(v => v > 0).length)}`)]),
        kpi('SPR (média)', f.dec(avgPos(tr.spr)), [sub('pacotes por rota')]),
        kpi('DS (média)', f.pct(avg(tr.ds), 2), [avg(tr.ds) != null ? status(avg(tr.ds) >= META.dsMin, `meta ${f.pct(META.dsMin, 0)}`) : '', sub(perDays(vals(tr.ds).length).replace(/^ · /, ''))]),
        kpi('DS D0 (média)', f.pct(avg(tr.dsD0), 2), [avg(tr.dsD0) != null ? status(avg(tr.dsD0) >= META.dsD0Min, `meta ${f.pct(META.dsD0Min, 0)}`) : '', sub(perDays(vals(tr.dsD0).length).replace(/^ · /, ''))]),
        kpi('ATs no piso (período)', f.int(sum(tr.ats)), [avgPos(tr.ats) != null ? sub(`Média ${f.int(avgPos(tr.ats))}/dia`) : '']),
      ].join('')}</div>
      <div class="grid">
        ${card('trRotas', 'Rotas por dia', 'Tracejado = média do período', { w: 8 })}
        ${card('trAts', 'ATs no piso', 'Quantidade por dia', { w: 4 })}
        ${card('trSpr', 'SPR', 'Pacotes por rota')}
        ${card('trDs', 'DS e DS D0', 'Linhas tracejadas = metas')}
      </div>`;
    H.render('trRotas', { labels: labels(), datasets: [H.bar('Rotas', sl(tr.rotas), H.color(2)), H.ref(`Média ${f.int(mr)}`, mr, n)] });
    H.render('trAts', { labels: labels(), datasets: [H.bar('ATs no piso', sl(tr.ats), H.color(1))] });
    H.render('trSpr', { labels: labels(), yFormat: v => f.dec(v, 0), tooltipFormat: v => f.dec(v, 1),
      yMin: Math.max(0, Math.floor((Math.min(...vals(tr.spr)) - 10) / 10) * 10),
      datasets: [H.line('SPR', sl(tr.spr), H.color(3))] });
    H.render('trDs', { labels: labels(), yFormat: v => f.pct(v, 0), tooltipFormat: v => f.pct(v, 2), yMin: dsMin(), yMax: 1, datasets: [
      H.line('DS', sl(tr.ds), H.color(2)), H.line('DS D0', sl(tr.dsD0), H.color(1)),
      H.ref(`Meta DS ${f.pct(META.dsMin, 0)}`, META.dsMin, n, H.color(2)),
      H.ref(`Meta D0 ${f.pct(META.dsD0Min, 0)}`, META.dsD0Min, n, H.color(1)),
    ] });
  }

  // ---------- HSE ----------
  function renderHSE() {
    // Cada planilha mensal tem a sua guia HSE: a tela mostra um mês por vez (padrão: mês atual, se conectado).
    const byMonth = state.model.hseByMonth || {}, hseKeys = Object.keys(byMonth).sort();
    const nowKey = ym(new Date());
    const mk = hseKeys.includes(state.hseMonth) ? state.hseMonth : hseKeys.includes(nowKey) ? nowKey : hseKeys[hseKeys.length - 1];
    const hse = (mk && byMonth[mk]) || state.model.hse;
    const monthSel = hseKeys.length ? `<label class="hse-month">Mês <select id="hseMonth" aria-label="Mês do HSE">${hseKeys.map(k => `<option value="${k}" ${k === mk ? 'selected' : ''}>${monthName(k)}</option>`).join('')}</select></label>` : '';
    if (!hse) { main.innerHTML = head('HSE') + empty(window.Central && window.Central.on() ? 'Nenhum HSE lançado. Lance em Ferramentas → Lançar indicadores → HSE.' : `Guia ${C.SHEETS.hse} não encontrada.`); return; }
    const ppl = hse.people;
    const count = (arr, fn) => arr.reduce((m, x) => { const k = fn(x) || '—'; m.set(k, (m.get(k) || 0) + 1); return m; }, new Map());
    const byLider = count(ppl, p => p.lider);
    const lideres = [...byLider.keys()].sort((a, b) => byLider.get(b) - byLider.get(a));
    const contratos = [...count(ppl, p => p.contrato).keys()];
    const isDone = s => /realizad|ok|conclu/i.test(s);
    const pend = ppl.filter(p => p.status && !isDone(p.status)).length;
    const sw = hse.checklists[0];
    const swDone = sw ? sw.items.filter(x => isDone(x.status)).length : 0;
    const pillFor = s => !s ? '<span class="pill neutral">—</span>' : isDone(s) ? `<span class="pill good">✓ ${esc(s)}</span>` : `<span class="pill warn">⏳ ${esc(s)}</span>`;

    const checklistCards = hse.checklists.map(cl => {
      const done = cl.items.filter(x => isDone(x.status)).length;
      const withStatus = cl.items.filter(x => x.status).length;
      const pct = withStatus ? done / withStatus : 0;
      return card('', esc(cl.title), withStatus ? `${done}/${withStatus} realizados` : `${cl.items.length} itens`, { w: 3, body:
        `${withStatus ? `<div class="progress"><span style="width:${pct * 100}%"></span></div>` : ''}
         <ul class="checklist">${cl.items.map(x => `<li><span class="name" title="${esc(x.nome)}">${esc(x.nome)}</span>${x.status ? pillFor(x.status) : ''}</li>`).join('')}</ul>` });
    }).join('');

    const gin = hse.ginastica.length ? `<div class="table-wrap"><table><thead><tr><th>Turno</th>${hse.ginastica[0].semanas.map(s => `<th>${esc(s.semana)}</th>`).join('')}</tr></thead>
      <tbody>${hse.ginastica.map(g => `<tr><td>${esc(g.turno)}</td>${g.semanas.map(s => `<td>${pillFor(s.status)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('Sem dados');

    const dds = hse.dds.rows.length ? `<div class="cal" style="--n:${hse.dds.dates.length}"><div></div>${hse.dds.dates.map(d => `<div class="d">${d.slice(0, 2)}</div>`).join('')}
      ${hse.dds.rows.map(r => `<div>${esc(r.turno)}</div>${r.values.map((v, k) => `<div class="c ${!v ? '' : isDone(v) ? 'good' : 'warn'}" title="${esc(hse.dds.dates[k])}: ${esc(v || 'sem registro')}">${!v ? '' : isDone(v) ? '✓' : '!'}</div>`).join('')}`).join('')}
      </div><div class="card-sub" style="margin-top:8px">✓ realizado · ! pendente · vazio = sem registro · mês ${esc((hse.dds.dates[0] || '').slice(3))}</div>` : empty('Sem dados de DDS');

    const q = state.hseSearch.toLowerCase();
    const filtered = ppl.filter(p => !q || Object.values(p).join(' ').toLowerCase().includes(q));

    main.innerHTML = head('HSE — Saúde, Segurança e Meio Ambiente', `${monthSel}${ppl.length} colaboradores na guia ${C.SHEETS.hse}`) +
      `<div class="kpis">${[
        kpi('Colaboradores', f.int(ppl.length), [...count(ppl, p => p.bpo)].map(([k, v]) => sub(`${esc(k)} ${v}`))),
        ...[...count(ppl, p => p.contrato)].map(([k, v]) => kpi(esc(k), f.int(v), [sub(f.pct(v / ppl.length, 0) + ' do quadro')])),
        kpi('Líderes', f.int(lideres.length), [sub('com equipe na lista')]),
        kpi('Pendências individuais', f.int(pend), [status(pend === 0, pend === 0 ? 'tudo em dia' : 'status Pendente')]),
        sw ? kpi(esc(sw.title), `${swDone}/${sw.items.length}`, [status(swDone === sw.items.length, swDone === sw.items.length ? 'completo' : 'faltam ' + (sw.items.length - swDone))]) : '',
      ].join('')}</div>
      <div class="grid">
        ${card('hsLider', 'Equipe por líder', 'Colaboradores por contrato', { w: 6, h: 'tall' })}
        ${card('', 'Ginástica laboral', 'Por turno e semana', { w: 6, body: gin })}
        ${checklistCards}
        ${card('', 'DDS', 'Diálogo diário de segurança por turno', { w: 12, body: dds })}
        ${hse.links.length ? card('', 'Links importantes HSE', '', { w: 12, body: `<div class="links">${hse.links.map(l =>
          `<a href="${esc(l.url)}" target="_blank" rel="noopener">🔗 <span>${esc(l.label)}</span></a>`).join('')}</div>` }) : ''}
        ${card('', 'Colaboradores', `${filtered.length} de ${ppl.length}`, { w: 12, body:
          `<input class="search" id="hseSearch" type="search" placeholder="Buscar nome, código, líder…" value="${esc(state.hseSearch)}">
           <div class="table-wrap"><table><thead><tr><th>Nome</th><th class="left">Código</th><th class="left">BPO</th><th class="left">Contrato</th><th class="left">Líder</th><th class="left">Status</th></tr></thead>
           <tbody>${filtered.map(p => `<tr><td>${esc(p.nome)}</td><td class="left">${esc(p.codigo)}</td><td class="left">${esc(p.bpo)}</td>
             <td class="left">${esc(p.contrato)}</td><td class="left">${esc(p.lider)}</td><td class="left">${pillFor(p.status)}</td></tr>`).join('')}</tbody></table></div>` })}
      </div>`;
    H.render('hsLider', { labels: lideres, horizontal: true, stacked: true, totals: false,
      datasets: contratos.map((c, k) => H.bar(c, lideres.map(l => ppl.filter(p => p.lider === l && p.contrato === c).length || null), H.color([2, 1, 3, 5][k] || 4))) });
    const ms = $('hseMonth');
    if (ms) ms.addEventListener('change', e => { state.hseMonth = e.target.value; renderHSE(); });
    const s = $('hseSearch');
    if (s) s.addEventListener('input', e => {
      state.hseSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderHSE();
      const n = $('hseSearch'); n.focus(); n.setSelectionRange(pos, pos);
    });
  }

  // ================= UI =================
  // Status da conexão no rodapé do menu lateral.
  function setConn(kind, text) {
    $('connSub').textContent = text;
    $('connDot').className = 'conn-dot ' + kind;
    $('btnConn').title = kind === 'ok' ? `Conectada a “${text}” — clique para trocar a planilha` : 'Conectar ou trocar a planilha';
  }
  function setStatus(kind, text) { $('status').className = 'status ' + kind; $('statusText').textContent = text; }
  let toastTimer;
  function toast(msg, err = false) {
    const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'toast'; }, err ? 6000 : 2500);
  }

  // Atualização automática fixa (C.AUTO_REFRESH_MIN), igual em todos os aparelhos — sem escolha do usuário.
  function setAuto() {
    clearInterval(state.timer);
    const min = Number(C.AUTO_REFRESH_MIN) || 0;
    if (min > 0) state.timer = setInterval(() => refresh({ silent: true }), min * 60000);
  }

  function selectTab(id) {
    if (state.tab === 'lanc' && id !== 'lanc' && window.Lanc && window.Lanc.hasDraft() && !window.confirm('Há lançamentos não salvos. Sair mesmo assim?')) return;
    if (state.tab === 'mapa' && id !== 'mapa' && window.Piso && window.Piso.leave) window.Piso.leave();
    if (window.Tour) window.Tour.stop(true);
    state.tab = id; LS.set('tab', id);
    document.body.classList.remove('nav-open');
    renderAll();
    document.querySelector('.content').scrollTo({ top: 0 }); window.scrollTo({ top: 0 });
  }

  function toggleTV() {
    const on = !document.body.classList.contains('tv');
    document.body.classList.toggle('tv', on);
    clearInterval(state.tvTimer);
    if (on) {
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      state.tvTimer = setInterval(() => {
        const tv = visTabs().filter(t => t.id !== 'admin'), k = tv.findIndex(t => t.id === state.tab);
        selectTab(tv[(k + 1) % tv.length].id);
      }, (C.TV_ROTATE_SEC || 30) * 1000);
      toast('Modo TV ligado — Esc para sair');
    } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(renderAll, 300);
  }

  function isDark() {
    const t = document.documentElement.dataset.theme;
    return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function bind() {
    $('hubTitle').textContent = C.HUB_NAME;
    $('hubSub').textContent = `${C.HUB_CITY} · Painel operacional`;
    // Multi-hub: quem tem mais de um hub troca por aqui (recarrega o app com os dados do hub escolhido).
    const CT = window.Central;
    if (CT && CT.on() && CT.state() !== 'off') {
      // Quem acompanha vários hubs (Admin, Gerente, Qualidade) sempre vê o seletor, com a opção do consolidado.
      const list = CT.myHubs(), cur = CT.hub(), multiRole = CT.MULTI.includes(CT.role());
      if (cur && (list.length > 1 || multiRole)) {
        $('hubTitle').innerHTML = `<select class="hub-sel" id="hubSel" aria-label="Hub">${list.map(h => `<option value="${esc(h.id)}" ${h.id === cur.id ? 'selected' : ''}>${esc(h.nome || h.id)}</option>`).join('')}
          ${multiRole ? '<option value="__all">Todos os hubs (consolidado)</option>' : ''}</select>`;
        $('hubSel').addEventListener('change', e => {
          if (e.target.value === '__all') { e.target.value = cur.id; selectTab('consol'); return; }
          CT.setHub(e.target.value); location.reload();
        });
      }
      const me = CT.me();
      if (me) $('hubSub').textContent = `${C.HUB_CITY ? C.HUB_CITY + ' · ' : ''}${me.nome || me.email} · ${me.papel}${CT.readOnly() ? ' (só consulta)' : ''}`;
      // Quem libera acesso fica sabendo de quem entrou e aguarda um hub.
      const nWait = CT.canManage() ? CT.pending().length : 0;
      if (nWait) toast(`${nWait} pessoa(s) aguardando liberação de hub em Ferramentas → Usuários e hubs.`);
      if (CT.state() === 'nofile') toast(`O hub ${cur ? cur.id : ''} ainda não tem planilha de dados de ${CT.year()}: nada será salvo até o administrador vincular uma.`, true);
    }
    document.title = `Dashboard ${C.HUB_NAME}`;

    $('btnRefresh').addEventListener('click', () => refresh({ central: true }));
    $('btnTour').addEventListener('click', () => {
      document.body.classList.remove('nav-open');
      if (!window.Tour.start(state.tab)) window.Tour.start('geral');
    });
    $('btnTheme').addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next; LS.set('theme', next);
      renderAll();
    });
    $('btnTV').addEventListener('click', toggleTV);
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && document.body.classList.contains('tv')) toggleTV();
    });

    $('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) selectTab(b.dataset.tab); });

    // Menu lateral: recolhido (só ícones) no computador; gaveta sobreposta em telas estreitas.
    const mobile = () => matchMedia('(max-width: 900px)').matches;
    const setCollapsed = on => {
      document.body.classList.toggle('nav-collapsed', on);
      LS.set('nav', on ? 'collapsed' : 'open');
      $('btnMenu').setAttribute('aria-expanded', String(!on));
      setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
    };
    const setDrawer = on => { document.body.classList.toggle('nav-open', on); $('btnMenu').setAttribute('aria-expanded', String(on)); };
    setCollapsed(LS.get('nav', 'open') === 'collapsed');
    $('btnMenu').addEventListener('click', () => mobile() ? setDrawer(!document.body.classList.contains('nav-open'))
      : setCollapsed(!document.body.classList.contains('nav-collapsed')));
    $('btnCollapse').addEventListener('click', () => mobile() ? setDrawer(false) : setCollapsed(!document.body.classList.contains('nav-collapsed')));
    $('scrim').addEventListener('click', () => setDrawer(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setDrawer(false); });

    // Soltar arquivos fora da área de importação não deve abrir o arquivo na janela.
    document.addEventListener('dragover', e => e.preventDefault());
    document.addEventListener('drop', e => e.preventDefault());

    // Seletor de intervalo: um clique no início, outro no fim.
    $('rangeBtn').addEventListener('click', e => { e.stopPropagation(); openRange(!range.open); });
    $('rangePrev').addEventListener('click', () => stepRange(-1));
    $('rangeNext').addEventListener('click', () => stepRange(1));
    $('rangePop').addEventListener('click', e => {
      e.stopPropagation();
      const day = e.target.closest('[data-day]');
      const pre = e.target.closest('[data-preset]');
      const nav = e.target.closest('[data-cal-nav]');
      if (nav) {
        const ms = [...new Set(state.model.dates.map(x => x.slice(3)))];
        range.view = ms[Math.min(ms.length - 1, Math.max(0, ms.indexOf(range.view) + (+nav.dataset.calNav)))];
        drawCalendar(); return;
      }
      if (pre) {
        const d = state.model.dates, n = d.length, last = lastDataIdx(state.model);
        const p = pre.dataset.preset;
        openRange(false);
        if (p === 'all') setRange(0, n - 1);
        else if (p === 'month' || p === 'prev') {
          let mY = d[last].slice(3);
          if (p === 'prev') { const ms = [...new Set(d.map(x => x.slice(3)))]; mY = ms[Math.max(0, ms.indexOf(mY) - 1)]; }
          setRange(d.findIndex(x => x.slice(3) === mY), n - 1 - [...d].reverse().findIndex(x => x.slice(3) === mY));
        } else setRange(Math.max(0, last - (+p) + 1), last);
      } else if (day) {
        const i = +day.dataset.day;
        if (range.pick == null) { range.pick = i; range.hover = i; drawCalendar(); }
        else { const a = range.pick; openRange(false); setRange(a, i); }
      }
    });
    $('rangePop').addEventListener('mouseover', e => {
      const day = e.target.closest('[data-day]');
      if (day && range.pick != null && range.hover !== +day.dataset.day) { range.hover = +day.dataset.day; drawCalendar(); }
    });
    document.addEventListener('click', () => { if (range.open) openRange(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && range.open) openRange(false); });

    main.addEventListener('click', e => {
      const tt = e.target.closest('[data-table-toggle]');
      if (tt) {
        const cardEl = tt.closest('.card');
        const on = cardEl.classList.toggle('show-table');
        tt.classList.toggle('active', on);
        if (on) cardEl.querySelector('.data-table').innerHTML = H.tableFor(tt.dataset.tableToggle);
      }
      const ma = e.target.closest('[data-ma]');
      if (ma) { state.maMode = ma.dataset.ma; renderAll(); }
    });

    // Configurações
    const dlg = $('settings');
    const msg = (t, ok) => { $('cfgMsg').textContent = t; $('cfgMsg').className = 'settings-msg ' + (t ? (ok ? 'ok' : 'err') : ''); };
    const showAuth = cfg => {
      $('authInfo').innerHTML = cfg.signedIn ? `Conectado como <b>${esc(cfg.email || 'conta Google')}</b> ✓` : 'Não conectado';
      $('authSignIn').hidden = !!cfg.signedIn;
      $('authSignOut').hidden = !cfg.signedIn;
      $('cfgWhere').textContent = cfg.dataDir ? `Configuração salva apenas neste computador, em: ${cfg.dataDir}` : '';
    };
    // Links por mês: rascunho editável de todos os anos; a tela mostra um ano por vez.
    let draft = {};
    const statusOf = key => (state.sources || []).find(x => x.month === key);
    const monthStatus = (key, test) => {
      const src = test || statusOf(key);
      if (!draft[key]) return '';
      if (!src) return '<span class="m-st muted">não lido</span>';
      if (src.testing) return '<span class="m-st muted">testando…</span>';
      if (src.error && !src.ok) return `<span class="m-st bad" title="${esc(src.error)}">⚠ ${esc(src.error)}</span>`;
      const warn = src.warn ? ` <span class="bad">⚠ ${esc(src.warn)}</span>` : '';
      return `<span class="m-st good" title="${esc(src.name)}">✓ ${esc(src.name || 'ok')}${src.days != null ? ` · ${src.days} dias` : ''}${src.cached ? ' · cópia salva' : ''}${src.error ? ' · ⚠ falhou agora, usando cópia' : ''}</span>${warn}`;
    };
    const drawMonths = (tests = {}) => {
      const y = $('cfgYear').value;
      $('cfgMonths').innerHTML = MONTHS.map((name, i) => {
        const key = `${y}-${String(i + 1).padStart(2, '0')}`;
        return `<div class="month-row"><span class="m-name">${name}</span>
          <input type="url" data-month="${key}" value="${esc(draft[key] || '')}" placeholder="Link da planilha de ${name.toLowerCase()}" autocomplete="off">
          <div class="m-status" id="st-${key}">${monthStatus(key, tests[key])}</div></div>`;
      }).join('');
    };
    const fillYears = () => {
      const now = new Date().getFullYear();
      const years = new Set([now - 1, now, now + 1, ...Object.keys(draft).map(k => +k.slice(0, 4))]);
      const sel = $('cfgYear').value || String(now);
      $('cfgYear').innerHTML = [...years].sort().map(y => `<option ${String(y) === sel ? 'selected' : ''}>${y}</option>`).join('');
    };
    $('cfgYear').addEventListener('change', () => drawMonths());
    $('cfgMonths').addEventListener('input', e => {
      const k = e.target.dataset.month;
      if (!k) return;
      draft[k] = e.target.value.trim();
      if (!draft[k]) delete draft[k];
    });

    const baseInfo = () => {
      if (!window.Base) return;
      const st = window.Base.status;
      // Multi-hub: o link da planilha do hub só aparece para o administrador (os demais usam os dados pelo app).
      const hideLink = !!(window.Central && window.Central.on() && !window.Central.isAdmin());
      $('baseOpen').hidden = hideLink;
      $('baseOpen').href = hideLink ? '#' : window.Base.sheetUrl() || '#';
      $('baseStatus').innerHTML = !window.Base.enabled() ? '<span class="muted">Disponível só no aplicativo (computador ou celular).</span>'
        : `<span class="${st.state === 'error' ? 'bad' : st.state === 'ok' ? 'good-txt' : 'muted'}">${esc({ ok: '✓ Conectada', sync: 'Sincronizando…', pending: 'Envio pendente', error: '⚠ ' + st.msg, off: 'Ainda não sincronizada' }[st.state] || '')}</span>`;
      $('cfgUser').value = window.Base.user();
    };
    if (window.Base) window.Base.onChange(baseInfo);
    $('cfgUser').addEventListener('change', e => { if (window.Base) window.Base.setUser(e.target.value); });
    const openSettings = async () => {
      msg('');
      baseInfo();
      // Multi-hub: sem links de planilhas mensais; os dados vêm da planilha do hub (Administração → Hubs).
      const multi = !!(window.Central && window.Central.on() && window.Central.state() !== 'off');
      document.querySelectorAll('#settings [data-months]').forEach(el => { el.hidden = multi; });
      document.querySelectorAll('#settings [data-multi]').forEach(el => { el.hidden = !multi; });
      $('cfgMe').hidden = !multi;
      if (multi) {
        const CT = window.Central, h = CT.hub(), f = CT.dataFile(), me = CT.me();
        $('baseTitle').textContent = `Planilha de dados${h ? ` · ${h.nome || h.id}` : ''}${f ? ` ${f.ano}` : ''}`;
        $('cfgMe').innerHTML = me ? `<span><b>${esc(me.nome || me.email)}</b></span><span class="pill">${esc(me.papel)}${CT.readOnly() ? ' · só consulta' : ''}</span>
          <span class="muted small">Hubs: ${esc(CT.myHubs().map(x => x.id).join(', ') || '—')}</span>${CT.isAdmin() ? ` <a class="link" href="${esc(CT.sheetUrl())}" target="_blank" rel="noopener">abrir planilha Central</a>` : ''}`
          : `<span class="muted small">${esc(CT.email())} · ${CT.state() === 'nouser' ? 'não cadastrado: peça ao administrador' : esc(CT.state())}</span>`;
      }
      $('cfgUpdMsg').textContent = '';
      $('cfgCurrent').hidden = !state.sheetName;
      $('cfgCurrent').innerHTML = state.sheetName ? `Conectado agora: <b>${esc(state.sheetName)}</b>.` : '';
      if (!api) {
        ['cfgYear', 'authSignIn', 'cfgTest', 'cfgSave', 'cfgReloadAll'].forEach(id => { $(id).disabled = true; });
        draft = {};
        fillYears(); drawMonths();
        $('cfgMonths').querySelectorAll('input').forEach(i => { i.disabled = true; });
        msg('A conexão com as planilhas funciona apenas no aplicativo (computador ou celular).', false);
      } else {
        const cfg = await api.getConfig();
        draft = configuredMonths(cfg);
        fillYears(); drawMonths();
        showAuth(cfg);
      }
      dlg.showModal();
    };
    $('btnSettings').addEventListener('click', openSettings);
    $('cfgUpd').addEventListener('click', async () => {
      $('cfgUpd').disabled = true; $('cfgUpdMsg').textContent = 'Procurando…';
      const r = window.Updater && window.Updater.checkNow ? await window.Updater.checkNow() : 'error';
      $('cfgUpd').disabled = false;
      $('cfgUpdMsg').textContent = { available: 'Nova versão encontrada: veja o aviso.', none: `Você já está na versão mais recente (${window.APP_VERSION}).`, dev: 'Versão de desenvolvimento: sem atualização automática.', error: 'Não foi possível verificar agora (internet?).' }[r] || '';
    });
    $('btnConn').addEventListener('click', () => { document.body.classList.remove('nav-open'); openSettings(); });
    main.addEventListener('click', e => { if (e.target.closest('[data-open-conn]')) openSettings(); });
    main.addEventListener('click', async e => {
      if (e.target.closest('[data-access-retry]')) return location.reload();
      const b = e.target.closest('[data-access-role]');
      if (!b) return;
      const msg = $('accRoleMsg'), papel = $('accRole').value;
      b.disabled = true;
      try { await window.Central.setOwnRole(papel); msg.innerHTML = `✓ Função salva: <b>${esc(papel)}</b>. Quem liberar o seu hub vai ver.`; }
      catch (err) { msg.textContent = String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
      finally { b.disabled = false; }
    });
    main.addEventListener('click', e => {
      const b = e.target.closest('[data-goto-last]');
      if (!b) return;
      const i = +b.dataset.gotoLast, mY = state.model.dates[i].slice(3), d = state.model.dates;
      setRange(d.findIndex(x => x.slice(3) === mY), i);
    });
    const tut = $('tutorial');
    $('cfgHelp').addEventListener('click', () => tut.showModal());
    $('tutClose').addEventListener('click', () => tut.close());
    $('tutDone').addEventListener('click', () => tut.close());
    tut.addEventListener('click', e => { if (e.target === tut) tut.close(); });
    $('demoConfigure').addEventListener('click', openSettings);
    // Login Google: depois de entrar ou sair, recarrega a tela para ler (ou largar) os dados com a conta certa.
    $('authSignIn').addEventListener('click', async () => {
      $('authSignIn').disabled = true;
      msg('Continue o login no navegador…', true);
      try { await window.auth.signIn(); msg('Login concluído. Atualizando…', true); setTimeout(() => location.reload(), 600); }
      catch (err) { msg(cleanErr(err), false); }
      finally { $('authSignIn').disabled = false; }
    });
    $('authSignOut').addEventListener('click', async () => {
      try { await window.auth.signOut(); LS.set('demo', ''); location.reload(); }
      catch (err) { msg(cleanErr(err), false); }
    });
    $('cfgTest').addEventListener('click', async () => {
      const y = $('cfgYear').value;
      const keys = Object.keys(draft).filter(k => k.startsWith(y + '-')).sort();
      if (!keys.length) return msg(`Nenhum link preenchido em ${y}.`, false);
      const tests = {};
      keys.forEach(k => { tests[k] = { testing: true }; });
      drawMonths(tests);
      msg(`Testando ${keys.length} planilha(s)…`, true);
      let ok = 0;
      for (const k of keys) {
        try {
          const data = await fetchOne(draft[k]);
          const m = window.buildModel(data);
          const months = [...new Set(m.dates.map(d => d.slice(6) + '-' + d.slice(3, 5)))];
          const miss = data.missingSheets || [];
          tests[k] = { ok: true, name: data.spreadsheet, days: m.dates.length,
            warn: !m.dates.length ? 'nenhuma data encontrada' : !months.includes(k) ? `os dados são de ${months.map(monthName).join(', ')}`
              : miss.length ? `guias não encontradas: ${miss.join(', ')}` : '' };
          ok++;
        } catch (err) { tests[k] = { ok: false, error: err.message }; }
        $(`st-${k}`).innerHTML = monthStatus(k, tests[k]);
      }
      msg(`${ok} de ${keys.length} planilha(s) conectada(s)${ok < keys.length ? ' — veja os erros ao lado de cada mês.' : '. Clique em Salvar e atualizar.'}`, ok === keys.length);
    });
    $('cfgSave').addEventListener('click', async () => {
      if (!Object.keys(draft).length) return msg('Informe o link de pelo menos um mês.', false);
      await api.saveConfig({ months: draft });
      LS.set('demo', '');
      dlg.close(); refresh();
    });
    $('cfgReloadAll').addEventListener('click', async () => {
      if (api && Object.keys(draft).length) await api.saveConfig({ months: draft });
      if (api && api.cacheClear) await api.cacheClear();
      LS.set('demo', '');
      dlg.close(); refresh({ full: true });
    });
    $('cfgDemo').addEventListener('click', () => { LS.set('demo', '1'); dlg.close(); refresh(); });
  }

  // Nome de quem usa o app (pedido na primeira gravação na planilha-base).
  if (window.Base) {
    window.Base.setAskUser(() => new Promise(resolve => {
      const dlg = $('userDlg');
      $('userName').value = '';
      const done = () => { const v = $('userName').value.trim(); if (!v) return; dlg.close(); resolve(v); };
      $('userForm').onsubmit = e => { e.preventDefault(); done(); };
      dlg.oncancel = e => e.preventDefault();
      dlg.showModal();
      setTimeout(() => $('userName').focus(), 50);
    }));
  }

  // Cards de indicadores: distribui em linhas equilibradas conforme a largura disponível
  // (ex.: 6 cards onde cabem 5 viram 3 + 3, em vez de 5 + 1 com espaço sobrando).
  function balanceKpis() {
    document.querySelectorAll('.kpis:not(.au-kpis)').forEach(el => {
      const n = el.children.length;
      if (!n || !el.clientWidth) return;
      const gap = parseFloat(getComputedStyle(el).columnGap) || 12;
      const min = window.innerWidth <= 640 ? 150 : 190;
      const fit = Math.max(1, Math.min(n, Math.floor((el.clientWidth + gap) / (min + gap))));
      const perRow = Math.ceil(n / Math.ceil(n / fit));
      const tpl = `repeat(${perRow}, minmax(0, 1fr))`;
      if (el.style.gridTemplateColumns !== tpl) el.style.gridTemplateColumns = tpl;
    });
    // Valor maior que o card (ex.: "285,5k / 160,6k"): diminui a fonte até caber (mínimo 14 px) em vez de cortar.
    document.querySelectorAll('.kpi-value').forEach(v => {
      v.style.fontSize = '';
      if (v.scrollWidth <= v.clientWidth + 1) return;
      const fs = parseFloat(getComputedStyle(v).fontSize);
      v.style.fontSize = `${Math.max(14, Math.floor(fs * v.clientWidth / v.scrollWidth))}px`;
    });
  }
  // No máximo uma vez por quadro, sem reiniciar a espera (as animações dos gráficos não atrasam o ajuste).
  let balQueued = false;
  const queueBalance = () => { if (balQueued) return; balQueued = true; requestAnimationFrame(() => { balQueued = false; balanceKpis(); }); };
  new MutationObserver(queueBalance).observe(main, { childList: true, subtree: true });

  // Setas ‹ › ao lado de todo campo de data das telas: muda um dia sem abrir o calendário (dispara "change", como se
  // a pessoa tivesse escolhido no calendário). Respeita o mínimo e o máximo do campo.
  const dayShift = (iso, d) => { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
  function decorateDates() {
    main.querySelectorAll('input[type="date"]:not([data-step]):not(#lcDate)').forEach(inp => {
      inp.dataset.step = '1';
      const mk = (dir, txt) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'date-step'; b.textContent = txt; b.dataset.dir = dir;
        b.title = dir < 0 ? 'Dia anterior' : 'Próximo dia'; b.setAttribute('aria-label', b.title); return b; };
      inp.before(mk(-1, '‹')); inp.after(mk(1, '›'));
    });
  }
  new MutationObserver(decorateDates).observe(main, { childList: true, subtree: true });
  main.addEventListener('click', e => {
    const b = e.target.closest('.date-step');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const inp = +b.dataset.dir < 0 ? b.nextElementSibling : b.previousElementSibling;
    if (!inp || !inp.value) return;
    let v = dayShift(inp.value, +b.dataset.dir);
    if (inp.max && v > inp.max) return;
    if (inp.min && v < inp.min) return;
    inp.value = v;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  }, true);
  window.addEventListener('resize', queueBalance);
  if (window.ResizeObserver) new ResizeObserver(queueBalance).observe(main);

  // Ao abrir: sem login Google (e fora do modo de exemplo escolhido pelo usuário), já pede o login.
  async function loginGate() {
    if (!window.auth || LS.get('demo', '') === '1') return;
    let st;
    try { st = await window.auth.getState(); } catch (e) { return; }
    if (!st || st.signedIn) return;
    const gate = $('loginGate');
    const say = (t, ok) => { $('loginMsg').textContent = t; $('loginMsg').className = 'settings-msg ' + (t ? (ok ? 'ok' : 'err') : ''); };
    gate.addEventListener('cancel', e => e.preventDefault());   // Esc não fecha: é preciso entrar ou escolher "Agora não"
    $('loginGo').addEventListener('click', async () => {
      $('loginGo').disabled = true;
      say('Continue o login no navegador…', true);
      try { await window.auth.signIn(); say('Login concluído. Carregando os dados…', true); setTimeout(() => location.reload(), 600); }
      catch (err) { say(cleanErr(err), false); $('loginGo').disabled = false; }
    });
    $('loginSkip').addEventListener('click', () => gate.close());
    gate.showModal();
  }

  (async () => {
    // Modo registro que ficou aberto: cobre a tela desde o início (os dados não aparecem enquanto o app carrega).
    const kioskCover = window.Piso && window.Piso.kioskPending && window.Piso.kioskPending() ? (() => {
      const c = document.createElement('div');
      c.className = 'kiosk kiosk-wait';
      c.innerHTML = '<div class="kiosk-body"><div class="kiosk-lbl">Abrindo o modo registro…</div></div>';
      document.body.appendChild(c); document.body.classList.add('kiosk-on');
      if (api && api.setFullscreen) api.setFullscreen(true).catch(() => {});
      return c;
    })() : null;
    bootMsg('Abrindo…');
    // Multi-hub: lê a planilha Central (usuário, hub e configuração do hub). Quem já abriu o app antes neste aparelho, com a
    // mesma conta, não espera: a tela monta com a cópia guardada e a Central é lida por trás (no máximo 3 s de espera).
    const CT = window.Central;
    if (CT && CT.on()) {
      bootMsg('Conferindo o seu acesso (planilha Central)…');
      let st = null;
      try { st = window.auth ? await window.auth.getState() : null; } catch (e) { st = null; }
      const fast = CT.hasCache() && st && st.signedIn && String(st.email || '').toLowerCase() === CT.email();
      const before = CT.state();
      const endC = window.AppLog ? window.AppLog.timer('central', 'Ler a planilha Central') : () => {};
      const initP = CT.init().then(r => {
        endC();
        if (CT.state() === 'error' && window.AppLog) window.AppLog.error('falha', `Planilha Central: ${CT.error()}`);
        return r;
      });
      const r = fast ? await Promise.race([initP, new Promise(res => setTimeout(() => res(null), 3000))]) : await initP;
      if (r && r.reload) { location.reload(); return; }
      // A Central terminou depois: se o acesso mudou (liberado, desativado, outro hub), reabre com o que vale agora.
      if (!r) initP.then(r2 => { if (r2.reload || CT.state() !== before) location.reload(); }).catch(() => {});
    }
    bind();
    $('appVersion').textContent = window.APP_VERSION || '—';
    window.Updater.start();
    setAuto();
    refresh({ silent: true }).then(() => {
      if (accessBlock()) { if (kioskCover) { kioskCover.remove(); document.body.classList.remove('kiosk-on'); } return; }
      // Modo registro (Erros de piso) que ficou aberto: reabre direto nele, em tela cheia, sem tutorial.
      if (kioskCover) {
        selectTab('erros');
        if (!window.Piso.restoreKiosk(pisoCtx, kioskCover)) kioskCover.innerHTML = '<div class="kiosk-body"><div class="kiosk-lbl">Não foi possível abrir o modo registro (sem conexão com a planilha).</div><button class="kiosk-save" onclick="location.reload()">Tentar de novo</button></div>';
        return;
      }
      window.Tour.autoStart();
    });
    loginGate();
  })();
})();
