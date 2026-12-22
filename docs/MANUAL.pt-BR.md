# Dashboard HUB LGO 03 — aplicativo desktop

Aplicativo para **Windows e Linux** que lê a planilha Google Sheets do HUB e mostra os dados em dashboards (cores Shopee/SPX).
A planilha continua sendo **só para digitação**; o app apenas lê. Clique em **Atualizar**; o app também atualiza sozinho a cada 30 minutos.

**Privacidade:** não existe site nem link público. Cada pessoa entra com a **própria conta Google** e o app fala direto
com a API do Google em nome dela. A planilha continua privada: só é lida por quem estiver compartilhado nela.

Menu lateral retrátil (☰ no topo ou **Recolher** no rodapé do menu) com as seções:
**Visão geral · Recebimento · HC & PHD · Inventário · Reversa · Transporte · Audit de gestão · HSE · Report T3**,
com filtro de período, dia de referência, metas (✓/⚠), botão **Tabela** em cada gráfico, **Modo TV** e tema claro/escuro.

## Passo a passo guiado (tour)

- O botão **?** no topo abre o passo a passo **da tela atual**: a tela escurece, uma parte fica destacada e um balão explica
  o que ela faz (**Próximo / Voltar / Pular**; setas do teclado e **Esc** também funcionam).
- Na **primeira vez** que o app abre no aparelho, aparece o passo a passo **geral** (menu, período, atualizar, Sessão SPX,
  Modo TV, tema, conectar planilhas). Ele espera o login e as outras janelas fecharem. No último passo, **Ver esta tela** emenda
  o passo a passo da tela aberta.
- Telas com sub-abas têm um roteiro para cada uma: o **?** usa o da sub-aba aberta (Dashboard do Mapa de piso e do
  Recebimento por hora, Análise do período dos Erros de piso, Rastreio e Histórico do Parcel).
- Os roteiros ficam em `STEPS` em `js/tour.js` (um por tela, `tela:sub-aba` para as sub-abas; os 4 reports de turno compartilham o mesmo). Cada passo aponta
  um seletor CSS (ou o título de um card); passo cujo elemento não está na tela (ex.: Audit sem relatório importado) é pulado.

## Audit de gestão (relatórios LMHub)

> **Nomes das colunas do relatório** (o **?** ao lado do número explica):
> - **Não bipados na conferência** (*Missing Orders*): pacotes da rota que não foram bipados na conferência — o pacote
>   estava ali e não foi bipado, ou nem estava fisicamente na rota.
> - **Pacotes de outra rota** (*Missorted Orders*): pacotes bipados na conferência de uma rota, mas que são de outra
>   (ex.: na conferência da A-1 apareceu um da A-2). Não dá para saber se foi erro de etiquetagem ou de separação.
> - **Rotas noshow**: linhas com AT mas **sem pacote escaneado** (coluna E, *Total Scanned Orders*, vazia ou 0) — a rota
>   não foi conferida. Card com a contagem e a lista das ATs (relatórios importados antes desta versão: reimportar).

Todo dia são gerados três relatórios de Audit, um por turno (**AM, PM1, PM2**). Para analisar:

1. Abra **Audit de gestão** no menu e clique em **Importar relatório** (ou arraste o `.csv` para a tela).
2. Escolha o arquivo `.csv` exportado do LMHub. O app sugere o dia pelo horário das validações; confira.
3. Escolha o **turno** do relatório e clique em **Importar**. Se já existir relatório daquele dia e turno, ele é substituído.

**As linhas do CSV não são guardadas.** De cada importação fica só o **resumo calculado**: indicadores do turno,
totais por operador e por corredor, tempos de conferência, validações por hora e a lista das **ATs de atenção**
(com missing, missorted ou acima da meta de tempo).

A aba usa o **filtro de Período** do app: um dia mostra a visão diária; vários dias somam todos os relatórios
do período (e aparecem a evolução por dia e os corredores reincidentes). Os botões de turno filtram AM, PM1 ou PM2.

O que a aba mostra:
- **Dia + turno** (ou **Todos** os turnos do dia): ATs, pedidos, missing e missorted (com meta), ATs com divergência,
  tempo médio por AT, comparação com o relatório anterior do mesmo turno, destaques automáticos.
- Comparativo entre AM, PM1 e PM2 do dia; gráficos por corredor, por rua, por hora e por tempo de validação;
  ranking de operadores; lista de ATs com busca.
- **Relatórios importados**: lista para abrir ou excluir cada relatório.

## Avarias (grupo Qualidade)

