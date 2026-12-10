# N1 Toolbox — Arquitetura

> Documento vivo. A seção 1 descreve o que está em produção hoje. As seções 3 em diante guardam o plano
> original (com backend Supabase), que **não foi implementado**: hoje tudo roda no computador do analista.

## 1. Como funciona hoje

```
┌───────────────────────── computador do analista ─────────────────────────┐
│                                                                          │
│  N1 Toolbox.exe (instalado, sem admin)                                   │
│  ├─ janela própria (pywebview / WebView2) ── interface React (index.html) │
│  └─ motor Python (synchub.ponte) em 127.0.0.1:47615                       │
│       ├─ pedidos e consultas nos canais (*.plugg.to)                      │
│       ├─ canal da extensão (long-poll /api/extensao/proximo)              │
│       ├─ Jira com token pessoal (protegido pelo DPAPI do Windows)          │
│       ├─ status.plugg.to (páginas públicas, cache e nova tentativa)        │
│       ├─ saúde das integrações (/api/saude)                               │
│       └─ dados locais em %LOCALAPPDATA%\N1Toolbox                          │
│            investigacoes.json, kb.json, casos-salesforce.json,            │
│            kb-imagens/ (prints e imagens da Base de Conhecimento)         │
│                                                                          │
│  Extensão Chrome/Edge (MV3) ── lê o caso aberto no Salesforce quando o    │
│  analista clica; busca no Jira com a sessão do navegador                  │
└──────────────────────────────────────────────────────────────────────────┘
        │ atualização: Releases do GitHub (instalador conferido por SHA-256)
```

- **Instalação e atualização.** O GitHub Actions gera `N1Toolbox-Setup.exe` (PyInstaller + Inno Setup) a cada merge no `main` e publica uma Release. Ao abrir, o app consulta a última Release, baixa o instalador só do próprio repositório, confere o SHA-256 que o GitHub publica para o arquivo e só então instala. Sem hash, ou com hash diferente, não instala.
- **Segurança da ponte.** Só escuta em 127.0.0.1. Recusa páginas de outras origens (inclusive `Origin: null`) e pedidos cujo `Host` não seja `127.0.0.1`/`localhost` na porta do motor (bloqueia DNS rebinding). Não aceita URL pronta: monta as rotas a partir de `config/rotas.json`. Corpo de cada rota tem limite de tamanho e o conteúdo é validado antes de gravar.
- **Dados.** A interface guarda só preferências no armazenamento da janela (localStorage, ~5 MB; a Central de Saúde mostra o uso). Base de Conhecimento, investigações, base de casos e imagens ficam com o motor, em `%LOCALAPPDATA%\N1Toolbox`. Nada disso vai para o repositório (público) nem para a nuvem.
- **IA externa.** Não usada. A opção de IA (v2026.12.70) foi retirada na v2026.12.72; o motor apaga a chave que tenha ficado salva. Análise e resposta ao seller são feitas por regras.
- **Testes.** Motor: `python -m unittest discover tests` (roda no build do instalador). Interface: `bun test packages/core` e `tsc --noEmit` (workflow `Interface`, que também avisa quando o `index.html` não foi gerado de novo).

### Telas e de onde vêm os dados

| Tela | Fonte |
|---|---|
| Integração de Pedidos, Consultas de API | Rotas dos canais pelo motor |
| Análise de Chamados | Chamado pela extensão, consulta pelo número ou entrada manual; diagnóstico por regras (`analise-chamado.ts`), checklist e resultado (`resultado-analise.ts`); referências: base de casos, Jira, Base de Conhecimento |
| Dashboard | Sessões de análise (localStorage), investigações e devoluções do N2, `/api/saude` |
| Validação para N2 | Preenchido pelo analista ou a partir do resultado da Análise |
| Base de Conhecimento | Documentos importados pelo analista (senhas ocultadas) |
| Diagnóstico e Recorrências | Base de casos (relatório do Salesforce) e chamados analisados |
| Análise de Chamados > Investigações | Evidências registradas pelo analista; relatório técnico gerado só com elas |
| Status da Plugg.to | status.plugg.to (`/__data.json`, `/rss.xml`, páginas de incidente) |
| Configurações > Saúde | Verificação feita agora ou no último uso de cada integração |

### Elasticsearch / Kibana (implementado)

Ferramentas > Busca no Elastic. A interface entende o texto do analista por regras (`packages/core/elastic-busca.ts`) e monta a consulta KQL e a do `_search`; o motor (`synchub/elastic.py`) só executa, **somente leitura**, direto no Elasticsearch ou pelo proxy de console do Kibana (Kibana da Plugg.to pela OpenVPN). Só `_search` nos índices da conexão, até 200 resultados e 31 dias, sem scripts nem agregações; credencial guardada com DPAPI. Resultado pode ir para a investigação como evidência com origem (índice, consulta e horário). Aparece na Central de Saúde.

