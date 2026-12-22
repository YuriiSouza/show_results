**Leia [DOCUMENTACAO.md](DOCUMENTACAO.md) antes de qualquer alteração e atualize-a no mesmo commit sempre que mudar uma regra, constante, tela, guia/coluna da planilha, chave de localStorage ou fluxo.** Comece pelo índice "Onde mudar X" (seção 12) e leia só os arquivos que ele apontar.

# Dashboard HUB — regras para o Claude

App de operação de hubs de última milha (SPX/Shopee): Electron (Windows/Linux) + Capacitor (Android), JavaScript puro
sem framework e sem bundler, Google Sheets como banco (sem servidor próprio). Repositório **público**:
`YuriiSouza/show_results`.

## Regras de trabalho

- Responder sempre em **português**, em linguagem simples (o dono trabalha na operação, não é só dev).
- **Commit e push só quando o dono pedir.** Se estiver na `main`, criar uma branch antes (`feat/…`, `fix/…`, `docs/…`),
  a partir de `origin/main` atualizada.
- Push/fetch pelo HTTPS com o `gh`:
  `git -c credential.helper='!gh auth git-credential' push https://github.com/YuriiSouza/show_results.git <branch>`.
  O token do `gh` não tem o escopo `workflow`: não alterar `.github/workflows/` por push; não mover nem apagar tags já
  publicadas.
- **Nada de release, tag, build publicado ou APK sem pedido explícito.** Release = fluxo da seção 3 da documentação
  (versão → set-version → PR → merge → tag na main → `gh run watch`). O APK é assinado pelo dono, não pelo Claude.
- Ações irreversíveis (apagar arquivos, reescrever histórico, gravar em planilha real) só com confirmação.
- Não mexer em `roteiro-apresentacao.md` (arquivo do dono, fora do git).

## Dados e ambientes que não podem ser tocados

- **Planilhas reais são do time.** Nunca gravar, limpar ou "testar" nelas. As antigas (planilha-base e mensais) estão
  em `READ_ONLY_SHEETS` (js/sheets-core.js, usado pelo computador e pelo celular): nunca remover IDs dessa lista.
- Não ler planilhas do usuário sem necessidade e permissão.
- Não ler, copiar nem colar: `google-oauth.local.json`, `electron/credentials/*`, `google-auth.bin`, a chave `.jks`
  do Android, o secret `GOOGLE_OAUTH_JSON`, nem o cURL/cookie da sessão do SPX.
- Não contornar o anti-robô do SPX: não reaproveitar `x-sap-*`, não reduzir o intervalo de 2 s, não paralelizar mais.

## Documentação no código

- Toda função exportada (`return { … }` do IIFE / `module.exports`) com comentário curto: o quê e por quê.
- Número mágico vira constante nomeada no topo do módulo, com unidade e motivo
  (ex.: `const AUTOSAVE_MIN = 60; // sem hora nova, grava no máximo 1x por hora`). Valor que muda por hub vai para
  `APP_CONFIG` / config do hub na Central, não fica fixo na tela.
- Regra não óbvia: comentário com o caso real que a motivou (ex.: "turno AM do dia 15 começa às 22:00 do dia 14";
  "aconteceu na v1.3.0").
- Dívida técnica encontrada e não corrigida agora: acrescentar na seção 10 da DOCUMENTACAO.md.

## Clean code neste repositório

- **Uma fonte da verdade.** Antes de criar um helper, procurar (`grep -rn "const nome =" js/`). Hoje há muitos
  repetidos (datas, `ls`, `esc`, turnos — seção 10.1): não criar mais uma cópia; mover para um módulo comum.
- **Camadas** (seção 2.2): só `electron/*` e `js/mobile-api.js` falam com Google, SPX e disco; telas usam
  `Base`/`Central`/`window.hubApi`, nunca `fetch`. Regra de negócio testável vai num `*-core.js` sem DOM, exportado
  para Node. `electron/main.js` não conhece regra de negócio.
- **Ponte em dobro**: função nova no `hubApi` = handler em electron/main.js + electron/preload.js + js/mobile-api.js.
  Guia/coluna nova = `BASE_TABS`/`CENTRAL_TABS` e `BASE_READ` em js/sheets-core.js; colunas **sempre no fim**.
- **Planilha append-only**: nunca apagar nem reescrever linhas; excluir = nova linha com `Status = excluido`; vale a
  mais recente por chave.
- Tamanho: arquivo acima de ~600 linhas ou função acima de ~60 linhas é sinal para extrair (piso.js, app.js e
  parcel.js já passaram — seção 10.4). Não aumentar esses arquivos sem extrair algo.
- **Termos do domínio** (usar exatamente estes, sem sinônimos): hub, XPT, SOC, turno (AM, PM1, PM2; nos reports
  T1 = PM, T3 = AM), janela de recebimento, AT (Assignment Task), rota, gaiola (ex.: C-12), letra, missing, missorted,
  noshow, Audit, Parcel, avaria (origem Hub/XPT/SOC), tratativa, mapa de piso, vaga, versão/mudança, rodízio,
  intervalo, diarista (DW), HC, ABS, DSR, PHD, DS, DS D0, aderência, Packed XPT, Macro Aging (T1/T3), On Hold,
  backlog, etiquetagem, sorting, 2º sorting, auditoria, descarga, indução, Central, planilha do hub, Indicadores,
  lançamento, report (parcial/fechamento/geral), sessão SPX, modo registro (kiosk), modo TV.
