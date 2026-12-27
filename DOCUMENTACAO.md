# Documentação técnica — Dashboard HUB

Mapa do código e das regras de negócio. Serve para saber **onde mexer e o que respeitar** antes de qualquer mudança,
sem precisar reler o código todo. Quando mudar uma regra, atualize a seção correspondente aqui.

> Manual de uso (para o time): [docs/MANUAL.pt-BR.md](docs/MANUAL.pt-BR.md) · Publicação: [DEPLOY.md](DEPLOY.md) ·
> Visão geral em inglês: [README.md](README.md)

**Como usar**: comece pelo índice **"Onde mudar X"** (seção 12). Ele aponta a seção e o arquivo/função. Constantes com
valores exatos estão na seção 11, e os riscos conhecidos na seção 10. O que não foi possível confirmar no código está
marcado **(a verificar)**. Versão documentada: **2.0.10** (dezembro/2026).

| Seção | Conteúdo |
|---|---|
| 0 | Regras de ouro |
| 1 | Visão geral e fluxo de ponta a ponta |
| 2 | Arquivos (linhas e papel) e camadas |
| 3 | Build, versão e publicação |
| 4 | Plataforma, persistência, entidades/estados, serviços externos, segurança |
| 5 | Núcleo de dados (Central, Base, Modelo) |
| 6 | Casca do app (abertura, carga, período, menu) |
| 7 | Telas e regras de negócio |
| 8–9 | Módulos de apoio, testes, scripts e convenções |
| 10 | Duplicações e pontos de atenção |
| 11 | Tabela de constantes |
| 12 | Índice "Onde mudar X" |

---

## 0. Regras de ouro (não quebrar)

1. **Planilhas antigas são só leitura.** A planilha-base antiga e as planilhas mensais estão na lista `READ_ONLY_SHEETS`,
   duplicada em [electron/main.js](electron/main.js) e [js/mobile-api.js](js/mobile-api.js). Qualquer gravação nelas é
   recusada (`writable(id)`). Nunca remover IDs dessa lista.
2. **Nada é apagado na planilha.** Todo armazenamento é *append-only*: cada salvamento é uma linha nova e **vale a
   mais recente de cada chave**. "Excluir" = gravar uma linha nova com `Status = excluido`.
3. **Credenciais fora do git:** `google-oauth.local.json`, `electron/credentials/*`, chaves de assinatura do APK.
4. **Sessão do SPX só na memória** (desktop: processo principal; celular: JS). Nunca gravar em disco, log ou planilha.
   As assinaturas `x-sap-*` do cURL nunca são reaproveitadas; ritmo e tentativas na seção 7.5.
5. **Mesma interface em todas as plataformas:** a tela só fala com `window.hubApi` / `window.auth`. Toda função nova
   na ponte precisa existir em **dois lugares**: [electron/preload.js](electron/preload.js) (+ handler em
   `electron/main.js`) **e** [js/mobile-api.js](js/mobile-api.js).
6. **Guias e colunas da planilha do hub** (`BASE_TABS`, `BASE_READ`) e da Central (`CENTRAL_TABS`) ficam num lugar só:
   [js/sheets-core.js](js/sheets-core.js), usado pelo computador e pelo celular. Acrescente colunas sempre **no fim**
   (as linhas antigas continuam válidas; `ensureTabs` reescreve o cabeçalho sozinho).
   Datas, fuso, turnos, preferências do aparelho, textos e CSV: [js/util.js](js/util.js) (`window.Util`). Antes de
   criar um helper numa tela, procure lá.
7. Fuso horário fixo: **America/Sao_Paulo (UTC−3, sem horário de verão)**. Datas internas em ISO `AAAA-MM-DD`.
8. Textos de interface em português; o app é usado no chão do hub (linguagem simples).

---

## 1. Visão geral

App de operação de um hub de última milha (Shopee Xpress, HUB LGO 03 – Anápolis), agora multi-hub.

| Plataforma | Como roda | Ponte com o sistema |
|---|---|---|
| Windows / Linux | Electron ([electron/](electron/)) | `electron/preload.js` → IPC → `electron/main.js` |
| Android (iOS possível) | Capacitor ([android/](android/), `mobile/www` gerado) | [js/mobile-api.js](js/mobile-api.js) (mesma API) |
| Navegador (dev) | `node scripts/serve.js` → http://127.0.0.1:8080 | nenhuma: só **modo demonstração** |

- **Sem servidor próprio.** Cada aparelho fala direto com a API do Google Sheets com o login Google da pessoa
  (OAuth). Acesso = compartilhamento da planilha + papel dentro do app.
- **Banco de dados = Google Sheets**:
  - **Planilha Central** (uma só): usuários, hubs, arquivos de dados ([js/central.js](js/central.js)).
  - **Planilha de dados do hub** (uma por hub por ano): toda a operação ([js/base.js](js/base.js)).
  - **Planilhas mensais antigas**: só leitura; com a Central ligada, servem só para importação.
- **SPX** (sistema web da transportadora): rastreio, AT, produtividade por hora — com a sessão que o usuário cola
  (cURL). Lógica em [js/parcel-spx.js](js/parcel-spx.js).
- UI em JavaScript puro (sem framework), Chart.js para gráficos, SVG à mão em gráficos pequenos.

### Ordem de carga dos scripts ([index.html](index.html))

`chart.umd.js → version → config → applog → parser → sample-data → model → charts → central → base → audit →
ui-confirm → help → spx-session → estrat → parcel-core → parcel-dash → parcel → avarias-dash → avarias → reports →
piso-dash → piso → receb → updater → admin →
regional-core → regional → regional-views → consol → hselanc → lanc → reunioes → tour → visao-dash → app`

No celular, `scripts/build-mobile.js` injeta logo depois de `config.js`: `oauth-config.js` (gerado), `parcel-spx.js`,
`mobile-api.js`. Cada módulo é um IIFE que expõe um objeto global (`window.Base`, `window.Central`, `window.Piso`…).
`js/app.js` é o último: monta menu, filtros e chama o `render(ctx)` de cada tela.

### 1.1 Fluxo de ponta a ponta

1. **Abrir o app** → `index.html` carrega os scripts na ordem acima. `theme-init.js` aplica o tema e o `boot()` do central.js (roda ao carregar o script)
   aplica a cópia da Central guardada no aparelho. `app.js` (fim do arquivo) mostra as etapas (`bootMsg`).
2. **Login** → `window.auth.getState()`. Sem login, `loginGate()` pede "Entrar com Google" (desktop:
   `electron/googleAuth.js`; celular: `js/mobile-api.js`).
3. **Acesso** → `Central.init()` lê a Central: cadastra quem é novo (Analista, sem hub) e calcula o estado
   (`nouser/inactive/nohub/nofile/ok`). Se o estado não for `ok`, aparece a tela de acesso, que confere de novo a cada 20 s
   (`waitAccess`). Com `ok`, `applyConfig` aplica a configuração do hub em `APP_CONFIG`.
4. **Dados** → `fetchData()`: `Base.loadCached()` (cópia local da mesma conta) e, em seguida, `Base.load(true)` lê a
   planilha do hub (`hubApi.baseRead`). `applyData` monta os Maps em memória ("vale a linha mais recente"), e
   `Base.indicadoresModel()` vira o `state.model` dos dashboards.
5. **Tela** → o menu (`TABS`) chama `render(ctx)` do módulo. Cada tela lê do `Base`/modelo, do período (`ctx.range()`) e,
   quando precisa, do SPX (`hubApi.parcelTrack/parcelAt/spxWfm`, com sessão colada pelo usuário).
6. **Salvar** → o módulo chama `Base.xxxSave(...)`: a linha entra na memória na hora e na fila `hub.basePending`.
   `flush()` envia em lotes (`hubApi.baseAppend`). Sem rede, a fila fica e é reenviada depois.
7. **Atualizar** → automático a cada `AUTO_REFRESH_MIN`; o botão Atualizar relê a Central e os dados.
8. **Erros e lentidão** → `AppLog` registra; a cada 5 min envia à guia Logs do hub (Administração → Registros).

---

## 2. Arquivos e camadas

### 2.1 Tabela de arquivos (código versionado; linhas em dez/2026)