## 1.1 Um aplicativo só: N1 Toolbox + motor SyncHub

O SyncHub (app Python do suporte) chama as rotas dos canais (`*.plugg.to`) direto. Um navegador não pode fazer o mesmo: as rotas não liberam CORS, então a página não consegue ler o retorno. Por isso **N1 Toolbox = interface e SyncHub = motor**: `synchub/ponte.py` (somente biblioteca padrão) reaproveita `core/rotas.py`, `core/integracao.py` e `core/consultas.py` sem duplicar lógica. Consultas: o token é digitado na hora, vai só na requisição ao motor e não é salvo. Operações que alteram dados exigem confirmação (o motor recusa sem `confirmado: true`).

## 2. Estrutura de pastas

```
n1-toolbox/
├── apps/
│   ├── web/                    # React + TypeScript
│   │   └── src/
│   │       ├── app/            # shell, rotas, layout
│   │       ├── components/     # UI base (Card, Button, Badge…)
│   │       ├── modules/        # 1 pasta por módulo do menu
│   │       │   ├── dashboard/
│   │       │   ├── analysis/
│   │       │   ├── n2-validation/
│   │       │   ├── knowledge/
│   │       │   ├── quick-tools/
│   │       │   ├── diagnostics/
│   │       │   └── settings/
│   │       ├── data/           # repositórios (local → Supabase)
│   │       └── styles/         # tokens de design
│   └── extension/              # Chrome MV3 (Fase 6)
├── packages/
│   ├── core/                   # lógica pura e testável (sem UI)
│   │   ├── order-formatter.ts
│   │   ├── templates.ts
│   │   └── sheet-validator.ts
│   └── connectors/             # interfaces Salesforce/Jira (Fase 7)
├── supabase/
│   ├── migrations/             # schema SQL
│   └── functions/              # Edge Functions
└── docs/
```

A lógica de negócio fica em `packages/core`, sem dependência de React, para ser reutilizada pela extensão e pelas Edge Functions e testada isoladamente.

## 3. Modelo inicial do banco (plano original, não implementado)

Schema completo em `supabase/migrations/0001_init.sql`. Entidades:

| Tabela | Finalidade |
|---|---|
| `profiles` | analistas (vinculado a `auth.users`), papel `analyst` / `admin` |
| `tickets` | chamados (importados, capturados pela extensão ou via API) + `raw` preservado |
| `ticket_comments` | comentários e histórico (informação relevante vive aqui) |
| `jira_issues` | bugs/issues, causa raiz, versão corrigida |
| `ticket_issue_links` | relação chamado ↔ issue |
| `kb_articles` / `kb_article_versions` | artigos com status `pending_review` / `approved` / `rejected`, versionados |
| `kb_article_sources` | vínculo artigo ↔ chamados/bugs de origem |
| `embeddings` | vetores (pgvector) por entidade para busca semântica |
| `message_templates` / `template_categories` | biblioteca de mensagens |
| `sheet_models` | modelos oficiais de planilha (definição em JSON, configurável) |
| `n2_rules` | regras do checklist (`required` / `recommended` / `conditional` + condição) |
| `n2_validations` | histórico de validações executadas |
| `n2_return_reasons` | devoluções reais do N2 |
| `diagnostic_procedures` | procedimentos de troubleshooting |
| `imports` | histórico de importações, status e checkpoint para retomada |
| `integrations` | estado por usuário/fonte (`not_configured`, `connected`, `error`) — tokens só no backend |
| `audit_log` | ações relevantes |

Row Level Security em todas as tabelas: começa individual (`owner_id = auth.uid()`) e evolui para compartilhamento por equipe (`team_id`) sem migração destrutiva.

## 4. Comunicação frontend ↔ backend ↔ extensão

- **Web → Backend:** Supabase JS com JWT do usuário; RLS aplica as permissões.
- **Extensão → Web:** a extensão injeta uma *bridge* (`content script` no domínio do N1 Toolbox) e se comunica via `window.postMessage` com origem verificada. A web exibe “extensão instalada/conectada” a partir de um handshake real — nunca presumido.
- **Extensão → Backend:** chamada à Edge Function `ingest` com o JWT do usuário (obtido via handshake com a web app, armazenado em `chrome.storage.session`). Payload validado por schema (zod) no backend.
- **IA:** sempre pelo backend (Edge Function `ai`), nunca com chave no navegador. Desligada por padrão; ativação depende de autorização da empresa para envio de dados ao serviço externo, com anonimização de dados pessoais antes do envio.

