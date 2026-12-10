# Motor de Investigação de Chamados

Documento técnico do motor que, a partir de um número de chamado, coleta o que está disponível no Salesforce
e no Jira (pela extensão, com a sessão do analista), extrai evidências técnicas, relaciona registros, consulta
o histórico, aplica regras de diagnóstico e gera respostas para o cliente, para o N2 e para o analista.

Código: `n1toolbox/fonte/packages/core/motor/` (TypeScript puro, sem React, testado com `bun test`).

## 1. Arquitetura existente aproveitada

| Já existia | Como o motor usa |
|---|---|
| Extensão MV3 (`extensao/`) lendo o caso e o Jira com a sessão do navegador | Continua sendo o único coletor autorizado. Nada de cookie ou senha é lido. |
| Canal extensão ↔ motor local (`synchub/canal_extensao.py`, long-poll em 127.0.0.1:47615) | Os coletores chamam as mesmas ações (`sfCaso`, `sfIdCaso`, `jiraIssue`, `jiraSearch`). |
| Jira com token pessoal no motor (`synchub/jira_direto.py`) | Usado automaticamente no lugar da extensão quando há token. |
| Análise por regras (`analise-chamado.ts`, `decodificar-erro.ts`) | Reaproveitada: identificadores, códigos HTTP, procedimentos já relatados, leitura de JSON de erro. |
| Investigações e relatórios no motor (`synchub/investigacoes.py`) | Mantidos como estão; o motor tem base própria versionada (seção 12). |
| IA externa | Não existe (retirada na v2026.12.72). O motor não adiciona provedor; só o contrato. |

Nada foi criado em paralelo: não há novo servidor, nova extensão nem nova dependência.

## 2. Componentes

```
identificador ─► Orquestrador (orquestrador.ts)
                   ├─ Coletores (portas injetadas: extensão / motor / histórico / código)
                   ├─ Adaptadores + Normalizador (normalizador.ts) ── Registro comum + Cobertura
                   ├─ Redação de dados sensíveis (sensivel.ts) ── antes de extrair, guardar ou enviar
                   ├─ Extrator de evidências (evidencias.ts) ── níveis 1 e 2, com origem e confiança
                   ├─ Correlação (correlacao.ts) ── SF×Jira com origem; histórico com níveis
                   ├─ Regras (regras.ts) ── catálogo determinístico
                   ├─ Diagnóstico (diagnostico.ts) ── hipóteses, situação, pendências, conflitos, N2
                   ├─ Código-fonte nível 3 (codigo.ts) ── alvos do stack trace; fonte autorizada opcional
                   ├─ Respostas (respostas.ts) ── cliente, N2, analista
                   ├─ IA opcional (ia.ts) ── pacote de evidências + validação (desligada)
                   └─ Base de conhecimento (conhecimento.ts) ── versões, busca, decisões do analista
```

| Papel | Módulo |
|---|---|
| A. Data Collectors | `Coletores` (orquestrador.ts), implementados na interface com a extensão/motor |
| B. Platform Adapters | `normalizarSalesforce`, `normalizarJira` |
| C. Data Normalizer | `Registro`, `Cobertura`, `textosDoRegistro` |
| D. Evidence Extractor | `extrairEvidencias`, `linhaDoTempo` |
| E. Correlation Engine | `relacoesJira`, `correlacionarHistorico` |
| F. Diagnostic Engine | `REGRAS`, `diagnosticar` |
| G. Knowledge Engine | `registrarInvestigacao`, `buscarConhecimento`, `casosAnteriores` |
| H. Response Generator | `gerarRespostas` |
| I. Investigation Orchestrator | `investigar` |

## 3. Fluxo e estados

Etapas, na ordem: receber identificador · identificar plataforma · consultar extensão · coletar · normalizar ·
extrair evidências · registros relacionados (Jira) · histórico · recorrências · regras · hipóteses ·
diagnóstico (+ código) · respostas · salvar.

Estados de cada etapa: `pendente`, `executando`, `concluida`, `parcial`, `falhou`, `aguardando_usuario`, `cancelada`.

- Cada etapa tem tempo-limite (coleta do Salesforce 120 s, Jira 45 s por chamada, histórico 10 s).
- Cancelamento interrompe a etapa em andamento e marca as seguintes como `cancelada`; nada é salvo.
- Jira fora do ar, sessão expirada ou tempo esgotado: a etapa do Jira fica `parcial`/`falhou` e o resto segue.
- Extensão desconectada ou sessão expirada no Salesforce: `aguardando_usuario`, com a instrução para o analista.
  Se o analista colou texto (log, payload, trecho), a investigação segue `parcial` com esse material.
- Resultado: `concluida`, `parcial`, `falhou` (nada coletado) ou `cancelada`.

## 4. Coleta e normalização

Salesforce — o que a extensão lê da página do caso (Lightning ou página clássica): número, ID, assunto,
descrição, status, prioridade, responsável, categoria/tipo, datas de abertura e modificação, campos
personalizados relevantes e o feed (e-mails e comentários, com autor e data). Campos personalizados entram por
relevância (erro, código, pedido, integração, canal, causa, solução, Jira...). Dados pessoais (telefone,
e-mail, endereço, CPF) não entram. A `Cobertura` lista o que veio, o que não veio e por quê.