| Arquivo | Linhas | Papel |
|---|---:|---|
| **electron/** | | **Processo principal (desktop, Node)** |
| electron/main.js | 450 | Janela, Sheets API (`httpFetch`, `sheetsGet`), guias (`BASE_TABS`/`CENTRAL_TABS`), `READ_ONLY_SHEETS`, cache, logs, IPC |
| electron/preload.js | 64 | Expõe `window.hubApi`, `window.auth`, `window.updater` (contextBridge) |
| electron/googleAuth.js | 150 | Login Google (loopback + PKCE), token cifrado em `google-auth.bin` |
| electron/parcel.js | 39 | IPC do SPX (reusa js/parcel-spx.js) e envio pela rede do Chromium |
| electron/updater.js | 33 | electron-updater (GitHub Releases) |
| **js/ — plataforma** | | |
| js/mobile-api.js | 467 | Mesma API do preload no celular (Capacitor): OAuth, Sheets, arquivos, SPX |
| js/config.js | 85 | `APP_CONFIG` padrão (hub, metas, janelas, links, senha do kiosk) |
| js/version.js | 2 | **Gerado** por scripts/set-version.js |
| js/theme-init.js | 2 | Aplica o tema antes do CSS |
| **js/ — dados** | | |
| js/central.js | 305 | Central: usuários, papéis, hubs, arquivos, estados de acesso |
| js/base.js | 606 | Planilha do hub: leitura, fila, gravação, chunks, API por assunto |
| js/model.js | 276 | Modelo dos indicadores (`buildModel`, `modelFromRows`, `finishModel`, `MODEL_SERIES`) |
| js/parser.js | 199 | Leitura de planilha/CSV por rótulos (`Parser`) |
| js/sample-data.js | 315 | Dados fictícios do modo demonstração |
| **js/ — regras puras (rodam no Node)** | | |
| js/parcel-core.js | 280 | Regras do rastreio (missing, AT, avaria, recebimento, janela) |
| js/parcel-spx.js | 198 | Chamadas ao SPX, ritmo anti-robô, leitura do cURL |
| js/regional-core.js | 255 | Leitura das colagens dos painéis regionais |
| **js/ — casca e telas** | | |
| js/app.js | 1375 | Casca: abertura, menu, período, dashboards, TV, configurações |
| js/reports.js | 698 | Reports de turno |
| js/lanc.js | 368 | Lançar indicadores |
| js/hselanc.js | 193 | HSE do mês |
| js/receb.js | 428 | Recebimento por hora |
| js/piso.js | 1881 | Mapa de piso, rodízio, intervalos, Erros de piso, kiosk |
| js/parcel.js | 890 | Tela do Parcel |
| js/parcel-dash.js | 102 | Gráficos do Parcel (relatório, rastreio, histórico) |
| js/avarias-dash.js | 70 | Dashboard das Avarias |
| js/piso-dash.js | 131 | Dashboard do Mapa de piso |
| js/audit.js | 614 | Audit de gestão |
| js/avarias.js | 374 | Avarias |
| js/admin.js | 431 | Usuários e hubs |
| js/regional.js | 191 | Colar painéis regionais |
| js/regional-views.js | 465 | Telas dos painéis regionais |
| js/consol.js | 111 | Consolidado dos hubs |
| js/reunioes.js | 614 | Reuniões |
| **js/ — apoio** | | |
| js/charts.js | 160 | Chart.js, `esc`, `fmt` |
| js/visao-dash.js | 154 | Visão geral abaixo dos cards: metas dia a dia, gráficos, resumo por área |
| js/estrat.js | 211 | Estratificação dos dashboards: filtros por clique, tabela cruzada, rankings, período anterior |
| js/tour.js | 543 | Passo a passo guiado |
| js/help.js | 54 | "?" explicativos |
| js/updater.js | 121 | Janela de atualização (desktop e Android) |
| js/applog.js | 72 | Registro de erros e lentidão |
| js/spx-session.js | 59 | Botão/diálogo da sessão SPX |
| js/ui-confirm.js | 22 | Confirmação dentro do app |
| **Outros** | | |
| index.html | 364 | Estrutura, CSP, ordem dos scripts |
| css/style.css | 1641 | Todo o estilo |
| scripts/*.js | 88 | set-version, build-mobile, check-oauth, serve |
| test/*.test.js | 1018 | Testes (`node --test`) + test/fixtures/ |
| loadtest/ | 163 | k6 + mock da Sheets API (README, RESULTADOS) |
| android/ | — | Projeto Capacitor; código próprio só em `MainActivity.java` e `HubWindowPlugin.java` |
| ios/ | — | Projeto Capacitor iOS (sem código próprio; **uso a verificar**) |
| .github/workflows/release-desktop.yml | 55 | Release Windows por tag |
| README.md / DEPLOY.md / docs/MANUAL.pt-BR.md | 155 / 93 / 546 | Visão geral (inglês), publicação, manual (ver 10.7) |

**Gerados (não editar à mão)**: `js/version.js`, `mobile/www/` (build-mobile), `mobile/www/js/oauth-config.js`,
`dist/`, versionCode/versionName no `android/app/build.gradle` (via set-version).
**Segredos (existem fora do git; não ler nem copiar)**: `google-oauth.local.json` (client OAuth; no worktree é um
link para o checkout principal), `electron/credentials/*.json` (conta de serviço antiga, obsoleta), a chave `.jks` de
assinatura do Android (fora do projeto), o secret `GOOGLE_OAUTH_JSON` no GitHub e, no aparelho, `google-auth.bin`.

### 2.2 Camadas (quem pode usar quem)

Não há bundler nem `import`: cada arquivo é um IIFE que publica `window.X`, e a dependência é a **ordem dos
`<script>`** no index.html (um módulo só usa os que vêm antes, ou usa de forma preguiçosa como `() => window.Base`).

```
Plataforma  electron/* (Node)  ·  js/mobile-api.js (Capacitor)       → única camada que fala com Google, SPX e disco
   ▲ window.hubApi / window.auth / window.updater
Regras puras  parcel-core · parcel-spx · regional-core · parser · model   → sem DOM; parcel-core/parcel-spx/regional-core
   ▲                                                                       exportam também para Node (module.exports)
Dados  central · base                                                    → só via hubApi; sem HTML
   ▲
Telas  reports · lanc · hselanc · receb · piso · parcel · audit · avarias · admin · regional* · consol · reunioes
   ▲ render(ctx)
Casca  app.js (por último)                                               → monta menu, ctx, período; chama as telas
Apoio  charts · applog · ui-confirm · help · tour · updater · spx-session (usados por qualquer camada acima)
```

Regras:
- **Tela nunca chama `fetch`** nem a API do Google: usa `Base`/`Central`/`hubApi`. Exceção atual: `js/updater.js`
  consulta `api.github.com` direto no Android.
- **A sessão do SPX nunca chega à tela**: a tela só pede `parcelTrack(code)` e recebe o JSON.
- Regras novas e testáveis vão para um `*-core.js` sem DOM, que exporta para Node.
- `electron/main.js` não conhece regras de negócio: só guias, colunas e transporte.

---

## 3. Build, versão e publicação

- **Node**: local 24 (asdf: `ASDF_NODEJS_VERSION=24.2.0`); o CI usa **Node 20**; o README pede "20+".
- Comandos (`package.json`): `npm start`/`npm run dev` (Electron), `npm test` (`node --test test/*.test.js`),
  `npm run dist:win` / `dist:linux` / `dist` (electron-builder; o `predist*` roda set-version + check-oauth),
  `npm run mobile:build` (set-version + build-mobile + `cap sync`), `mobile:android` / `mobile:ios` (abre a IDE),
  `node scripts/serve.js` (navegador em http://127.0.0.1:8080, só modo demonstração).
- **Versão**: `package.json` → `node scripts/set-version.js` grava `js/version.js` (`window.APP_VERSION`) e o
  `versionCode`/`versionName` do Android (`versionCode = a*10000 + b*100 + c`, ex.: 2.0.10 → 20010).
- **Release desktop** ([.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml)): push de tag `v*`
  (ou execução manual) → windows-latest, Node 20, `npm ci` → confere se a tag é igual à versão do package.json →
  restaura `google-oauth.local.json` do secret `GOOGLE_OAUTH_JSON` → cria a Release antes do build (evita uma Release por
  arquivo, como aconteceu na v1.3.0) → `npm run dist:win -- --publish always`. Saem `…-Windows-Instalador.exe`
  (+ .blockmap), `…-Windows-Portatil.exe` e `latest.yml`. **Linux não é gerado no CI** (só local).
- electron-builder: appId `br.hub.lgo03.dashboard`, publish GitHub `YuriiSouza/show_results`, NSIS não-oneClick por
  usuário, sem assinatura de código (`CSC_IDENTITY_AUTO_DISCOVERY=false`; o Windows mostra "protegeu o computador").
- **Android**: `npm run mobile:android` → `build-mobile.js` monta `mobile/www` (troca a CSP do index.html, injeta a
  ponte mobile e o client id Android) → `cap sync` → Android Studio. minSdk 24, target/compile 36, JDK 21. O APK é
  assinado pelo dono do projeto com o `.jks` e anexado à Release à mão (`…-Android.apk`).
- **iOS**: `npm run mobile:ios` existe e o manual tem uma seção; **nenhuma build iOS foi vista sendo publicada (a verificar)**.
- Atualização: desktop via electron-updater (o portátil só abre a página da Release); Android: [js/updater.js](js/updater.js)
  consulta a Release mais recente na API do GitHub e oferece o APK.
- **Fluxo de release usado de fato**: branch → `npm version X --no-git-tag-version` → `node scripts/set-version.js` →
  commit → PR → merge → `git tag vX FETCH_HEAD` na main → push da tag → acompanhar com `gh run watch`.
  (O DEPLOY.md descreve `npm version patch` + `git push --follow-tags`; ver 10.7.)

---

## 4. Plataforma e armazenamento


### 4.1 Processo principal (desktop) — [electron/main.js](electron/main.js)

- **Logs**: `<userData>/logs/AAAA-MM-DD.jsonl`, guarda 30 dias. Todo `ipcMain.handle` é cronometrado:
  exceção → `error`; `r.ok === false` → `warn falha`; acima de `SLOW_MS[canal]` (padrão 10 s) → `warn lento`.
  Erros/alertas vão para `logQueue` (máx. 500) que a tela busca (`log:take`) e envia à guia **Logs** do hub.
- **httpFetch**: limite de 45 s por tentativa (leitura do corpo incluída); 429/500/502/503 → até 3 novas tentativas
  (1 s, 2 s, 4 s + acaso); queda/tempo esgotado → até 2 novas tentativas. Leituras grandes (`base:read`,
  `base:readAll`) usam 120 s.
- **sheetsGet**: traduz erros (401 login expirou, 403 sem permissão/API desativada, 429 cota, 404 planilha).
- **Arquivos locais** (`<userData>`, permissão 0600): `config.json` (links mensais), `cache/<AAAA-MM|base-<id>>.json`,
  `audit/<data>_<turno>.json` (legado), `reports/<data>.json` (legado), `logs/`, token Google cifrado.
- Janela: `contextIsolation`, `sandbox`, sem `nodeIntegration`; DevTools só fora do pacote; links externos abrem no
  navegador; a janela nunca navega para fora; instância única.

**Canais IPC** (todos expostos em `window.hubApi` pelo preload; o celular implementa os mesmos nomes):

| hubApi | canal | o que faz |
|---|---|---|
| getConfig / saveConfig | config:get/save | links das planilhas mensais (`months: {AAAA-MM: url}`), conta |
| fetchSheets(sheets, override) | sheets:fetch | lê guias de uma planilha mensal (FORMATTED_VALUE) |
| cacheGet/Set/Clear | cache:* | cópia local de mês fechado ou da última leitura da planilha do hub |
| baseEnsure(id) | base:ensure | cria guias que faltam / atualiza cabeçalhos (BASE_TABS) |
| baseCreate(title) | base:create | cria planilha de dados nova com todas as guias |
| baseRead(id) | base:read | batchGet das guias fixas (ver 4.3) — leitura normal |
| baseReadAll(id) | base:readAll | todas as colunas de todas as guias do app (migração) |
| baseReadTab(id, tab) | base:readTab | últimas 2000 linhas de uma guia (ex.: Logs) |
| baseAppend(id, tab, rows) | base:append | acrescenta linhas (bloqueia READ_ONLY_SHEETS) |
| centralEnsure/Read/Append | central:* | o mesmo para a planilha Central (CENTRAL_TABS) |
| reportsListLocal / reportGet / reportSet | reports:* | legado: valores de reports gravados no PC |
| auditList/Save/Delete | audit:* | legado: Audit salvo só no PC |
| logWrite / logTake / logOpen | log:* | log local |
| setFullscreen(on) | win:fullscreen | tela cheia (modo registro / apresentação) |
| openExternal(url) | app:openExternal | só https |
| parcelSetSession/ClearSession/HasSession/Track/At/Status, spxWfm | parcel:*, spx:wfm | SPX (sessão em memória) |
| `window.auth` getState/signIn/signOut | auth:* | login Google |
| `window.updater` check/download/install/on* | updater:* | atualização desktop |

Só no celular: `hubApi.saveFile(name, text)` (grava no cache e abre "Compartilhar"), `hubApi.os`/`platform`.
No desktop `hubApi.platform = 'desktop'`, `hubApi.os = process.platform`.

### 4.2 Login Google

- Desktop ([electron/googleAuth.js](electron/googleAuth.js)): OAuth "installed app" — abre o navegador, recebe o código
  num servidor efêmero em 127.0.0.1, troca com PKCE; refresh token cifrado com `safeStorage`; e-mail lido do id_token;
  `post()` com limite de 30 s.
- Celular ([js/mobile-api.js](js/mobile-api.js)): Custom Tab + esquema reverso `com.googleusercontent.apps.<id>:/oauthredirect`
  (registrado no AndroidManifest via `googleOAuthScheme` do build.gradle); tokens no Keystore (secure-storage).
- O client secret do desktop nunca vai para o app mobile.

### 4.3 Planilha de dados do hub — guias (`BASE_TABS`)

Todas append-only; "vale a mais recente" por chave. Colunas "JSON 1..N" = um JSON grande quebrado em pedaços
(limite de 50 mil caracteres por célula do Sheets).

| Guia | Chave (vale a última) | Conteúdo | Módulo |
|---|---|---|---|
| Reports | Data + Report | campos alterados do report (JSON) | reports.js |
| Audit | Data + Turno | resumo calculado do CSV do Audit (sem as linhas) | audit.js |
| Parcel | Data | resultado do rastreio de missing do dia (JSON 1..5) | parcel.js |
| MapaPiso | Data + Turno | mapa de piso com versões/mudanças (JSON 1..5) | piso.js |
| ErrosPiso | ID | erro de sorting/etiquetagem + responsáveis | piso.js |
| RecebimentoHora | Data + Turno | meta e resultado do recebimento por hora (JSON 1..2) | receb.js |
| Avarias | ID | ocorrência de avaria + tratativa | avarias.js |
| Logs | — (só acumula) | erros/alertas dos aparelhos | applog.js |
| NoShow | Data + Turno + AT | validação de rota noshow do Audit | audit.js |
| Indicadores | Data + Indicador | valor diário de cada indicador (substitui as planilhas mensais) | lanc.js / base.js |
| HSE | Mês | HSE do mês (JSON 1..3) | hselanc.js |
| Reunioes | ID | configuração de uma reunião (JSON 1..2) | reunioes.js |

`base:read` lê: Reports A:G, Audit A:U, Parcel A:P, MapaPiso A:M, ErrosPiso A:M, RecebimentoHora A:N, Avarias A:Q,
Indicadores A:G, HSE A:H, NoShow A:G, Reunioes A:G (UNFORMATTED_VALUE). **Guia nova → incluir no range de
`BASE_READ` (js/sheets-core.js) e na tabela `TABS` do base.js.**

### 4.4 Planilha Central — guias (`CENTRAL_TABS`)

| Guia | Chave | Colunas |
|---|---|---|
| Usuarios | E-mail | E-mail, Nome, Papel, Hubs, Status, Atualizado por, Atualizado em |
| Hubs | ID | ID, Nome, Cidade, Status, Atualizado por, Atualizado em, Configuração (JSON) |
| Arquivos | Hub + Ano | Hub, Ano, Planilha de dados, Status, Atualizado por, Atualizado em |

### 4.5 Entidades, campos e estados

Colunas exatas de cada guia (fonte da verdade: `BASE_TABS`/`CENTRAL_TABS` em js/sheets-core.js).
Toda guia com "Status" usa `ativo` | `excluido`: excluir = gravar uma linha nova com `excluido`.

| Entidade (guia) | Colunas | Estados / valores possíveis |
|---|---|---|
| Usuário (Usuarios) | E-mail, Nome, Papel, Hubs, Status, Atualizado por, Atualizado em | Papel: Admin, Gerente, Site líder, Líder, Qualidade, Analista. Hubs: lista separada por vírgula ou `*`. Status: ativo/inativo. Estado de acesso calculado: nouser, inactive, nohub, nofile, ok (+ off, nologin, error) |
| Hub (Hubs) | ID, Nome, Cidade, Status, Atualizado por, Atualizado em, Configuração (JSON: PARCEL, METAS, RECEB_JANELAS) | ativo/inativo; ID `^[A-Z0-9_-]{2,20}$` |
| Arquivo (Arquivos) | Hub, Ano, Planilha de dados, Status, Atualizado por, Atualizado em | ativo/… (vale a ativa do ano) |
| Report (Reports) | Data, Report, Usuário, Gravado em, Aparelho, Campos alterados, Alterações (JSON) | Report: rpP1, rpF1, rpP3, rpF3, rpAll. Campo na tela: auto, calc, edited, missing, optional. Valor `null` = volta ao automático |
| Audit (Audit) | Data, Turno, Arquivo, Status, Usuário, Gravado em, Import ID, ATs, Pedidos, Missing, % Missing, Missorted, ATs com missing, Tempo médio (min), ATs acima da meta, Início, Fim, Operadores, Resumo (JSON 1–3) | Turno: AM, PM1, PM2. Resumo `v: 1` |
| Parcel (Parcel) | Data, Status, Usuário, Gravado em, Aparelho, Pacotes, Com AT, Sem AT, Avarias, Outro XPT, Operadores, Resultado (JSON 1–5) | Situação do pacote: avaria, ok, xpt, noat, nomiss, err, wait |
| Mapa (MapaPiso) | Data, Turno, Status, Usuário, Gravado em, Aparelho, Mudanças, Pessoas, Mapa (JSON 1–5) | Versão: tipo '' / intervalo / volta |
| Erro de piso (ErrosPiso) | ID, Data, Turno, Tipo, Código, Rota / letra, Horário, Responsáveis, Status, Usuário, Gravado em, Aparelho, Detalhe (JSON), Categoria, Operador SPX (recebedor), Etiquetador, Observação | Categoria: sort, etiq, xpt, backlog, naorec |
| Recebimento por hora (RecebimentoHora) | Data, Turno, Status, Usuário, Gravado em, Aparelho, Início, A receber, Recebido, Ritmo (pac/h), Previsão de término, Operadores, Resultado (JSON 1–2) | Data = dia em que o turno **começou** |
| Avaria (Avarias) | ID, Data, BR, Origem, Tipo, Setor, Observação, Responsável (recebeu no hub), Recebido em, Tratativa, Ação tomada, Evidência, Status, Usuário, Gravado em, Aparelho, Detalhe (JSON) | Origem: Hub, XPT, SOC. Tipo: Líquida, Cortante, Outra. Tratativa: Aberto, Em análise, Concluído. `detail.lookup`: ok, naohub, semreceb, semrastreio, pendente, erro |
| Log (Logs) | Quando, Nível, Tipo, Mensagem, Duração (ms), Tela, Usuário, Versão, Aparelho, Vezes, Detalhe | Nível: error, warn |
| NoShow (NoShow) | Data, Turno, AT, Validação, Observação, Usuário, Gravado em | Validação: confirmado, erro, '' (a validar) |
| Indicador (Indicadores) | Data, Indicador, Valor, Status, Usuário, Gravado em, Origem | Indicador = caminho do modelo (`rec.am`, `reg.leftover.pct`, `hse.spi`…). Origem: "Lançamento no app", importação, painel regional |
| HSE do mês (HSE) | Mês, Status, Usuário, Gravado em, Origem, HSE (JSON 1–3) | STATUS de cada item: '', Realizado, Pendente |
| Reunião (Reunioes) | ID, Nome, Status, Usuário, Gravado em, Configuração (JSON 1–2) | — |

### 4.6 Persistência, versões e migrações

| Onde | O que | Formato |
|---|---|---|
| Planilha Central (Google Sheets) | cadastro (4.4) | linhas append-only |
| Planilha de dados do hub, 1 por ano | operação (4.3/4.5) | linhas append-only; JSON em pedaços de 45 000 caracteres |
| Planilhas mensais e planilha-base antiga | legado, **só leitura** (`READ_ONLY_SHEETS`) | lidas por rótulo (`Parser`) |
| Desktop `<userData>/` | `config.json`, `cache/*.json`, `audit/`, `reports/` (legado), `logs/AAAA-MM-DD.jsonl` (30 dias), `google-auth.bin` | JSON, permissão 0600 |
| Celular | Capacitor Filesystem `DATA` (cache, audit, reports), Preferences, SecureStorage (`hub_google_auth`, Keystore) | JSON |
| localStorage (os dois) | preferências e filas `hub.*` (ver 9) | JSON |

- **Versão do esquema**: não há número de versão das guias. A compatibilidade vem de **acrescentar colunas no fim**.
  `ensureTabs` reescreve o cabeçalho, e as linhas antigas continuam válidas (coluna nova vazia). O resumo do Audit tem
  `v: 1`; relatórios antigos sem `noshow` devolvem `null` (pede reimportar).
- `baseEnsure`/`centralEnsure` rodam no máximo 1× por dia, por versão do app e por planilha (chaves
  `hub.centralEnsured` e `hub.baseEnsured`). **Mudou BASE_TABS ⇒ subir a versão do app** para forçar a atualização dos cabeçalhos.
- Migrações existentes: `Base.migrateOnce` (modo antigo: envia reports/Audits que estavam só no PC), Administração →
  "Importar planilhas mensais" e "Copiar da planilha-base antiga" (copiam sem repetir linhas). Não há migração automática
  de formato de JSON: o leitor tolera campos ausentes.
- Cache: `cache base-<id>` `{at, who, data}` (só usado se `who` for a mesma conta); meses fechados `cache/AAAA-MM`.

### 4.7 Serviços externos

| Serviço | Quem chama | Dados enviados | Tempo limite / novas tentativas | Sem rede |
|---|---|---|---|---|
| Google Sheets API (`sheets.googleapis.com`) | main.js / mobile-api.js | leituras e linhas novas das planilhas | 45 s por tentativa (120 s em `base:read`/`readAll`); 429/5xx até 3× (1, 2, 4 s); rede até 2× | tela abre com a cópia local; gravações ficam em `hub.basePending`; barra "pendente" |
| Google OAuth (`accounts.google.com`, `oauth2.googleapis.com`) | googleAuth.js / mobile-api.js | código, PKCE, refresh token | login 5 min (`SIGN_IN_TIMEOUT_MS`); `post` 30 s | segue com o token salvo; sem token pede login |
| Sheets API — criar planilha (`POST /v4/spreadsheets`) | `baseCreate` / `Central.createFile` | título, fuso, guias | idem Sheets | erro na tela |
| SPX (`spx.shopee.com.br`) | parcel-spx.js (via main ou Capacitor) | código do pacote, AT, cookie da sessão colada | 15 s; até 4 tentativas (espera 0,8 s × tentativa; anti-robô 2,5 s × tentativa); 2 chamadas ao mesmo tempo (7.5) | consulta falha → linha `err` / responsável pendente |
| GitHub Releases | electron-updater; js/updater.js (`api.github.com`) | nada além da requisição | padrão da lib **(a verificar)**; Android usa `fetch` sem tempo limite próprio | nada aparece |

O app **não tem servidor próprio** e não envia dados a nenhum outro lugar.

### 4.8 Autenticação, permissões e partes sensíveis

- **Autenticação**: Google OAuth com escopos `spreadsheets openid email`. Desktop: loopback 127.0.0.1 + PKCE; o refresh
  token é cifrado com `safeStorage` em `google-auth.bin`. Celular: Custom Tab + esquema reverso; o token fica no Keystore.
- **Permissões de verdade** = compartilhamento das planilhas no Google Drive. Os papéis da Central (5.1) são uma
  camada **dentro do app**: quem tem o link e acesso de Editor consegue gravar pela API fora do app.
- **Pagamentos**: não há.
- **Partes sensíveis no código**:
  - `KIOSK_PASSWORD` em js/config.js, em texto puro, num repositório público (de propósito "não é segurança").
  - IDs das planilhas (Central, seed, mensais, `READ_ONLY_SHEETS`) estão no código público. Não dão acesso sozinhos,
    mas revelam onde estão os dados.
  - Sessão SPX: só em memória; os cabeçalhos `x-sap-*` são descartados de propósito (7.5).
  - CSP: o desktop é `default-src 'self'` sem inline script; o celular permite `'unsafe-inline'` e os domínios do Google/GitHub.
  - Electron: `contextIsolation`, `sandbox`, sem `nodeIntegration`; `openExternal` só https; a janela não navega para fora.
  - Android: `android:allowBackup="true"` — o backup do Android pode copiar cache e preferências **(a verificar o impacto)**.
- **Dados pessoais**: nomes e e-mails de colaboradores (Central, mapas, erros, avarias, HSE, operadores do SPX),
  IDs e nomes de motoristas (Parcel), sexo **presumido** pelo primeiro nome (`hub.piso.sexo`, só no aparelho). Podem
  ficar: nas planilhas da organização, no cache e nos logs do aparelho. **Não podem** ir para o git, para o
  README/issues, para serviços de terceiros nem para a internet pública.

---

## 5. Núcleo de dados

### 5.1 Planilha Central e acesso — [js/central.js](js/central.js) (`window.Central`)

**Papéis** (`ROLES`) e nível (`LEVEL`): Admin 6 > Gerente 5 > Site líder 4 > Líder 3 > Qualidade 2 > Analista 1.

| Regra | Onde |
|---|---|
| `MULTI` = Admin, Gerente, Qualidade → podem ter vários hubs; os demais usam **só o 1º hub** da lista | `myHubs()` |
| `READONLY` = Gerente → só consulta: qualquer gravação falha em `Base.ensureUser()` | `readOnly()` |
| `MANAGERS` = Admin, Gerente, Site líder, Líder → liberam acesso, **desde que já tenham hub** | `canManage()` |
| Quem libera dá no máximo o próprio papel (só Admin dá Admin) e só os hubs que tem | `grantRoles()`, `grantHubs()`, `saveUser()` |
| Pode editar: Admin todos; demais só quem não está acima, não tem "*", e não tem hub ou tem hub em comum; nunca a si mesmo | `canEdit()` |
| Lista visível: Admin todos; demais = sem hub (aguardando) + com hub em comum | `visibleUsers()`; `pending()` = ativos sem hub |
| Admin não pode tirar o próprio Admin nem se desativar | `saveUser()` |
| Papel não-MULTI com mais de 1 hub → erro; precisa ≥1 hub (exceto quem já estava sem hub) | `saveUser()` |
| Ao editar, os hubs da pessoa que eu **não** tenho são preservados | `saveUser()` |
| Hubs: só Admin grava (`write()`); ID `^[A-Z0-9_-]{2,20}$` | `saveHub()` |
| Arquivos: ao salvar, confere acesso e cria as guias (`baseEnsure`); `createFile()` (só Admin) cria a planilha "Dashboard · HUB · ANO" no Drive de quem criou | `saveFile()`, `createFile()` |

**Estados** (`stateNow()`): `nouser` (sem cadastro) · `inactive` · `nohub` (cadastrado, aguardando liberação) ·
`nofile` (hub sem planilha de dados) · `ok`. Também `off` (Central desligada), `nologin`, `error`.

**Fluxo `init()`** (lê a Central):
1. `getConfig()` → sem login: `nologin`.
2. `centralEnsure` no máx. 1×/dia/versão (chave `hub.centralEnsured`).
3. `centralRead` → `parse()` (vale a linha mais recente por chave: comparação de string ISO `at`).
4. `bootstrap()`: Central vazia → quem abre vira **Admin** com `hubs ['*']`; cadastra o hub de `CENTRAL_SEED` (com a config
   atual) e o arquivo de dados.
5. `selfRegister()`: e-mail novo entra como **Analista, sem hub**, nome tirado do e-mail (`joao.silva` → "Joao Silva").
6. Grava tudo em `localStorage['hub.central']` e aplica a config do hub.
7. Devolve `{reload:true}` se a assinatura do hub (id, nome, cidade, cfg) mudou → o app recarrega.
- Sem rede: segue com o cache (só vira `error` se nunca leu).
- `boot()` (na carga do script) já aplica o cache — a tela monta sem esperar a rede.

**Hub ativo**: `hub()` = escolhido no aparelho (`hub.hub`) → senão o de `CENTRAL_SEED` → senão o 1º.
**Planilha do hub**: `dataFile(h, ano)` = arquivo ativo do ano atual, senão o ano mais recente.

**Config por hub** (`applyConfig`): sobrescreve **no mesmo objeto** `APP_CONFIG` → `HUB_NAME`, `HUB_CITY`, `PARCEL`,
`RECEB_JANELAS`, `METAS` (padrões de [js/config.js](js/config.js) + `cfg` do hub). Editado em Administração → Hubs.
Também define `APP_CONFIG.HUB_ID`.

`setOwnRole(papel)`: quem está sem hub escolhe a própria função (qualquer menos Admin); não dá poder nenhum até liberarem.

### 5.2 Planilha de dados do hub — [js/base.js](js/base.js) (`window.Base`)

- **Qual planilha**: multi-hub → `Central.dataId()`; modo antigo → `BASE_SHEET_URL` (`LEGACY_ID`).
- **Ativa** (`enabled()`) só com ponte + planilha + login + `setActive(true)` (o app desativa no modo demonstração).
- **Usuário que grava**: nome da Central (multi) ou nome digitado (`hub.user`, pedido por diálogo).
  `ensureUser()` bloqueia Gerente (só consulta) e hub sem planilha do ano.
- **Leitura `load(force)`**: no máx. 1 a cada 3 min (`PASSIVE_TTL`) a não ser forçada; `baseEnsure` no máx.
  1×/dia/versão/planilha; envia a fila antes (`flush`); `baseRead` → `applyData` (zera os Maps, aplica cada guia e
  **reaplica a fila pendente por cima**); guarda a cópia em `cache base-<id>` `{at, who, data}`.
- **Abertura rápida `loadCached()`**: aplica a cópia do aparelho se for da **mesma conta** (`who`), antes da rede.
- **Escrita**: toda gravação aplica a linha na memória na hora (`apply*Row`) e põe na fila `hub.basePending`
  (`{tab, rows, id}`); `flush()` envia em lotes (~2 MB, uma chamada por guia), relendo a fila a cada lote. Repetir linha
  é inofensivo. Multi-hub: a fila **nunca** vai para a planilha antiga (`target()`).
- **JSON grande**: quebrado em pedaços de 45 000 caracteres (`CHUNK`); limite de pedaços por guia (Audit 3, Parcel 5,
  Mapa 5, Receb 2, HSE 3, Reuniões 2) → erro "grande demais".
- **Migração legado** (`migrateOnce`, só modo antigo): envia uma vez os reports/Audits que estavam só no PC.

**API por assunto** (o que cada tela usa):

| Assunto | Funções | Chave em memória |
|---|---|---|
| Reports | `reportDay(iso)` → `{vals[kind][campo], meta[kind][campo]{user,at}}`, `setField`, `saveFields(iso, kind, {campo: valor\|null})`, `clearReport` | `iso\|kind\|campo` (último por campo) |
| Audit | `auditList`, `auditSave({date,shift,fileName,summary})`, `auditDelete` | `iso\|turno` |
| Parcel | `parcelList`, `parcelGet(iso)`, `parcelSave(iso, items)`, `parcelDelete` | `iso` |
| Mapa de piso | `mapaList`, `mapaGet(iso,turno)`, `mapaSave`, `mapaHistory(iso,turno)` (todas as versões salvas) | `iso\|turno` |
| Erros de piso | `erroList`, `erroSave(e)` (não regrava se nada mudou — `erroSig`), `erroDelete` | `id` |
| Receb. por hora | `recebList`, `recebGet(iso,turno)`, `recebSave(iso,turno,{inicio,meta,res})` | `iso\|turno` (iso = dia em que o turno **começou**) |
| Avarias | `avariaList`, `avariaSave`, `avariaDelete` | `id` (`AV_<data>_<base36>`) |
| Indicadores | `indicadoresModel()` (modelo do dashboard), `indicadoresSave(items, origem)` (grava só o que mudou — `indDiff`), `indicadorGet`, `hasIndicadores` | `iso\|path` |
| HSE | `hseGet(mês)`, `hseMeta`, `hseSave`, `hseByMonth`, `hseRow`, `parseExisting` (importação) | `AAAA-MM` |
| NoShow | `noshowGet(d,t,at)`, `noshowSet(d,t,at,status,obs)` | `iso\|turno\|AT` |
| Reuniões | `reuniaoList`, `reuniaoSave(id,nome,cfg)`, `reuniaoDelete` | `id` |
| Estado | `status{state,msg}`, `onChange`, `load`, `flush`, `loadedAt`, `cachedFrom`, `sheetUrl` | — |

Status da barra: `off`, `sync` ("Sincronizando…/Enviando…"), `ok`, `pending` (fila não enviada), `error`.

### 5.3 Modelo dos indicadores — [js/model.js](js/model.js), [js/parser.js](js/parser.js)

O "modelo" (`state.model`) alimenta Visão geral, Recebimento, HC & PHD, Inventário, Reversa, Transporte, HSE, Reports e
Reuniões. Formato: `dates: ['dd/mm/aaaa'…]` + séries diárias alinhadas (`null` = não lançado).

```
rec: am, pm, total, xptCarregado, packedXpt, projetado, (calc) pctXpt, aderencia
hc:  dwAM, dwPM, am{hc,dsr,abs,ferias,desligado,afastamento,presente}, pm{…}, total{hc,abs,dsr,ferias,diaristas,desligado,afastamento,presente}
     (calc) total.pctAbs, total.pctDw, planDia (= total.presente), presente (= am.presente + pm.presente)
phd: people, dw, phd (calc)
inv: aging[5]{name,data} (0 · 1-2 · 3-7 · 8-14 · 15+ dias), total, ma.T1{total,backlog,emRota,enviadoSoc,semRastreio,lost}, ma.T3{…}
rev: onHold, avariaHub, avariaSoc, avariaXpt, retornoSoc
tr:  rotas, ats, spr, ds, dsD0
hse / hseByMonth: { people, checklists, ginastica, dds, links } por mês
```

**De onde vem**:
- **Multi-hub (atual)**: guia `Indicadores` da planilha do hub → `Base.indicadoresModel()` → `modelFromRows(rows)`
  (todos os dias do 1º lançamento até hoje) → `finishModel`. HSE vem da guia `HSE` por mês.
- **Modo antigo**: planilhas mensais lidas por `buildModel(raw)` (parser por **rótulos de texto**, não posição:
  procura blocos "título / DIA / linhas", `Parser.series(blocks, rótulo, título)`; `pick()` usa a guia específica e a
  Gerencial como reserva) → `mergeModels` junta os meses (cada data uma vez; dia repetido vale o mês mais recente).
- **Demonstração**: `window.SAMPLE_DATA` ([js/sample-data.js](js/sample-data.js), fictício, setembro/2026) → `buildModel`.

**Fórmulas (`finishModel`)**:
- `% XPT D+1 = packedXpt ÷ total`; `aderência = total ÷ projetado`.
- `% ABS = abs ÷ presente(HC TOTAL)`; `% DW = diaristas ÷ presente(HC TOTAL)`.
- HC planejado do dia = `hc.total.presente` (linha TOTAL do bloco HC TOTAL); HC presente = AM + PM.
- **PHD = volume recebido ÷ (presentes AM + PM + diaristas AM + PM)**, arredondado. Agregado de período = Σvolume ÷ Σpessoas.

**Caminhos de série** (`MODEL_SERIES`, `seriesAt(m, 'rec.total')`, `inv.aging.N`): são as chaves da guia Indicadores
(`Indicador` = caminho). `modelRows(m)` faz o caminho inverso (modelo → linhas, usado na importação das planilhas mensais).
**Novo indicador = acrescentar em `MODEL_SERIES`, em `modelFromRows` (estrutura vazia), em `buildModel` (se vier da
planilha antiga), no formulário de Lançar indicadores e onde for exibido.**

`Parser`: `norm` (sem acento/emoji, minúsculo), `num` ("4.807"→4807, "4,76%"→0.0476, erro→null), `parseBlocks`,
`series`, `finder` (busca livre por rótulo), `table`, `csv` (vírgula ou ponto e vírgula, aspas, CRLF), `auditRows`.

---

## 6. Casca do app — [js/app.js](js/app.js)

### 6.1 Abertura (fim do arquivo)
1. Se o **modo registro** (kiosk dos Erros de piso) ficou aberto → cobre a tela e pede tela cheia já.
2. `bootMsg()` mostra etapas; após 20 s mostra "Tentar de novo".
3. Central ligada: lê `auth.getState()`; se já há cache da Central **da mesma conta**, espera `Central.init()` no máx.
   3 s (`fast`) e segue; se terminar depois e o estado/hub mudar → `location.reload()`.
4. `bind()` (eventos, seletor de hub, aviso de pendentes), `Updater.start()`, `setAuto()`, `refresh({silent})`.
5. Depois do 1º refresh: reabre o kiosk se pendente; senão `Tour.autoStart()`. `loginGate()` pede login se não houver.

### 6.2 Carga de dados — `fetchData()` / `refresh()`
- Demonstração se não há ponte (navegador) ou `hub.demo = '1'` ou sem login/sem planilhas.
- **Multi-hub**: `Base.load(true)`; na 1ª carga usa `Base.loadCached()` e devolve `later` (leitura por trás, troca a
  tela quando chega — não re-renderiza se a pessoa estiver digitando ou em apresentação/kiosk).
- **Modo antigo**: mês atual e anterior sempre da planilha; meses fechados do cache local (mesmo link), a não ser
  "Recarregar todos os meses" (`full`).
- `refresh({central})`: relê a Central (`rereadCentral`: no máx. a cada 20 s, espera ≤ 8 s; avisa gestores de novos
  pendentes); se bloqueado (`accessBlock()`) mostra a tela de acesso e **confere a Central a cada 20 s**
  (`waitAccess`), recarregando sozinho quando liberar.
- Atualização automática: `AUTO_REFRESH_MIN` (30 min) para todos; botão Atualizar força Central + dados.

### 6.3 Filtro de período
- Estado: índices `from`, `to` em `model.dates`; `ref` = **último dia com dados** no período (procura em
  `rec.total`, `tr.rotas`, `inv.total`, `hc.total.presente`). Salvo por data em `hub.range`.
- Padrão: o mês do último dia com dados. Setas ‹ › andam o período pelo próprio tamanho.
- Cada tela usa `tabRef(série)`: último dia **dela** com valor (ex.: Inventário pode estar um dia atrás).
- Visão geral: cada KPI usa o último dia em que **aquele** indicador tem valor (marca `dd/mm` quando difere).
- Período sem nenhum lançamento → faixa "Não há dados… Ver o último dia com dados".
- `decorateDates()`: põe ‹ › ao lado de todo `input[type=date]` dentro de `main` (exceto `#lcDate` e `[data-step]`).
  **Ao criar um campo de data em tela nova, envolva em um contêiner** para as setas não quebrarem o layout.

### 6.4 Menu (`TABS`) — id → módulo

| Grupo | id | Tela | Módulo / render | Visível |
|---|---|---|---|---|
| Operação | overview, recebimento, pessoas, inventario, reversa, transporte | dashboards | `app.js` (`render*`) | sempre |
| Qualidade | audit | Audit de gestão | `Audit.render(uiCtx)` | sempre |
| Qualidade | parcel | Parcel (missing) | `Parcel.render(pcCtx)` | sempre |
| Qualidade | regional | Painéis regionais | `Regional.renderHub(rgCtx)` | Central + hub |
| Qualidade | avarias | Avarias | `Avarias.render(avCtx)` | sempre |
| Piso | mapa / erros | Mapa de piso / Erros de piso | `Piso.renderMapa/renderErros(pisoCtx)` | sempre |
| Piso | rechora | Recebimento por hora | `Receb.render(rhCtx)` | sempre |
| Segurança | hse | HSE | `app.js renderHSE` | sempre |
| Reports | rpP1, rpF1, rpP3, rpF3, rpAll | Parcial/Fechamento T1/T3, Geral | `Reports.render(id, rpCtx)` | sempre |
| Ferramentas | reunioes | Reuniões | `Reunioes.render(ruCtx)` | sempre |
| Ferramentas | regimport | Colar painéis regionais | `Regional.renderImport(riCtx)` | Central + hub + não só-consulta |
| Ferramentas | consol | Consolidado dos hubs | `Consol.render(csCtx)` | papel MULTI com hubs |
| Ferramentas | lanc | Lançar indicadores | `Lanc.render(lcCtx)` | Central + hub + não só-consulta |
| Ferramentas | admin | Usuários e hubs | `Admin.render(adCtx)` | `canManage()` |

`daily: true` mostra o filtro de período; `report: true` esconde o filtro e liga `body.report-mode`.
Cada tela recebe um **ctx** com helpers da casca: `main, card, head, empty, kpi, toast, isActive, range()` (período em
ISO), e às vezes `model()`, `sub`, `status`, `meta`, `setDayIso`, `setPeriodIso`, `rebuild`, `refresh`.
**Tela nova = ícone em `ICONS` + entrada em `TABS` + ctx + `<script>` no index.html (antes de app.js) + passos no tour.**

### 6.5 Dashboards (regras de exibição)
- **Metas** (`APP_CONFIG.METAS`, por hub): `absMax` 5%, `dsMin` 98%, `dsD0Min` 95%, `aderenciaMin` 90%, `missingMax` 0,5%,
  `phd` 457, `tempoConferenciaMin` 6 min. Pill ✓ verde / ⚠ vermelho.
- **PHD** (`phdState`): verde = na meta **sem** diaristas; amarelo = na meta com diaristas ou abaixo sem diaristas;
  vermelho = abaixo **com** diaristas. PHD semanal = semana seg–dom, Σpacotes ÷ Σpessoas.
- Visão geral: Volume recebido (dd/mm) + aderência; Volume no período; Packed XPT; HC presente + %ABS; PHD; Rotas+SPR;
  DS; DS D0; Inventário TDP (% com 3+ dias); Macro Aging T1; On Hold; + cards regionais (`RegionalViews.overview`);
  abaixo dos cards, `js/visao-dash.js` (`window.VisaoDash`, regras testadas em `test/visao.test.js`):
  - **Metas dia a dia**: % do projetado, % ABS, PHD, DS e DS D0 contra `METAS` (por semana acima de 31 dias, por mês acima de
    120). O valor mostrado nunca arredonda a favor: 97,96% de DS aparece 97,9 em vermelho.
  - **Resumo do período** por área (equivale ao Acumulado Mês da guia Gerencial). Indicador novo = uma linha em `metrics()`.
  - **vs. anterior**: período anterior do mesmo tamanho; o que soma compara pela média por dia lançado; percentual em
    pontos (p.p.). Some se o período anterior tiver menos da metade dos dias lançados do atual.
- Reversa: "Avarias por 10 mil recebidos" = (Avaria HUB + SOC) ÷ volume × 10 000 (XPT fica de fora).
- Inventário: "3+ dias" = soma das faixas aging 2..4; toggle Macro Aging T1/T3.
- HSE: um mês por vez (padrão mês atual); "realizado/ok/concluído" = feito.
- Médias "avgPos" ignoram zeros; somas ignoram `null`.

### 6.6 Outros comportamentos da casca
- **Seletor de hub** no título: aparece se a pessoa tem >1 hub ou papel MULTI; "Todos os hubs (consolidado)" abre `consol`.
  Trocar de hub = `Central.setHub()` + recarregar.
- **Modo TV**: tela cheia, troca de aba a cada `TV_ROTATE_SEC` (30 s); Esc sai.
- Tema claro/escuro (`hub.theme`, aplicado antes do CSS por `theme-init.js`); menu recolhido (`hub.nav`).
- Configurações (⚙): conta Google, planilha do hub (link só para Admin), nome, links mensais (modo antigo), versão.
- `balanceKpis()`: distribui os cards de KPI em linhas equilibradas.
- Créditos por tela no rodapé (`CREDITS`).

---

## 7. Telas e regras de negócio

### 7.1 Reports de turno — [js/reports.js](js/reports.js) (`window.Reports`)

Turnos: **T1 = PM** (Audit PM1), **T3 = AM** (Audit AM) — `APP_CONFIG.REPORT.auditShift = {T3:'AM', T1:'PM1'}`.
Tipos (`KINDS`): `rpP1`/`rpP3` parcial, `rpF1`/`rpF3` fechamento, `rpAll` geral do dia.

- **Dia do report**: independente do filtro de período (`rpCtx.day()`, padrão hoje); setas + calendário próprio.
- **Cada campo**: `{id, label, auto|calc, hint, options, area}`. Valor efetivo (`resolve`) = **digitado > calculado
  > automático**; estados: `auto` (das guias/lançamentos), `calc`, `edited`, `missing`, `optional`. Botão "Fontes"
  mostra a origem de cada valor (`how`) e quem digitou.
- **Rascunho**: edições ficam em `localStorage['hub.rpDraft']` (`iso|kind` → `{campo: valor|null}`) até **Salvar**;
  Salvar grava uma linha na guia Reports (`Base.saveFields`) com só os campos alterados. `null` = voltar ao automático.
  Sem planilha-base: salva no aparelho (`reportSet`).
- **Parcial**: tabela Volumes (Recebimento/LM/XPT/Backlog × Total/Recebido/%); Recebido do Recebimento vem do
  **Recebimento por hora salvo** (`recebHora`: dia do report; turno noturno ⇒ salvo no dia anterior) senão do
  lançamento AM/PM; Total = Volume projetado (senão a meta do Recebimento por hora); horários (descarga, recebimento,
  1º/2º sorting); ABS do turno; observação; mini-gráfico SVG do recebimento por hora (`recebChart`).
- **Fechamento**: Volumetria (Recebimento do turno, Packed XPT só no T1, PHD do dia), Carregamento XPT (planejados
  **padrão 4**), HC/diaristas/ABS do turno, faltas, Conferência (Status "Finalizado" quando todas as ATs do Audit estão
  validadas; Missing = soma de *Missorted Orders* do Audit do turno), Expedição (rotas = ATs validadas, NoShow = ATs
  sem pacote escaneado, tempo médio por AT — de `Audit.daySummary`), Macro Aging do turno, Reversa (total do dia).
- **Geral**: soma/combina os fechamentos T1+T3 do mesmo dia (`day.eff`), conferência por AM/PM/dia
  ("conferidas/total - %"), Missing T1+T3, carregamento médio, XPT, Macro Aging (T1), Stucks (faixas de aging), Reversa.
- Origem dos textos: multi-hub = "Lançamentos do dia"; antigo = "Guia <nome>".
- Layout: `fit()` escala o report para caber na tela sem rolagem; no celular (`isFlow`) vira fluxo com barra de salvar.
  A caixa Observação é redimensionável (altura em `hub.rp.obsH`).
- As guias "Report T1/T3/All" da planilha antiga **não** são usadas.

### 7.2 Lançar indicadores — [js/lanc.js](js/lanc.js) (`window.Lanc`) + HSE do mês [js/hselanc.js](js/hselanc.js)

Substitui as planilhas mensais (multi-hub). Uma área por vez; dia escolhido (não passa de hoje; `#lcDate` tem setas próprias).

| Área | Campos (caminho na guia Indicadores) | Calculados (gravados junto) |
|---|---|---|
| Recebimento | rec.am, rec.pm, rec.projetado, rec.packedXpt, rec.xptCarregado | **rec.total = AM + PM** |
| HC | hc.am/pm.{hc,dsr,abs,ferias,desligado,afastamento}, hc.dwAM, hc.dwPM | **presentes do turno = HC − DSR − ABS − Férias − Desligado − Afastamento**; hc.total.* = AM + PM; hc.total.diaristas = dwAM + dwPM |
| Inventário | inv.aging.0..4, inv.ma.T1.*, inv.ma.T3.* | **inv.total = Σ aging** |
| Reversa | rev.onHold, avariaHub, avariaSoc, avariaXpt, retornoSoc | — |
| Transporte | tr.rotas, tr.ats, tr.spr (dec), tr.ds (pct), tr.dsD0 (pct) | — |
| HSE (mês) | colaboradores, checklists, ginástica, DDS, links (`HseLanc`) | — |

- Tipos: `int`; `pct` digitado em % e gravado em fração (4 casas); `dec`. Valor inválido bloqueia o salvamento.
- Salvar grava **só o que mudou** (`Base.indicadoresSave` → `indDiff`) + os calculados, origem "Lançamento no app".
  Apagar um valor grava `Status = excluido`.
- Cada campo mostra o **dia anterior** ao lado. Trocar de dia/área com alteração digitada pede confirmação.
- **Sugestões** (campo vazio vem preenchido em verde, com a origem no título):
  - `rec.am` / `rec.pm`: soma das horas do **Recebimento por hora** salvas dentro da janela do turno (`RECEB_JANELAS`;
    AM = janela do AM, PM = janela do **PM1**). Janela que vira a noite começa **na véspera**; a hora conta pelo início;
    para cada hora vale o salvamento mais recente que a contém.
  - `rev.avariaHub/Soc/Xpt`: contagem de avarias do dia na tela Avarias por origem (Hub/SOC/XPT).
  - `tr.rotas` = ATs do Audit do dia (AM+PM1+PM2); `tr.spr` = pedidos iniciais ÷ rotas; `tr.ats` ("ATs no piso") =
    rotas **noshow** do Audit, sem as validadas como erro.
- Só-consulta (Gerente) ou sem planilha: campos somente leitura.
- **HSE do mês**: grava o mês inteiro como um registro (guia HSE). STATUS: "", Realizado, Pendente. "Copiar do mês
  anterior" traz a estrutura sem os status. DDS com todos os dias do mês. Linhas vazias são limpas antes de gravar.

### 7.3 Recebimento por hora — [js/receb.js](js/receb.js) (`window.Receb`)

- Fonte: painel WFM de produtividade do SPX (`hubApi.spxWfm()` → `POST /api/wfm/admin/dashboard/list`, até 10
  páginas de 24 operadores). `parse()` ordena `time_list` (vem da mais recente para a mais antiga) e alinha
  `efficiency[i]` de cada operador. Operador com "@" = e-mail (conta de sistema, aparece apagado).
- **Turnos**: AM, PM1, PM2. **Início** = `RECEB_JANELAS[turno].inicio` (config do hub) ou, sem janela, o início
  digitado no aparelho (`hub.receb.inicio`) ou o padrão (AM 06:00, PM1 14:00, PM2 22:00).
  **Fim** = fim da janela (hora que **começa** no fim ou depois não conta; com fim 05:30 a hora das 05:00 entra);
  sem janela = sem fim.
- **Dia do turno** (convenção de todo o app): turno noturno (início ≥ 18:00) pertence ao dia em que **termina** —
  AM do dia 15 = 22:00 do dia 14 → 05:30 do dia 15. Na guia RecebimentoHora ele é **gravado no dia em que começou**
  (`sDay()`), e `showDay()` converte de volta. A tela abre sozinha no turno rodando (depois das 22:00 = AM de amanhã)
  e acompanha o relógio enquanto o dia não for escolhido à mão (`st.pinned`).
- **Cálculos** (`forecast`): recebido = Σ horas do turno; **ritmo** = média das 2 últimas horas completas com
  recebimento (sem hora completa: hora em andamento proporcional, mínimo 15 min); **falta** = meta − recebido;
  **previsão** = agora + falta ÷ ritmo (sem previsão depois do fim da janela); por operador: total, pacotes/hora ativa.
- **Meta** ("Pacotes a receber"): digitada; guardada no aparelho e gravada na hora.
- **Atualização**: botão "Atualizar do SPX"; depois da 1ª consulta repete a cada **10 min** enquanto a tela estiver
  aberta. **Grava** linha nova só se: nada salvo ainda, começou hora nova, ou último salvamento > 60 min (`saveDue`,
  usa o salvo da planilha de qualquer aparelho). Resultado salvo antigo é cortado no fim da janela (`clip`).
- **Bancadas**: cruza com o Mapa de piso do mesmo dia/turno — quem estava em "Recebe" em cada bancada, por versão do
  mapa vigente no início de cada hora.
- **Dashboard** (aba): turnos salvos no período do filtro; produtividade por colaborador (pacotes por hora ativa),
  perfil médio por hora do dia, ranking.
- Usado por: Reports Parcial (Recebido/meta + mini-gráfico), Lançar indicadores (sugestão rec.am/rec.pm).

### 7.4 Mapa de piso e Erros de piso — [js/piso.js](js/piso.js) (`window.Piso`)

Maior módulo (~2000 linhas). Créditos: idealizado por Guilherme Nogueira.

**Estrutura do mapa** (gravado na guia MapaPiso por `iso|turno`, JSON):
```
map = { layout, versions: [{ from: 'HH:MM'|'', tipo: ''|'intervalo'|'volta', slots: { chave: 'Nome' } }],
        board: { s2: [{t, n, to}], aud: [...] }, audFaixas: { letra: [{t, faixas:[{n,de,ate}]}] }, rotas: {de:'E-7', ate:'H-2'} }
```
- **Layout padrão** (`DEFAULT_LAYOUT`): 4 mesas (Mesa 4 = Volumoso) com Indução 2, Recebimento/Etiquetagem 2 bancadas
  × 2 pessoas (`REC_SIZE`: posição 0 = **recebe/bipa**, 1 = **etiqueta**), Sorting 2; letras A–L com 2º Sorting e Auditoria
  (2 cada, listas de 0 a 50); Descarga 4; XPT 2; 5S 2; Gaioleiros 2; 20 rotas por letra (+ exceções `rotasLetra`).
  Mapa novo herda o layout do último mapa salvo.
- **Chaves de vaga**: `m1.ind.0`, `m1.rec.<bancada>.<0|1>`, `m1.sort.0`, `s2.C.0`, `aud.C.0`, `desc.0`, `xpt.0`, `s5.0`,
  `gaio.0`, `int.0` (intervalo, fora do layout). Bancadas numeradas em sequência entre mesas (Mesa 1: 1–2, Mesa 2: 3–4…).
- **Funções** (`FUNCS`): Indução, Recebimento/Etiquetagem, Sorting, 2º Sorting, Auditoria, Descarga, XPT, 5S, Gaioleiros, Intervalo.
- **Mudanças (versões)**: a versão que vale num horário = a última que começou até ele (`versionAt`). Mapa salvo de hoje
  ⇒ editar vira **Troca de função** com horário; modo **Corrigir** corrige a mudança aberta e **propaga** para as
  seguintes que ainda tinham o mesmo nome na vaga (até a primeira troca feita de propósito). Horário manual volta a
  "agora" após 10 min sem uso. Desfazer cobre todas as mudanças.
- **Quadro do 2º Sorting / Auditoria** (kanban): cartões por pessoa; colunas "Disponíveis" + letras; mover grava
  movimento com horário (`to` = letra, `pool`, `int`, `''`). Vale para o turno inteiro. "Disponíveis" sugere quem já teve
  função no dia.
- **Auditoria por rota**: cada rota é de um auditor; a letra tem N rotas, divididas em **faixas iguais** entre quem
  audita a letra naquele horário (ordem de chegada). Ajuste manual vale enquanto o grupo for o mesmo. Rotas do turno
  `de/até` (ex.: E-7 → H-2); sugestão: continuar do turno anterior do dia (AM → PM1 → PM2).
- **XPT**: cada vaga é um destino para o turno inteiro; XPT vale pelo começo do nome (`XPT-SMD-01-X` → `XPT-SMD`).
- **Salvar**: antes de gravar, lê o que outra pessoa salvou do mesmo dia/turno e **junta vaga a vaga** (`merge`:
  o que nós mudamos em relação à base fica nosso; senão o deles; quadros juntam movimentos). Só vagas do layout atual.
  Histórico: restaurar um salvamento anterior (`Base.mapaHistory`).
- **Rodízio** (últimos `HIST_DAYS` = 10 dias): mapa preenchido ⇒ redistribui as mesmas pessoas; mapa vazio ⇒ preenche
  com quem trabalhou neste turno nos últimos 10 dias, cada um numa função **diferente** das que fez; vagas 🔒 e intervalo
  ficam; vagas mais usadas primeiro. **Descarga, Indução e mesa de Volumoso só homens** — sexo **presumido pelo primeiro
  nome**, revisado pelo líder antes (correções em `hub.piso.sexo`); "?" não entra nessas vagas. Diarista pode ocupar várias vagas.
- **Intervalo**: 1ª leva prioriza volumoso, descarga e 1º sorting; 2ª leva prioriza recebimento/etiquetagem; não
  esvazia uma função de uma vez; **um intervalo por pessoa por dia** (todos os turnos).
- Nomes: comparação sem "[ops123]", sem matrícula (GN/SPXBR), sem acento, maiúsculas (`nk`/`canon`); sugestões vêm do
  HSE do mês; o mapa grava o nome como texto.
- **Dashboard dos mapas** (js/piso-dash.js; recebe as regras do mapa em `k`): quem fez cada função no período, diaristas, intervalos, cobertura; **Rodízio %** = pessoas
  que começaram o turno numa função diferente da do início do mesmo turno no dia anterior.

**Erros de piso** (guia ErrosPiso por ID; categorias `CATS`: Sorting, Etiquetagem, XPT, Backlog, Não recebido):

| Tipo | Informado | Responsável (`respFor`, mapa vigente no horário) |
|---|---|---|
| Sorting | gaiola onde o pacote **estava** (ex.: C-12) + horário | **auditor da rota** (faixa de rotas da letra) naquele horário |
| Etiquetagem | operador SPX que bipou (busca no rastreio) + horário | quem está na vaga **Etiqueta** da bancada desse operador (se ele mesmo etiqueta, ele) |
| XPT | XPT do pacote | quem estava na vaga daquele XPT no turno (senão, no dia) |

- Etiquetagem usa a **janela de recebimento** do turno (`RECEB_JANELAS`, configuradas por hub — ver 7.9): o operador só vale se bipou dentro
  da janela (`ParcelCore.receiverInWindow`). Bipado **antes** = **Backlog**; **depois ou nunca** = **Não recebido**;
  turno sem janela (PM2) = sem etiquetador. Nesses casos não há responsável.
- Busca no SPX precisa da Sessão SPX; sem ela o registro fica sem responsável e o líder completa depois
  ("Buscar responsáveis" do turno). "Refazer responsáveis" recalcula o período com as regras atuais.
- `erroSave` não regrava se nada mudou.
- **Modo registro (kiosk)**: tela cheia para operadores: bipa o pacote (leitor manda Enter), escolhe o tipo e a gaiola;
  não mostra responsáveis (calculados por trás). Sair exige `KIOSK_PASSWORD` (config; não é segurança). Fica em
  `hub.kiosk`: ao reabrir o app volta direto nele em tela cheia. Android: plugin HubWindow + botão voltar bloqueado.
- **Análise do período**: filtros por tipo (salvos), ranking de pessoas (diaristas fora), erros por mil pacotes
  (volume do modelo).

### 7.5 Integração SPX — [js/parcel-spx.js](js/parcel-spx.js), [js/spx-session.js](js/spx-session.js)

- Host `https://spx.shopee.com.br`. Endpoints: rastreio `GET /api/fleet_order/order/detail/tracking_info`,
  detalhe da AT `/spx_delivery/admin/assignment/assignment_task/detail`, produtividade `POST /api/wfm/admin/dashboard/list`.
- **Sessão**: o usuário cola o "Copiar como cURL" do navegador (bash ou cmd, com ou sem aspas nos valores); `parseCurl` aproveita só
  `ALLOWED` = cookie, x-csrftoken, device-id, app, referer, user-agent, accept, accept-language; sem o cabeçalho
  x-csrftoken, usa o cookie `csrftoken`. `curlProblem` explica a colagem errada (PowerShell, fetch, outro site). **Os x-sap-*
  (assinaturas anti-robô) ficam de fora de propósito**, diferente do wpp_bots. Sessão só em memória
  (`setSession/clearSession/hasSession`).
- **Ritmo e tentativas** (mesma lógica do sistema wpp_bots, `spxAtDetailFetcher.ts`, por regra interna da operação): no
  máximo **2 chamadas ao mesmo tempo** no app inteiro (`withSlot`), sem intervalo fixo; até **4 tentativas** por consulta. Leitura
  das respostas:
  - **Anti-robô** = corpo com `90309999` (a sessão continua valendo): espera 2,5 s × nº da tentativa; a pausa vale para
    **todas** as consultas e aparece na tela (`status()`). Esgotou → `blocked`, erro só daquele código.
  - **Sessão recusada** = 401, redirecionamento, 403 sem `"is_login":true` ou resposta que não é JSON: não repete; volta
    `noSession` e a tela pede um cURL novo.
  - **Demais falhas** (429, 5xx, retcode ≠ 0, rede, limite de 15 s): espera 0,8 s × nº da tentativa.
- **Quem envia**: no desktop, a rede do Chromium ([electron/parcel.js](electron/parcel.js) `chromiumFetch`, partição só em
  memória e `credentials: 'omit'`, para nenhum cookie ir ao disco), com o fetch do Node como plano B; no celular, o HTTP
  nativo (`capacitorFetch(CapacitorHttp)`). O resto do código é o mesmo. A tela nunca fala com o SPX direto.
- `SpxSession` (cabeçalho): botão "SPX" com bolinha de estado, diálogo de colar cURL; `SpxSession.has()`, `open(onDone)`.

### 7.6 Parcel (investigação de missing) — [js/parcel.js](js/parcel.js) + regras puras [js/parcel-core.js](js/parcel-core.js)

Créditos: Pablo Diego. Testes: `test/parcel.test.js` (fixture real em `test/fixtures/`).

**Fluxo da tela**: importar o relatório de contagem (TSV/CSV/XLSX — leitor de .xlsx mínimo próprio, valores como texto)
→ filtrar por coluna (atalho Count Type = Missing; filtros salvos por nome de coluna em `hub.parcel*`) → consultar no
SPX (`CONCURRENCY` = **2** em paralelo — o comentário em parcel.js ainda diz 3; código com erro não derruba os outros; "repetir só os que deram erro") → tabela de resultado
→ "Salvar resultado" (guia Parcel do dia) → Histórico por operador → **report diário** (texto pronto para copiar) e CSV.
Relatório e resultados ficam **só na memória** até salvar. Detalhe de AT de dias passados fica em cache no aparelho (30 dias).

**Regras de cada código** (`ParcelCore.extract(resp, {reportDay, stationName, stationId, atFromHour})`):
- **Dia do relatório** = data mais antiga da coluna "Scanned Time" (sem ela, o dia do missing do pacote).
- **Janela do dia**: `atFromHour` (21:00) da **véspera** até 23:59:59 do dia do relatório (fuso do hub).
- **Chegada**: de trás para frente, a **última** passagem pelo hub que começou até o fim da janela.
- **Missing**: o **primeiro** missing (status 581 ou "marked as missing") da janela depois da chegada; missing de
  outro dia não conta (nota "sem missing no dia").
- **Avaria**: evento com "Avaria de Produto" ou "Avaria Externa – SOC/LH/XPT" na janela → não procura AT/motorista.
  Outros textos com "avaria" não contam.
- **AT anterior**: do missing para trás, a 1ª AT **do hub** a partir das 21:00 da véspera. Sem AT ⇒ `noAt`.
  AT de outra estação ⇒ pacote de **outro XPT**.
- **Gaiola e motorista**: do detalhe da AT (`corridor_cage`, `driver_id/name`); sem detalhe, motorista do evento
  status 2 "Motorista:[ID] NOME" até 30 min depois (por proximidade) e transferências (status 420).
- **Destino** (`destOf`): último trecho do Sort Code (`SOC-GO2--HUB-LGO-03--XPT-JRU-01` → `XPT-JRU-01`). Destino ≠
  `hubCode` ⇒ não é do hub. Para pacote de XPT, responsável = quem fez aquele XPT no Mapa de piso do dia.
- **Situação** de cada código: `avaria` · `ok` (AT do hub no dia) · `xpt` · `noat` · `nomiss` · `err` · `wait`.
- Operador e-mail (@shopee.com) = sistema: salvo sem operador (não entra no feedback).
- Report diário: ordem = sem AT, avarias, do hub, XPTs (agrupados). CSV protege células que começam com `= + - @`.
- Celular: arquivos gerados vão por "Compartilhar" (`hubApi.saveFile`).

Outras funções do `ParcelCore` usadas fora do Parcel:
- `receivers/receiver(resp)`: quem recebeu no hub (evento status 10 / "chegou ao Last Mile Hub" na estação, operador pessoa).
- `firstReceipt(resp)`: **Avarias** — 1º recebimento no hub após a 1ª passagem (responsável pela avaria não vista).
- `receiverInWindow(resp, dia, janela)`: **Erros de piso** — classifica em `etiq` (dentro da janela), `backlog`
  (antes; ou antes de `backlogAntes`), `naorec` (entre `backlogAntes` e o início, depois da janela ou nunca).
- `parseTable` (TSV/CSV, separador detectado, nada vira número), `flatten` (eventos + filhos ordenados), `stripId`.

`APP_CONFIG.PARCEL` (por hub): `stationName`, `stationId`, `hubCode`, `atFromHour`.

### 7.7 Audit de gestão — [js/audit.js](js/audit.js) (`window.Audit`)

Créditos: Raisa Almeida. Importa o CSV **LMHub Audit** (validação de AT), **um por dia e turno** (AM, PM1, PM2), e analisa
o período do filtro (1 dia = visão diária; vários = acumulado + tendência).

- **Colunas usadas** (`Parser.auditRows`): AT/TO, Corridor/Cage, Total Initial Orders Inside AT/TO, Total Final Orders,
  Total Scanned Orders, Missorted Orders, Missing Orders, Validation Start/End Time (→ minutos), Validation Operator
  ("[id] Nome"), Revalidation Operator, Revalidated Count, AT/TO Validation Status, Remark.
- **Só o resumo é guardado** (`summarize`, guia Audit, até 3 pedaços de JSON): totais (ATs, pedidos iniciais, escaneados,
  missing, missorted), ATs com missing/divergência, revalidadas, **noshow** (AT com coluna E "Total Scanned Orders" vazia
  ou 0, com lista), não validadas, tempos por AT, início/fim, por operador, por corredor (missing/missorted), por hora, e
  **ATs de atenção** (missing, missorted ou tempo > meta).
- **Meta de tempo** por AT: `METAS.tempoConferenciaMin` (6 min = 00:06:00). `fmtDur` → "mm:ss" ou "h:mm:ss".
- **Agregação** (`agg`): soma relatórios; noshow descontando rotas validadas como **erro** na guia NoShow (relatório
  antigo sem contagem de noshow ⇒ `null`, reimportar); tempo médio, máximo, acima da meta, excesso, s/pedido.
- **Validação de noshow** (guia NoShow por `data|turno|AT`): confirmado · erro (não conta) · vazio (a validar, conta).
- Comparação com o relatório anterior (mesmo turno; "Todos" = dia anterior inteiro / período anterior do mesmo tamanho).
- Dia sugerido na importação: data das validações, senão a data no nome do arquivo.
- **API usada por outros módulos**: `Audit.getSaved(date, shift)`, `Audit.daySummary(date, [turnos])`
  → `{ats, initial, noshow, noshowList, avgMin, notValidated, missorted…, shifts}` (Reports, Lançar indicadores),
  `Audit.fmtDur`, `Audit.summarize` (migração legado).

### 7.8 Avarias — [js/avarias.js](js/avarias.js) (`window.Avarias`)

Créditos: Flavio Costa. Sub-abas: Registrar · Histórico · Dashboard (`hub.avarias.view`).

- Campos: BR (bipada/digitada), **Origem** (Hub, XPT, SOC), **Tipo** (Líquida, Cortante, Outra), **Setor** (Recebimento,
  Triagem, Staging, Expedição, Doca, Carregamento, Qualidade, Outro), observação; tratativa **Aberto → Em análise →
  Concluído** (+ ação tomada, evidência). Guia Avarias por ID (`AV_<data>_<base36>`).
- **Responsável só quando a origem é Hub**: quem **recebeu o pacote pela primeira vez** no hub (`ParcelCore.firstReceipt`
  pelo rastreio do SPX). Pacote que **nunca passou pelo hub** ⇒ responsável = última estação do rastreio ("enviou
  avariado"). Operador de sistema marcado. XPT/SOC: sem responsável.
- Estado da busca (`detail.lookup`): ok · naohub · semreceb · semrastreio · pendente · erro. Sem SPX (celular ou sem
  sessão) salva com responsável **pendente**; "Buscar responsáveis" completa depois.
- "Manter origem, tipo e setor" agiliza registros em sequência (Enter salva).
- Registro não usa o filtro de período; Histórico (50 por página, busca, CSV) e Dashboard usam.
- Dashboard (js/avarias-dash.js, 7.8.1): filtros em `hub.avarias` → `dash`. Taxa por 10 mil = Hub + SOC ÷ volume, só nos
  dias com volume lançado. Em aberto há mais de `LATE_DAYS` (7) dias = atrasada.
- Alimenta a sugestão de Avaria HUB/SOC/XPT em Lançar indicadores (contagem do dia por origem).

#### 7.8.1 Estratificação — [js/estrat.js](js/estrat.js) (`window.Estrat`)

Usada em Avarias, Parcel (3 sub-abas) e Mapa de piso. Regras sem tela (`filter`, `rank`, `pareto`, `cross`, `buckets`,
`prevRange`, `prevList`) testadas em `test/estrat.test.js`.
- **Dimensão** = `{k, l, get, order?, fixed?, empty?, show?, colors?}`. Campo novo num dashboard = uma linha na lista `dims` dele.
- Cada tela chama `register(id, {store, redraw})`; `store` = `{f, row, col, cor, pct}`, salvo nas preferências da tela
  (`hub.avarias`, `hub.parcel`, `hub.piso` → `dash`). No relatório do Parcel, o clique muda os filtros de coluna da tabela.
- Evolução: até 31 dias por dia, até 120 por semana, acima por mês. Período anterior só com histórico que cubra ele inteiro.
- Mapa de piso conta **pessoa-turno distinta** (`uid`): quem fez duas funções aparece nas duas e uma vez no total.

### 7.9 Usuários e hubs (Administração) — [js/admin.js](js/admin.js) (`window.Admin`)

Visível para quem `canManage()`. Ao abrir relê a Central (no máx. a cada 30 s); só redesenha se a lista mudou.
- **Usuários**: lista visível (`visibleUsers`), "aguardando hub" no topo; formulário e-mail/nome/papel/hubs/status com as
  regras de 5.1 (trocar o papel muda se é 1 ou vários hubs).
- **Hubs** (só Admin): ID, nome, cidade, status; **estação SPX** (`PARCEL`: stationName, stationId, hubCode, atFromHour);
  **metas** (`METAS`: absMax, dsMin, dsD0Min, aderenciaMin, missingMax em %; phd; tempoConferenciaMin);
  **janelas de recebimento** (`RECEB_JANELAS`: AM início/fim, PM1 início/fim/backlogAntes, PM2 início/fim). Hub novo
  começa com metas e janelas do hub atual. Tudo vai no JSON "Configuração" da guia Hubs.
- **Planilhas de dados por ano**: vincular link (cria as guias) ou "Criar planilha" (`Central.createFile`, lembrete de
  compartilhar como Editor com a organização).
- **Importar planilhas mensais** (só leitura): lê os links (padrão `MONTHLY_SHEETS_IMPORT`), `buildModel` → `modelRows`
  → grava em Indicadores (e HSE) do hub, por ano, **só o que falta/mudou** (`parseExisting` + `indDiff`).
- **Copiar da planilha-base antiga** (só leitura): copia as guias para a planilha do hub sem repetir linhas (compara
  como texto, sem células vazias do fim), em lotes de ~1,5 MB.
- **Registros**: lê a guia Logs (`baseReadTab`) do hub — erros e alertas dos aparelhos.

### 7.10 Painéis regionais — [js/regional-core.js](js/regional-core.js) (regras), [js/regional.js](js/regional.js) (colar), [js/regional-views.js](js/regional-views.js) (telas)

KPIs que os analistas acompanham na planilha regional. Testes: `test/regional.test.js` (fixtures em `test/fixtures/regional/`).

- **Colar** (Ferramentas → Colar painéis regionais): o analista copia a guia inteira do painel no Sheets (Ctrl+A, Ctrl+C)
  e cola. `RegionalCore.parse(texto, hubs, names)` reconhece o painel pelo texto (`PANELS[].test`), acha as linhas de hub
  (código `HUB-XXX-NN` → ID `XXXNN`, ou nome da estação "LM Hub_…" cadastrada / aprendida de outro painel), as datas
  (campo "Data:" — aceita dd/mm e mm/dd e escolhe a que bate com as colunas — ou datas nos cabeçalhos) e os valores.
- **Painéis** e caminhos gravados na guia **Indicadores** de cada hub:

| Painel | Caminhos |
|---|---|
| Painel HSE (semana; gravado no último dia da semana) | hse.spi, hse.dds, hse.gl, hse.ca, hse.sw, hse.opa, hse.opaRes |
| Parcel Sweeper (% inventário realizado) | reg.sweeper |
| Outra Rota | reg.outraRota (+ .meta) |
| Aging do inventário > 24 h | reg.aging24 (+ .meta, .vol) |
| Leftover | reg.leftover.{meta,pct,qtd,ib,ob,arrived,transported,received,assigning,assigned,packing,packed,nonRouted,hubMissing,returnedOnHold} |
| Tempo de conferência e ociosidade | reg.conf.{giro,tempo,deslocamento,operacao,setup,auditoria,finalizacao,ociosidade,pacMin} |
| Produtividade LM | reg.prod.{meta,phd,dw,aderDw,phdRec} |
| Auto Add | reg.autoAdd.{pct,pacotes,media7} |
| Expedição (Ops clock) | reg.exp.{pct,amIni,amFim,pmIni,pmFim,setup} |

- Tipos de valor: `pct` ("67.08%"→0.6708), `num`/`int` (aceita 1.234,5 e 1,234.5), `dur` ("0:21:14"→segundos),
  `clock` ("5:49"→minutos do dia), `pair` ("16738 / 1831").
- **Gravação**: só hubs que a conta tem; por hub lê a guia Indicadores e grava só o que mudou (`indDiff`); uma planilha por
  ano (virada do ano); respeita a cota (~60 leituras/gravações por minuto): pausa entre hubs, e se o Google pedir, espera
  1 min e continua (até 3×). Planilha sem a guia Indicadores ⇒ cria as guias e regrava.
- **Telas** (`RegionalViews`, `FX` = rótulo, tipo, direção boa, meta ou faixa `th` [bom, atenção]): abas Visão geral ·
  Leftover · Conferência · Produtividade · Expedição e Auto Add · Inventário e qualidade · HSE.
  Por hub (Qualidade → Painéis regionais, no tempo) e todos os hubs (Consolidado, lado a lado: placar, destaques,
  rankings, matriz de calor, linha do tempo das ondas de expedição). Bloco resumido na Visão geral do hub
  (`RegionalViews.overview`). Cor good/warn/bad pela meta do dia ou pela faixa.

### 7.11 Consolidado dos hubs — [js/consol.js](js/consol.js) (`window.Consol`)

Para papéis MULTI. Lê a planilha de dados de **cada hub** (`baseRead`, só leitura; cache de 3 min) no ano do fim do
período. Por hub: volume, dias, média/dia, PHD médio, DS médio, %ABS, avarias (abertas), erros de piso, pacotes do
Parcel e sem AT. Hub sem acesso/planilha aparece com o erro. Aba "Operação" + abas dos painéis regionais.
⚠ Lê as linhas cruas por **índice de coluna** (ex.: Avarias `r[14]` = Gravado em) — mudar colunas no BASE_TABS exige
revisar aqui.

### 7.12 Reuniões — [js/reunioes.js](js/reunioes.js) (`window.Reunioes`)

Apresentação montada pelo usuário: lista de indicadores + período padrão (ontem, últimos 7 dias, semana passada…).
Guia Reunioes (equipe toda); sem planilha, `hub.reunioes` no aparelho. Testes: `test/reunioes.test.js`.
- **Catálogo** (`CATALOG`): `{key, area, label, fmt, agg, meta}` — `agg`: `sum` · `avg` · `last` · função própria
  (ponderada, ex.: PHD = volume ÷ (pessoas + DW); aderência = real ÷ projetado; %ABS = abs ÷ presentes).
  Áreas: Recebimento, HC & PHD, Transporte, Inventário, Reversa. `meta(M)` → `{v, dir: 'min'|'max'}` vindo de `METAS`.
- **Painéis regionais e HSE** no catálogo: gerados de `RegionalViews.FX` (nome, formato, direção, meta), só oferecidos com a
  Central ligada; valores por `Base.indicadorGet` (guia Indicadores do hub), não pelo modelo. Estoques valem pelo último
  dia, Auto Add em pacotes soma, o resto é média simples dos dias. Meta = a mais recente colada até o fim do período
  (busca 60 dias); sem meta colada, não acusa "fora da meta".
- **HSE é semanal** (gravado no domingo; `weeks()`): entram as semanas que tocam o período; sem nenhuma, vale a mais
  recente. O gráfico mostra até 12 semanas e a comparação é com a semana anterior. OPA soma as semanas.
- Para **adicionar indicador**: uma linha no catálogo com o caminho do modelo (`MODEL_SERIES`).
- Apresentação: tabela dia a dia, um gráfico SVG próprio por indicador (sem Chart.js; meta tracejada, dias fora da meta
  em vermelho, rótulos só no maior/menor/último), variação ▲▼ contra o período anterior de mesmo tamanho, modo tela
  cheia (← → espaço, Home/End, Esc, arrastar no celular).
- **Modo apresentação** (`present()`, classes `ap-`; `rs-` é dos reports): capa, resumo, um slide por indicador e a tabela
  (some com um dia só). Tudo é medido em `--u` (1/160 da largura ou 1/90 da altura), igual em `unit()` e no CSS. Com menos
  de 4 dias, o gráfico mostra `CTX_DAYS` (14) dias, os anteriores mais claros; se eles
  quase não têm lançamento, os últimos 14 dias com dado em até `CTX_BACK` (90). Com até `FEW_POINTS` (3) valores, em vez
  do gráfico aparecem barras deitadas comparando os dias com a meta (`fewBars`); um valor só e sem meta, o slide é o número (`ap-solo`).

## 8. Módulos de apoio

| Módulo | Função |
|---|---|
| [js/tour.js](js/tour.js) `Tour` | Passo a passo guiado ("?" no topo). Roteiros em `STEPS[idTela]` (ou da sub-aba aberta); seletores por card (`section.card` pelo título), KPI (`.kpi`), `.section-sub`. Passo sem elemento é pulado. 1ª vez no aparelho: roteiro geral (`hub.tour.geral2`). **Tela nova ⇒ adicionar roteiro aqui.** |
| [js/help.js](js/help.js) `Help` | Ícone "?" ao lado de números: `Help.tip('chave')` → texto em `TEXTS` (naoBipados, outraRota, noshow…). |
| [js/updater.js](js/updater.js) `Updater` | Desktop: electron-updater (Release do GitHub; disponível → baixando → "Reiniciar e instalar"). Android: API pública de Releases, oferece o .apk. Verificação manual em Configurações. Falha silenciosa. |
| [js/applog.js](js/applog.js) `AppLog` | Erros (onerror, promessa rejeitada, console.error) e lentidão (`timer(kind,label)`; limites `LOG_SLOW_MS`: refresh 12 s, render 1,5 s, central/base 6 s). Desktop: arquivo do dia em `logs/`; celular: fila `hub.logq` (300). A cada 5 min envia à guia **Logs** do hub (repetidos viram "Vezes"). |
| [js/ui-confirm.js](js/ui-confirm.js) `UiConfirm` | Confirmação dentro do app. **Nunca usar `confirm()/alert()` nativos** (no Electron travam a digitação). |
| [js/theme-init.js](js/theme-init.js) | Aplica `hub.theme` antes de desenhar (evita piscar). |
| [js/charts.js](js/charts.js) `Charts` | Wrappers do Chart.js, `esc`, `fmt` (int, dec, pct), cores. |
| [js/spx-session.js](js/spx-session.js) | Ver 7.5. |

## 9. Testes, scripts e convenções

**Como validar uma mudança** (não há lint nem typecheck configurados no projeto):
1. `npm test` — sempre (89 testes, cerca de 5 s; Node 24 local: `export ASDF_NODEJS_VERSION=24.2.0`).
2. Mudou tela/CSS: abrir o app (`npm start`) ou o navegador em modo demonstração (`node scripts/serve.js`) e ver a tela.
3. Mudou guias/colunas: abrir o app numa planilha de teste e ver se `ensureTabs` criou o cabeçalho. **Nunca testar em
   planilha de produção nem nas `READ_ONLY_SHEETS`.**
4. Mudou leitura/gravação em massa: `loadtest/` (k6 + `node loadtest/mock-sheets.js`) para conferir a cota.
5. Mudou build: `npm run dist:win` local (precisa do `google-oauth.local.json`) ou `npm run mobile:build`.

**Testes** (`node --test test/*.test.js`):

| Arquivo | Testes | Cobre |
|---|---:|---|
| test/central.test.js | 8 | cadastro automático, liberação por papel, hubs preservados, criar planilha, escolher a própria função |
| test/model.test.js | 2 | planilha mensal → Indicadores → modelo; calculados refeitos |
| test/parcel.test.js | 37 | parcel-core (extract, AT, avaria, destino, receiver, janela, firstReceipt), parseCurl/ritmo/WFM do SPX **e também** mapa de piso (vagas, versões, correção, merge, auditoria por rota, XPT), recebimento por hora (horas, previsão, janela), sugestões do Lançar, noshow do Audit, carga do base.js |
| test/mobile-spx.test.js | 4 | SPX via CapacitorHttp (sessão, POST, 302, tempo esgotado) |
| test/regional.test.js | 7 | colagens reais de cada painel (fixtures em test/fixtures/regional/) |
| test/visao.test.js | 4 | resumo da Visão geral, período anterior, metas por dia e por semana |
| test/estrat.test.js | 5 | filtros, tabela cruzada, contagem distinta, períodos, dashboard do mapa |
| test/reunioes.test.js | 6 | períodos padrão, agregação, painéis regionais, HSE semanal, tempo e horário |

Os módulos de tela são testados carregando o arquivo com `window`/`document` falsos (ver o topo de cada teste).
Sem testes: rodízio e intervalos do piso, `respFor` dos erros, chunks/fila do base.js, `turnoDay/sDay` do receb, reports.
Lógica pura nova ⇒ módulo `*-core.js` que exporta para Node + teste.

**Scripts**: `set-version.js` (versão em js/version.js + versionCode Android), `build-mobile.js` (monta `mobile/www`),
`serve.js` (servidor local do navegador, 127.0.0.1:8080, bloqueia `electron/credentials`), `check-oauth.js` (impede build sem client OAuth).

**Convenções de código**
- Cada tela = IIFE em `window.X` com `render(ctx)`; HTML por template string com `esc()`; eventos delegados ligados uma
  vez (`bound`); estado em `st`; preferências em `ls` (localStorage `hub.<modulo>`).
- Datas ISO `AAAA-MM-DD` no fuso `America/Sao_Paulo` (`toLocaleDateString('sv-SE', {timeZone})`); horários `HH:MM`.
- **Turno da noite (início ≥ 18:00) pertence ao dia em que TERMINA** (AM do dia 15 = 22:00 do 14 → 05:30 do 15). Exceção
  histórica: RecebimentoHora grava pelo dia de **início** (ver 7.3).
- Textos de tela e comentários em português simples; comentários explicam a **regra de negócio**.
- CSS: [css/style.css](css/style.css) — `.card` é flex column; `.grid` com `w3, w4, w5, w7, w8, w12`; tokens `--ru-*`
  dos painéis regionais; **regra global `svg { width: 18px; height: 18px; … }`** (todo SVG grande precisa de tamanho
  próprio); o seletor de data ganha setas por JS (`decorateDates`); tema claro/escuro por `data-theme`.

**Chaves de localStorage** (todas com prefixo `hub.`):
- Casca (app.js, valor texto): `tab`, `theme`, `nav`, `range`, `demo`.
- Central (JSON): `central` (cópia da Central), `centralEnsured`, `hub` (hub escolhido).
- Base (JSON): `basePending` (fila de gravação), `baseEnsured`, `baseMigrated`, `user` (nome no modo antigo).
- Telas: `receb`, `piso` (inclui `sexo`), `kiosk`, `parcel`, `parcel.ats` (cache de ATs, 30 dias), `avarias`, `audit`,
  `reunioes`, `rpDraft`, `rp.<data>`, `rp.obsH`, `regNames`, `rvHubTab`, `rvConsolTab`, `tour.geral2`, `logq`.
- Celular, fora do localStorage: Preferences `hub_google_pending`; SecureStorage `hub_google_auth`.

## 10. Duplicações e pontos de atenção

Levantamento de dezembro/2026 (v2.0.10). D1–D15 e C1 resolvidos na refatoração das duplicações (branch
refactor/duplicacoes, depois da v2.0.11). Ao corrigir outro item, marque-o aqui como resolvido (com o PR) e atualize as
seções afetadas.

### 10.1 Código repetido

| # | O quê | Onde | Proposta |
|---|---|---|---|
| D1 | ✅ **Resolvido** (branch refactor/duplicacoes): agora tudo fica em `js/sheets-core.js` (UMD), usado por `electron/main.js`, `electron/googleAuth.js` (OAUTH) e `js/mobile-api.js`; teste em `test/sheets-core.test.js`. Antes: Ponte da plataforma inteira em dobro: `BASE_TABS`, `CENTRAL_TABS`, `READ_ONLY_SHEETS`, `httpFetch`, `sheetsGet`, `ensureTabs`, ranges do `base:read`, `createBase`, URLs/escopos do OAuth | electron/main.js + electron/googleAuth.js × js/mobile-api.js | `js/sheets-core.js` (UMD, como parcel-spx.js) com definições e funções que recebem o `fetch`; hoje está igual (conferido em dez/2026), mas qualquer mudança precisa ser feita em dois lugares |
| D2 | ✅ `splitChunks(json, max, msg)` em js/base.js (Audit, Parcel, Mapa, Receb, HSE, Reuniões); leitura com `parseAt` (junta os pedaços). Teste em test/base.test.js. Antes: Quebrar/juntar JSON em pedaços (`for (k…; k += CHUNK)` + limite) | js/base.js (5×) | `splitChunks(json, max, msg)` / `joinChunks(row, at, n)` |
| D3 | ✅ helpers comuns no base.js: `cellsOf`, `parseAt` (JSON quebrado = linha ignorada) e `older` (vale a mais recente); `applyData` percorre a tabela `TABS` (guia → campo → função), também usada pela fila. Cada `apply*Row` ficou só com as colunas da sua guia (formatos diferentes demais para uma regra genérica). Antes: 10 funções `apply*Row` com o mesmo "vale a mais recente por chave" | js/base.js | tabela declarativa `{tab, key, atCol, parse}` + `applyRow` genérico |
| D4 | ✅ `Util.latestBy(rows, key, atCol)` (consol.js). Em model.js e piso.js o nome `latest` era outra coisa (não era cópia). Antes: `latest()` (a mais recente por chave) | js/consol.js, js/model.js, js/piso.js | usar o mesmo helper do D3 |
| D5 | ✅ `Util.todayIso`, `addDays`, `brDate`, `brShort` em todas as telas. Ficaram próprios só os formatos diferentes (reports.js em dd/mm/aaaa). Antes: Helpers de data: `addDay(s)`, `brShort`, `brDate`, `todayIso`, `fmtDay`, `toLocaleDateString('sv-SE'…)` | audit, receb, reports, reunioes, avarias, piso, lanc, regional, central, base, parcel (8+ arquivos) | `js/util.js` → `Util.date.*` |
| D6 | ✅ `Util.TZ` e `Util.TZ_OFFSET_H` (UTC−3); `tsAt` substitui `OFF`/`OFF_H`; `ParcelCore.DEFAULTS.tzOffsetMin` vem de `TZ_OFFSET_H`. (sheets-core usa o nome do fuso só ao criar planilha.) Antes: Fuso em 4 formas: `TZ` (avarias, lanc, parcel, piso, receb), `OFF = -3*3600` (receb), `OFF_H = 3` (lanc), `tzOffsetMin: -180` (parcel-core) | idem | uma constante `HUB_TZ` + offset derivado |
| D7 | ✅ `Util.isNightStart`, `crossesMidnight`, `janTxt`, `tsAt` (receb, reports, lanc, piso). O texto curto da janela no Recebimento por hora ("22:00 da véspera – 05:30") continua próprio de propósito. Antes: Turno da noite: `nightIni` (receb), `night` (reports, lanc), `inicio > fim` (piso, parcel-core); `janTxt` com textos diferentes em receb e piso | receb, reports, lanc, piso, parcel-core | módulo `Shifts`: `isNight`, `endDay/startDay`, `windowTs`, `janTxt` |
| D8 | ✅ `Util.TURNOS` (receb, piso, ponte). Antes: Turnos `['AM','PM1','PM2']` repetidos | audit, receb, piso, mobile-api, main | uma constante `TURNOS` |
| D9 | ✅ `Util.MESES`, `MESES_CURTOS`, `DIAS_SEMANA` (app, hselanc, reunioes, charts). Antes: Meses e dias da semana (`MONTHS`, `MES`, `WEEK`, `WD`) | app, hselanc, reunioes, charts | `Util.date` |
| D10 | ✅ `Util.prefs()` (JSON em hub.<chave>: central, base, regional, regional-views), `Util.screenPrefs(chave)` (objeto único da tela: avarias, piso, receb), `readJson/writeJson/removeKey` (parcel, audit, applog, reunioes, kiosk) e `readText/writeText` (casca do app.js, que grava texto). Formatos gravados não mudaram (as preferências salvas continuam valendo). Teste em test/util.test.js. Antes: Preferências locais: 4 helpers `ls` diferentes (app.js grava **texto**, central/base gravam **JSON**, telas usam objeto único `hub.<tela>`), mais `lsGet/lsSet` em applog e reunioes | app, central, base, avarias, receb, piso, parcel, audit, reunioes, applog | `Util.store(prefixo)` com um formato só |
| D11 | ✅ `esc` só de `H.esc` = `Util.escHtml` (charts, tour, updater, reunioes). Antes: `esc` redeclarado (já existe em `Charts.esc`) | 17 arquivos | usar `H.esc` |
| D12 | ✅ `Util.shortName`, `countBy`, `options`, `cleanErr` (avarias, piso, receb, admin, app, base, central, regional, updater). `$` ficou em cada tela (uma linha, sem ganho). Antes: `shortName`, `countBy`, `opts()` de `<select>`, `$ = id => getElementById` | avarias, receb, piso, parcel, admin | `Util` |
| D13 | ✅ `Util.csv(rows)` + `Util.download(nome, texto, onError)` (parcel, avarias). Antes: Download/CSV: proteção de fórmula `= + - @`, "no celular usa Compartilhar" | parcel, avarias, admin | `Util.csv(rows)` + `Util.download(nome, texto)` |
| D14 | ✅ não eram cópias: `SLOW_MS` mede cada chamada ao Google (por canal) e `SLOW` a operação inteira na tela (por tipo). Documentado nos dois arquivos. Antes: Limites de lentidão em dois lugares: `SLOW_MS` (main, por canal) e `SLOW` (applog, por tipo) | electron/main.js, js/applog.js | uma tabela só (ou documentar a diferença) |
| D15 | ✅ `screenCtx(id, extra)` monta o ctx de cada tela; telas com dados próprios marcadas com `ownData: true` na tabela `TABS` (sem a lista fixa no `renderAll`). Antes: `ctx` de cada tela montado um a um; lista fixa de abas excluídas no `renderAll` | js/app.js | montar o `ctx` uma vez; marcar na tabela `TABS` se a tela redesenha no refresh |

### 10.2 Constantes e comentários divergentes

| # | O quê | Onde |
|---|---|---|
| C1 | ✅ comentário corrigido para CONCURRENCY = 2. Antes: `CONCURRENCY = 2`, mas o comentário da seção diz "no máx. 3 ao mesmo tempo" | js/parcel.js:13 × :739 |
| C2 | Node 24 local × Node 20 no CI × "Node 20+" no README | .github/workflows/release-desktop.yml, README.md |
| C3 | Padrões de `PARCEL` em dois lugares: `APP_CONFIG.PARCEL` (config.js) e `ParcelCore.DEFAULTS` (parcel-core.js: stationName, stationId, atFromHour) | js/config.js, js/parcel-core.js |
| C4 | Nome do produto fixo "HUB LGO 03" (`productName`, `appId`, nomes dos instaladores, pacote Android `br.hub.lgo03.dashboard`) num app multi-hub | package.json, android/ |

### 10.3 Código possivelmente morto (a verificar antes de remover)

Exportados e sem uso fora do próprio arquivo (busca em js/, electron/, test/, index.html):
`Base.setField`, `Base.clearReport`, `Base.parcelDelete`, `Base.hasIndicadores`, `Audit.invalidate`, `Piso._board`,
`ParcelCore.receivers` (só usado dentro do core), `Parser.titleCase`/`toDate` (usados dentro do parser e no reports).
Legado ainda ligado ao **modo antigo** (sem Central): `reports:*`, `audit:*` locais, `sheets:fetch`, `config:get/save`
dos links mensais, `migrateOnce`, `BASE_SHEET_URL`. Só remover se o modo antigo for abandonado (**decisão do dono**).
Projeto `ios/` e o script `mobile:ios` sem uso conhecido. Testes de exemplo do Capacitor em
`android/app/src/test` e `androidTest`.

### 10.4 Arquivos grandes demais

| Arquivo | Linhas | Sugestão |
|---|---:|---|
| js/piso.js | 1881 | `piso-core.js` (versões, merge, respFor, rodízio, intervalos — testável) + telas (mapa, quadro, erros, kiosk, dashboard) |
| js/app.js | 1375 | separar dashboards (`render*`) da casca (abertura, menu, período) |
| js/parcel.js | 890 | separar leitor de .xlsx/CSV e o report diário |
| css/style.css | 1641 | ok para CSS único; separar por tela se crescer |
| test/parcel.test.js | 663 | contém testes de piso, receb, lanc, audit, base: separar por módulo |

### 10.5 Segurança e privacidade

| # | Ponto | Risco |
|---|---|---|
| S1 | `KIOSK_PASSWORD: 'admin123'` em texto puro no repositório **público** | qualquer um sai do modo registro; aceito de propósito, mas a senha deveria ficar na config do hub (Central) |
| S2 | IDs das planilhas (Central, seed, mensais, READ_ONLY_SHEETS) no código público | não dão acesso sozinhos, mas expõem onde estão os dados; acesso depende só do compartilhamento no Drive |
| S3 | Papéis só valem dentro do app; a planilha do hub é Editor para a organização | quem usar a API direto grava sem passar pelas regras da Central |
| S4 | `android:allowBackup="true"` | backup do Android pode copiar cache com nomes de colaboradores (**a verificar**) |
| S5 | CSP do celular com `'unsafe-inline'` em script | menor proteção contra injeção que o desktop |
| S6 | `js/updater.js` faz `fetch` à API do GitHub sem tempo limite próprio | janela de atualização pode ficar esperando (falha é silenciosa) |
| S7 | Sexo presumido pelo primeiro nome (listas `F_NAMES`/`M_NAMES` em piso.js) | dado sensível inferido; fica só no aparelho e é revisado pelo líder |
| S8 | `google-oauth.local.json` no worktree é um link para o checkout principal | cuidado para não versionar ao copiar/mover |

### 10.6 Falta de testes onde mais quebrou

Rodízio e intervalos (piso), `respFor` dos erros de piso, fila do base.js (a leitura e os pedaços já têm teste em test/base.test.js), `turnoDay/sDay/showDay` do receb
(bug do dia do turno corrigido na v2.0.10), cálculos dos reports.

### 10.7 Documentação desatualizada

- **DEPLOY.md**: descreve `npm version patch` + `git push --follow-tags` (o fluxo real é por PR e tag na main, ver 3); "Primeiro
  uso" fala em "Conectar planilhas" e links mensais (modo antigo); "Compartilhe a planilha-base" (hoje: Central + planilha do hub).
- **docs/MANUAL.pt-BR.md**: seção "Multi-hub (em teste local)" (já lançado na v2.0.0); várias seções falam da
  "planilha-base" e das planilhas mensais; não tem seções de Lançar indicadores, Painéis regionais, Consolidado e
  Usuários e hubs (a verificar se estão em outro lugar).
- **README.md**: "Node.js 20+" (ver C2); a seção de build cita `dist:linux`, que o CI não gera.
- **index.html**: o rodapé ainda tem "Conectar planilhas" (modo antigo) — conferir se aparece no modo multi-hub.

---

## 11. Tabela de constantes

| Nome | Valor | Arquivo | Efeito |
|---|---|---|---|
| `METAS.absMax` | 0.05 | js/config.js (por hub na Central) | % ABS máximo (✓/⚠) |
| `METAS.dsMin` / `dsD0Min` | 0.98 / 0.95 | js/config.js | DS e DS D0 mínimos |
| `METAS.aderenciaMin` | 0.90 | js/config.js | recebido ÷ projetado mínimo |
| `METAS.missingMax` | 0.005 | js/config.js | % missing máximo |
| `METAS.phd` | 457 | js/config.js | meta de PHD (pacotes ÷ (pessoas + diaristas)) |
| `METAS.tempoConferenciaMin` | 6 | js/config.js | minutos por AT no Audit (00:06:00) |
| `RECEB_JANELAS` | AM 22:00–05:30; PM1 09:00–11:15 (backlogAntes 05:30); PM2 null | js/config.js (por hub) | janela de recebimento: Erros de piso, Receb. por hora, sugestão rec.am/pm |
| `PARCEL` | stationName 'LM Hub_GO_Anápolis', stationId 9657, hubCode 'HUB-LGO-03', atFromHour 21 | js/config.js (por hub) + `ParcelCore.DEFAULTS` | estação do hub no rastreio; AT vale a partir das 21:00 da véspera |
| `ParcelCore.DEFAULTS.driverWindowSec` | 1800 s | js/parcel-core.js | motorista por proximidade até 30 min depois da AT |
| `ParcelCore.DEFAULTS.tzOffsetMin` | −180 | js/parcel-core.js | fuso do hub |
| `ST` (status SPX) | delivering 2, at [49, 50, 417, 418], transfer 420, missing 581 | js/parcel-core.js | reconhecer eventos do rastreio |
| `KIOSK_PASSWORD` | 'admin123' | js/config.js | sair do modo registro (não é segurança) |
| `AUTO_REFRESH_MIN` | 30 | js/config.js | atualização automática (0 = desligada) |
| `TV_ROTATE_SEC` | 30 | js/config.js | troca de aba no Modo TV |
| `REPORT.auditShift` | {T3: 'AM', T1: 'PM1'} | js/config.js | Audit usado por turno de report |
| `ROLES`/`LEVEL` | Admin 6, Gerente 5, Site líder 4, Líder 3, Qualidade 2, Analista 1 | js/central.js | hierarquia de liberação |
| `MULTI` / `READONLY` / `MANAGERS` | [Admin, Gerente, Qualidade] / [Gerente] / [Admin, Gerente, Site líder, Líder] | js/central.js | vários hubs / só consulta / liberam acesso |
| `CHUNK` | 45 000 caracteres | js/base.js | pedaço de JSON por célula (limite do Google: 50 000) |
| `*_CHUNKS` | Audit 3, Parcel 5, Mapa 5, Receb 2, HSE 3, Reuniões 2 | js/base.js | máximo de pedaços → "grande demais" |
| `PASSIVE_TTL` | 3 min | js/base.js | releitura da planilha ao trocar de tela |
| lote do `flush` | ~2 MB (`2e6`) | js/base.js | tamanho de cada envio da fila |
| lote da cópia | ~1,5 MB (`1.5e6`) | js/admin.js | cópia da planilha-base antiga |
| releitura da Central | 20 s mínimo, espera 8 s; abertura espera 3 s | js/app.js | `rereadCentral`, `fast` |
| `waitAccess` | 20 s | js/app.js | confere se o acesso foi liberado |
| "Tentar de novo" na abertura | 20 s | js/app.js | `bootMsg` |
| `NET_TIMEOUT_MS` | 45 000 ms (120 s em base:read/readAll) | js/sheets-core.js | tempo limite das chamadas ao Google |
| `SLOW_MS` | sheets:fetch 8 s, base:read 6 s, base:readAll 15 s, central:read 5 s, parcel:track/at 8 s, spx:wfm 10 s (padrão 10 s) | electron/main.js | log "lento" por canal |
| `SLOW` | refresh 12 s, render 1,5 s, central 6 s, base 6 s | js/applog.js | log "lento" na tela |
| envio do AppLog | 1º em 60 s, depois a cada 5 min; fila 300 | js/applog.js | guia Logs |
| `logQueue` | 500 itens; logs locais 30 dias | electron/main.js | log do desktop |
| `SIGN_IN_TIMEOUT_MS` | 5 min | electron/googleAuth.js | espera do login no navegador |
| SPX `timing` | retryMs 800, blockMs 2500 (× nº da tentativa); `TIMEOUT_MS` 15 000, `ATTEMPTS` 4, `CONCURRENCY` 2 | js/parcel-spx.js | ritmo e tentativas (iguais ao wpp_bots) |
| `ALLOWED` | cookie, x-csrftoken, device-id, app, referer, user-agent, accept, accept-language | js/parcel-spx.js | cabeçalhos aproveitados do cURL |
| `CONCURRENCY` | 2 | js/parcel.js | consultas do Parcel em paralelo |
| `MAX_ROWS` / `MAX_DISTINCT` | 300 / 300 | js/parcel.js | linhas desenhadas / colunas com filtro |
| cache de ATs | 30 dias | js/parcel.js (`hub.parcel.ats`) | não reconsultar AT de dia passado |
| `AUTO_MIN` / `AUTOSAVE_MIN` | 10 / 60 min | js/receb.js | consulta automática / gravação sem hora nova |
| `INICIO` | AM 06:00, PM1 14:00, PM2 22:00 | js/receb.js | início padrão sem janela |
| turno noturno | início ≥ 18:00 | js/receb.js, js/reports.js | dia do turno = dia em que termina |
| `HIST_DAYS` | 10 | js/piso.js | dias olhados pelo rodízio |
| `REC_SIZE` | 2 | js/piso.js | pessoas por bancada (recebe, etiqueta) |
| `MT_IDLE` | 10 min | js/piso.js | horário manual da mudança volta para "agora" |
| `PAGE` | 50 | js/avarias.js | linhas por página do histórico |
| `MAX_ROWS` | 300 | js/audit.js | linhas da tabela "ATs de atenção" |
| `TTL` | 3 min | js/consol.js | cache da leitura de cada hub |
| `PACE_MS` / `WAIT_S` | 1500 ms / 65 s | js/regional.js | pausa entre hubs / espera quando o Google pede |
| `FX[].th` | sweeper/autoAdd [0.95, 0.90]; exp [0.98, 0.90]; HSE [0.90, 0.60] | js/regional-views.js | faixas bom/atenção sem meta |
| `versionCode` | a·10000 + b·100 + c | scripts/set-version.js | versão do Android |

---

## 12. Índice "Onde mudar X"

| Quero… | Onde |
|---|---|
| mudar uma meta (ABS, DS, PHD…) | padrão em js/config.js `METAS`; por hub em Administração → Hubs (`Central.saveHub`, JSON da guia Hubs); exibição em app.js (6.5), reunioes.js `CATALOG.meta`, admin.js `METAS` |
| mudar a janela de recebimento de um turno | Administração → Hubs (`RECEB_JANELAS`); padrão em js/config.js; usada em piso.js (`respFor`), receb.js, lanc.js (sugestão), parcel-core `receiverInWindow` |
| criar uma guia nova na planilha do hub | `BASE_TABS` + `BASE_READ` em js/sheets-core.js; `apply*Row` + tabela `TABS` + função de salvar (com `splitChunks` se tiver JSON) em js/base.js; teste em test/base.test.js; subir versão (4.6) |
| acrescentar coluna numa guia | fim da lista em `BASE_TABS` e range em `BASE_READ` (js/sheets-core.js); leitura em `apply*Row`; consol.js se ler por índice |
| criar um indicador novo | `MODEL_SERIES`/`modelFromRows` em js/model.js; campo em js/lanc.js; exibição (app.js/reunioes.js `CATALOG`); `buildModel` se vier de planilha mensal (5.3) |
| criar uma tela nova | `ICONS` + `TABS` + ctx em js/app.js; `<script>` no index.html antes de app.js; roteiro em js/tour.js `STEPS` (6.4) |
| mudar quem pode liberar acesso / papéis | js/central.js (`ROLES`, `LEVEL`, `MULTI`, `READONLY`, `MANAGERS`, `canEdit`, `saveUser`) + test/central.test.js |
| mudar regra do missing / AT / motorista | js/parcel-core.js `extract`/`rowOf` + test/parcel.test.js |
| mudar quem é responsável por erro de piso | js/piso.js `respFor` (+ `receiverInWindow` em parcel-core) |
| mudar regra de rodízio ou intervalo | js/piso.js (rodízio perto de `HIST_DAYS`, `F_NAMES`/`M_NAMES`; intervalos por leva) |
| mudar responsável de avaria | js/avarias.js (busca do responsável) + `ParcelCore.firstReceipt` |
| mudar cálculo do recebimento por hora / previsão | js/receb.js `forecast`, `turnoDay`, `sDay`, `showDay`, `saveDue` |
| mudar um campo de report | js/reports.js (definição dos campos, `resolve`, `KINDS`) |
| mudar sugestão do Lançar indicadores | js/lanc.js (sugestões rec.am/pm, avarias, Audit) |
| reconhecer um painel regional novo | js/regional-core.js `PANELS` + `FX` em js/regional-views.js + fixture em test/fixtures/regional/ |
| mudar o que o Consolidado mostra | js/consol.js `summarize` (lê colunas por índice!) |
| mudar indicadores da Reunião | js/reunioes.js `CATALOG` |
| mudar chamadas ao SPX / ritmo | js/parcel-spx.js (`timing`, `withSlot`, `callOnce`, `request`, `ALLOWED`); ponte em electron/parcel.js e js/mobile-api.js |
| nova função na ponte (hubApi) | handler em electron/main.js (ou electron/parcel.js) + electron/preload.js + js/mobile-api.js |
| mudar tempo limite / novas tentativas com o Google | `httpFetch` em js/sheets-core.js |
| bloquear outra planilha contra gravação | `READ_ONLY_SHEETS` em js/sheets-core.js (+ teste em test/sheets-core.test.js) |
| mudar login Google | electron/googleAuth.js; js/mobile-api.js (Android); endereços e scopes em `SheetsCore.OAUTH` |
| mudar a senha do modo registro | js/config.js `KIOSK_PASSWORD` |
| mudar o que vai para os logs | js/applog.js (`SLOW`, envio); electron/main.js (`SLOW_MS`, `logQueue`) |
| mudar textos de ajuda "?" | js/help.js `TEXTS` |
| mudar o passo a passo | js/tour.js `STEPS` |
| mudar cores/tema/layout | css/style.css (variáveis no topo, `data-theme`) |
| publicar versão | seção 3 (fluxo real) |
| mudar build Android / CSP do celular | scripts/build-mobile.js; android/app/build.gradle; capacitor.config.json |
