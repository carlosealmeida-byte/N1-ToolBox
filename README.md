<div align="center">

<img src="assets/icone.png" width="112" alt="Ícone do N1 Toolbox">

<h1>N1 Toolbox</h1>

<b>As ferramentas do suporte N1 em um só lugar.</b>

Análise de chamados, validação para N2, pedidos, consultas de API, logs do Elastic e base de conhecimento, num app para Windows.

[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest)
![Python 3](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)
![React 19](https://img.shields.io/badge/UI-React%2019-20242c?logo=react&logoColor=61DAFB)
![Chrome | Edge](https://img.shields.io/badge/extens%C3%A3o-Chrome%20%7C%20Edge-22c463?logo=googlechrome&logoColor=white)
[![Última versão](https://img.shields.io/github/v/release/carlosealmeida-byte/N1-ToolBox?label=vers%C3%A3o&color=20242c)](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest)

<br>

<img src="docs/img/launcher-claro.jpg" width="49%" alt="Launcher: escolha entre Simplificado e Avançado">
<img src="docs/img/avancado-escuro.jpg" width="49%" alt="Início no modo Avançado, tema escuro">
<img src="docs/img/simplificado-claro.jpg" width="49%" alt="Início no modo Simplificado, tema claro">
<img src="docs/img/elastic.jpg" width="49%" alt="Busca no Elastic com o que o app entendeu e a consulta KQL">

<br><br>

[**⬇ Baixar a última versão**](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest)

</div>

---

## Sumário

1. [Resumo em um minuto](#resumo-em-um-minuto)
2. [Novidades de dezembro de 2026](#novidades-de-dezembro-de-2026)
3. [Experiência: Launcher, modos e navegação](#experiência-launcher-modos-e-navegação)
4. [Módulos](#módulos)
5. [Ferramentas](#ferramentas)
6. [Todas as funções, tela por tela](#todas-as-funções-tela-por-tela)
7. [Arquitetura](#arquitetura)
8. [Integrações](#integrações)
9. [Dados guardados no computador](#dados-guardados-no-computador)
10. [Segurança e privacidade](#segurança-e-privacidade)
11. [Limitações conhecidas](#limitações-conhecidas)
12. [Estrutura do repositório](#estrutura-do-repositório)
13. [Como rodar, testar e gerar o instalador](#como-rodar-testar-e-gerar-o-instalador)
14. [Instalação para a equipe e atualização](#instalação-para-a-equipe-e-atualização)
15. [Documentos relacionados](#documentos-relacionados)

---

## Resumo em um minuto

O N1 Toolbox é um aplicativo de desktop para Windows usado pelo time de suporte N1 da **Plugg.to** (hub de integração entre lojas e marketplaces como Mercado Livre, Shopee, Magalu e Amazon). Ele reúne num lugar só o que o analista faz em todo chamado: ler o caso do Salesforce, diagnosticar, procurar casos e bugs parecidos, montar o encaminhamento para o N2, integrar pedidos, consultar APIs dos canais, buscar logs no Kibana e responder o seller.

Pontos que definem o projeto:

- **Tudo roda no computador do analista.** Não há servidor nem banco na nuvem. Uma interface React roda numa janela própria (WebView2) e conversa com um motor Python local em `127.0.0.1:47615`.
- **Sem IA.** Diagnóstico, resposta ao seller, busca no Elastic e radar de problemas são feitos por regras locais. Nenhum dado de chamado é enviado a serviço de IA. (Uma opção de IA externa existiu na v2026.12.70 e foi retirada na v2026.12.72; o app apaga a chave que tenha sido salva.)
- **Salesforce e Jira pela sessão do navegador.** Não há API oficial liberada: uma extensão Chrome/Edge lê o caso aberto quando o analista clica e faz as buscas no Jira com a sessão dele. O Jira também aceita um token pessoal guardado no motor.
- **Fato separado de hipótese.** As telas mostram a origem de cada informação, marcam suposições como "a verificar" e dizem quais fontes não foram consultadas.
- **Repositório público.** Documentação interna, senhas, tokens e dados de clientes nunca entram aqui: ficam só em `%LOCALAPPDATA%\N1Toolbox` de cada analista.
- **Entrega contínua.** Cada merge no `main` gera um instalador novo no GitHub Releases, e o app avisa ao abrir ("Versão X disponível, atualizar agora?") e instala com um clique, conferindo o SHA-256.

---

## Novidades de dezembro de 2026

| Novidade | Onde | Resumo |
|---|---|---|
| Modos **Simplificado** e **Avançado** | Launcher, Configurações | Duas experiências de navegação. Nenhum módulo some: o que não está no menu fica no hub "Ferramentas" e na Command Palette. |
| **Launcher** | Ao abrir o app | Só o essencial: escolhe o modo, número do chamado e Entrar (abre o Início). Investigação em branco e "Continuar" discretos. |
| **Recorrências por problema** | Recorrências, Início | Lista de problemas (módulo, status, ocorrências, tendência, última) com detalhe em tela própria: chamados com a prova do vínculo, fatos, evidências, hipóteses e causa confirmada separados, histórico. Agrupa só por sinal concreto (código, endpoint, mensagem normalizada, tema+canal), nunca por palavra parecida. O Início mostra só um resumo. |
| **Novo visual e logo** | App todo | Tema grafite (escuro) e claro, destaque verde-água (#0D9488), logo "N1 de console" com o cursor verde do logo antigo, barra de status no rodapé. |
| **Busca no Elastic / Kibana** | Ferramentas | Escreve-se a busca em português; o app monta KQL e a consulta do Elasticsearch, filtra pelo campo `app` (canal) e busca só para ler. Usa o Kibana da Plugg.to pela **OpenVPN**. |
| **E-mails dos casos do Salesforce** | Configurações > Base de casos | A extensão lê a troca de e-mails dos casos da base e o app guarda a pergunta do seller e a resposta do time. A Análise usa isso para achar casos parecidos e sugerir a resposta já dada. |
| **Erros e payloads** | Ferramentas | Decodificador de erros e comparador de JSON numa tela só, com duas abas. |
| **Histórico das Consultas de API** | Consultas de API | Últimas 50 consultas, sem tokens, com "Repetir" para leituras. |
| **Validador de planilhas confere o conteúdo** | Ferramentas | Além da estrutura do modelo oficial, aponta SKU repetido, notação científica, espaços invisíveis e mais. |
| **Radar de problemas** | Recorrências | Sinais de pico, alta na semana, canal ou conta concentrando casos, com a conta que gerou cada sinal. |
| Command Palette e trilha do caso | App todo, Análise | `Ctrl+K` acha casos, artigos e telas; a trilha mostra em que ponto o chamado está. |

---

## Experiência: Launcher, modos e navegação

### Launcher
Primeira tela ao abrir o app (uma vez por janela; dá para desligar em "Mostrar ao abrir"). Também abre pelo logo e pela Command Palette. Tem:
- a escolha da experiência (Simplificado ou Avançado), com uma linha de descrição de cada uma;
- um campo opcional de número do chamado: com número, "Analisar" já abre a Análise; sem número, "Entrar" abre o Início;
- "Continuar #número" (só se houver análise não concluída) e "Investigação em branco", discretos.
Sem indicadores, gráficos ou estado de conexões: isso fica no Início e na barra de status.

Teclado: `Enter` entra, `Esc` fecha, setas trocam o modo. Código: `n1toolbox/fonte/apps/web/src/components/Launcher.tsx`.

### Modos
Definidos em `n1toolbox/fonte/packages/core/experiencia.ts` (padrão: Simplificado). O modo só muda navegação e organização; trocar não apaga dado nem configuração. O modo, os fixados, o tema e a última tela ficam também no motor (`preferencias.json` em `%LOCALAPPDATA%\N1Toolbox`), então o app reabre como foi deixado mesmo se a janela perder o armazenamento local. Um teste (`telasSemAcesso`) garante que toda tela continua acessível nos dois modos.

| | Simplificado | Avançado |
|---|---|---|
| Menu lateral | Lista curta sem grupos: Início, Análise de chamados, Validação para N2, Integração de pedidos, Templates de mensagens, Base de conhecimento, Ferramentas | Todos os módulos por atividade: Operações, Plugg.to, Ferramentas, Diagnóstico, Sistema |
| Início | Focado no próximo caso | Central com casos, pendências, atividade e conexões |
| Resto | Hub "Ferramentas e módulos" reúne tudo o que não está no menu | Detalhes técnicos na barra de status e na análise |

### Navegação comum
- **Command Palette (`Ctrl+K`)**: encontra casos (análises e investigações), artigos, telas e ferramentas, e reconhece o que foi colado (número de chamado, link do Jira ou do Salesforce, pedido, SKU). Prefixos: `#` casos, `>` ações, `?` artigos, `/` telas. Lógica em `packages/core/paleta.ts`.
- **Barra de status** no rodapé: conexões, versão e modo atual.
- **Aviso de versão nova**: ao abrir, um diálogo pergunta se quer atualizar agora ("Depois" deixa uma faixa no topo). Com o app aberto, confere de novo a cada 30 minutos.
- **Temas**: escuro grafite (padrão) e claro, cor de destaque configurável. Marca em `components/Marca.tsx` e `assets/`.

---

## Módulos

Rotas definidas em `n1toolbox/fonte/apps/web/src/app/routes.ts`.

| Módulo (grupo) | O que faz | Código |
|---|---|---|
| **Início** (Operações) | Central de trabalho: busca universal, iniciar investigação, casos em andamento com a trilha e a próxima ação, pendências, atividade, atalhos e conexões. Só dados reais. | `modules/dashboard/` |
| **Análise de chamados** (Operações) | Recebe o chamado (extensão, consulta pelo número ou digitado), faz o diagnóstico por regras, checklist técnico, busca referências (base de casos, e-mails dos casos, Jira, Base de Conhecimento, Central de Ajuda), sugere solução e resposta ao seller e gera o resultado para o N2. Abre investigação com um clique. | `modules/analysis/`, `packages/core/analise-chamado.ts`, `resultado-analise.ts`, `resposta-seller.ts` |
| **Investigações** (dentro da Análise) | Evidências com a origem de cada uma (evidência direta ou informação relacionada) e relatório técnico para o N2, só com o que foi registrado. Copiar ou exportar para `Downloads\N1 Toolbox`. | `modules/investigations/`, `packages/core/investigacao*.ts`, `synchub/investigacoes.py` |
| **Validação para N2** (Operações) | Monta o encaminhamento no modelo do time, com evidência obrigatória e checklist de requisitos; pode ser preenchida a partir da Análise. | `modules/n2/`, `packages/core/n2-texto.ts` |
| **Integração de pedidos** (Plugg.to) | Integra pedidos nos canais (Shopee, Magazine Luiza, Mercado Livre, Amazon, Amazon FBA, Netshoes, TikTok Shop, Dafiti, Mobly) pelas rotas de `config/rotas.json`, um pedido por vez ou todos do seller. | `modules/order-integration/`, `synchub/core/integracao.py` |
| **Consultas de API** (Plugg.to) | Consultas prontas nas APIs da Plugg.to, Mercado Livre, Amazon, Dafiti, Magazine Luiza e Netshoes (pedido, produto, anúncio, envio, categoria, imagens…), sem Postman. Token digitado na hora e nunca salvo. Operações que alteram dados pedem confirmação. **Histórico** das últimas 50 consultas, sem segredos, com "Repetir" para leituras. | `modules/api-queries/`, `data/consultas-catalogo.ts`, `synchub/core/consultas.py`, `packages/core/historico-consultas.ts` |
| **Status da plataforma** (Plugg.to) | Serviços, disponibilidade e incidentes de status.plugg.to, com alerta quando surge incidente ou um serviço muda de estado e texto para informar o seller sem afirmar causa. | `modules/status/`, `synchub/status_plugg.py`, `packages/core/status-plugg.ts` |
| **Recorrências** (Diagnóstico) | Aba **Problemas** (padrão): problemas recorrentes com agrupamento verificável e detalhe por problema. Aba **Volume por tema**: casos por dia, temas, bugs do Jira de cada tema e o **Radar**. | `modules/diagnostics/`, `packages/core/recorrencias.ts`, `radar.ts` |
| **Base de conhecimento** (Diagnóstico) | Importa a documentação do time (.docx, .md, .txt) no próprio app: cada seção vira um artigo, com formatação, links e imagens. Senhas e tokens são ocultados. Inclui o índice público da Central de Ajuda Plugg.to (títulos e links). | `modules/knowledge/`, `packages/core/knowledge.ts`, `docx-reader.ts`, `synchub/base_conhecimento.py` |
| **Conexões** (Sistema) | Estado real de motor, extensão, Jira, Salesforce, Status da Plugg.to, Elastic e IA (sempre "Não usada"), com o que fazer quando algo para. | `modules/settings/Saude.tsx`, `synchub/saude.py` |
| **Configurações** (Sistema) | Experiência (modo), aparência, perfil, extensão, token do Jira, base de casos do Salesforce, leitura dos e-mails dos casos e atualizações. | `modules/settings/Settings.tsx` |

### Como a Análise de chamados funciona
1. **Entrada**: o caso chega pela extensão (assunto, descrição, status, Unidade de Negócio, comentários e e-mails visíveis), pelo número ou digitado. Só casos da Unidade de Negócio **PLUGG.TO** são analisados.
2. **Diagnóstico por regras** (`analise-chamado.ts`): identifica tema (taxonomia de `recorrencias.ts` e `tema-chamado.ts`), canais, pedidos, SKUs e seller; separa fato de hipótese e lista o que falta.
3. **Checklist técnico** com observações por item.
4. **Referências**: casos parecidos da base do Salesforce (agora também pelo texto dos e-mails), issues do Jira, artigos da Base de Conhecimento e da Central de Ajuda. Mostra as fontes não consultadas.
5. **Sugestão**: o caso PLUGG.TO mais parecido com a solução dada (texto do e-mail do analista), bug do Jira já corrigido e artigo mais relevante.
6. **Sugestão de resposta ao seller** (`resposta-seller.ts`): prioriza a issue vinculada, depois a solução validada do caso parecido, depois um bug parecido (como hipótese). Pede só o que falta (pedido, SKU, print), reconhece SKUs e pedidos já citados, não afirma correção sem o Jira, não promete prazo. Tons formal ou próximo, até 5 versões. "Inserir no e-mail do Salesforce" só preenche o corpo, nunca envia.
7. **Resultado para o N2** e **Abrir investigação**, que leva o chamado e as pistas com a origem de cada uma.
8. **Trilha do caso** (`trilha.ts`): cinco perguntas (o que aconteceu, o que foi verificado, qual a evidência, o que falta, qual a próxima ação).

Sessões de análise ficam no armazenamento da janela (até 40) para retomar depois.

### Motor de Investigação (dez/2026)
Transforma um número de chamado numa investigação estruturada. **Como usar:** Análise de chamados → aba **Investigação automática** (Alt+6) → informe o número (ou a chave do Jira) → **Investigar**. Opcionalmente cole um log, payload ou trecho de código. Dá para cancelar a qualquer momento. O núcleo fica em `packages/core/motor/` e a ligação com a extensão e o motor local em `apps/web/src/data/motor-investigacao.ts` (detalhes em [`docs/motor-investigacao.md`](docs/motor-investigacao.md)):
- **Orquestrador** com 14 etapas e estado por etapa (concluída, parcial, falhou, aguardando o analista, cancelada), tempo-limite e cancelamento. Jira fora do ar ou sem logs não bloqueia o resto.
- **Coleta normalizada** do Salesforce e do Jira (pela extensão, com a sessão do analista), com registro do que foi e do que não foi obtido. Campos pessoais ficam de fora.
- **Evidências técnicas** com origem (fonte + campo) e confiança: HTTP, exceções, stack traces, endpoints, IDs de transação/pedido, logs, payloads e a comparação requisição × resposta.
- **Correlação** chamado × Jira com a origem de cada relação (link, ID, comentário ou sugerida, que nunca é confirmada) e com investigações anteriores (exata, forte, provável, fraca).
- **19 regras de diagnóstico** determinísticas; tudo sai como hipótese com evidências e próximas verificações. Causa só é "confirmada" quando o analista registra.
- **Respostas prontas**: cliente (sem jargão), encaminhamento N2 (técnico, com evidências) e resumo para o analista. Editáveis; nada é enviado sozinho.
- **Dados sensíveis** ocultados antes de extrair, guardar ou montar o pacote de IA. A IA continua desligada; o motor só define o contrato e a validação.
- **Base versionada**: cada execução vira uma versão do chamado no computador (`conhecimento-motor.json`). O analista confirma ou descarta casos parecidos e registra causa, solução e resultado; nada disso é sobrescrito por uma nova execução.

---

## Ferramentas

| Ferramenta | O que faz | Código |
|---|---|---|
| **Busca no Elastic** | Ver detalhes abaixo. | `modules/quick-tools/ElasticSearch.tsx`, `packages/core/elastic-busca.ts`, `synchub/elastic.py` |
| **Validador de planilhas** | Confere a planilha do seller (XLSX ou CSV) contra os 5 modelos oficiais: Produtos, Produtos agrupados, Kits, Tabela de estoque e Tabela de preços. Identifica o modelo sozinho. Estrutura: cabeçalhos, obrigatórios `(*)` e listas de valores. **Conteúdo** (avisos, não erros): SKU repetido, número em notação científica, espaço ou caractere invisível em códigos, texto em coluna numérica, quantidade negativa, `sku_parent` fora da planilha. | `SheetValidator.tsx`, `packages/core/sheet-validator.ts`, `conferencia-planilha.ts`, `xlsx-reader.ts`, `data/official-sheet-models.ts` |
| **Formatador de pedidos** | Organiza listas de pedidos no formato de busca do painel. | `OrderFormatter.tsx`, `packages/core/order-formatter.ts` |
| **Templates de mensagens** | Biblioteca de respostas com busca, variáveis, categorias, edição e desativação. | `TemplateLibrary.tsx`, `packages/core/templates.ts` |
| **Erros e payloads** | Duas abas que guardam o conteúdo ao trocar. **Decodificar**: lê um erro colado (JSON de API, linha de log, mensagem de tela) e separa o que a API disse (mensagens, códigos e campos literais), o significado padrão do código HTTP (RFC 9110/6585) e passos para verificar, sem afirmar causa. **Comparar**: diferença campo a campo entre dois JSON, sem depender da ordem das chaves e casando listas por `id`/`sku`/`code` quando possível. | `ErrosEPayloads.tsx`, `packages/core/decodificar-erro.ts`, `comparar-payload.ts` |

### Busca no Elastic / Kibana
- O analista escreve do seu jeito, por exemplo "pedido 2000012345678 do seller minhaloja com erro de estoque ontem à tarde". As regras de `elastic-busca.ts` separam pedido, seller, SKU, URL, método HTTP, canal, período, nível (erro/aviso), palavras (com equivalente em inglês) e exclusões ("exceto webhook"). A tela mostra **O que entendi**.
- Gera a **consulta KQL** (copiar ou **Abrir no Kibana** no Discover, com período) e a consulta `_search` do Elasticsearch, que o motor executa.
- **Campo `app`**: filtro de canal no topo da tela (ex.: `mercadolivre-v2`), com sugestões dos apps da Plugg.to; vazio = todos.
- **Kibana da Plugg.to** pré-configurado (`logs.internal.plugg.to`, data view "All logs"): o seller é `user_id`, a mensagem é `returned`, e há campos de `url`, `method`, `success` e `app`. É preciso conectar a **OpenVPN** e usar o mesmo usuário e senha do Kibana no navegador.
- Conexão direta ao Elasticsearch ou pelo Kibana (`/api/console/proxy`), com API key, usuário e senha, ou sem login. Sem conexão salva, a consulta KQL e o "Abrir no Kibana" funcionam mesmo assim; só a busca de dentro do app precisa da conexão.
- Resultados com horário, nível e mensagem; o documento inteiro abre com "Copiar JSON" e "Copiar como evidência" (índice, consulta e horário).
- Regras do motor: só `_search` (e `_field_caps` no teste), só nos índices da conexão, no máximo 200 resultados e 31 dias, sem `script` nem agregações. Credencial protegida pelo DPAPI do Windows.

---

## Todas as funções, tela por tela

Lista levantada dos botões e campos de cada tela no código (`n1toolbox/fonte/apps/web/src/`). Se uma função está aqui, ela **já existe**: não é sugestão de melhoria.

### Em todo o app
- Menu lateral recolhível (`Ctrl+B`), com o modo atual embaixo do logo.
- Botão **Nova investigação** no topo do menu (`Alt+N`), que abre uma análise em branco.
- Campo **Buscar ou executar** / Command Palette (`Ctrl+K`): casos, investigações, artigos, telas, ferramentas e ações (nova investigação, ver investigações, verificar conexões agora, recolher ou expandir o menu, abrir o Launcher, abrir Ferramentas e módulos). Reconhece número de chamado, link do Jira ou do Salesforce, pedido e SKU colados.
- Botão de tema claro/escuro no topo.
- Barra de status: conexões, versões do app, do motor e da extensão, atalho `Ctrl+K` e troca rápida de modo.
- Diálogo de versão nova ao abrir, com **Atualizar agora** ou **Depois** (e faixa no topo até atualizar; conferido a cada 30 minutos).
- Avisos (toasts) ao copiar, salvar e concluir ações.

### Launcher
- Escolha do modo (Simplificado ou Avançado), por clique ou pelas setas.
- Campo de número do chamado: **Analisar** com número ou **Entrar** (abre o Início) sem número.
- **Continuar** a última análise não concluída (quando existe) e **Investigação em branco**.
- Botões de tema e de Configurações; caixa **Mostrar ao abrir**.

### Início (Dashboard)
- **Nova investigação** com número opcional e **Iniciar investigação**; aviso quando um caso chegou pela extensão ("Recebido da extensão").
- Busca universal (Avançado) que abre a Command Palette.
- **Casos** em abas Em andamento, Todos e Concluídos, com caso, assunto, trilha, próxima ação e atualização; botão para atualizar as investigações do motor.
- **Pendências** com atalho para resolver: devolução do N2, motor local sem resposta, Status da Plugg.to com problema e caso sem movimento há algum tempo.
- Ordem: cabeçalho compacto, **Nova investigação**, **Casos**, **Pendências** (só quando há), resumo de **Recorrências** (problemas mais frequentes, em alta ou que voltaram, com "Ver todas"), **Favoritas** (personalizáveis) e **Atividade** (Avançado).
- O estado das conexões fica na barra de status e nas Pendências ("Motor local sem resposta"); o Início não repete indicadores.

### Análise de chamados
- Abas **Análise** e **Investigações**.
- Entrada do chamado: **Consultar** pelo número do caso (pela extensão), chamado recebido da extensão (com a hora em que foi lido e link para abrir no Salesforce) ou digitado. Campos: status (Novo, Em atendimento, Aguardando cliente, Escalado N2, Fechado), prioridade (Baixa, Média, Alta, Crítica), cliente/conta, ID do seller, assunto, descrição, área, histórico e comentários do caso.
- **Evidências** do chamado: print, log/Kibana, retorno de API, link ou outra.
- Painel de contexto redimensionável (arrastar ou setas do teclado).
- Etapas com atalhos `Alt+1` a `Alt+4`: **Diagnóstico**, **Checklist**, **Referências**, **Resultado**. `Ctrl+Enter` analisa. **Nova** começa outra análise sem perder a atual.
- **Diagnóstico**: resumo do caso, tema, canais, identificadores, fatos e hipóteses "a verificar", o que falta; **Copiar** e **Ir para o checklist**.
- **Checklist técnico**: itens com estado e observação; **Reiniciar**.
- **Referências**: termos de busca editáveis; **Salesforce · casos PLUGG.TO parecidos** (com responsável, ID do caso, solução, comentários, **Localizar caso no Salesforce**, busca do Salesforce numa janela minimizada); **Jira** (issues com status, **abrir issue**, comentários/análises); **Base de Conhecimento e Central de Ajuda**; **Fontes consultadas** e as não consultadas; refazer só a busca de referências.
- **Sugestão**: issue vinculada ao chamado, solução registrada no caso parecido (com **Copiar solução** e **Ler o caso de novo**), comentários e e-mails do caso parecido, bug relacionado no Jira e documentação.
- **Sugestão de resposta ao seller**: "Encontrado no chamado" (SKUs e pedidos já citados), "Informações pendentes no chamado", texto editável, **Copiar**, **Inserir no e-mail do Salesforce** (não envia), **Tom** formal ou próximo, **Gerar novamente**, **Versões editadas anteriores** (até 5) e fontes usadas.
- **Resultado**: seções para o N2 com **Copiar esta seção**, **Copiar resultado**, **Copiar resumo**, modelo do N2 com **Copiar**, **Restaurar** seção editada, **Enviar para a Validação N2** e caixa **Análise concluída**.
- **Abrir investigação**: cria (ou completa) a investigação do chamado com as pistas como evidências.
- **Registrar na base**: cria um rascunho na Base de Conhecimento (aguardando revisão).
- **Gerar diagnóstico** da extensão: registro técnico para copiar quando a leitura do Salesforce falha.
- Leitura de mais um lote de e-mails dos casos em segundo plano ao abrir a Análise.

### Investigações
- Lista com filtros por situação e por canal, contagem por canal e por categoria, **Nova investigação**, **Voltar para a lista**.
- Ficha: número do chamado, ID do seller, marketplace/canal, categoria, situação, resumo, **Usar chamado aberto**, **Recorrência registrada**.
- **Evidências** com tipo, origem e print; marca evidência direta ou informação relacionada; remover evidência; anexar o **Status da Plugg.to** do momento como evidência.
- **Conclusão** e **Relatório técnico** com **Copiar** e **Exportar .md** (para `Downloads\N1 Toolbox`).

### Validação para N2
- Abas **Validar caso** e **Devoluções do N2**.
- Texto livre com **Separar nos campos** (separa por palavras como "deveria", "verifiquei" ou por rótulos, sem IA).
- Campos: número do chamado, ID do seller, canal/integração, pedido(s)/SKU de exemplo, o que está acontecendo, o que era esperado, o que já foi analisado.
- Evidências: link, imagem (com **Baixar a imagem** para anexar no caso) ou outra.
- **Checklist** de requisitos (evidência anexada, pedido de exemplo quando envolve pedido, SKU/anúncio quando envolve produto, canal, log do Kibana quando houver).
- **Texto para o caso** pronto para copiar; **Limpar caso**.
- **Registrar devolução do N2** (chamado, motivo, detalhe) e **Motivos mais frequentes**.

### Integração de pedidos
- Modos: pedidos específicos ou todos os pedidos do seller.
- Canal (Shopee, Magazine Luiza, Mercado Livre, Amazon, Amazon FBA por shipping ID, Netshoes, TikTok Shop, Dafiti, Mobly), identificação da conta e lista de pedidos (até o limite do motor).
- **Resultado** por pedido, **Copiar com erro**, **Ver último resultado**, **Dicas**, **Sobre a integração**, **Limpar campos**.
- Sem o motor: aviso "Motor do SyncHub não encontrado", **Verificar de novo** e links para abrir no navegador.

### Consultas de API
- Escolha do canal e da consulta no catálogo; campos de cada consulta.
- Token digitado na hora, com opção **Manter o token até fechar o app** (nunca salvo em disco).
- Consultas que alteram dados pedem **Confirmar envio**.
- **Resultado** em **Resumo** ou **JSON**, com **Copiar resumo** e **Copiar JSON**.
- **Histórico**: busca, **Repetir** (só leitura), **Preencher** e apagar o histórico deste computador.

### Status da plataforma
- **Incidentes em andamento**, **Serviços monitorados** com disponibilidade dos últimos dias e **Histórico de incidentes** com a linha do tempo de cada um.
- **Atualizar agora** e caixa **Avisar quando surgir um incidente ou um serviço mudar de estado**.
- Texto para informar o seller sobre o evento sem afirmar que é a causa.

### Recorrências
- Fonte: base de casos do Salesforce (**Atualizar agora**, **Importar relatório** .csv/.xlsx, **Configurar o relatório**) e chamados analisados.
- **Casos por dia** (gráfico navegável: **Dia anterior**, **Próximo dia**, **Voltar para hoje**), **Recorrência por tema** com os bugs do Jira de cada tema, **Canais**, **Sellers que voltaram**, lista de casos do dia por tema.
- **Radar**: sinais de pico do tema no dia, semana com alta de 50% ou mais, canal em metade ou mais dos casos da semana e conta com 3 ou mais casos na semana; com poucos dados, diz que a base é insuficiente.

### Base de conhecimento
- Busca por problema, canal, erro, pedido ou SKU; filtro por fonte.
- **Importar documento** (.docx, .md, .txt) com prévia antes de **Importar**; **Novo artigo** (título, categoria, conteúdo).
- Artigo: **Editar**, **Copiar**, **Aprovar**, **Rejeitar**, **Excluir artigo**, **Remover documento** ou **Excluir esta fonte inteira**; seleção de vários artigos com **Excluir selecionado(s)**.
- Índice da Central de Ajuda Plugg.to (abre o artigo no site).

### Conexões (Saúde das integrações)
- Estado, resumo, última comunicação, erro recente, permissões e **Como corrigir** de cada integração: motor local, extensão (inclusive desatualizada), Jira, Salesforce, Status da Plugg.to, Elastic e IA (não usada).
- **Verificar agora**; comunicação entre a janela e o motor; uso da Base de Conhecimento e dos dados locais.

### Configurações
- **Experiência**: modo Simplificado ou Avançado, **Mostrar o Launcher ao abrir** e **Abrir o Launcher agora**.
- **Aparência**: tema Claro, Escuro ou Automático (sistema); cor de destaque pronta, personalizada (seletor ou código) e **Restaurar padrão**.
- **Perfil**: seu nome (usado na saudação).
- **Integrações**: endereço do Salesforce, estado do SyncHub, Jira pela sessão, Salesforce (chamado aberto e API oficial ainda não liberada).
- **Extensão de navegador**: **Instalar extensão** (abre a pasta e os passos: Modo do desenvolvedor, Carregar sem compactação) e reconhecimento de chamados.
- **Token de acesso pessoal do Jira** (opcional): **Salvar e testar**, **Testar**, **Apagar**, com o passo a passo para criar o token.
- **Base de casos do Salesforce**: link do relatório, **Atualizar base**, **Importar arquivo** (.csv ou .xlsx), passo a passo para criar o relatório (Unidade de Negócio = PLUGG.TO, colunas de solução/causa), passos quando o Salesforce pede o código do autenticador.
- **Troca de e-mails dos casos**: **Ler e-mails dos casos** / **Continuar lendo**, **Parar**, barra de progresso, casos por minuto e tempo estimado.
- **Recursos de IA**: informa que não são usados.
- **Versão e atualização**: versão atual e verificação de atualização.
- **Dados locais**: **Apagar dados locais** com confirmação.

### Ferramentas
- **Busca no Elastic**: conexão (Kibana ou Elasticsearch, usuário e senha, API key ou sem login, índices, campos em "Avançado"), **Salvar e testar**, **Testar**; campo `app` com lista de apps; texto livre com exemplos e **Recentes**; **O que entendi**; **Consulta (KQL)** com **Copiar** e **Abrir no Kibana**; escolha de índice e de quantos resultados; resultados com documento completo, **Copiar JSON** e **Copiar como evidência**.
- **Validador de planilhas**: modelos oficiais e **Cadastrados por você** (**Cadastrar modelo**, **Duplicar para ajustar**, **Editar**, **Remover**, **Importar cabeçalhos do arquivo modelo oficial**); envio da planilha do seller; resultado por cabeçalhos, colunas obrigatórias, formato dos dados, campos vazios, colunas não reconhecidas e cabeçalhos com texto diferente; **Conferência do conteúdo** com filtro por tipo de aviso.
- **Formatador de pedidos**: cola pedidos separados por linha, espaço, vírgula ou ponto e vírgula; **Remover duplicados**; **Copiar**; **Limpar**.
- **Templates de mensagens**: busca, categorias (com **+ Categoria**), variáveis no formato `{{nome_cliente}}`, **Novo template**, **Editar**, desativar/reativar, **Mostrar desativados**, **Restaurar original**, **Copiar mensagem**.
- **Erros e payloads**: aba **Decodificar erro** (o que o erro diz, código HTTP e significado, identificadores no texto, passos para verificar, **Onde já apareceu**, atalhos para Consultas de API, comparador e Status, e abrir uma análise com o erro na descrição); aba **Comparar payloads** (A e B, **Trocar A e B**, **Ignorar campos**, filtro de diferenças, **Copiar**, **Limpar**).

### Extensão do navegador (popup)
- Mostra o chamado aberto no Salesforce (ou pede para abrir um Case).
- **Analisar no N1 Toolbox**, **Preparar para N2**, **Copiar número**, **Abrir N1 Toolbox**.
- Formatador de pedidos rápido com **Remover duplicados** e **Copiar**.
- Tema claro/escuro; reconecta ao motor sozinha a cada minuto e se recarrega quando a versão muda.

---

## Arquitetura

```
┌──────────────────────────── computador do analista ────────────────────────────┐
│                                                                                │
│  N1 Toolbox.exe (PyInstaller, instalado sem admin)                             │
│  ├─ janela própria: pywebview + WebView2 ── interface React (n1toolbox/index.html)
│  └─ motor Python (synchub.ponte), só biblioteca padrão, em 127.0.0.1:47615      │
│       ├─ pedidos e consultas nas APIs dos canais e da Plugg.to                 │
│       ├─ canal da extensão (long-poll /api/extensao/proximo)                   │
│       ├─ Jira da Linx com token pessoal (DPAPI)                                │
│       ├─ Elasticsearch / Kibana somente leitura (DPAPI)                        │
│       ├─ status.plugg.to (páginas públicas, cache em memória)                  │
│       ├─ saúde das integrações (/api/saude)                                    │
│       ├─ atualização pelo GitHub Releases (SHA-256)                            │
│       └─ dados locais em %LOCALAPPDATA%\N1Toolbox                              │
│                                                                                │
│  Extensão Chrome/Edge (MV3) ── lê o caso aberto no Salesforce quando o         │
│  analista clica, lê e-mails dos casos, busca no Jira com a sessão do navegador │
└────────────────────────────────────────────────────────────────────────────────┘
```

### Camadas
- **Interface** (`n1toolbox/fonte/`): React 19 + TypeScript, empacotada pelo Bun (`bun build`) num **arquivo HTML único** (`n1toolbox/index.html`) com `scripts/build_html.py`. CSS com tokens próprios (sem Tailwind).
  - `apps/web/src/app/` shell, rotas e layout; `components/` UI base, Launcher, Command Palette, barra de status, trilha, marca; `modules/` uma pasta por tela; `data/` acesso a armazenamento, motor e extensão; `styles/` tokens e temas.
  - `packages/core/` **lógica pura sem React**, com testes `*.test.ts` ao lado de cada arquivo. É onde está quase toda a regra de negócio.
- **Motor** (`synchub/`): Python, só biblioteca padrão. `ponte.py` é o servidor HTTP local e o roteador da API; os outros módulos são as integrações. Herdado do **SyncHub**, ferramenta anterior do suporte (`synchub/ui/` é a interface antiga em customtkinter, que ainda abre com `python -m synchub`).
- **Aplicativo** (`synchub/app.py`, `instalador/`): abre a janela pywebview, sobe o motor dentro do mesmo processo, garante uma única instância e confere atualização ao abrir.
- **Extensão** (`extensao/`): Manifest V3, ID fixo (campo `key`), conversa só com o motor. Não abre abas para o analista.

### API do motor (127.0.0.1:47615)

| Método e rota | Uso |
|---|---|
| `GET /api/status` | Motor vivo, versão do app e da API |
| `GET /api/rotas`, `POST /api/integrar` | Rotas dos canais e integração de pedidos |
| `GET /api/consultas`, `POST /api/consultar` | Catálogo e execução das Consultas de API |
| `GET /api/saude` | Central de Saúde |
| `GET /api/status-plugg`, `GET /api/status-plugg/incidente` | Status da Plugg.to |
| `GET/POST /api/elastic/config`, `POST /api/elastic/buscar` | Conexão e busca no Elastic |
| `GET /api/jira/status`, `POST /api/jira/token` | Token pessoal do Jira |
| `GET/POST /api/sf/base` | Base de casos do Salesforce |
| `GET/POST /api/sf/emails` | Conversas (e-mails resumidos) dos casos |
| `GET/POST /api/kb/artigos`, `POST /api/kb/imagem` | Base de Conhecimento e imagens |
| `GET/POST /api/investigacoes`, `POST /api/relatorio/exportar` | Investigações e exportação do relatório |
| `GET/POST /api/motor/conhecimento` | Base do Motor de Investigação (versões; recusa gravação que apague versões ou a conclusão do analista) |
| `GET /api/caso`, `GET /api/eventos` | Chamado enviado pela extensão e eventos para a janela |
| `/api/extensao/*` (`proximo`, `resposta`, `caso`, `abrir`, `pedir`, `instalar`, `status`) | Canal entre janela, motor e extensão |
| `GET /api/app/atualizacao`, `POST /api/app/atualizar` | Atualização do app |
| `POST /api/janela/abrir` | Traz a janela para a frente numa rota |

---

## Integrações

| Integração | Como funciona | O que faz | O que não faz |
|---|---|---|---|
| **Salesforce** | Extensão, com a sessão do navegador, só quando o analista clica ou pede | Lê o caso aberto (no console com várias abas, só a aba visível); localiza casos; lê o relatório da base de casos (exportação ou, se o Salesforce pedir o código do autenticador, a visualização do relatório, até 2.000 linhas mescladas à base existente); lê os e-mails dos casos pela página clássica; preenche o corpo do e-mail | Não usa API oficial, não lê cookies nem senhas, não envia e-mail, não altera casos |
| **E-mails dos casos** | Configurações > Base de casos > "Ler e-mails dos casos" | Começa pelos casos fechados mais recentes, em lotes, e só relê caso novo ou que mudou de status. Mede o ritmo e mostra estimativa de tempo; pode parar e continuar e segue rodando ao trocar de tela. Ao abrir a Análise, mais um lote pequeno é lido em segundo plano. Remove respostas automáticas e histórico citado (`conversa-casos.ts`). Guarda até 40.000 conversas. | Não abre abas, não altera nada |
| **Jira da Linx** (`jira.linx.com.br`, projeto PLUGG) | Token pessoal no motor (`jira_direto.py`) ou, sem token, a extensão com a sessão do navegador | Busca issues e abre uma issue; espera e tenta de novo em caso de 429 | Não escreve no Jira |
| **Elasticsearch / Kibana** | Motor (`elastic.py`), direto ou pelo proxy de console do Kibana, na OpenVPN | Busca de logs somente leitura | Sem scripts, agregações ou escrita; máximo 200 resultados e 31 dias |
| **APIs dos canais e da Plugg.to** | Motor, com rotas de `config/rotas.json` e catálogo de `core/consultas.py` | Integração de pedidos e consultas | Não aceita URL pronta; não grava tokens. A API do Mercado Livre só aceita a rede da Plugg.to (VPN) |
| **status.plugg.to** | Motor lê as páginas públicas do Kener (`/__data.json`, `/dashboard-apis/monitor-bars`, `/rss.xml`, `/incidents/{n}/__data.json`) | Serviços, incidentes, alertas | Não usa a API com chave; leitura antiga aparece como "último conhecido" |
| **GitHub Releases** | `synchub/atualizar_app.py` | Baixa o instalador do próprio repositório e confere o SHA-256 | Não instala sem hash ou com hash diferente |
| **IA externa** | Nenhuma | — | Nenhum dado sai para serviço de IA |

---

## Dados guardados no computador

Tudo em `%LOCALAPPDATA%\N1Toolbox` (nunca no repositório, nunca na nuvem):

| Arquivo | Conteúdo |
|---|---|
| `kb.json` (+ `kb.anterior.json`) | Base de Conhecimento importada (backup da versão anterior a cada gravação) |
| `kb-imagens/` | Imagens dos documentos importados e prints das investigações |
| `investigacoes.json` | Investigações e evidências (até 2.000) |
| `conhecimento-motor.json` | Base do Motor de Investigação: uma entrada por chamado, com as versões de cada análise e a conclusão do analista (até 3.000) |
| `casos-salesforce.json` | Base de casos do relatório do Salesforce |
| `emails-casos.json` | Conversas resumidas dos casos (pergunta do seller e respostas do time) |
| `jira-token.bin` | Token pessoal do Jira, cifrado com DPAPI |
| `elastic.json`, `elastic-cred.bin` | Conexão do Elastic e credencial cifrada com DPAPI |
| `preferencias.json` | Cópia do modo, dos fixados, do tema e da última tela (volta ao abrir se o localStorage se perder) |
| `janela/` | Perfil da WebView: localStorage com preferências, modo, sessões de análise, templates e histórico de consultas |

Relatórios exportados vão para `Downloads\N1 Toolbox`. Um nome repetido vira `nome (2).md`, sem sobrescrever o anterior.

---

## Segurança e privacidade

- O motor escuta só em `127.0.0.1` e aceita só a origem da própria janela (`http://127.0.0.1` ou `localhost` **na porta do motor**). Páginas de outros programas locais, em outras portas, e `Origin: null` são recusadas. Também recusa `Host` diferente de `127.0.0.1`/`localhost` na porta do motor, o que bloqueia DNS rebinding. Rotas da extensão só aceitam o ID fixo dela.
- Dentro da extensão, só a página invisível dela pede ações em nome do app, e só o popup usa as ações do popup. O script que roda na página do Salesforce não dispara buscas por esses canais.
- Atualização: o instalador só roda se o SHA-256 bater com o publicado na Release e se o endereço for do próprio repositório. O HTTPS do motor valida certificados pelo Windows (`truststore`), sem desligar a verificação.
- Não aceita URL pronta: pedidos usam `config/rotas.json`, consultas usam o catálogo. Cada rota tem limite de tamanho e o conteúdo é validado campo a campo antes de gravar.
- Tokens das consultas vão só na requisição e não são gravados nem registrados. O histórico de consultas não guarda segredos nem respostas.
- Operações que alteram dados exigem `confirmado: true`.
- Senhas e tokens são ocultados ao importar documentos (`knowledge.ts: redactSecrets`).
- Motor de Investigação: tokens, cabeçalhos de autenticação, cookies, JWT, chaves, segredos em URL/JSON, cartão e CPF são ocultados antes de extrair evidências, de guardar e de montar qualquer pacote para IA (`motor/sensivel.ts`); o motor local oculta de novo ao gravar (`motor_conhecimento.py`). A extensão não envia campos pessoais do caso (telefone, e-mail, endereço, CPF).
- O motor fecha sozinho alguns minutos depois que a janela fecha.

---

## Limitações conhecidas

- **Só Windows** para o app instalado (WebView2, DPAPI, Inno Setup). Em outros sistemas o motor roda para desenvolvimento, mas sem proteção DPAPI das credenciais.
- **Sem APIs oficiais do Salesforce e do Jira**: tudo depende da extensão e da sessão do navegador. Mudanças no layout do Salesforce Lightning podem quebrar a leitura.
- **Base de casos**: quando o Salesforce exige o código do autenticador para exportar, a extensão lê a visualização do relatório, que traz até 2.000 linhas. O relatório deve estar ordenado pela data de abertura, do mais novo para o mais antigo.
- **E-mails dos casos**: ler uma base inteira (dezenas de milhares de casos) leva horas; a leitura só anda com o app aberto e a extensão conectada.
- **Token pessoal do Jira** pode estar bloqueado pela Linx; nesse caso o Jira funciona só pela extensão.
- **Elastic** depende da OpenVPN e do usuário e senha do Kibana; sem conexão, só dá para copiar a consulta ou abrir no Kibana.
- **Recorrências e Radar** precisam de dados: com menos de 20 casos ou menos de 7 dias com casos, o Radar diz que não há base suficiente.
- **Validador de planilhas**: só aplica o que os arquivos oficiais declaram; tipos de dado não declarados ficam livres.
- **Extensão** é instalada em modo desenvolvedor ("Carregar sem compactação"); não está na loja do Chrome.
- **Instalador sem assinatura digital**: o Windows SmartScreen pode avisar na primeira execução.
- **Sem sincronização entre analistas**: cada computador tem sua própria base, investigações e histórico. O plano de backend Supabase (`n1toolbox/fonte/supabase/`) não foi implementado.

---

## Estrutura do repositório

```
.github/workflows/      app-windows.yml (testes do motor, .exe, Release) e interface.yml (testes, tsc, index.html em dia)
assets/                 ícone e logos do app
config/                 rotas.json (pedidos por canal), consultas.json, atualizacao.json
docs/                   manual do SyncHub, evolução da análise, propostas de marca, imagens do README
extensao/               extensão Chrome/Edge (Manifest V3): background.js, salesforce.js, popup, offscreen
instalador/             entrada.py, n1toolbox.spec (PyInstaller), n1toolbox.iss (Inno Setup)
n1toolbox/index.html    interface pronta (gerada; não editar à mão)
n1toolbox/fonte/        código da interface (React + TypeScript)
  apps/web/src/         app, components, modules, data, styles
  packages/core/        regras de negócio puras + testes
  scripts/              build_html.py, gerar_modelos.py, gerar_catalogo.py, gerar_logos.py
  docs/                 ARQUITETURA.md, design-system.md
synchub/                motor Python
  app.py                janela pywebview + motor (ponto de entrada do .exe)
  ponte.py              servidor HTTP local e API
  canal_extensao.py     fila de pedidos entre janela e extensão
  elastic.py            busca no Elastic/Kibana
  jira_direto.py        Jira com token pessoal
  status_plugg.py       status.plugg.to
  saude.py              Central de Saúde
  investigacoes.py      investigações e exportação
  base_conhecimento.py  Base de Conhecimento
  atualizar_app.py      atualização pelo GitHub Releases
  core/                 rotas, integração de pedidos, consultas (herdado do SyncHub)
  ui/                   interface antiga do SyncHub (customtkinter)
tests/                  testes do motor (unittest)
```

---

## Como rodar, testar e gerar o instalador

Requisitos: Python 3.12, [Bun](https://bun.sh) para a interface, Windows para o app completo.

```powershell
# motor + janela do app (pywebview)
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt -r instalador\requirements-app.txt
.venv\Scripts\python.exe -m synchub.app

# só o motor, sem janela (útil em desenvolvimento)
.venv\Scripts\python.exe -m synchub.ponte --sem-janela

# testes do motor
.venv\Scripts\python.exe -m unittest discover tests
```

Interface:

```bash
cd n1toolbox/fonte
bun install
bun test packages/core              # testes da lógica
bunx tsc --noEmit                   # tipos
python scripts/build_html.py ../index.html   # gera n1toolbox/index.html
```

Depois de mudar a interface, gere o `index.html` de novo e faça commit dele: o workflow `Interface` falha se ele não estiver em dia.

Instalador (o GitHub Actions faz isso a cada merge):

```powershell
pyinstaller --noconfirm instalador/n1toolbox.spec
iscc /DVersao=2026.12.0 instalador\n1toolbox.iss
```

A versão segue `ANO.MÊS.NÚMERO_DO_BUILD` (ex.: `2026.12.74`), e a extensão sai com a mesma versão.

---

## Instalação para a equipe e atualização

Baixe o **`N1Toolbox-Setup.exe`** da [última Release](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest) e dê dois cliques (não precisa de administrador). O app abre em janela própria, cria os atalhos e avisa quando sai versão nova. A extensão fica em `%LOCALAPPDATA%\Programs\N1 Toolbox\extensao` e é carregada em `chrome://extensions` ou `edge://extensions` com o Modo do desenvolvedor. Detalhes em **[LEIA-ME - Instalação.txt](LEIA-ME%20-%20Instalação.txt)** e **[extensao/README.md](extensao/README.md)**.

**Atualização:** cada merge no `main` que toca motor, interface, extensão, config ou instalador gera uma Release nova, com o instalador e o arquivo `N1Toolbox-Setup.exe.sha256`. O app confere ao abrir e a cada 30 minutos e pergunta antes de instalar; só instala se o SHA-256 do instalador bater com o publicado. Se a API do GitHub limitar a consulta (60 por hora por IP, comum em rede de empresa), o app lê a Release pelo próprio github.com. O HTTPS usa os certificados do Windows (`truststore`), então proxy ou antivírus que inspecionam HTTPS não bloqueiam mais a consulta. Em Configurações, uma falha mostra o motivo (limite, certificado, tempo esgotado ou sem conexão).

**Quem está numa versão até 2026.12.100** precisa baixar o instalador uma vez pelo link acima: essas versões consultam só a API do GitHub e podem não enxergar a versão nova. A extensão se recarrega sozinha quando a versão muda.

**Este repositório é público.** Não coloque aqui documentação interna, senhas, tokens ou dados de clientes.

---

## Documentos relacionados

- [`n1toolbox/fonte/docs/ARQUITETURA.md`](n1toolbox/fonte/docs/ARQUITETURA.md): arquitetura e decisões técnicas (D1 a D15). As seções 3 em diante guardam o plano original com Supabase, não implementado.
- [`n1toolbox/fonte/docs/design-system.md`](n1toolbox/fonte/docs/design-system.md): tokens e componentes visuais.
- [`docs/evolucao-analise-2026-12.md`](docs/evolucao-analise-2026-12.md): evolução da Análise de chamados.
- [`docs/motor-investigacao.md`](docs/motor-investigacao.md): Motor de Investigação de Chamados (arquitetura, etapas, evidências, regras, respostas e testes).
- [`docs/manual.md`](docs/manual.md) e [`docs/SYNCHUB.md`](docs/SYNCHUB.md): manual e referência de canais do motor SyncHub.
- [`CLAUDE.md`](CLAUDE.md) e [`docs/agents/`](docs/agents/): instruções para agentes (issues, rótulos, glossário e ADRs).

## Créditos

O motor de pedidos e consultas vem do **SyncHub**, ferramenta do suporte Plugg.to (ver [docs/SYNCHUB.md](docs/SYNCHUB.md)).
