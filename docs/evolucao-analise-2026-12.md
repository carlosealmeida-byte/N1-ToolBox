# Evolução dez/2026: central de operações e Análise de Chamados

Registro das etapas desta evolução: auditoria, arquitetura, redesign, análise de chamados, integração com o N2 e testes.

## Etapa 1: Auditoria

**Estado encontrado.** 80 testes da interface (`bun test packages/core`) e 116 do motor (`python -m unittest discover tests`) passando, `tsc` limpo. Interface React num arquivo único (`n1toolbox/index.html`), motor Python em `127.0.0.1:47615`, extensão MV3 que fala com o app pelo motor (long-poll) e usa a sessão do navegador no Salesforce e no Jira.

**Funcionando de verdade:** Integração de Pedidos, Consultas de API, Status da Plugg.to (já separa "fonte fora" de "último status conhecido"), Base de Conhecimento local, Validação N2 com checklist, Investigações com evidências, e na Análise: casos parecidos (base local ou Salesforce), Jira (extensão ou token), artigos e sugestão de resposta ao seller.

**Lacunas encontradas:**

1. A Análise buscava referências mas não analisava o chamado: sem resumo técnico, tipo de ocorrência, informações ausentes, inconsistências, fatos x hipóteses, próximos passos ou checklist.
2. Entrada manual só com assunto e descrição. A ação "consultar pelo número" existia na extensão (`sfCaso`), mas a tela não usava.
3. Sem página de resultado; "Preparar para N2" levava só número e texto (o analista preenchia duas vezes).
4. Dashboard com miniaturas de dados fictícios (pedidos, "Case 00482117") e rodapé do menu fixo dizendo "Salesforce e Jira ainda não configurados".
5. Tema claro como padrão e destaque azul único.
6. Manutenção: lista de canais repetida em 5 arquivos, duas taxonomias de tema (`tema-chamado.ts` e `recorrencias.ts`), `Analysis.tsx` com 627 linhas, `supabase/`, `packages/connectors` e `ComingSoon` como planos nunca usados.

## Etapa 2: Arquitetura

- **Motor de análise em `packages/core`**, lógica pura e testada, sem React e sem IA:
  - `analise-chamado.ts`: entrada do chamado, tipo de ocorrência, identificadores, fatos/procedimentos/perguntas (com a origem), hipóteses a verificar, ausentes, inconsistências, próximos passos e checklist.
  - `resultado-analise.ts`: as 9 seções do resultado, recomendação de escalonamento e os campos da Validação N2.
  - Usa a taxonomia de `recorrencias.ts` (a mesma do painel de Diagnóstico), sem criar uma terceira.
- **Sessões de análise** em `apps/web/src/data/sessoes-analise.ts` (localStorage, até 40): chamado editado, checklist com observações e edições do resultado. Alimentam o Dashboard.
- **Estado das conexões** compartilhado em `apps/web/src/data/saude.ts` (uma consulta a `/api/saude` por minuto para o menu e o Dashboard).
- **Tela de Análise**: contexto do chamado à esquerda e abas Diagnóstico, Checklist, Referências (o que já existia, intacto) e Resultado à direita (`Diagnostico.tsx`, `ChecklistTecnico.tsx`, `Resultado.tsx`).
- **Modelo do N2** passou para `packages/core/n2-texto.ts` (`textoModeloN2`), usado pela Validação N2 e pelo Resultado.
- Nada mudou no motor Python nem na extensão: a consulta pelo número usa a ação `sfCaso` que já existia.

## Etapa 3: Redesign