- **Tipos**: o projeto é JS sem TypeScript. Compensar com validação na entrada (`Parser.num`, regex de ID/código),
  estados como listas fixas de strings documentadas na seção 4.5 (ex.: `'ativo' | 'excluido'`,
  `'Aberto' | 'Em análise' | 'Concluído'`) e nunca inventar um estado novo sem registrar lá.
- **Estado**: não mutar objetos vindos do `Base` (são compartilhados entre telas); copiar antes de editar e gravar
  pela função de salvar. Exceção conhecida: `Central.applyConfig` muda `APP_CONFIG` no lugar, de propósito.
- Sem código morto: não deixar função sem uso nem bloco comentado. Candidatos atuais na seção 10.3.
- Não há linter configurado; se um for adicionado, nada de `eslint-disable` sem comentário do porquê.
- UI: nunca `confirm()`/`alert()` nativos (travam a digitação no Electron) — usar `UiConfirm`. Texto de tela em
  português simples. Tela nova ganha roteiro no js/tour.js.

## Segurança e privacidade

- Nenhum segredo no código nem no git. O `.gitignore` já cobre `google-oauth.local.json`,
  `electron/credentials/*.json`, `mobile/www/`, `dist/`. Conferir `git status` antes de qualquer commit.
- **Dados pessoais** existentes: nomes e e-mails de colaboradores, operadores e motoristas do SPX (ID + nome), sexo
  presumido pelo nome (só no aparelho). Podem ficar nas planilhas da organização e no cache/logs do aparelho.
  **Não podem** ir para o git, README, issues/PRs, testes/fixtures (usar dados fictícios) nem qualquer serviço
  externo além de Google e SPX.
- Toda chamada externa com tempo limite e falha tratada (padrão: `httpFetch` 45 s com novas tentativas; SPX 15 s com
  ritmo). Sem rede, o app segue com o cache e a fila (`hub.basePending`) e nunca trava a tela.
- Validar todo dado de fora: CSV/XLSX importado, colagem de painel, resposta do SPX, linhas da planilha (podem vir
  vazias, antigas ou de outra versão do app).
- Autenticação (googleAuth.js, OAuth no mobile-api.js), papéis (central.js) e `READ_ONLY_SHEETS`: cuidado redobrado;
  mudar só com teste em test/central.test.js e explicação ao dono. Não há pagamentos.
- Permissão nova no Android/Electron, domínio novo na CSP ou dependência nova no package.json: só com justificativa
  escrita no PR.

## Desempenho

- Cota do Google Sheets (por minuto: 60 leituras e 60 gravações por usuário; 300 por projeto): não criar leituras
  novas na abertura; reaproveitar `Base.load` (TTL de 3 min) e o cache; gravar pela fila em lote (`flush`), nunca uma
  chamada por linha. Ver loadtest/RESULTADOS.md.
- Abertura rápida: a tela monta com o cache (`boot()` do central.js, `Base.loadCached`) antes da rede; não colocar `await` de
  rede no caminho da abertura.
- SPX: tudo passa por `pace()` (2 s entre chamadas); consultas em lote com no máximo `CONCURRENCY` (2).
- Tabelas grandes: desenhar no máximo `MAX_ROWS` (300) linhas; filtrar sem redesenhar a tela inteira; progresso no
  máximo 4 vezes por segundo.
- Não redesenhar a tela enquanto a pessoa digita, apresenta ou está no modo registro.
- O celular é mais lento: evitar gráficos pesados em laços; preferir SVG simples.

## Validação antes de dar por pronto

1. `npm test` — sempre (Node 24: `export ASDF_NODEJS_VERSION=24.2.0`). Hoje: 87 testes passando.
2. Regra de negócio nova ou alterada: teste novo em `test/` (regras puras em `*-core.js`).
3. Mudou tela ou CSS: abrir e olhar — `npx electron .` (app real) ou `node scripts/serve.js` →
   http://127.0.0.1:8080 (modo demonstração, dados fictícios). Conferir tema claro e escuro e o console sem erros.
4. Mudou guia/coluna: conferir os dois arquivos da ponte (`BASE_TABS` iguais) e testar numa planilha de teste.
5. Mudou volume de chamadas ao Google: rodar `loadtest/` (README da pasta).
6. Não há lint nem typecheck no projeto.

## Ambiente

- Rodar: `npm install` (no worktree, `node_modules` é um link para `../show/node_modules`), depois `npm start`.
- Arquivos gerados — **não editar à mão**: `js/version.js` e o versionCode/versionName do `android/app/build.gradle`
  (os dois por `node scripts/set-version.js`), `mobile/www/` e `mobile/www/js/oauth-config.js`
  (`scripts/build-mobile.js`), `dist/`.
- Dados salvos: as guias não têm número de versão; a compatibilidade vem de colunas novas só no fim e de um leitor que
  tolera campo ausente. Mudou `BASE_TABS` ⇒ subir a versão do app (o `baseEnsure` roda 1× por dia por versão). O resumo
  do Audit tem `v: 1`. Mudança no formato de um JSON salvo precisa continuar lendo o formato antigo.
