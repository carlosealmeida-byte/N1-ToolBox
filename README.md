<div align="center">

<img src="assets/icone.png" width="112" alt="Ícone do N1 Toolbox">

<h1>N1 Toolbox</h1>

<b>As ferramentas do suporte N1 em um só lugar.</b>

Pedidos, consultas de API, chamados e validação para N2, num app para Windows.

[![Windows 10 | 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest)
![Python 3](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)
![React 19](https://img.shields.io/badge/UI-React%2019-20242c?logo=react&logoColor=61DAFB)
![Chrome | Edge](https://img.shields.io/badge/extens%C3%A3o-Chrome%20%7C%20Edge-22c463?logo=googlechrome&logoColor=white)
[![Última versão](https://img.shields.io/github/v/release/carlosealmeida-byte/N1-ToolBox?label=vers%C3%A3o&color=20242c)](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest)

<br>

<img src="docs/img/app-claro.jpg" width="49%" alt="Painel no tema claro">
<img src="docs/img/app-escuro.jpg" width="49%" alt="Validação para N2 no tema escuro">

<br><br>

[**⬇ Baixar a última versão**](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest)

</div>

---

## Módulos

| Módulo | O que faz |
|---|---|
| Integração de Pedidos | Integra pedidos nos canais (Shopee, Magalu, Mercado Livre, Amazon…) sem abrir o painel |
| Consultas de API | Consultas prontas nas APIs dos canais e da Plugg.to, sem Postman |
| Análise de Chamados | Recebe o caso do Salesforce (extensão) e busca na base, no Jira (sessão do navegador) e no Salesforce |
| Validação para N2 | Monta o caso no modelo do N2, com evidência obrigatória e checklist |
| Base de Conhecimento | Importa a documentação do time (.docx) para busca local; senhas são ocultadas |
| Ferramentas Rápidas | Formatador de pedidos, templates de mensagens, validador de planilhas (5 modelos oficiais) |
| Diagnóstico e Recorrências | Volume de casos e temas que mais se repetem, com os bugs do Jira de cada tema |
| Investigações | Evidências com a origem de cada uma e relatório técnico para o N2 (copiar ou exportar) |
| Diagnóstico guiado | Passo a passo do próprio time por canal e tipo de problema; o resultado vira evidência |
| Status da Plugg.to | Serviços e incidentes da página oficial de status, com alertas |
| Configurações | Saúde das integrações, extensão, Jira, base de casos, aparência e atualização |

Tema claro e escuro, cor de destaque configurável e uma extensão para Chrome e Edge que leva o caso do Salesforce para o app.

## Instalação (equipe)

Baixe o **`N1Toolbox-Setup.exe`** da [última Release](https://github.com/carlosealmeida-byte/N1-ToolBox/releases/latest) e dê dois cliques (não precisa de administrador). O app abre em janela própria, cria os atalhos no menu Iniciar e na Área de Trabalho e se atualiza sozinho. Detalhes em **[LEIA-ME - Instalação.txt](LEIA-ME%20-%20Instalação.txt)**.

**Atualização:** cada merge no `main` gera uma Release nova pelo GitHub Actions. O app confere a última Release ao abrir (e só instala se o SHA-256 do instalador bater com o publicado pelo GitHub) e também pelo botão **Verificar atualização** em Configurações. A extensão vem junto com o app e se recarrega sozinha quando a versão muda.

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
tests/                  testes do motor (os da interface ficam em n1toolbox/fonte/packages/core)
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