- Tema escuro grafite como padrão, destaque roxo (`#7c5cff`) com azul de apoio (`--accent-2`). Migração única: quem estava no padrão antigo (claro + azul) passa para o novo; escolhas feitas depois são respeitadas. O tema claro continua disponível.
- Densidade de software de operação: cantos menores, botões retangulares, títulos sem serifa, abas com sublinhado, blocos com cabeçalho.
- Menu em grupos (Operação, Ferramentas, Conhecimento, Sistema) e rodapé com o estado real de motor, extensão, Jira e Salesforce.
- Dashboard novo: saudação, 5 indicadores com dados reais (análises hoje/7 dias, em andamento, investigações abertas, encaminhadas ao N2 e devoluções, conexões funcionando), últimas análises, chamados em andamento, conexões e atalhos. Sem dado, mostra estado vazio; motor fora, mostra "indisponível" (não zero fingido).

## Etapa 4: Análise de Chamados

- **Entrada em três formas**: extensão ("Analisar no N1 Toolbox"), consulta pelo número no Salesforce (botão Consultar, só leitura, pela sessão do navegador; traz assunto, status e histórico, a descrição não vem nessa leitura e a tela avisa), e entrada manual (número, status, prioridade, cliente, seller, assunto, descrição, histórico e evidências).
- **Diagnóstico por regras**: resumo técnico, tipo com confiança, canal, pedidos/SKUs/códigos HTTP/mensagem de erro, fatos com a origem, procedimentos já feitos, perguntas do cliente, hipóteses sempre marcadas "não confirmadas" (inclusive as suposições do próprio cliente), informações ausentes (essenciais ou não), inconsistências e próximos passos.
- **Checklist técnico** com 9 itens e 4 estados (Pendente, Feito, Não foi possível, Não se aplica) e observação por item. Nada vem marcado; "Não se aplica" é só sugerido.
- **Resultado**: 9 seções editáveis (edição salva, com "Restaurar"), recomendação de escalonamento (escalar / tentar solução conhecida / aguardar informação / concluir checklist / não escalar porque já há issue vinculada em andamento), copiar resultado, copiar resumo, modelo do N2 e "Análise concluída".
- Referências listam só o que as buscas devolveram e dizem quais fontes não puderam ser consultadas.

## Etapa 5: Integração com a Validação N2

"Preparar para N2" (e "Enviar para a Validação N2" no Resultado) preenchem chamado, seller, canal (com o nome da lista do N2), pedidos/SKUs, o que está acontecendo (resumo + fatos), o esperado (comportamento padrão do tipo, com aviso para revisar), o que foi analisado (procedimentos relatados, itens do checklist com observações, referências e hipóteses) e as evidências registradas. Evidências já anexadas ao mesmo chamado (prints) são mantidas. A mensagem de erro citada no texto não conta como evidência: a regra obrigatória do N2 continua exigindo print, log ou link.

## Etapa 6: Testes

- `bun test packages/core`: 106 testes (26 novos em `analise-chamado.test.ts`: entrada completa, incompleta e vazia, falsos positivos, inconsistências, HTTP, checklist, escalonamento, campos do N2).
- `tsc --noEmit` limpo; `python -m unittest discover tests`: 116 testes do motor passando (o motor não mudou).
- No app rodando (motor local + navegador, dados fictícios): Dashboard vazio e com dados, nova análise manual → diagnóstico → checklist → referências sem extensão (fontes indisponíveis informadas) → resultado → Validação N2 preenchida; chamado enviado pela rota da extensão abre a Análise já analisado; voltar à tela mantém a análise; migração do tema; tema claro; Integração de Pedidos e Status sem regressão; sem erros no console.
- Não verificado aqui: o instalador Windows (PyInstaller + Inno Setup) é gerado pelo GitHub Actions no merge; a extensão real com Salesforce/Jira autenticados precisa do teste do analista.

## Pendências

- Melhorias pedidas para os outros módulos (histórico de operações em Pedidos, categorias em Consultas, histórico de pesquisas na Base, filtros no Diagnóstico) não entraram nesta entrega, que priorizou a Análise.
- Unificar as listas de canais repetidas e remover os planos não usados (`supabase/`, `packages/connectors`, `ComingSoon`).
- Afinar as regras do motor com chamados reais (o analista pode mandar exemplos de falso positivo).
