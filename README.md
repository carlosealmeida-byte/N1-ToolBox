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

Baixe o **`N1Toolbox-Setup.exe`** da [última Release](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest) e dê dois cliques (não precisa de administrador). O app abre em janela própria, cria os atalhos no menu Iniciar e na Área de Trabalho e se atualiza sozinho. Detalhes em **[LEIA-ME - Instalação.txt](LEIA-ME%20-%20Instalação.txt)**.

**Atualização automática:** ao abrir, o app confere o último commit do branch `main` deste repositório e baixa a versão nova, preservando ambiente, dados e configurações locais (`synchub/atualizar.py`, `config/atualizacao.json`).

## Este repositório é público

Não coloque aqui documentação interna, senhas, tokens ou dados de clientes. A Base de Conhecimento é importada dentro do app e fica só no computador de cada analista.

## Estrutura

```
instalador/            aplicativo .exe (PyInstaller + Inno Setup), gerado pelo GitHub Actions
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
