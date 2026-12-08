# Design system "Bancada"

Direção aprovada em dez/2026 (proposta: canvas "N1 ToolBox — Proposta de redesign"). O N1 ToolBox é uma
bancada de trabalho para o suporte: tudo gira em volta do caso aberto e cada tela responde "o que eu faço agora?".

## Onde fica

- `apps/web/src/styles/tokens.css`: **fonte única dos tokens** (cores, tipografia, espaçamento, forma e movimento), carregada primeiro em `main.tsx`. Nenhum outro arquivo define `:root { --… }`.
- `apps/web/src/styles/app.css`, `bancada.css` e `console.css`: componentes e telas, nesta ordem. Só usam tokens.
- `apps/web/src/data/theme.ts`: cor de destaque padrão e migrações de tema.
- `apps/web/src/components/FalhaModulo.tsx`: isola cada tela; um erro num módulo mostra o aviso só nele.

## Tokens semânticos

| Papel | Token | Escuro | Claro |
|---|---|---|---|
| Fundo principal (chassi: menu, barras) | `--chassi` | `#08080a` | `#e9e9ee` |
| Fundo secundário (bandeja: área de trabalho) | `--bandeja` / `--bg` | `#0e0e12` | `#f7f7f9` |
| Superfície (campo, tabela, painel) | `--surface` | `#121217` | `#ffffff` |
| Superfície elevada (hover, faixa, menus) | `--surface-2` / `--raised` / `--surface-3` | `#18181e` / `#18181e` / `#1f1f26` | `#eeeff2` / `#f0f1f4` / `#e5e6ea` |
| Bordas | `--border-soft` / `--border` / `--border-strong` | `#1a1a21` / `#23232b` / `#31313b` | `#eaebef` / `#e1e2e7` / `#cbcdd4` |
| Texto principal / secundário / auxiliar | `--text` / `--text-2` / `--muted` | `#ececf1` / `#b6b6c2` / `#8a8a98` | `#15161a` / `#43464e` / `#61656e` |
| Destaque | `--accent` (+ `-strong`, `-soft`, `-border`) | `#7462e8` | `#7462e8` |
| Sucesso / Atenção / Erro / Informação | `--success` / `--warn` / `--danger` / `--info` (+ `-soft`, `-border`) | `#3fb97a` / `#e5a33b` / `#ef5d5d` / `#5b9cf5` | `#17804f` / `#946000` / `#c4372b` / `#2f6fd6` |

Tipografia: `--fs-micro` 10,5 · `--fs-aux` 12 · `--fs-ui` 13,5 · `--fs-body` 14 · `--fs-h3` 15 · `--fs-h2` 18 · `--fs-h1` 24 · `--fs-code` 12,5 (px). Famílias: `--font` (Inter, interface), `--display` (Space Grotesk, títulos), `--mono` (JetBrains Mono, IDs, payloads e logs).
Espaçamento: `--sp-1` … `--sp-8` (base 4 px). Tons derivados (`-soft`, `-border`) sempre por `color-mix`, nunca escritos à mão.

## Regras

- Violeta só em: item ativo do menu (trilho de 2 px), foco de teclado, um botão primário por tela, linha selecionada. Nunca em título.
- Títulos de tela 20 px/600, seção 15 px/600, corpo 14 px, rótulo 12 px/500 em frase normal.
- Inter na interface. JetBrains Mono só em IDs, pedidos, SKUs, endpoints, códigos HTTP, payloads e logs (classe `.mono`).
- Card só para objeto (um caso, um incidente). Seções se separam por linha e espaço. Nunca card dentro de card.
- Sem sombra, gradiente ou brilho, exceto palette e menus flutuantes (`--shadow-pop`).
- Raio 6 px em controles, 10 px em painéis. Controles com 32 px de altura; ação principal 36 px.
- Hipótese nunca parece fato: borda tracejada e o texto "não comprovada".
- Estado vazio é uma linha com a ação que resolve; falta de dados para análise é dita ("dados insuficientes").

## Navegação

Menu por atividade, definido em `app/routes.ts` (`GRUPOS` e `MENU`):

