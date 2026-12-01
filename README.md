# N1 Toolbox

Central de ferramentas do suporte N1 da Plugg.to — um aplicativo só, aberto por um atalho no Windows.

| Módulo | O que faz |
|---|---|
| Integração de Pedidos | Integra pedidos nos canais (Shopee, Magalu, Mercado Livre, Amazon…) sem abrir o painel |
| Consultas de API | Consultas prontas nas APIs dos canais e da Plugg.to, sem Postman |
| Análise de Chamados | Recebe o caso do Salesforce (extensão) e busca na base, no Jira (sessão do navegador) e no Salesforce |
| Validação para N2 | Monta o caso no modelo do N2, com evidência obrigatória e checklist |
| Base de Conhecimento | Importa a documentação do time (.docx) para busca local; senhas são ocultadas |
| Ferramentas Rápidas | Formatador de pedidos, templates de mensagens, validador de planilhas (5 modelos oficiais) |

Tema claro/escuro e cor de destaque configuráveis. Extensão para Chrome/Edge com atalhos.

## Instalação (equipe)

Veja **[LEIA-ME - Instalação.txt](LEIA-ME%20-%20Instalação.txt)**. Resumo: extrair o pacote numa pasta fixa e dar dois cliques em **`Abrir N1 Toolbox.bat`**. Ele prepara o ambiente, cria o atalho na Área de Trabalho e abre o app.

**Atualização automática:** ao abrir, o app confere o último commit do branch `main` deste repositório e baixa a versão nova, preservando ambiente, dados e configurações locais (`synchub/atualizar.py`, `config/atualizacao.json`).

## Este repositório é público

Não coloque aqui documentação interna, senhas, tokens ou dados de clientes. A Base de Conhecimento é importada dentro do app e fica só no computador de cada analista.

## Estrutura

```
Abrir N1 Toolbox.bat    único atalho: ambiente, atualização e abertura
synchub/                motor local (Python): ponte 127.0.0.1:47615, pedidos, consultas, atualizador
n1toolbox/index.html    interface (gerada a partir de n1toolbox/fonte)
n1toolbox/fonte/        código da interface: React + TypeScript (docs/ARQUITETURA.md)
extensao/               extensão Chrome/Edge (Manifest V3)
config/                 rotas dos canais, consultas, atualização
tests/                  testes do motor
```

## Desenvolvimento

```powershell
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
.venv\Scripts\python.exe -m synchub.ponte          # motor + interface
.venv\Scripts\python.exe -m unittest discover tests
```

Interface (requer Bun): `cd n1toolbox/fonte && bun test packages/core && python scripts/build_html.py ../index.html`.

## Créditos

O motor de pedidos e consultas vem do **SyncHub**, ferramenta do suporte Plugg.to (ver [docs/SYNCHUB.md](docs/SYNCHUB.md)).
