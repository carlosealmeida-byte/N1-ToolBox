# N1 Toolbox

Central de produtividade e inteligência operacional para o suporte N1 da Plugg.to.

## Estado atual (v0.1)

| Módulo | Estado |
|---|---|
| Estrutura, navegação, identidade visual, Dashboard | ✅ |
| Integração de Pedidos e Consultas de API (motor SyncHub, mesmo app) | ✅ funcional |
| Formatador de pedidos | ✅ funcional |
| Biblioteca de templates (busca, variáveis, edição, categorias, desativação) | ✅ funcional |
| Validador de planilhas (5 modelos oficiais, XLSX/CSV, identificação automática) | ✅ funcional |
| Configurações (status real de integrações e extensão) | ✅ |
| Validação para N2, Base de Conhecimento, Análise de Chamados | ✅ funcional |
| Diagnóstico e Recorrências | ⏳ planejado |

Dados ficam no `localStorage` (modo local). Arquitetura, schema do banco, riscos e plano: **`docs/ARQUITETURA.md`**.

## Gerar o arquivo único (para o pacote do SyncHub)

```bash
python scripts/build_html.py ../synchub/n1toolbox/index.html   # requer Bun
python scripts/gerar_modelos.py PASTA_DOS_XLSX                  # atualiza os modelos oficiais do validador
python scripts/gerar_logos.py ../synchub                        # atualiza os ícones dos canais
```

## Rodando localmente

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # testes da lógica (requer Bun) — ou adapte para vitest
```

## Estrutura

```
apps/web          React + TypeScript (UI)
apps/extension    Extensão Chrome MV3 (Fase 6)
packages/core     Lógica pura e testada (formatador, templates, validador)
packages/connectors  Interfaces Salesforce/Jira (Fase 7)
supabase/         Migrations (schema inicial com RLS)
docs/             Arquitetura e decisões técnicas
```

## Próximos passos

1. Confirmar tipos de dado e obrigatoriedades dos modelos de planilha (hoje só o que o arquivo oficial declara).
3. Fase 3 — Validação para N2.
4. Criar projeto Supabase e aplicar `supabase/migrations/0001_init.sql`; trocar `apps/web/src/data/storage.ts` pela implementação Supabase.