| Grupo | Itens |
|---|---|
| Operações | Dashboard, Análise de chamados, Validação para N2 |
| Plugg.to | Integração de pedidos, Consultas de API, Status da plataforma |
| Ferramentas | Validador de planilhas, Formatador de pedidos, Templates de mensagens |
| Diagnóstico | Recorrências, Base de conhecimento |
| Sistema | Conexões, Configurações (atualizações ficam em Configurações) |

- Conexões aparecem em um lugar só: o sinal na barra superior (`n/5 conexões`) e a página `#/connections`. O rodapé do menu e o cartão de saúde em Configurações saíram.
- A barra superior mostra `Grupo / Tela`. O relógio decorativo saiu.
- As ferramentas ficam direto no menu; a página "Ferramentas Rápidas" (`#/tools`) continua abrindo por endereço antigo, mas não aparece no menu.
- Ainda virão: Investigações unificadas (etapa D), Central de pedidos, Comparador e Decodificador de erros (fase 4).

## Camada Console e modos de experiência (dez/2026)

Pesquisa no Mobbin (telas públicas, sem login): detalhe de ticket do Intercom, incidente encerrado do incident.io, Linear e Vercel no escuro, Postman e a página de padrão "Side navigation". O que veio de lá: a coluna direita de resumo do caso (Intercom, incident.io), o índice denso em vez de grade de cartões (Linear) e a barra de status de app desktop (Postman). Regras extras do artigo do VaneAILab: um único destaque, nenhum gradiente ou brilho, hierarquia por ritmo (régua com marca maior a cada 5) e números em mono tabular.

- **Chassi e bandeja**: `--chassi` envolve menu, barra superior e `.barra-status`; `.content` é a bandeja (`--bandeja`) com raio de 12 px só no topo.
- **Régua** (`--regua`, `.regua`): marcação de seção no cabeçalho de página, no eyebrow do Launcher e no contador do checklist.
- **Space Grotesk** (`--display`) nos títulos (h1–h3); Inter no texto; JetBrains Mono em dados.
- **Mola** (`--ease-mola`) nas transições de seleção; respeita `prefers-reduced-motion`.

### Modos

Definidos em `packages/core/experiencia.ts` (testado em `experiencia.test.ts`: nenhuma tela fica sem acesso em nenhum modo). Escolha no Launcher, em Configurações › Experiência, na barra de status ou na Command Palette. Fica em `n1toolbox:experiencia.modo`; trocar de modo não toca em nenhum outro dado.

| | Simplificado (padrão) | Avançado |
|---|---|---|
| Menu | 7 itens sem grupos: Início, Análise de chamados, Validação para N2, Integração de pedidos, Templates, Base de conhecimento, Ferramentas e módulos | Todos os módulos agrupados por atividade |
| Início | Saudação, Pendências só se houver, Casos, Essenciais | Central completa com coluna lateral |
| Análise | Fontes fechadas, sem hora de captura | Fontes abertas, "Lido da tela", origem com hora |
| Barra de status | Resumo ("Tudo conectado") | Cada conexão e as versões |

O que não está no menu Simplificado continua em **Ferramentas e módulos** (`#/tools`), na Command Palette e por endereço.

### Launcher

Abre uma vez por janela (pode ser desligado). Escolha de modo com esquema de cada layout, número do chamado para começar direto, continuar o último caso e estado das conexões. Esc entra no app.

### Análise de chamados

Cabeçalho em duas faixas (identificação do caso; etapas numeradas e ações) e coluna "Resumo do caso" à direita: próxima ação, status, prioridade, tipo, seller, checklist em régua, recomendação, trilha do caso e investigação vinculada. Abaixo de 1360 px a coluna vira uma faixa horizontal; abaixo de 860 px, uma coluna só.

### Propostas de logo

`docs/marca/propostas/` (raiz do repositório): três direções em SVG. A B (console `[N1]` com cursor verde `#22c463`, o verde do logo antigo) é o ícone atual; até 32 px usa `assets/icone-pequeno.svg`, sem colchetes. O verde é só da marca.

## Histórico

