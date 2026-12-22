// Acesso ao Google Sheets: UMA implementação para as duas pontes (antes copiada em electron/main.js e js/mobile-api.js).
// - Guias e colunas das planilhas (BASE_TABS, CENTRAL_TABS) e o que a leitura normal traz (BASE_READ).
// - Planilhas antigas que o app só lê (READ_ONLY_SHEETS): qualquer gravação nelas é recusada aqui.
// - Chamadas com tempo limite e novas tentativas (httpFetch) e mensagens de erro em português.
// Quem usa passa o transporte: create({ fetch, getToken, email, where }). No computador roda no processo principal
// (Node, require); no celular, na tela (window.SheetsCore), antes de js/mobile-api.js.
const SheetsCore = (() => {
  // ---------- Login Google (o mesmo projeto do Google Cloud nas duas plataformas) ----------
  const OAUTH = {
    AUTH_URL: 'https://accounts.google.com/o/oauth2/v2/auth',
    TOKEN_URL: 'https://oauth2.googleapis.com/token',
    REVOKE_URL: 'https://oauth2.googleapis.com/revoke',
    SCOPES: 'https://www.googleapis.com/auth/spreadsheets openid email',
  };

  // ---------- Guias da planilha de dados do hub ----------
  // Colunas novas SEMPRE no fim: as linhas antigas continuam válidas e ensureTabs reescreve o cabeçalho sozinho.
  // Mudou algo aqui: suba a versão do app (o cabeçalho é conferido 1 vez por dia por versão) e atualize a DOCUMENTACAO.md.
  const BASE_TABS = {
    Reports: ['Data', 'Report', 'Usuário', 'Gravado em', 'Aparelho', 'Campos alterados', 'Alterações (JSON)'],
    // Audit: só o resumo calculado de cada importação (sem as linhas do CSV).
    Audit: ['Data', 'Turno', 'Arquivo', 'Status', 'Usuário', 'Gravado em', 'Import ID', 'ATs', 'Pedidos', 'Missing', '% Missing',
      'Missorted', 'ATs com missing', 'Tempo médio (min)', 'ATs acima da meta', 'Início', 'Fim', 'Operadores', 'Resumo (JSON 1)', 'Resumo (JSON 2)', 'Resumo (JSON 3)'],
    // Parcel: resultado do rastreio de cada dia (um salvamento por linha; vale o mais recente do dia).
    Parcel: ['Data', 'Status', 'Usuário', 'Gravado em', 'Aparelho', 'Pacotes', 'Com AT', 'Sem AT', 'Avarias', 'Outro XPT', 'Operadores', 'Resultado (JSON 1)', 'Resultado (JSON 2)', 'Resultado (JSON 3)', 'Resultado (JSON 4)', 'Resultado (JSON 5)'],
    // Mapa de piso: quem está em cada função, por dia e turno (com as mudanças durante o turno). Vale o salvamento mais recente.
    MapaPiso: ['Data', 'Turno', 'Status', 'Usuário', 'Gravado em', 'Aparelho', 'Mudanças', 'Pessoas', 'Mapa (JSON 1)', 'Mapa (JSON 2)', 'Mapa (JSON 3)', 'Mapa (JSON 4)', 'Mapa (JSON 5)'],
    // Erros de piso (sorting / etiquetagem) registrados durante a operação, com os responsáveis. Vale a linha mais recente de cada ID.
    ErrosPiso: ['ID', 'Data', 'Turno', 'Tipo', 'Código', 'Rota / letra', 'Horário', 'Responsáveis', 'Status', 'Usuário', 'Gravado em', 'Aparelho', 'Detalhe (JSON)', 'Categoria', 'Operador SPX (recebedor)', 'Etiquetador', 'Observação'],
    // Recebimento por hora (painel de produtividade do SPX) e a meta do turno. Vale o salvamento mais recente do dia/turno.
    RecebimentoHora: ['Data', 'Turno', 'Status', 'Usuário', 'Gravado em', 'Aparelho', 'Início', 'A receber', 'Recebido', 'Ritmo (pac/h)', 'Previsão de término', 'Operadores', 'Resultado (JSON 1)', 'Resultado (JSON 2)'],
    // Registro de erros e alertas do app (falhas, lentidão), enviado de tempos em tempos por cada aparelho.
    Logs: ['Quando', 'Nível', 'Tipo', 'Mensagem', 'Duração (ms)', 'Tela', 'Usuário', 'Versão', 'Aparelho', 'Vezes', 'Detalhe'],
    // Validação das rotas noshow do Audit de gestão: confirmado ou erro (não conta como noshow). Vale a mais recente de cada AT.
    NoShow: ['Data', 'Turno', 'AT', 'Validação', 'Observação', 'Usuário', 'Gravado em'],
    // Indicadores do dia (o que antes vinha das planilhas mensais): uma linha por dia e indicador; vale a mais recente.
    Indicadores: ['Data', 'Indicador', 'Valor', 'Status', 'Usuário', 'Gravado em', 'Origem'],
    // HSE do mês (pessoas, checklists, ginástica, DDS e links), em JSON; vale o salvamento mais recente do mês.
    HSE: ['Mês', 'Status', 'Usuário', 'Gravado em', 'Origem', 'HSE (JSON 1)', 'HSE (JSON 2)', 'HSE (JSON 3)'],
    // Avarias: cada ocorrência (BR, origem, tipo, setor, quem recebeu no hub) e a tratativa. Vale a linha mais recente de cada ID.
    Avarias: ['ID', 'Data', 'BR', 'Origem', 'Tipo', 'Setor', 'Observação', 'Responsável (recebeu no hub)', 'Recebido em', 'Tratativa', 'Ação tomada', 'Evidência', 'Status', 'Usuário', 'Gravado em', 'Aparelho', 'Detalhe (JSON)'],
    // Reuniões: apresentações montadas na tela Reuniões (indicadores e período padrão). Vale a linha mais recente de cada ID.
    Reunioes: ['ID', 'Nome', 'Status', 'Usuário', 'Gravado em', 'Configuração (JSON 1)', 'Configuração (JSON 2)'],
  };
  // Leitura normal (baseRead): chave no resultado, guia e colunas lidas. Guia nova que a tela usa: acrescente aqui.
  const BASE_READ = [
    ['reports', 'Reports', 'G'], ['audit', 'Audit', 'U'], ['parcel', 'Parcel', 'P'], ['mapa', 'MapaPiso', 'M'],
    ['erros', 'ErrosPiso', 'M'], ['receb', 'RecebimentoHora', 'N'], ['avarias', 'Avarias', 'Q'], ['indicadores', 'Indicadores', 'G'],
    ['hse', 'HSE', 'H'], ['noshow', 'NoShow', 'G'], ['reunioes', 'Reunioes', 'G'],
  ];

  // ---------- Planilha Central (multi-hub): usuários, hubs e arquivos de dados de cada hub ----------
  // Só cadastro: os dados da operação ficam na planilha de cada hub. Vale a linha mais recente de cada chave
  // (Usuarios: e-mail · Hubs: ID · Arquivos: hub + ano). Leitura para todos; gravação só para os admins (compartilhamento).
  const CENTRAL_TABS = {
    Usuarios: ['E-mail', 'Nome', 'Papel', 'Hubs', 'Status', 'Atualizado por', 'Atualizado em'],
    Hubs: ['ID', 'Nome', 'Cidade', 'Status', 'Atualizado por', 'Atualizado em', 'Configuração (JSON)'],
    Arquivos: ['Hub', 'Ano', 'Planilha de dados', 'Status', 'Atualizado por', 'Atualizado em'],
  };

  // Planilhas atuais do time (planilha-base antiga e planilhas mensais): o app só LÊ. Nunca remova IDs daqui.
  const READ_ONLY_SHEETS = new Set(['10e4zgv7kzpx8L4Gbx1TJUgmnBr3-ccSm_ty_JXvByIU', '1NkE0vyBZBztc6BnEppSfGD40nN-JTsQdfMHfPvfsCac', '1bS4L0tZ1UmbFN27RDyCaTRvvfrQsLaqDtdytbf9VzuU', '1lzYnReuKdwJ107eB7F9zNOWtOPZrNBrscuLFrZZCs7k', '1hsO3OzMM8v4xWIO_CRwTRQ0y6EG1ZWzchxR-guFKJQU', '1HZ67FxxF3OBIY45PiCy64lk79Gsh8RmsQ_wI1F0hNQU', '1R5iGLhMuze9sLy6yqtUgFWTnxpTnGcZy-CmCo9xDvjc', '1CnMff3cP7xQQpyxvGcXZrKSrgmm1IwLagi-LDG4s_gg']);

  // ---------- Rede ----------
  // Cada tentativa tem limite de tempo (a leitura da resposta também conta): sem isso o app podia ficar carregando para
  // sempre com internet ruim. Cota do Google (429) ou instabilidade (500/502/503): até 3 novas tentativas, esperando
  // 1 s, 2 s e 4 s mais um pouco de acaso (para os aparelhos não tentarem todos juntos). Tempo esgotado ou queda de
  // conexão: até 2 novas tentativas.
  const NET_TIMEOUT_MS = 45000;
  const READ_ALL_TIMEOUT_MS = 120000;   // leituras grandes (planilha do hub inteira)
  const RETRY_STATUS = [429, 500, 502, 503];
  const ROWS_TAB_MAX = 2000;            // baseReadTab (ex.: Logs): só as últimas linhas
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
  const ID_RE = /^[a-zA-Z0-9-_]{20,}$/;

  /** ID da planilha a partir do link (ou do próprio ID); inválido devolve ''. */
  function spreadsheetId(input) {
    const s = String(input || '').trim();
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (m) return m[1];
    return ID_RE.test(s) ? s : '';
  }
  /** Recusa gravação nas planilhas só de leitura (READ_ONLY_SHEETS). */
  const writable = id => { if (READ_ONLY_SHEETS.has(String(id))) throw new Error('Esta planilha é só leitura no app (dados atuais).'); return id; };
  const q = tab => encodeURIComponent(`'${tab}'`);
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /**
   * Cria o acesso ao Sheets com o transporte da plataforma.
   * opts.fetch(url, init): fetch do Node (computador) ou do WebView (celular).
   * opts.getToken(): token de acesso válido do Google. opts.email(): e-mail logado (para a mensagem de permissão).
   * opts.where: 'do computador' | 'do aparelho' (texto da mensagem sem internet).
   */
  function create(opts) {
    const doFetch = opts.fetch, getToken = opts.getToken, email = opts.email || (() => ''), where = opts.where || 'do aparelho';

    // Resposta já lida (texto), para o limite de tempo valer também para o corpo: { ok, status, text(), json() }.
    async function httpFetch(url, init, timeoutMs = NET_TIMEOUT_MS) {
      for (let k = 0; ; k++) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let timer, timedOut = false;
        const limit = new Promise((_, rej) => { timer = setTimeout(() => { timedOut = true; if (ctrl) ctrl.abort(); rej(new Error('timeout')); }, timeoutMs); });
        try {
          const res = await Promise.race([(async () => {
            const r = await doFetch(url, { ...init, ...(ctrl ? { signal: ctrl.signal } : {}) });
            return { status: r.status, ok: r.ok, body: await r.text() };
          })(), limit]);
          clearTimeout(timer);
          if (!RETRY_STATUS.includes(res.status) || k >= 3) {
            return { ok: res.ok, status: res.status, text: async () => res.body, json: async () => JSON.parse(res.body) };
          }
        } catch (e) {
          clearTimeout(timer);
          if (k >= 2) throw new Error(timedOut ? 'O Google demorou demais para responder (internet lenta). Tente de novo.' : `Sem conexão com o Google. Verifique a internet ${where}.`);
        }
        await sleep(1000 * 2 ** k + Math.random() * 1000);
      }
    }

    async function sheetsGet(url, timeoutMs) {
      const res = await httpFetch(url, { headers: { Authorization: 'Bearer ' + await getToken() } }, timeoutMs);
      const body = await res.json().catch(() => ({}));
      if (res.ok) return body;
      const msg = (body.error && body.error.message) || '';
      if (res.status === 401) throw new Error('O login do Google expirou. Entre de novo em ⚙ Conectar planilhas.');
      if (res.status === 403) {
        if (/has not been used|is disabled/i.test(msg)) throw new Error('A "Google Sheets API" não está ativada no projeto do Google Cloud do app. Ative em console.cloud.google.com → APIs e serviços.');
        throw new Error(`Sem permissão. Peça para compartilharem a planilha com a sua conta (${(await email()) || 'conta Google conectada'}).`);
      }
      if (res.status === 429) throw new Error('O Google limitou as consultas agora (muitos acessos ao mesmo tempo). Tente de novo em 1 minuto.');
      if (res.status === 404) throw new Error('Planilha não encontrada. Confira o link da planilha nas configurações.');
      throw new Error('Erro da API do Google: ' + (msg || res.status));
    }

    async function sheetsSend(method, url, body) {
      const res = await httpFetch(url, { method, headers: { Authorization: 'Bearer ' + await getToken(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (res.ok) return out;
      if (res.status === 403) throw new Error(`Sem permissão para gravar. Peça para compartilharem a planilha-base como EDITOR com a sua conta (${(await email()) || 'conta Google conectada'}).`);
      if (res.status === 429) throw new Error('O Google limitou as gravações agora (muitos acessos ao mesmo tempo). O app tenta de novo sozinho.');
      if (res.status === 404) throw new Error('Planilha-base não encontrada. Confira o link em js/config.js (BASE_SHEET_URL).');
      throw new Error('Erro ao gravar na planilha-base: ' + ((out.error && out.error.message) || res.status));
    }

    const urlOf = id => {
      if (!ID_RE.test(String(id || ''))) throw new Error('Link da planilha-base inválido.');
      return `${SHEETS}/${id}`;
    };
    const values = (data, k) => ((data.valueRanges || [])[k] || {}).values || [];

    /** Cria as guias que faltarem (com cabeçalho) e atualiza o cabeçalho das que ganharam colunas. */
    async function ensureTabs(id, TABS) {
      writable(id);
      const base = urlOf(id);
      const meta = await sheetsGet(`${base}?fields=properties.title,sheets.properties.title`);
      const have = (meta.sheets || []).map(x => x.properties.title);
      const missing = Object.keys(TABS).filter(t => !have.includes(t));
      if (missing.length) {
        await sheetsSend('POST', `${base}:batchUpdate`, { requests: missing.map(title => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) });
        for (const t of missing) await sheetsSend('PUT', `${base}/values/${q(t)}!A1?valueInputOption=RAW`, { values: [TABS[t]] });
      }
      const old = Object.keys(TABS).filter(t => have.includes(t));
      if (old.length) {
        const heads = await sheetsGet(`${base}/values:batchGet?${old.map(t => `ranges=${q(t)}!1:1`).join('&')}`);
        for (const [k, t] of old.entries()) {
          const cur = (values(heads, k)[0] || []).map(String);
          if (cur.join('|') !== TABS[t].join('|')) await sheetsSend('PUT', `${base}/values/${q(t)}!A1?valueInputOption=RAW`, { values: [TABS[t]] });
        }
      }
      return { title: meta.properties.title, created: missing };
    }

    /** Cria uma planilha de dados nova (no Drive de quem pediu), já com todas as guias do app e os cabeçalhos. */
    async function baseCreate(title) {
      const t = String(title || '').trim().slice(0, 200);
      if (!t) throw new Error('Informe o nome da planilha.');
      const tabs = Object.keys(BASE_TABS);
      const out = await sheetsSend('POST', SHEETS, {
        properties: { title: t, locale: 'pt_BR', timeZone: 'America/Sao_Paulo' },
        sheets: tabs.map(title => ({ properties: { title, gridProperties: { frozenRowCount: 1 } } })),
      });
      await sheetsSend('POST', `${urlOf(out.spreadsheetId)}/values:batchUpdate`, {
        valueInputOption: 'RAW', data: tabs.map(tab => ({ range: `'${tab}'!A1`, values: [BASE_TABS[tab]] })),
      });
      return { id: out.spreadsheetId, url: out.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${out.spreadsheetId}/edit`, title: t };
    }

    /** Leitura normal da planilha do hub (guias de BASE_READ) -> { reports: linhas, audit: linhas, … }. */
    async function baseRead(id) {
      const ranges = BASE_READ.map(([, tab, col]) => `ranges=${q(tab)}!A2:${col}`).join('&');
      const data = await sheetsGet(`${urlOf(id)}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`, READ_ALL_TIMEOUT_MS);
      return Object.fromEntries(BASE_READ.map(([key], k) => [key, values(data, k)]));
    }
    /** Todas as colunas de todas as guias do app que existirem (só leitura; usado na migração): { title, tabs }. */
    async function baseReadAll(id) {
      const meta = await sheetsGet(`${urlOf(id)}?fields=properties.title,sheets.properties.title`);
      const tabs = (meta.sheets || []).map(x => x.properties.title).filter(t => BASE_TABS[t]);
      if (!tabs.length) return { title: meta.properties.title, tabs: {} };
      const data = await sheetsGet(`${urlOf(id)}/values:batchGet?${tabs.map(t => `ranges=${q(t)}!A2:ZZ`).join('&')}&valueRenderOption=UNFORMATTED_VALUE`, READ_ALL_TIMEOUT_MS);
      return { title: meta.properties.title, tabs: Object.fromEntries(tabs.map((t, k) => [t, values(data, k)])) };
    }
    /** Últimas linhas de uma guia do app (ex.: Logs), só leitura. */
    async function baseReadTab(id, tab) {
      if (!BASE_TABS[tab]) throw new Error('Guia inválida.');
      const data = await sheetsGet(`${urlOf(id)}/values/${q(tab)}!A2:Z?valueRenderOption=UNFORMATTED_VALUE`);
      return (data.values || []).slice(-ROWS_TAB_MAX);
    }
    // Acrescenta linhas ao fim de uma guia (nunca reescreve: a planilha é só de acréscimos).
    const appendTo = TABS => async (id, tab, rows) => {
      writable(id);
      if (!TABS[tab]) throw new Error('Guia inválida.');
      if (!Array.isArray(rows) || !rows.length) return true;
      await sheetsSend('POST', `${urlOf(id)}/values/${q(tab)}!A1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows });
      return true;
    };
    /** Lê as guias da Central -> { Usuarios: linhas, Hubs: linhas, Arquivos: linhas }. */
    async function centralRead(id) {
      const tabs = Object.keys(CENTRAL_TABS);
      const data = await sheetsGet(`${urlOf(id)}/values:batchGet?${tabs.map(t => `ranges=${q(t)}!A2:Z`).join('&')}&valueRenderOption=UNFORMATTED_VALUE`);
      return Object.fromEntries(tabs.map((t, k) => [t, values(data, k)]));
    }
    /** Modo antigo: guias de uma planilha mensal (valores formatados) -> { spreadsheet, updatedAt, sheets, missingSheets }. */
    async function fetchSheets(id, wanted) {
      if (!id) throw new Error('Informe o link da planilha nas configurações.');
      const base = `${SHEETS}/${id}`;
      const meta = await sheetsGet(`${base}?fields=properties.title,sheets.properties.title`);
      const existing = (meta.sheets || []).map(s => s.properties.title);
      const names = wanted && wanted.length ? existing.filter(n => wanted.includes(n)) : existing;
      const out = { spreadsheet: meta.properties.title, updatedAt: new Date().toISOString(), sheets: {}, missingSheets: (wanted || []).filter(n => !existing.includes(n)) };
      if (!names.length) return out;
      const qs = names.map(n => 'ranges=' + encodeURIComponent(`'${n.replace(/'/g, "''")}'`)).join('&');
      const data = await sheetsGet(`${base}/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`);
      (data.valueRanges || []).forEach((vr, i) => { out.sheets[names[i]] = vr.values || []; });
      return out;
    }

    return {
      httpFetch, fetchSheets,
      baseEnsure: id => ensureTabs(id, BASE_TABS), baseCreate, baseRead, baseReadAll, baseReadTab, baseAppend: appendTo(BASE_TABS),
      centralEnsure: id => ensureTabs(id, CENTRAL_TABS), centralRead, centralAppend: appendTo(CENTRAL_TABS),
    };
  }

  return { OAUTH, BASE_TABS, BASE_READ, CENTRAL_TABS, READ_ONLY_SHEETS, NET_TIMEOUT_MS, spreadsheetId, writable, create };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SheetsCore;
else window.SheetsCore = SheetsCore;
