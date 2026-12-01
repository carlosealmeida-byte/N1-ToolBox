# N1 Toolbox — Arquitetura e Plano de Desenvolvimento

> Documento vivo. Registra as decisões técnicas do projeto (seção 14 do briefing).

## 1. Arquitetura recomendada

```
┌──────────────────────────┐        ┌───────────────────────────────┐
│  Navegador do analista   │        │  Backend (Supabase)           │
│                          │        │                               │
│  ┌────────────────────┐  │  JWT   │  • Auth (e-mail / SSO)        │
│  │ Web app (React/TS) │──┼───────▶│  • PostgreSQL + RLS           │
│  └────────▲───────────┘  │        │  • pgvector (busca semântica) │
│           │ postMessage  │        │  • Edge Functions:            │
│  ┌────────┴───────────┐  │  JWT   │     - ingest (extensão)       │
│  │ Extensão MV3       │──┼───────▶│     - import (arquivos)       │
│  │ (content scripts   │  │        │     - ai (Claude API, opc.)   │
│  │  SF / Jira)        │  │        │     - connectors (OAuth)      │
│  └────────────────────┘  │        └──────────┬────────────────────┘
└──────────────────────────┘                   │ somente leitura
                                               ▼
                                 Salesforce API / Jira API (Fase 7,
                                 apenas após autorização da empresa)
```

Princípios:

1. **Funciona sem integrações.** Todas as telas operam com dados locais/importados. Conectores são plugáveis.
2. **Fontes declaradas.** Todo resultado carrega `source` (`salesforce_api`, `salesforce_page`, `jira_api`, `jira_page`, `import`, `manual`, `ai_suggestion`) e o link original quando houver.
3. **Confirmado ≠ sugerido.** Campos de solução têm `confidence` (`confirmed` | `hypothesis`). A IA só produz `hypothesis`; somente um analista promove para `confirmed`.
4. **Somente leitura nos sistemas externos.** Nenhuma escrita em Salesforce/Jira; nenhuma mensagem é enviada automaticamente.
5. **Sem credenciais no frontend, sem manipulação de cookies.** Tokens OAuth ficam no backend, criptografados.

## 1.1 Um aplicativo só: N1 Toolbox + motor SyncHub

O SyncHub (app Python do suporte) chama as rotas dos canais (`*.plugg.to`) direto. Um navegador não pode fazer o mesmo: as rotas não liberam CORS, então a página não consegue ler o retorno. Por isso:

- **N1 Toolbox = interface. SyncHub = motor.** `synchub/ponte.py` (somente biblioteca padrão) abre um servidor em `127.0.0.1:47615` que reaproveita `core/rotas.py`, `core/integracao.py` e `core/consultas.py` sem duplicar lógica.
- **Um atalho só.** `Abrir N1 Toolbox.bat` (único launcher; o `Abrir SyncHub.bat` foi removido) prepara o ambiente, sobe o motor e abre a interface numa janela de aplicativo (Edge/Chrome em modo `--app`, sem barra de navegador). O atalho antigo "SyncHub" é substituído por "N1 Toolbox".
- O motor fecha sozinho 5 minutos depois que a janela é fechada (a janela avisa que está aberta a cada 30 s). Um segundo clique no atalho só abre outra janela.
- **Pedidos** e **Consultas de API** reproduzem as telas do SyncHub, com os ícones dos canais gerados pelo próprio `synchub/ui/imagens.py` (`scripts/gerar_logos.py`).
- Consultas: o token é digitado na hora, vai só na requisição ao motor e não é salvo (nem em disco, nem no navegador). "Manter o token" guarda em memória até fechar a janela. Operações que alteram dados exigem confirmação (o motor recusa sem `confirmado: true`).
- **Segurança:** só escuta em 127.0.0.1; aceita origens `127.0.0.1`/`localhost` e `null` (arquivo aberto do disco); recusa outras origens; não aceita URL pronta — só canal, modo, IDs e pedido, e monta a rota a partir do `config/rotas.json`. Tokens nunca passam pela ponte.
- **Sem o motor**, a aba continua útil: gera os links das rotas para abrir no navegador, e deixa claro que nada foi integrado.
- O link publicado no Claude não alcança a ponte (a página roda isolada), então a integração funciona apenas no arquivo local ou pelo atalho.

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

## 3. Modelo inicial do banco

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
- **D9 — Salesforce e Jira pela sessão do navegador.** Jira: o processo em segundo plano da extensão chama a API REST do próprio Jira (`pluggto.atlassian.net`) com a sessão do analista — o Jira aplica as permissões dele; nenhum cookie é lido ou guardado. Salesforce: a extensão lê o caso visível na tela (campos e comentários) só quando o analista clica; "casos semelhantes" abre a busca do próprio Salesforce. A busca em volume dentro do app continua dependendo da API oficial.
- **D10 — Atualização automática.** `synchub/atualizar.py` (rodado pelo .bat) compara o último commit do branch (`config/atualizacao.json`) com `.versao` e aplica o zip do GitHub, preservando `.venv`, `dados/` e configs locais. O .bat em uso é trocado com segurança via `.bat.novo`. Sem internet, abre a versão atual.
- **D5 — Prioridade: o programa, não a extensão.** A extensão (Fase 6) é complemento opcional. O núcleo de valor é a aplicação web, que funciona sozinha com dados alimentados manualmente ou por importação.
- **D4 — Telas de módulos futuros** mostram claramente “em construção” e nunca simulam conexões ou dados reais.