- Etapa A: tokens, tipografia, rótulos, botões, campos, estados, títulos neutros. Nenhuma tela mudou de estrutura.
- Etapa B: menu por atividade, página Conexões, sinal de conexões na barra superior, ferramentas no menu.
- Etapa C: Dashboard como central de trabalho. Ordem: busca universal (abre a Command Palette), iniciar investigação (número do chamado, consulta no Salesforce quando a extensão está conectada), lista única de Casos (análises locais e investigações do motor) com a trilha do caso e a próxima ação, Pendências (devoluções do N2 em 7 dias, motor fora, Status da Plugg.to com problema, caso parado há mais de 24 h), Atividade, Atalhos e Conexões. Saíram os cartões de módulo e os indicadores zerados.

### Trilha do caso

`packages/core/trilha.ts` responde às cinco perguntas de cada caso, com dados que o caso já tem (nada é inferido):

| Passo | Respondido quando | Em parte quando |
|---|---|---|
| O que aconteceu | descrição suficiente e identificadores (pedido, SKU, seller) | há descrição, falta identificador |
| O que já foi verificado | checklist completo | algum item resolvido |
| Qual é a evidência | print, log ou retorno de API anexado | só link ou outro tipo |
| O que falta | nenhum dado crítico ausente e nada pendente | nenhum dado crítico ausente |
| Próxima ação | caso concluído | decisão registrada |

A próxima ação segue esta prioridade: descrever o problema, informar o dado crítico que falta, anexar evidência direta, resolver o checklist, e por fim a decisão (encaminhar ao N2, aguardar o seller ou responder e concluir). Componente: `components/Trilha.tsx` (compacta na lista; com rótulos no espaço da investigação). Os níveis usam o atributo `data-nivel`, porque `.vazio` já é a classe de estado vazio.

- Etapa D: o caso é um só. A análise local e a investigação do motor com o mesmo número de chamado aparecem como uma linha no Dashboard e como um caso no workspace: o cabeçalho mostra a trilha completa, a próxima ação e a investigação vinculada (situação e número de evidências, com um clique para abri-la); o botão passa a "Atualizar investigação". O armazenamento não mudou: as sessões continuam no navegador e as investigações no motor (`/api/investigacoes`), sem migração e sem mudança de contrato. Evidência do motor só conta como direta quando é print, log ou retorno de API/payload marcado como "direta"; o próprio chamado, pedido ou SKU não prova o problema.

- Etapa E: Command Palette (Ctrl+K e a busca do Dashboard). Encontra casos (todas as análises guardadas e as investigações do motor, pelo número, assunto, descrição, seller, pedido, SKU e títulos das evidências), artigos (mesma busca da Base de Conhecimento; os da Central de Ajuda abrem o link), telas e ferramentas. Reconhece o que foi colado (`packages/core/paleta.ts`, com testes): número de chamado de 5 a 9 dígitos vira "Retomar a análise", "Abrir a investigação" ou "Iniciar investigação", e "Consultar no Salesforce" quando a extensão está conectada; link do Jira ou do Salesforce vira "Abrir"; pedido, SKU ou chave do Jira viram busca nos casos. O reconhecimento só sugere caminhos e não afirma o que o texto é. Prefixos: `#` casos, `>` ações, `?` artigos, `/` telas; os mesmos atalhos aparecem clicáveis no rodapé.

- Fase 4, histórico das Consultas de API: cada consulta executada entra num histórico local (`n1toolbox:consultas.historico`, até 50) com canal, consulta, método, parâmetros, código e mensagem. Tokens e outros campos de segredo nunca entram, e o corpo da resposta também não. "Repetir" só aparece para leitura (GET que não altera dados) que ainda existe no catálogo do motor: preenche o formulário e executa; se faltar o token, pede de novo e não envia nada. Consultas que alteram dados só têm "Preencher", e o envio continua passando pela confirmação. Regras em `packages/core/historico-consultas.ts`, com testes.

- Fase 4, comparador de payloads (Ferramentas > Erros e payloads, aba Comparar payloads; o endereço antigo `#/tools/compare` abre essa aba): dois JSON lado a lado e a diferença campo a campo (alterado, só em A, só em B, tipo diferente), sem importar a ordem das chaves. Listas cujos itens têm id, sku ou code únicos são casadas por esse campo; as demais, pela posição. Campos podem ser ignorados por nome ou caminho (padrão: datas de atualização). JSON inválido mostra linha e coluna. Roda só no navegador, nada é enviado nem salvo, e o resultado só descreve diferenças, sem apontar causa. Regras em `packages/core/comparar-payload.ts`, com testes.