Jira — resumo, descrição, status real da instalação, categoria do status (`new`/`indeterminate`/`done`),
prioridade, responsável, labels, componentes, datas, comentários, versões de correção e links com o tipo.
A situação (aberta, em análise, em desenvolvimento, aguardando validação, resolvida, reaberta) vem do nome real
do status e da categoria que o Jira informa, sem presumir nomes fixos.

## 5. Evidências

Cada evidência: `id` (E1, E2…), `tipo`, `valor`, `fonte`, `registro`, `campo`, `trecho`, `componente`,
`confianca`, `nivel`, `ocorrencias`. Exemplo:

```json
{ "id": "E1", "tipo": "http_error", "valor": "HTTP 500", "fonte": "salesforce", "registro": "00098765",
  "campo": "descricao", "componente": "api", "confianca": 0.97, "nivel": 1, "ocorrencias": 1 }
```

- Nível 1: HTTP, códigos de aplicação, exceções, timeout, autenticação, validação, falhas de integração e de
  processamento, stack frames (Java, .NET, Python, JS), endpoints, IDs de transação/requisição, pedidos, SKUs,
  sistemas, ambientes, horários, referências a logs e chaves do Jira.
- Nível 2: linhas de log (nível e horário), JSON dentro do texto (status, mensagens, códigos e campos citados
  pela API, campos vazios) e comparação requisição × resposta (campo citado na resposta e vazio/ausente na
  requisição). Linha do tempo pelos horários.
- Nível 3: seção 8.

## 6. Correlação

Chamado × Jira, em ordem de força: `link_explicito` → `id_encontrado` → `referencia_comentario` → `sugerida`.
Sugerida (busca por assunto) nunca é confirmada e aparece assim em todos os textos.

Chamado × investigações anteriores: assinatura técnica (IDs, issues, exceções, pontos do código, códigos,
endpoints, HTTP, sistemas) e, só como complemento, similaridade de texto.
Níveis: `exata` (mesmo ID, ou mesma issue com o mesmo erro), `forte`, `provavel`, `fraca`.
O analista confirma ou descarta cada associação; semelhança não é tratada como causa comum.

## 7. Regras de diagnóstico

| ID | Quando dispara | Hipótese |
|---|---|---|
| HTTP-400 | 400/422 | requisição/validação |
| HTTP-401-403 | 401/403 | autenticação/autorização |
| HTTP-404 | 404 | recurso inexistente/rota |
| HTTP-409 | 409 | conflito de estado/duplicidade |
| HTTP-429 | 429 | limite de requisições |
| HTTP-500 | 500 | falha interna |
| HTTP-502-504 | 502/503/504 | comunicação/indisponibilidade |
| TIMEOUT | timeout, ETIMEDOUT, ECONNRESET… | comunicação/indisponibilidade |
| AUTH-TEXTO | "token expirado", "não autorizado" sem HTTP | autenticação |
| CAMPO-REQ-RESP | campo citado na resposta e vazio na requisição | requisição inválida (dado específico) |
| VALIDACAO-TEXTO | "campo obrigatório", "valor inválido"… | dado inválido |
| EXCECAO-STACK | exceção (+ stack) | falha interna / dado nulo não tratado |
| DUPLICIDADE | "duplicado", "já existe" | conflito/duplicidade |
| INTEGRACAO-SEM-EVIDENCIA | falha relatada sem código/log/payload | falta evidência técnica |
| JIRA-ABERTO | relação confirmada com issue não concluída | problema já registrado |
| JIRA-RESOLVIDO | relação confirmada com issue concluída | correção não publicada / reincidência |
| RECORRENCIA | correspondência exata/forte não descartada | problema já investigado |
| AMBIENTE-TESTE | sandbox/homologação | restrito a ambiente de teste |
| CONFLITO | status divergentes, "continua" em chamado fechado, HTTP diferente entre fontes | alerta (não hipótese) |

Cada regra tem id, nome, descrição, condições e dados necessários (`catalogoRegras()`); o resultado traz as
evidências, a confiança (no máximo 0,85 para hipótese) e as próximas verificações. Uma regra com erro não
derruba as outras.

Situação do diagnóstico: `sem_dados`, `hipoteses`, `provavel` (hipótese forte apoiada em evidências de tipos
diferentes e sem conflito) e `confirmada` (só quando o analista registra a causa).

## 8. Código-fonte (nível 3)

Acesso ao Salesforce e ao Jira não dá acesso a repositórios, e o projeto não tem fonte de código autorizada.
O motor já extrai os alvos (arquivo, classe, método, linha) dos stack traces e expõe a interface
`FonteCodigo` para plugar depois um Git local, GitHub ou GitLab autorizado, com busca pontual por arquivo e
símbolo. Hoje funciona com trechos anexados pelo analista: leitura estática (linha apontada, tratamento de
exceção, validações, chamadas externas, acesso a possível nulo). O código nunca é executado. Sem fonte, o
resultado diz `sem_fonte`, sem simular acesso.