## 5. Acesso ao Salesforce e Jira

### Escopo da extensão

A extensão **não** replica o programa. Ela fica com poucas funções de atalho a partir do Salesforce (capturar o chamado aberto e enviá-lo ao N1 Toolbox; abrir o N1 Toolbox na ferramenta certa). Todas as funcionalidades vivem no programa.

### Método A — Leitura da página aberta (extensão)

- `content_scripts` restritos a `https://*.lightning.force.com/*` e ao domínio Jira da empresa (`host_permissions` mínimas).
- Detecta registro de Case pela URL (`/lightning/r/Case/{Id}/view`) e lê **somente o DOM visível** (assunto, descrição, status, comentários exibidos).
- Não lê cookies, não captura senhas, não faz chamadas autenticadas em segundo plano para contornar o que a tela mostra.
- Limitação conhecida: o Lightning renderiza de forma dinâmica e muda de estrutura; os seletores ficam isolados em um arquivo de configuração por versão, com mensagens de erro claras quando falham.
- Não substitui a API: não pesquisa histórico em volume.

### Método B — APIs oficiais (Fase 7, após autorização)

- **Salesforce:** Connected App + OAuth 2.0 (Authorization Code + PKCE), escopo `api` + `refresh_token`, perfil com acesso somente leitura a `Case`, `CaseComment`, `CaseHistory`, `FeedItem`. Pesquisa via SOQL/SOSL.
- **Jira Cloud:** OAuth 2.0 (3LO) com escopo `read:jira-work`; pesquisa via JQL. Para Jira Data Center: Personal Access Token gerado pelo próprio analista, guardado no backend.
- Tokens criptografados no backend; o frontend só vê o status.
- Verificar campos/objetos disponíveis na org antes de mapear (campos customizados de causa/solução variam).

### Estratégia híbrida

`extensão (contexto do chamado) → backend → [API se conectada] + [base importada] → resultados com origem + lista explícita das fontes não consultadas`.

## 6. Dependências e riscos

| Risco | Impacto | Mitigação |
|---|---|---|
| APIs não liberadas | Busca limitada a dados importados | Importação manual robusta; extensão; conectores prontos |
| DOM do Salesforce Lightning muda | Extensão para de capturar | Seletores configuráveis, teste de diagnóstico na tela de Configurações |
| Envio de dados a IA externa | Questão de compliance/LGPD | IA desligada por padrão; anonimização; autorização formal |
| Qualidade dos dados importados | Busca ruim, duplicidades | Prévia, mapeamento, detecção de duplicados, `raw` preservado |
| Hipóteses da IA tratadas como fato | Respostas erradas a clientes | `confidence` obrigatório, revisão humana, nenhuma ação automática |
| Modelo oficial da planilha pendente | Validador sem regras reais | Motor configurável; nenhum modelo inventado |
| Política de extensões da empresa | Extensão bloqueada no Chrome corporativo | Validar com TI cedo; distribuição via política (force-install) |

## 7. Plano de desenvolvimento

| Fase | Entrega | Estado |
|---|---|---|
| 1 | Estrutura, navegação, identidade visual, dashboard | ✅ implementada |
| — | Integração de Pedidos (junção com SyncHub) | ✅ implementada |
| 2 | Formatador de pedidos, Biblioteca de templates | ✅ implementadas |
| 2 | Validador de planilhas — 5 modelos oficiais, XLSX/CSV | ✅ |
| 3 | Validação para N2 (modelo do time, evidência obrigatória, devoluções) | ✅ |
| 4 | Base de conhecimento (importação .docx, busca, revisão) | ✅ |
| 5 | Análise de chamados (Salesforce pela tela, Jira pela sessão, base) | ✅ sem IA |
| 6 | Extensão Chrome/Edge | ✅ |
| 7 | Integrações oficiais | ⏳ após autorização |

## 8. Decisões técnicas registradas