- Fase 4, decodificador de erros (Ferramentas > Erros e payloads, aba Decodificar erro, `#/tools/errors`): o analista cola o retorno da API, a linha de log ou a mensagem da tela e vê, em blocos separados: o que o erro diz (mensagens, códigos da API e campos extraídos literalmente do texto), o significado padrão de cada código HTTP (RFC 9110/6585, igual para qualquer API), o que conferir (marcado como "não é a causa confirmada", com atalho para Consultas de API, Comparador ou Status) e onde o mesmo erro já apareceu (análises, investigações do motor e artigos). Código HTTP só casa como número inteiro, para não confundir com pedido. Não há banco de causas inventado. "Iniciar investigação com este erro" abre uma análise com o texto. Regras em `packages/core/decodificar-erro.ts`, com testes.

- Fase 4, validador de planilhas com conferência do conteúdo: além da estrutura (modelo oficial), o validador aponta SKU repetido, número em notação científica (o Excel pode ter cortado os dígitos), espaço ou caractere invisível em código, texto em coluna de preço/quantidade/medida, quantidade negativa e `sku_parent` que não está na planilha (só informa: pode ser produto já cadastrado). São avisos e não mudam o resultado do modelo oficial; o selo vira "Estrutura OK · N avisos". Regras em `packages/core/conferencia-planilha.ts`, com testes.

- Fase 4, radar de problemas (topo de Diagnóstico > Recorrências): transforma os números do painel em sinais, cada um com a conta que o gerou: tema em pico hoje (regra existente: 3 casos ou mais e o dobro da média), semana com 50% mais casos que a anterior (mínimo 10), canal presente em metade ou mais dos casos da semana (mínimo 5) e conta com 3 ou mais casos na semana. Com menos de 20 casos ou menos de 7 dias com casos na janela de 30 dias, o radar diz que os dados são insuficientes e não mostra sinais. Sem IA e sem apontar causa. Regras em `packages/core/radar.ts`, com testes.

- Limpeza: 93 classes antigas que nenhuma tela usa mais (dashboard, lançador, linha do tempo e painéis da versão anterior) saíram de `app.css` e `bancada.css` (106 KB → 84 KB). A busca considera classes montadas em código (`prefixo-${…}`). As 15 telas foram comparadas em tema escuro e claro, antes e depois, sem diferença de layout.

- Cabeçalho único: Consultas de API e Integração de pedidos passaram a usar o mesmo `PageHeader` das outras telas (título simples, subtítulo e, na Integração, a escolha de modo como ação). O conteúdo e a comunicação com o motor não mudaram. A Base de conhecimento já usava o `PageHeader`. As regras `.hub-head` e as últimas classes antigas sem uso saíram do CSS.

- Conciliação com o PR 48 (revisão do motor e da extensão): as correções do motor, da extensão 0.7.4 e o tempo de espera do Jira entram sem mudança. Nas telas, ficou a versão do redesign: o rodapé fixo do menu, que o PR 48 trocava por estado real, já foi substituído pela contagem de conexões; a saudação de madrugada e o botão primário desativado já estavam iguais. Do PR 48 veio também o texto "Gerados do chamado" nos termos de busca.

Tabela densa reutilizável: `.tabela`, `.tabela-cab`, `.tabela-linha` (`.clicavel` para linhas que abrem algo), `.tabela-vazia`; a grade de colunas vem de uma classe própria de cada uso (ex.: `.db-casos-grade`).

## Componentes base (definição única)

`.page-head` (cabeçalho de tela) e `.vazio` (estado vazio, componente `Vazio`) ficam só no bloco "Componentes base" de `console.css`. Antes, cada um era redefinido em até cinco camadas. Ao mexer num componente comum, apague a definição antiga em vez de sobrescrever.

Estados de cada tela: inicial (o que fazer primeiro), carregando (`Skeleton`, nunca número inventado), vazio (`Vazio` com as fontes que alimentam a tela e uma ação), erro (`Notice tone="amber"` com o que fazer; falha de tela inteira cai no `FalhaModulo`), desabilitado (botão com `title` explicando o motivo).