## 9. Respostas

- Cliente: entendimento, verificações realizadas, resultado até aqui, orientação (só quando a hipótese é
  acionável pelo N1 e não há conflito) e próximos passos. Sem jargão, sem IDs internos; nunca diz que está
  resolvido sem causa confirmada.
- N2: identificação, contexto, problema, evidências com origem, códigos, logs/payloads/stack, comportamento
  (linha do tempo), testes já realizados, issues com a origem da relação, recorrências, hipóteses
  "NÃO confirmadas", conflitos, pendências e solicitação técnica.
- Analista: resumo, identificado, possíveis causas, o que falta, conflitos, próxima ação, encaminhar ao N2,
  confiança e justificativa.

Os textos são editáveis e copiáveis. Nada é enviado nem gravado no chamado automaticamente.

## 10. IA

Desligada (`POLITICA_PADRAO`). Com política aprovada: `pacoteIA` monta o pacote estruturado e redigido;
`instrucoesIA` exige citação [E#] e separação fato/hipótese; `validarRespostaIA` recusa evidência inexistente,
código HTTP ou issue fora do pacote e afirmação de causa sem confirmação. Resposta recusada não é usada: vale o
texto das regras.

## 11. Dados sensíveis

`sensivel.ts` roda antes da extração, antes de salvar e antes de montar o pacote de IA: senhas/tokens
rotulados, `Authorization`/`Cookie`/`Set-Cookie`, Bearer/Basic, JWT, chaves de API conhecidas, chaves
privadas, segredos em parâmetros de URL e em JSON, cartões (formatados ou rotulados) e CPF (formatado ou
rotulado) são ocultados; e-mail e telefone são mascarados. Pedido, SKU, IDs de transação e CNPJ ficam.

## 12. Base de conhecimento

Um chamado = uma entrada. Cada execução vira uma versão (`versoes[]`, até 30), com a mudança em relação à
anterior. Causa, solução, resultado e decisões sobre correspondências são do analista e nunca são sobrescritos
pela execução. Busca por código, transação, endpoint, módulo/sistema, assunto, problema, solução e issue.

## 13. Testes

`bun test packages/core/motor`: os 15 cenários obrigatórios de ponta a ponta (chamado completo, descrição
incompleta, HTTP, stack trace, referência Jira, sem issue, Jira indisponível, extensão desconectada, sessão
expirada, recorrência conhecida, semelhança sem causa, dados conflitantes, sem causa confirmada, resposta ao
cliente, encaminhamento N2), mais cancelamento, tempo-limite, redação, catálogo de regras, IA e versões.

## 14. Uso no app

Análise de chamados → aba **Investigação automática** (Alt+6), em `apps/web/src/modules/analysis/MotorInvestigacao.tsx`.
Os coletores ficam em `apps/web/src/data/motor-investigacao.ts` e usam o que já existia:

| Coletor | De onde vem |
|---|---|
| `extensao` | `/api/extensao/status` (motor local) |
| `salesforce` | ação `sfCaso` da extensão (aba minimizada, só leitura); se o chamado com o mesmo número já foi capturado pela extensão, usa a captura (`metodo: "captura"`) |
| `jiraIssue` | ação `jiraIssue` (extensão) ou token pessoal no motor (`jira_direto.py`) |
| `jiraBuscar` | ação `jiraSearch`, ranqueada pelo tema; vira **sugestão**, nunca relação confirmada |
| `historico` / `salvar` | `GET/POST /api/motor/conhecimento` (`synchub/motor_conhecimento.py`) |

A tela mostra as 14 etapas com o estado de cada uma, o diagnóstico (situação, pendências, conflitos,
recomendação de N2), as hipóteses com regras e evidências, a tabela de evidências com a origem, o que foi e o
que não foi obtido, as relações com o Jira (vinculada × sugestão) e os casos parecidos com **Confirmar** /
**Descartar**. As três respostas ficam em campos editáveis com botão de copiar; nada é enviado nem gravado no
chamado. A conclusão do analista (causa, solução, resultado) é registrada como nova gravação da mesma entrada.

## 15. Limitações e pendências técnicas

- A leitura do Salesforce depende da extensão conectada e da sessão aberta no navegador; sem ela, as etapas
  ficam "aguardando você" e o texto colado ainda é analisado (investigação parcial).
- O feed do Lightning pode vir incompleto (carregamento sob demanda); a cobertura marca `incompleta`.
- Logs só entram quando estão no chamado, no Jira ou colados pelo analista: não há acesso direto ao Elastic
  dentro da investigação (a Busca no Elastic continua separada).
- Código-fonte (nível 3): a arquitetura (`FonteCodigo`) existe e lê trechos anexados; nenhum repositório está
  ligado, e código nunca é executado.
- IA: desligada (removida na v2026.12.72). O pacote redigido e a validação estão prontos para quando houver
  uma política de tratamento aprovada.
- Similaridade com casos anteriores usa palavras e a assinatura de evidências (sem embeddings).