- **D1 — Persistência local nesta etapa.** Os módulos usam uma camada `data/` com interface de repositório; a implementação atual grava no `localStorage`. A troca para Supabase muda só essa camada.
- **D2 — CSS com tokens no lugar de Tailwind nesta etapa.** O ambiente de construção desta entrega não tinha acesso ao registro de pacotes. Os tokens (`styles/tokens.css`) seguem a mesma escala do Tailwind, então a migração é mecânica.
- **D3 — XLSX no validador.** Leitor próprio e sem dependências (`packages/core/xlsx-reader.ts`), usando `DecompressionStream` e `DOMParser` nativos do navegador. Lê a primeira aba como texto; datas formatadas chegam como número de série do Excel e são aceitas no tipo `date`.
- **D6 — Tema e cor de destaque.** Todas as cores vêm de tokens CSS (`styles/app.css`); o tema escuro troca os tokens via `data-theme`. A cor de destaque escolhida em Configurações gera todos os tons com `color-mix`, então qualquer cor funciona nos dois temas. Preferência salva no navegador; um script no `<head>` aplica antes de desenhar.
- **D7 — Modelos oficiais de planilha.** Gerados de forma reprodutível a partir dos .xlsx oficiais (`scripts/gerar_modelos.py`). Regras só do que o arquivo declara: cabeçalho, `(*)` = obrigatório, valores listados no cabeçalho = lista permitida. Cabeçalhos são reconhecidos sem o texto entre parênteses e geram aviso (não erro) quando diferem do oficial. Tipos de dado não declarados ficam livres até serem confirmados.
- **D8 — Base de conhecimento local.** Este repositório é público, então documentação interna nunca vai para o código: é importada no próprio app (.docx/.md/.txt, lido no navegador) e fica só no computador. Senhas e tokens são ocultados na importação (`packages/core/knowledge.ts: redactSecrets`). A Central de Ajuda pública entra como índice (título + link).
- **D9 — Salesforce e Jira pela sessão do navegador.** Jira: o processo em segundo plano da extensão chama a API REST do próprio Jira (`jira.linx.com.br`, projeto PLUGG; também pelo motor com token pessoal, `synchub/jira_direto.py`) com a sessão do analista — o Jira aplica as permissões dele; nenhum cookie é lido ou guardado. Salesforce: a extensão lê o caso visível na tela (campos e comentários) só quando o analista clica; "casos semelhantes" abre a busca do próprio Salesforce. A busca em volume dentro do app continua dependendo da API oficial.
- **D10 — Atualização automática.** O app instalado consulta a última Release do GitHub (`synchub/atualizar_app.py`), baixa o `N1Toolbox-Setup.exe` só do próprio repositório, confere o SHA-256 publicado pelo GitHub e roda o instalador em modo silencioso. Sem internet, abre a versão atual. (O atualizador antigo por zip e .bat, `synchub/atualizar.py`, fica só para quem ainda usa a pasta.)
- **D11 — Status da Plugg.to sem chave de API.** A API oficial do status pede chave; o motor lê as páginas públicas, guarda o último resultado e tenta de novo com espera crescente. Leitura antiga aparece como "último conhecido", nunca como atual.
- **D12 — Investigações e Base de Conhecimento no motor.** Ficam em arquivos JSON em `%LOCALAPPDATA%\N1Toolbox`, validados campo a campo, e não no localStorage (que já carrega a Base de Conhecimento e tem ~5 MB).
- **D13 — Relatório técnico sem inventar.** Só usa o que foi registrado, separa evidência direta de hipótese e marca o que ficou em branco como "Não informado".
- **D5 — Prioridade: o programa, não a extensão.** A extensão (Fase 6) é complemento opcional. O núcleo de valor é a aplicação web, que funciona sozinha com dados alimentados manualmente ou por importação.
- **D14 — Análise de chamados por regras.** O motor (`packages/core/analise-chamado.ts`) separa fato (o que está escrito, com a origem) de hipótese (sempre "a verificar"), aponta o que falta e nunca preenche com suposição. Usa a taxonomia de temas de `recorrencias.ts`. O resultado (`resultado-analise.ts`) só cita referências que as buscas devolveram e diz quais fontes não foram consultadas. Sessões de análise ficam no localStorage (até 40). Detalhes: `docs/evolucao-analise-2026-12.md`.
- **D16 — Motor de Investigação em módulos independentes.** `packages/core/motor/` separa coletores (portas injetadas), adaptadores/normalizador, extrator de evidências, correlação, regras, diagnóstico, código-fonte (nível 3), respostas, IA (desligada) e base de conhecimento, ligados por um orquestrador com estado por etapa. Reaproveita a extensão, o canal do motor e as regras existentes; não cria servidor nem dependência nova. Detalhes: `docs/motor-investigacao.md`.
- **D15 — Visual 2.** Tema escuro grafite como padrão e destaque roxo com azul de apoio (`--accent-2`); migração única de quem estava no padrão antigo. Bloco "Visual 2" no fim de `app.css`.
- **D4 — Telas de módulos futuros** mostram claramente “em construção” e nunca simulam conexões ou dados reais.