Registro das avarias de pacotes, com três sub-abas no topo. Tudo fica na planilha-base (guia **Avarias**;
vale a gravação mais recente de cada ID, e excluir só marca a linha como excluída).
- **Registrar avaria**: data da ocorrência (hoje, pode ser alterada), BR por leitor ou digitação (Enter busca), **origem**
  (Hub, XPT, SOC), **tipo** (Líquida, Cortante, Outra), **setor** onde foi identificada e observação opcional.
  - O responsável **só é consultado quando a origem é Hub**. Origem XPT ou SOC: sem consulta ao SPX e sem responsável.
  - **Responsável (origem Hub) = quem recebeu o pacote pela primeira vez no hub**: no rastreio do SPX, do mais antigo para o mais novo,
    o 1º evento na estação do hub (`LM Hub_GO_Anápolis`) e, a partir dele, o 1º **LMHub_Recebido** ("Pedido chegou ao Last
    Mile Hub") no hub; o operador desse evento (`ParcelCore.firstReceipt`).
  - **Nunca passou pelo hub** (avaria identificada antes de receber): a avaria é salva e o responsável é **quem nos enviou**,
    a última estação do rastreio (SOC/XPT), marcada como "enviou avariado". BR sem nenhum evento no rastreio não é salva.
    BR já registrada no mesmo dia pede confirmação.
  - No celular, ou sem Sessão SPX, a avaria é salva com responsável **pendente**; **Buscar responsáveis** completa no PC.
- **Histórico**: período do filtro do topo, busca por BR/colaborador, filtros por origem, tipo, setor e tratativa, ordem por
  data, paginação (50 por página) e **Exportar CSV**. **Detalhes** abre a tratativa (Aberto, Em análise, Concluído), a ação
  tomada e a evidência, com o histórico de mudanças.
- **Dashboard**: total e taxa por 10 mil recebidos comparados com o período anterior, setor e dia piores, tratativas em
  aberto por idade (clique na BR para abrir), evolução (dia, semana ou mês, conforme o período) e rankings.

### Estratificar (Avarias, Parcel e Mapa de piso)

- Clique em qualquer barra, nome ou número para filtrar a tela toda; clique de novo (ou na etiqueta do topo) para tirar.
  Dá para marcar mais de um valor. Os filtros ficam salvos no aparelho.
- A tabela **Estratificar** cruza dois campos à sua escolha (ex.: setor × dia da semana). Cor mais forte = mais casos;
  **⇄** troca linhas e colunas e **% da linha** mostra a divisão de cada linha.
- **▲▼** compara com o período anterior do mesmo tamanho. Só aparece quando há histórico para esse período inteiro.

## Parcel (relatório de contagem + rastreio no SPX)

Aba **Parcel** (grupo Qualidade), com duas sub-abas: **Relatório de contagem** (o arquivo importado) e **Rastreio (requisição)**
(o resultado da consulta ao SPX). Relatório, resultado e sessão ficam só na memória, até fechar o app; só os **filtros escolhidos**
ficam salvos no aparelho, para continuarem lá quando você voltar à tela.

1. **Importar relatório** de contagem do hub (`.tsv`, `.csv` ou `.xlsx`; também dá para arrastar o arquivo). Os códigos são lidos como texto.
2. **Filtrar**: busca na coluna do código e filtro de múltipla escolha em cada coluna (atalho **Count Type = Missing**).
   O contador mostra "X de Y linhas". Marque linhas específicas ou deixe sem seleção para usar todas as filtradas.
3. **Consultar rastreio** (só no app desktop). Na primeira vez o app pede a **Sessão SPX**: no navegador, com o SPX logado,
   F12 → Rede → Fetch/XHR → requisição `tracking_info` → *Copiar como cURL* → colar no app.
   As chamadas ao SPX têm um intervalo fixo de **2 s** entre uma e outra. Recusa do SPX (401/403/429, redirecionamento,
   resposta que não é JSON) é o anti-robô, não sessão expirada: **todas** as consultas pausam **5 s** e a chamada é repetida.
   A barra mostra "SPX segurando as consultas · retomando em X s" e o aviso final diz quantas vezes o SPX segurou. O app
   nunca pede o cURL de novo por recusa: depois de 6 recusas seguidas o código fica com erro e **Consultar** de novo tenta
   só os que faltam. Limite de 15 s por tentativa, pode ser cancelada. Código já consultado não é consultado de novo na
   mesma sessão, e o detalhe de AT de dia que já passou fica guardado no aparelho (30 dias).
4. **Resultado** (exportável em CSV): operador do missing, AT anterior ao missing, gaiola, ID e nome do motorista e observações.

São duas requisições ao SPX, as mesmas que o site faz:
- **rastreio do pedido** (`/api/fleet_order/order/detail/tracking_info?shipment_id=…`): dele saem o operador do missing e a AT anterior;
- **detalhe da AT** (`/spx_delivery/admin/assignment/assignment_task/detail?assignment_task_id=…`): dele saem a **gaiola**
  (`corridor_cage`) e o **motorista** (`driver_id` / `driver_name`). É uma consulta por AT, reaproveitada por todos os pedidos dela.

Regras (em `js/parcel-core.js`, testadas em `test/parcel.test.js` — `npm test`):
tudo parte do **dia do relatório** (o dia mais frequente na coluna *Scanned time*; janela das 21:00 da véspera até o fim
desse dia). Chegada = de trás para frente, a **última passagem** pelo hub até o fim da janela; missing = o **primeiro**
missing da janela depois dessa chegada (status 581 ou "marked as missing"; missing de outro dia não conta e a linha fica
"Sem missing no dia", avisando os outros dias); AT anterior = do missing para trás, a **1ª AT do hub encontrada** (a mais
próxima antes do missing), desde que a partir das 21:00 da véspera (evento com status 49/50 ou o texto "em processamento na / adicionado à Assignment Task [AT…]"). ATs depois do missing não entram.
Se o detalhe da AT falhar, o motorista é o do evento seguinte de status 2 no rastreio (por proximidade de horário), com aviso.
Códigos com erro (no rastreio ou no detalhe da AT) ganham o botão **↻ Repetir as com erro**, que consulta de novo só eles e
mantém o resultado dos outros.
O botão **Copiar JSON** de cada linha copia as duas respostas daquele código (sem cookies).

> **Sessão do SPX:** o cURL colado vale como uma senha. Ele fica só na memória do processo do app (nunca em arquivo ou log)
> e só os cabeçalhos `cookie`, `x-csrftoken`, `device-id`, `app`, `referer`, `user-agent`, `accept` e `accept-language`
> são reaproveitados. As assinaturas `x-sap-*` não são enviadas; se o SPX recusar a consulta (401/403), o caminho é pedir
> ao time do SPX uma exportação/API oficial em lote.

## Instalar

> **Publicar uma nova versão e avisar todos os usuários:** veja o passo a passo em [DEPLOY.md](../DEPLOY.md).

Os instaladores ficam em `dist/`:

| Sistema | Arquivo | Como usar |
|---|---|---|
| Windows | `Dashboard-HUB-LGO03-<versão>-Windows-Instalador.exe` | Instala e cria atalho no menu Iniciar |
| Windows | `Dashboard-HUB-LGO03-<versão>-Windows-Portatil.exe` | Roda direto, sem instalar (bom para PC sem permissão de admin) |
| Linux | `Dashboard-HUB-LGO03-<versão>-Linux-x86_64.AppImage` | `chmod +x` no arquivo e abrir |
| Linux (Ubuntu/Debian) | `Dashboard-HUB-LGO03-<versão>-Linux-amd64.deb` | `sudo apt install ./arquivo.deb` |

O app não é assinado digitalmente. Por isso, no Windows, o SmartScreen pode avisar "Editor desconhecido":
clique em **Mais informações → Executar assim mesmo**.

## Login Google (OAuth)

Cada pessoa clica em **Entrar com Google** (em **Conectar planilhas**) e autoriza no navegador. O acesso é controlado
pelo **compartilhamento das planilhas** com a conta de cada um — não existe mais chave de conta de serviço no app.

Os clients OAuth ficam em `google-oauth.local.json` na raiz do projeto (fora do git; modelo em `google-oauth.example.json`):

- `desktop`: client "App para computador" (client id + secret). Vai dentro do instalador; o `npm run dist` se recusa a gerar
  o instalador sem ele. No GitHub Actions o arquivo vem do secret `GOOGLE_OAUTH_JSON`.
- `android`: client Android (só o client id). O `npm run mobile:build` grava em `mobile/www/js/oauth-config.js` e o
  `android/app/build.gradle` registra o esquema reverso (`com.googleusercontent.apps.<id>`) para o retorno do login.

No computador o refresh token fica cifrado (`safeStorage`) na pasta de dados do usuário; no Android, no Keystore.

### Abertura do app e internet lenta

- Ao abrir, a tela mostra o que está acontecendo ("Conferindo o seu acesso…", "Lendo os dados do hub…"). Se passar de
  20 segundos aparece o aviso de internet lenta com **Tentar de novo**; o app continua tentando sozinho.
- Quem já abriu o app neste aparelho, com a mesma conta, vê os dados na hora (a última leitura fica guardada no
  aparelho). A barra de status mostra "Atualizando com a planilha…" e a tela troca sozinha quando a leitura termina.
- Nenhuma chamada ao Google fica esperando para sempre: depois de 45 s (2 min na leitura grande da planilha do hub)
  o app tenta de novo e, se não der, mostra o erro.
- **Primeiro acesso:** a pessoa entra com o Google, o app faz o cadastro e mostra **Sem hub liberado**, onde ela escolhe
  a função. Essa tela confere a planilha Central a cada 20 s e abre os dados sozinha quando o hub for liberado.
- **Quem libera:** o botão **Atualizar** (e a atualização automática) também relê a planilha Central. Quando alguém novo
  entra, aparece o aviso "… aguarda liberação de hub" — é só abrir **Ferramentas → Usuários e hubs**.

## Conectar as planilhas (uma por mês)

> As planilhas de **junho a dezembro de 2026** já vêm conectadas por padrão (`DEFAULT_MONTHS` em `js/config.js`).
> Só é preciso usar esta tela para trocar o link de um mês ou incluir outros meses.

Cada mês tem a sua planilha. A conexão fica sempre disponível no botão **Conectar planilhas**, no rodapé
do menu lateral (bolinha verde = tudo ok, amarela = dados de exemplo, vermelha = algum mês com erro),
ou pela engrenagem ⚙ no topo.

1. Entre com a sua conta Google (**Entrar com Google**). Cada planilha do mês precisa estar compartilhada com
   a sua conta (como **Leitor**, pelo menos).
2. No app, escolha o **ano** e cole o link de cada planilha no **mês correspondente**
   (deixe em branco os meses que ainda não existem).
3. Clique em **Testar**: cada mês mostra ✓ com o nome da planilha e quantos dias foram lidos, ou ⚠ com o erro.
   O teste também avisa se a planilha colada tiver datas de outro mês.
4. Clique em **Salvar e atualizar**.

Como o app usa os meses:
- Todos os meses são juntados num período contínuo: o seletor **Período** navega entre os meses (‹ ›) e
  aceita intervalos que cruzam meses (ex.: 15/08 → 15/09). Atalhos: últimos 7/30 dias, mês atual, mês anterior, tudo.
- Ao abrir, o período padrão é o **mês atual** (ou o último intervalo escolhido).
- **Report T3 e HSE** vêm da planilha do mês mais recente.
- Meses fechados ficam guardados no aparelho: o **Atualizar** busca de novo só o mês atual e o anterior.
- **Planilha-base:** ao entrar numa tela, o app só relê a planilha-base se a última leitura tiver mais de **3 minutos**
  (o **Atualizar** do topo, a atualização automática e o salvamento do mapa sempre releem). As gravações pendentes são
  enviadas **em lote** (uma chamada por aba).
  Se uma planilha antiga for corrigida, use **Recarregar todos os meses** na tela de conexão.
- Se um mês falhar (ex.: sem permissão), os outros continuam aparecendo e o erro é mostrado ao lado do mês.

O botão **📘 Passo a passo detalhado** mostra essas instruções dentro do app.
Copiar e colar funciona com **Ctrl+C / Ctrl+V** (⌘ no Mac) e pelo **botão direito**.

Sem link configurado, o app abre em **modo demonstração**, com dados fictícios.

## Reports de turno

No menu **Reports** há cinco telas: **Parcial T1**, **Fechamento T1**, **Parcial T3**, **Fechamento T3** e **Report Geral**.
T1 usa as colunas **PM** das guias e T3 as colunas **AM**; o Report Geral é o **acumulado do dia**.

- **Dia do report:** começa em hoje e não depende do filtro de período (que não aparece nos reports). As setas ‹ › trocam o dia e o
  botão do dia abre um **calendário** para ir direto a qualquer data, inclusive dias **sem dados nas guias** (os campos ficam vazios para preencher à mão).
- **Todos os campos são editáveis.** O valor inicial vem só das guias de dados (as guias Report T1/T3/All **não** são usadas).
  Campos sem informação ficam vazios com um ***** ao lado do nome. O que foi digitado fica salvo por dia.
  O que é digitado fica salvo por dia, só no aparelho.
- **Ponto verde** antes do título do report: aquele report do dia já foi salvo e não há alteração pendente.
- **Salvar / Atualizar:** editar não grava nada — as alterações ficam como rascunho no aparelho ("● N alterações não salvas").
  **Salvar** envia tudo de uma vez para a planilha-base (uma requisição); o **Atualizar** do topo busca o que os outros salvaram
  (o rascunho de quem está editando continua por cima).
- **"* N sem valor"** leva ao primeiro campo vazio; **Fontes** mostra de onde veio cada valor; **Limpar edições** volta
  tudo às guias (também só vale depois de Salvar).
- **Recebimento nos reports:** o **Parcial** é um momento no meio do turno: o **Recebido** vem do **Recebimento por hora**
  salvo do turno (T3 = AM, T1 = PM1) e o **Total** é o **Volume projetado** dos Lançamentos; embaixo há um gráfico pequeno
  do recebido por hora e do acumulado. Os **Fechamentos** e o **Geral** usam o que foi **confirmado e salvo nos
  Lançamentos** (o Recebimento por hora aparece lá como sugestão, para o analista conferir).
- **Reversa do turno (fechamentos):** On hold, Avaria HUB, Avaria SOC e Retorno SOC vêm do total do dia nos Lançamentos
  (o mesmo número no T1 e no T3; edite se o turno for diferente).
- O **Report Geral** reaproveita o que foi preenchido nos fechamentos (atestado soma T1 + T3) e puxa do **Audit de gestão**
  do dia (AM = T3; PM = T1 = PM1 + PM2):
  - **Conferência**: Status AM (T3), Status PM (T1) e **Status geral** no formato `conferidas/total - %`
    (conferida = AT com pacote escaneado; noshow não conta).
  - **Missing T3 / T1** (fechamentos e geral) = soma da coluna **Missorted Orders** do Audit do dia: T3 = AM, T1 = PM1.
  - **Expedição dos fechamentos**: a mesma lógica, só com o turno (T3 = AM, T1 = PM1): Rotas do turno, NoShow e Carregamento.
  - **Expedição**: **Rotas do dia** = ATs validadas do dia; **NoShow** = rotas noshow do dia; **Carregamento T1/T3** =
    tempo médio por AT do PM/AM (`mm:ss`); **Carregamento médio** = média dos dois. O campo D-0 saiu. Nos fechamentos, **Carregamento XPT · Planejados** já vem com **4** (editável). O **Macro Aging** é só o do T1 (o título fica só "Macro Aging").
- A caixa de **Observação** aumenta arrastando a borda de baixo (a altura fica lembrada no aparelho).
- No computador o report é ajustado para caber na tela. No celular ele vira uma **coluna única com rolagem**,
  com campos grandes e o botão **Salvar** fixo no rodapé quando há alterações.

## Reuniões (menu Ferramentas)

Para quem apresenta sempre os mesmos números numa reunião.
- **＋ Nova reunião**: nome, **período padrão** (ontem, hoje, últimos 7 dias, semana passada, esta semana, mês atual, mês
  anterior ou escolher na hora) e os **indicadores**, na ordem da apresentação (recebimento, HC e PHD, transporte,
  inventário, reversa e, com a planilha do hub ligada, os **painéis regionais** e o HSE: Leftover, Conferência, Auto Add,
  Expedição, SPI, DDS, OPA…). O HSE é por semana: a reunião de "ontem" mostra a semana mais recente que tem painel.
- **▶ Apresentar**: escolha o período ou as datas (De / Até) e clique num dia para tirar ou pôr de volta. Mostra a tabela
  com os dias lado a lado e a coluna **Período** (soma, média ou último dia, conforme o indicador; % e PHD são ponderados),
  em verde/vermelho pela meta, e um gráfico por indicador.
- **⛶ Modo apresentação**: tela cheia com capa, resumo (o título já diz o que ficou fora da meta), um slide por indicador
  e a tabela dia a dia. ← → ou espaço trocam o slide (no celular, arraste o dedo), a barra de baixo pula para qualquer
  slide e Esc sai. Em reuniões de até 3 dias o gráfico mostra também os dias anteriores, mais claros, para comparar;
  se só houver até 3 valores lançados, aparecem barras largas ao lado da meta.
- As reuniões ficam na guia **Reunioes** da planilha do hub (vale a gravação mais recente de cada ID; excluir só marca a
  linha) e aparecem para toda a equipe. Gerente (só consulta) apresenta, mas não cria nem altera.

## Planilha-base compartilhada (reports e Audit de todos os usuários)

O que é digitado nos reports e os relatórios Audit importados ficam numa **planilha-base** do Google
(`BASE_SHEET_URL` em `js/config.js`), para qualquer pessoa com o app ver e continuar o trabalho dos outros.

- **Compartilhe a planilha-base como EDITOR** com as contas de quem usa o app
  (as planilhas mensais continuam só como Leitor).
- Na primeira vez que o app abre com alguém logado, ele cria as guias sozinho:
  - **Reports**: **uma linha por salvamento** (data, report, usuário, data/hora, aparelho, quantidade de campos e
    as alterações em JSON, ex.: `{"atestado":"2","rotas":"41"}`; `null` = voltou ao valor das guias).
    **Vale a gravação mais recente** de cada campo.
  - **Audit**: uma linha por relatório importado, só com o resumo calculado — ATs, pedidos, missing, % missing,
    missorted, ATs com missing, tempo médio, ATs acima da meta, janela, operadores e o resumo em JSON (o app lê daqui).
    As linhas do CSV não são gravadas.
- **Quem preencheu:** o app pede o nome uma vez (dá para trocar em **Conectar planilhas → Seu nome**).
  Ao passar o mouse num campo digitado aparece "Digitado por … em …".
- **Sem internet:** as gravações ficam numa fila no aparelho ("⏳ Envio pendente") e são enviadas quando a conexão voltar.
- Os dados que já estavam salvos só no aparelho são enviados para a planilha-base na primeira sincronização.
- No **modo demonstração** nada é gravado na planilha-base.

> O app pede o escopo de planilhas da conta, mas só grava na planilha-base (e só se a conta for Editor dela).

## App mobile (Android e iOS)

O mesmo painel roda no celular com **Capacitor**: o código das telas é o mesmo do desktop
(`index.html`, `css/`, `js/`), e `js/mobile-api.js` faz no aparelho o que o Electron faz no computador:
lê a planilha pela API do Google (com o login Google da pessoa) e guarda os relatórios Audit na área privada do app.

Antes de gerar, confira `android.clientId` em `google-oauth.local.json`. O login abre numa aba do navegador (Custom Tab)
e volta para o app pelo esquema reverso do client id.

```bash
npm run mobile:build
```

Esse comando monta `mobile/www` (com o client id Android) e copia para os projetos `ios/` e `android/`.
Rode de novo sempre que mudar o código das telas.

### iOS (precisa de um Mac com Xcode)

```bash
npm run mobile:ios
```

O Xcode abre o projeto. Escolha um simulador ou o seu iPhone e clique em ▶.
Para instalar em iPhones da equipe é preciso uma conta **Apple Developer** (US$ 99/ano) e distribuir
pelo **TestFlight** ou como distribuição interna — a Apple não permite instalar `.ipa` livremente.

### Android (precisa do Android Studio)

1. Instale o [Android Studio](https://developer.android.com/studio) (ele traz o Java e o Android SDK).
2. Rode:

   ```bash
   npm run mobile:android
   ```

3. No Android Studio: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
   O `.apk` pode ser enviado e instalado direto nos celulares (permitindo "fontes desconhecidas").

> O client OAuth Android precisa do **SHA-1** da chave que assina o APK (debug para testes, release para distribuir) e,
> em "Configurações avançadas" do client, do **esquema de URI personalizado** ativado. No iOS o login Google ainda
> não está configurado (não há client iOS).

## Como o app lê a planilha

- Procura as linhas **`DIA`** seguidas de datas `dd/mm/aaaa` e lê as métricas pelo **nome da linha**
  (`Recebimento AM`, `Packed XPT`, `0 dias`, `ON Hold`, `Rotas`, `DS D0`…).
- Usa o título acima do `DIA` para separar blocos com nomes repetidos (`HC AM`, `HC PM`, `HC TOTAL`, `MA T1`, `MA T3`).
- Entende números em formato brasileiro (`4.807`, `4,76%`) e ignora erros (`#DIV/0!`, `#REF!`).
- No **Report T3** e no **HSE**, encontra os campos pelo rótulo (emojis e acentos são ignorados).

Dá para acrescentar dias ou mudar blocos de lugar sem quebrar o app, desde que os **nomes das guias e das linhas**
continuem os mesmos. Se renomear uma guia, ajuste `SHEETS` em `js/config.js` e gere o app de novo.
As metas (ABS, DS, DS D0, aderência e missing) também ficam em `js/config.js`.

## Desenvolvimento

Requer Node.js 20+.

```bash
npm install
```

```bash
npm start
```

Para gerar os instaladores (saída em `dist/`):

```bash
npm run dist
```

- `npm run dist:win`: gera só o do Windows.
- `npm run dist:linux`: gera só os do Linux.

```
electron/main.js      janela do app + leitura da planilha pela API do Google (conta de serviço)
electron/preload.js   ponte segura entre a tela e o processo principal
index.html            tela
css/style.css         visual (cores Shopee, tema claro/escuro, responsivo)
js/config.js          nomes das guias, metas, atualização automática
js/parser.js          leitura das guias (blocos DIA, rótulos, números pt-BR)
js/model.js           organiza os dados por área
js/charts.js          gráficos (Chart.js, embutido) e tabelas
js/app.js             telas, filtros, atualização, modo TV, configurações
js/sample-data.js     dados de demonstração fictícios
build/icon.*          ícone do app desktop
js/mobile-api.js      leitura da planilha e armazenamento no celular (Capacitor)
scripts/build-mobile.js monta mobile/www para o app mobile
capacitor.config.json configuração do app mobile
ios/, android/        projetos nativos gerados pelo Capacitor
assets/logo.png       fonte dos ícones e da tela de abertura do app mobile (gerar com: npx @capacitor/assets generate)
```

## PHD (calculado)

O PHD não vem mais da planilha: **PHD = pacotes recebidos ÷ (pessoas presentes AM + PM + diaristas)**.
Meta **457** (`METAS.phd` em `js/config.js`):

| Situação | Cor |
|---|---|
| Na meta, sem diaristas | verde |
| Na meta, com diaristas | amarelo |
| Abaixo da meta, sem diaristas | amarelo |
| Abaixo da meta, com diaristas | vermelho |

## HC planejado × HC presente, e mês do HSE

- **HC planejado do dia** = linha **TOTAL do bloco HC TOTAL** da guia HC (linha 40). **HC planejado no período** = soma dos dias
  (no mês inteiro, bate com a célula "HC Planejado" da guia).
- **HC presente do dia** = TOTAL do **HC AM** (linha 17) + TOTAL do **HC PM** (linha 29). As linhas são achadas pelo rótulo, não pela posição.
- **HSE**: cada planilha mensal tem a sua guia HSE. A tela tem um seletor de **Mês** (abre no mês atual) e não segue o filtro de período.

## Parcel: histórico por operador (planilha-base)

- Na sub-aba **Rastreio**, o botão **Salvar resultado** grava o resultado do dia na guia **Parcel** da planilha-base
  (uma linha por salvamento, com os pacotes em JSON; salvar de novo o mesmo dia substitui). O dia é o do campo "Dia" do report.
- A sub-aba **Histórico (operadores)** mostra, para o período do filtro do app, os pacotes por **operador do missing**
  (quantidade, dias, situação), para o líder dar o feedback, e a lista de pacotes com filtros. Funciona também no mobile. Dá para estratificar por operador,
  motorista, gaiola, letra, hora do missing, destino e dia da semana; o filtro vale também para as tabelas e para "Copiar lista".

## Multi-hub (em teste local)

Com `CENTRAL_SHEET_URL` preenchido em `js/config.js`, o app passa a ler a **planilha Central** (`js/central.js`):
- **Usuarios**: e-mail da conta Google, nome, papel (Admin, Gerente, Qualidade, Site líder, Líder, Analista), hubs e status.
  Admin vê todos os hubs; Gerente e Qualidade podem ter vários; os demais ficam num hub só. Gerente é **só consulta**.
- **Hubs**: ID, nome, cidade e configuração (estação do SPX, código no Sort Code, janelas e metas).
- **Arquivos**: a planilha de dados de cada hub por ano. Ela substitui a planilha-base: mapa de piso, erros, avarias,
  Parcel, recebimento por hora, reports e Audit são lidos e gravados na planilha do hub escolhido.
- Vale a linha mais recente de cada chave (nada é apagado). Planilha Central vazia: quem abre primeiro vira Admin e o hub
  de `CENTRAL_SEED` é cadastrado com a sua planilha.
- **Cadastro automático**: no primeiro login a pessoa entra na guia Usuarios como Analista, **sem hub** ("Sem hub
  liberado"). Nessa tela a pessoa informa a **própria função** (qualquer papel menos Admin). A função escolhida não dá poder
  nenhum até liberarem um hub, e só quem tem nível igual ou maior consegue aprovar. Quem tem mais de um hub troca no topo;
  quem está inativo vê "Acesso desativado".
- Tela **Ferramentas → Usuários e hubs**: Admin, Gerente, Site líder e Líder liberam acesso. Cada um só libera os hubs
  que ele mesmo tem e dá no máximo o próprio papel (Admin > Gerente > Site líder > Líder > Qualidade > Analista; só o
  Admin dá Admin); não altera o próprio acesso nem quem está acima dele. Quem aguarda hub aparece no topo da lista e
  num aviso ao abrir o app. Hubs, planilhas do ano e Registros são só do Admin.
- **Criar planilha do ano** (Hubs, só Admin; também ao cadastrar um hub novo): o app cria `Dashboard · HUB · ANO` no Drive
  de quem clicou, com todas as guias e cabeçalhos, e vincula na Central. O compartilhamento com a organização é manual.
- Compartilhamento: a Central e as planilhas de dados dos hubs ficam como **Editor para a organização** (Workspace);
  o app controla o que cada papel vê e grava (Gerente é só consulta).
- **Indicadores** (o que vinha das planilhas mensais) ficam na guia `Indicadores` da planilha do hub: uma linha por dia e
  indicador (`rec.total`, `hc.am.abs`, `inv.aging.2`…; ver `MODEL_SERIES` em `js/model.js`), vale a mais recente. O HSE do
  mês fica na guia `HSE`. O app **não lê mais as planilhas mensais**: em Administração → Hubs → **Importar planilhas
  mensais** os dados são copiados (as mensais só são lidas; repetir só grava o que mudou).
- **Migrar a planilha-base antiga** (Administração → Hubs → LGO03): copia todas as guias da planilha-base antiga (reports,
  Audit, Parcel, mapa de piso, erros de piso, recebimento por hora, avarias) para a planilha do hub do ano. A antiga só é
  lida; linhas já copiadas não entram de novo (pode repetir).
- **Lançar indicadores** (menu Ferramentas, no fim; não aparece para Gerente): substitui o preenchimento das planilhas mensais. Recebimento, HC (AM, PM),
  Inventário (aging e MA T1/T3), Reversa e Transporte; só o que mudou vai para a guia Indicadores. Calculados como na
  planilha mensal: total recebido = AM + PM; presentes = HC − DSR − ABS − Férias − Desligado − Afastamento; total do dia
  = AM + PM; total do inventário = soma do aging. Gerente não vê a tela. **HSE do mês** (no fim da lista de áreas): colaboradores, checklists, ginástica laboral, DDS e links, gravados por mês na guia HSE; "Copiar do mês anterior" traz a estrutura sem os status.
- **Sugestões no lançamento** (como no report: o campo ainda sem valor já vem preenchido, com borda verde e a origem; digitar substitui; salvar grava): Recebimento AM/PM pelo
  Recebimento por hora, separado pela janela do AM (ex.: 22:00 da véspera até 05:30 = AM; de 05:30 até 22:00 = PM; cada
  hora conta pelo horário de início); Avaria HUB/SOC/XPT pela tela Avarias do dia (origem; XPT é categoria à parte, fora do "por 10 mil recebidos"); Rotas, SPR (pedidos iniciais ÷
  rotas) e ATs no piso (rotas noshow) pelo Audit de gestão do dia, com o detalhe por turno.
- **Validação de noshow** (Audit de gestão → Rotas noshow): Confirmar ou "Não é noshow" em cada rota (guia NoShow da
  planilha do hub). "Não é noshow" deixa de contar no indicador, no report e na sugestão; "a validar" ainda conta, e o card "Rotas noshow" mostra o lembrete 🔔 "N rota(s) a validar" (clique leva à lista).
- **Recebimento por hora → Bancadas**: segue as mudanças do mapa de piso no turno (bancada aberta depois, troca de pessoa,
  intervalo). Cada hora do SPX vale para a versão do mapa daquela hora; em destaque quem está na bancada agora ("desde
  HH:MM"), abaixo quem esteve antes e o total da bancada no turno.
- **Mapa de piso → Gaioleiros**: nova função (auxiliares que puxam as gaiolas), com quantidade no layout.
- **Audit de gestão**: topo enxuto (turno e "＋ Importar" ao lado do título; 6 indicadores; destaques abaixo).
- **Registro de erros e alertas** (`js/applog.js` + `electron/main.js`): toda chamada ao Google Sheets/SPX é cronometrada
  (falha = erro; acima do limite = alerta "lento"), assim como atualizar os dados, abrir uma tela e ler a Central. No
  computador vai para `<pasta do app>/logs/AAAA-MM-DD.jsonl` (30 dias); a cada 5 min os erros e alertas vão para a guia
  `Logs` da planilha do hub. O admin vê em Ferramentas → Usuários e hubs → **Registros**.
- Configuração do hub (Administração → Hubs): estação do SPX, código no Sort Code, **metas**, **janelas de recebimento** e
  a hora de início da AT do Parcel.
- **Seletor de hub** no topo para Admin, Gerente e Qualidade (e quem tem mais de um hub), com a opção **Todos os hubs** que
  abre o **Consolidado dos hubs**: volume, PHD, DS, % ABS, avarias, erros de piso e Parcel sem AT de cada hub no período.
- Proteção: a planilha-base antiga e as planilhas mensais estão em `READ_ONLY_SHEETS` (`electron/main.js` e
  `js/mobile-api.js`): qualquer gravação nelas é recusada.

## Parcel: AT do dia e report diário

- A **AT** de um pacote é a mais próxima antes do missing e só vale se for **a partir das 21:00 do dia anterior ao relatório** (horário de Brasília) e antes do missing
  (hora configurável em `PARCEL.atFromHour`).
- **Avaria:** vale quando algum evento do rastreio traz **"Avaria de Produto"** ou **"Avaria Externa – SOC/LH/XPT"**
  (outros textos com a palavra "avaria" não contam), **dentro da janela do dia do relatório** (21:00 da véspera até o fim do dia) — a mesma janela das ATs.
  O pacote é marcado como **Avaria**: o app não procura a AT nem consulta o detalhe da AT. Há um filtro só para as avarias.
- O resultado tem indicadores, gráficos por motorista, gaiola e operador, e filtros por situação, motorista, gaiola e operador —
  todos aceitam **mais de um valor ao mesmo tempo**.
- **Destino pelo Sort Code:** o último trecho do Sort Code é o destino do pacote
  (`SOC-GO2--HUB-LGO-03--XPT-JRU-01` → `XPT-JRU-01`; `SOC-GO2--HUB-LGO-03` → hub). O app cria a coluna **Destino**,
  usada nos filtros, no dashboard e no report. Destino diferente de `PARCEL.hubCode` = pacote de outro XPT/estação.
- Só conta **AT feita no hub de Anápolis**. Se a AT do pacote é de outra estação (ex.: `XPT_GO_Crixás`),
  o pacote **não é do hub**: fica marcado como **"Outro XPT"** com o nome da estação.
- **Report do dia**: texto pronto com o botão **Copiar report**. Pacotes com AT do hub no dia saem como
  "- Anápolis (Aguardando retorno do Driver)"; os de outro XPT saem com o nome da estação (ou a sigla definida em
  `PARCEL.xptLabels`, ex.: `{ 'XPT_GO_Crixás': 'XPT-CRX-01' }`); os do hub sem AT saem como "Sem AT no dia".
- O identificador entre colchetes dos operadores (`[ops123]`) não é mostrado, e colunas só com Y/N ficam ocultas.

## Mapa de piso e Erros de piso (grupo Piso)

- **Mapa de piso** tem duas sub-abas: **Mapa do turno** e **Dashboard** (mapas salvos no período do filtro do topo: turnos,
  pessoas, rodízio, diaristas, intervalos, cobertura das vagas por função e turno, quem ficou sempre na mesma função e a
  matriz pessoa × função, com estratificação por função, turno, mesa ou letra, pessoa e dia da semana). O quadro do 2º Sorting/Auditoria e as listas antigas por letra abrem recolhidos ao entrar na tela.
- **Erros de piso** tem duas sub-abas: **Registro do turno** (formulário e lista do turno) e **Análise do período** (filtros por
  tipo; erros por dia, turno e hora; taxa por mil pacotes recebidos; letra, bancada, gaiola, pessoas, operadores SPX e origem).


- **Mapa de piso**: quem está em cada função por **dia e turno (AM / PM1 / PM2)** — mesas (indução, postos de
  recebimento/etiquetagem com 2 pessoas, sorting), 2º sorting e auditoria por letra, descarga e 5S.
  - **Mudanças no turno** — chave de modo na barra:
    - **✏️ Corrigir**: arruma a mudança aberta (montagem do início, nome errado) sem registrar horário. A correção passa para
      as mudanças seguintes que ainda tinham o mesmo nome na vaga (para na primeira troca feita de propósito; o intervalo não para).
    - **⏱ Troca de função às HH:MM** (em branco = agora; um horário escolhido volta para "agora" após 10 min sem uso): cada
      alteração usa a mudança daquele horário ou cria uma nova a partir do mapa que valia ali, e vale daí em diante. A tela
      mostra o mapa do horário da troca. Os movimentos do quadro do 2º Sorting/Auditoria usam o mesmo horário.
    - O primeiro salvamento do mapa de hoje passa para **Troca de função**; mapa novo ou de outro dia começa em **Corrigir**.
    - **Linha do tempo do turno**: cada mudança com o que mudou ("Mesa 1 · Indução: ANA → BIA") e os movimentos do quadro;
      clicar abre a mudança em modo Corrigir (dá para mudar o horário ou excluir). **Desfazer** volta todas as mudanças.
  - **📅 Início de ontem** (revezamento): cada vaga vazia mostra em cinza quem estava nela no início do mesmo turno no último
    mapa salvo (normalmente ontem), ex.: "Recebe · ANA (ontem)". O botão liga/desliga (fica lembrado no aparelho).
  - **Rodízio** (últimos 10 dias): com o mapa vazio, preenche com quem trabalhou no turno nos últimos 10 dias, cada um
    numa função diferente das que fez; com o mapa preenchido, redistribui as mesmas pessoas. 🔒 fixa uma vaga; **Desfazer** volta.
  - Colocar numa vaga alguém que já está em outra função abre um aviso: **Retirar de lá**, **Manter nas duas** ou **Cancelar**.
  - **Intervalo**: informa quantos estão em função, você diz quantos vão, e o app sugere quem (1ª leva: volumoso, descarga
    e 1º sorting; 2ª leva: recebimento/etiquetagem; uma vez por dia por pessoa). Vira uma mudança "☕ Intervalo HH:MM",
    com a volta criada automaticamente.
  - **XPT**: uma linha por colaborador, com **quantos XPTs ele fizer** na frente do nome ("+ XPT"; × tira; dá para colar
    vários separados por vírgula). O XPT vale pelo **começo do nome** (XPT-SMD vale para XPT-SMD-01, XPT-SMD-01-X…).
    "+ Colaborador no XPT" abre mais uma linha.
    Erros de piso tem o tipo **Erro de XPT** (responsáveis = todos que fizeram aquele XPT no turno), também no modo tela cheia; no Parcel,
    pacote de outro XPT mostra "🗺 Mapa de piso DD/MM: NOME" — quem estava na vaga daquele XPT no **dia do relatório**
    (a data mais antiga da coluna Scanned Time do relatório de contagem) — e isso sai no CSV.
  - **Descartar alterações** volta ao mapa salvo na planilha; **Versões salvas** lista todos os salvamentos do dia/turno:
    **Restaurar** volta a um deles e **Juntar com o mapa em edição** completa o mapa com o que só existe naquele salvamento
    (vagas vazias e mudanças que faltam). Confirme com Salvar mapa.
  - **Duas pessoas no mesmo mapa**: ao salvar, o app busca o que outra pessoa salvou nesse meio-tempo e junta vaga a vaga
    (o que você mudou fica; o resto vem do outro salvamento) em vez de apagar. Se os dois mudaram a mesma vaga, fica a de quem salvou por último.
  - **Rodízio e sexo**: Descarga, Indução e a mesa de volumoso só recebem homens. O app presume o sexo pelo primeiro nome e,
    ao clicar em Rodízio, mostra a lista para revisar (Homem / Mulher / Não sei). Correções ficam lembradas no aparelho;
    "Não sei" não entra nessas vagas.
  - No quadro do 2º Sorting/Auditoria, a coluna **Disponíveis** já mostra (tracejados) todos que têm alguma função no mapa do dia;
    "+ Adicionar pessoas" fica para quem estiver de fora.
  - **2º Sorting e Auditoria em quadro (kanban)**: colunas "Disponíveis" e uma por letra; cada pessoa é um cartão.
    Arraste entre as colunas (ou clique para selecionar e "Mover aqui"); **Mover todos ▸** passa a coluna inteira para outra letra.
    Vários grupos podem estar em letras diferentes. Cada movimento grava o horário (o da troca de função, ou agora) e aparece
    na linha do tempo — não precisa criar mudança. Mapas antigos com listas por letra continuam aparecendo como "formato anterior".
  - **Rotas do turno** (no quadro do 2º Sorting e Auditoria): primeira e última rota do turno, ex.: AM **A-1 até E-6**
    (86 rotas), PM1 **E-7 até H-2**. As colunas de letras saem dessa faixa (não ficam mais no layout). Também ali: **Rotas por
    letra** (padrão 20) e **Exceções** (ex.: `C=18`). O "de" sugere a rota seguinte à última do turno anterior do mesmo dia.
    A coluna **Disponíveis** fica fixa à esquerda ao rolar as letras.
  - **Auditoria por rota**: cada rota é auditada por **uma pessoa só**. O app divide as rotas da letra **dentro das rotas do
    turno** igualmente entre quem está auditando a letra, na ordem de chegada (PM1, letra E com 2 pessoas: E-7–E-13 e
    E-14–E-20) e mostra a faixa no cartão. **Ajustar rotas** muda as faixas
    (avisa rota sem auditor ou com dois); o ajuste vale enquanto o grupo da letra for o mesmo — se alguém entra ou sai,
    volta a divisão igual.
  - Recebimento/etiquetagem por **bancada**, numeradas em sequência entre as mesas (Bancada 1 a 8 no layout padrão).
  - **DIARISTA** pode ser escolhido em quantas vagas forem precisas (não conta como "em duas funções" nem entra no rodízio).
  - **Layout** editável pelo líder (mesas, postos, letras, vagas); o mapa novo usa o layout do último salvo.
  - Nomes sugeridos pela guia HSE do mês atual, mas gravados como texto (o histórico não depende do HSE).
  - Grava na guia **MapaPiso** da planilha-base (vale o salvamento mais recente do dia/turno); rascunho fica no aparelho.
- **Erros de piso**: registro durante a operação, guia **ErrosPiso**.
  - **Sorting** (pacote na gaiola errada): **gaiola onde o pacote estava** com o número (ex.: C-12) e horário → responsável = **quem auditava
    aquela rota** naquele horário (faixas de rotas da Auditoria). "Recalcular" refaz os erros antigos com essa regra.
  - **Etiquetagem**: quem recebeu (busca no SPX pelo BR — evento "Pedido chegou ao Last Mile Hub", só no PC — ou digitado)
    → responsável = quem está na vaga **Etiqueta** da bancada desse operador, no horário em que o pacote foi bipado.
  - Análise do período (filtro do topo): por pessoa, por dia e por letra. **Recalcular responsáveis** refaz os registros do período com as regras atuais.
  - **Janela do recebimento por turno** (etiquetagem, `RECEB_JANELAS` em `js/config.js`): **AM** 22:00 da véspera às 05:30;
    **PM1** 09:00 às 11:15 (bipado antes das 05:30 = backlog; entre 05:30 e 09:00 = não recebido); **PM2** sem janela (o erro de
    etiquetagem fica sem etiquetador, sem consultar o SPX). Bipado antes da janela = **Backlog**; depois ou nunca = **Não recebido**.
  - Tabela do turno: Hora, Tipo, Pacote, **Gaiola**, **Operador SPX**, **Etiquetador**. A análise tem filtros por tipo
    (Sorting, Etiquetagem, Backlog, Não recebido).
  - **Buscar responsáveis** (Erros do turno): busca de uma vez o responsável de todos os erros do turno que estão sem responsável.
  - **Modo registro (tela cheia)**: para os colaboradores. Bipa o pacote, escolhe o tipo de erro e, se for sorting, a gaiola
    certa. Os responsáveis **não** aparecem — são calculados e gravados por trás. Sem Sessão SPX, o erro de etiquetagem
    fica sem responsável e o líder clica em **Buscar responsável** na lista do turno. Sair pede a senha do líder
    (`KIOSK_PASSWORD` em `js/config.js`; fica no código do app, então evita a saída por engano, mas não é uma trava de segurança).
    No Android o modo registro esconde as barras do sistema e o botão voltar não sai dele.

## Recebimento por hora (grupo Piso)

- **Atualizar do SPX** (só no PC, com a Sessão SPX da tela Parcel) chama o painel de produtividade do SPX
  (`POST /api/wfm/admin/dashboard/list`, todas as páginas): pacotes recebidos por operador em cada hora (últimas 12 h).
- **Pacotes a receber** (meta do turno) e **Início** do turno: o app calcula recebido no turno, falta, ritmo
  (média das 2 últimas horas completas) e **previsão de término**. Turno da noite consultado de madrugada usa o dia em que começou.
- A meta é gravada assim que é digitada; o resultado, ao **Salvar**, ao atualizar à mão e, na atualização automática
  (a cada 10 min com a tela aberta), no máximo 1 vez por hora — guia **RecebimentoHora** da planilha-base.
- Sub-abas **Turno** (consulta e previsão) e **Dashboard** (turnos salvos no período do filtro do topo, com filtro por turno):
  turnos, recebido, % de meta atingida, ritmo médio, produtividade da equipe; **produtividade por colaborador** (pacotes por hora
  ativa, comparação com a média da equipe, total, turnos, dias, média por turno, horas ativas, melhor hora, % do recebido; busca,
  ordenação e opção de incluir os e-mails @shopee); recebido por dia, perfil por hora do dia e recebido × a receber por turno.
