<div align="center">

<img src="../assets/icone.png" width="88" alt="Ícone do SyncHub">

# SyncHub

**Pedidos, integrações e consultas dos marketplaces em um só lugar.**

Ferramenta interna do suporte Plugg.to para Windows.

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)
![Python](https://img.shields.io/badge/Python-3-3776AB?logo=python&logoColor=white)
![CustomTkinter](https://img.shields.io/badge/UI-CustomTkinter-1f9d55)
![Uso interno](https://img.shields.io/badge/uso-interno-555)

</div>

<p align="center">
  <img src="img/pedidos.png" width="49%" alt="Tela de Pedidos (tema claro)">
  <img src="img/consultas.png" width="49%" alt="Tela de Consultas de API (tema escuro)">
</p>

## Funcionalidades

- **Pedidos:** integra pedidos específicos ou todos os pedidos de um seller nos canais Shopee, Magalu, Mercado Livre,
  Amazon, Amazon FBA, Netshoes e TikTok Shop, sem abrir o navegador. Aceita pedidos colados em qualquer formato
  (linhas, vírgulas ou células de planilha).
- **Consultas de API (estilo Postman):** consultas prontas e validadas para Plugg.to, Mercado Livre, Magalu,
  Netshoes, Dafiti e Amazon. Mostram um resumo para o atendimento e o JSON completo. As alterações pedem confirmação.
- **Tema claro e escuro**, com janela redimensionável e tela cheia.
- **Manual** integrado ao app.

> [!IMPORTANT]
> Os tokens de seller são digitados na hora e **nunca são salvos em disco**. As consultas do Mercado Livre precisam
> da **VPN** da Plugg.to (sem ela, a API responde 403 "PolicyAgent").

## N1 Toolbox (interface no navegador)

O SyncHub também é o **motor** do N1 Toolbox, a central de ferramentas do suporte N1. A aba *Integração de Pedidos*
do N1 Toolbox usa as mesmas rotas (`config/rotas.json`) e a mesma lógica de `synchub/core`, por meio de uma ponte local.

- Abrir: duplo clique em **`Abrir N1 Toolbox.bat`** (cria o atalho **N1 Toolbox** na Área de Trabalho).
- A ponte (`python -m synchub.ponte`) escuta só em `127.0.0.1:47615`, serve `n1toolbox/index.html` e expõe
  `GET /api/status`, `GET /api/rotas` e `POST /api/integrar`. Não aceita URL pronta nem recebe tokens.
- Código-fonte da interface: `n1toolbox/fonte/` (React + TypeScript). Gerar o arquivo único:
  `python n1toolbox/fonte/scripts/build_html.py n1toolbox/index.html` (requer Bun).
- Extensão de navegador (atalhos): pasta `extensao/` — instalação em `extensao/README.md`.

## Instalação (equipe)

Não é preciso instalar nada antes nem ser administrador.

1. Baixe o `SyncHub-AAAAMMDD.zip`, clique com o botão direito > **Propriedades** > **Desbloquear**.
2. **Extrair tudo…** para uma pasta fixa (ex.: `C:\Users\<você>\SyncHub`).
3. Dê duplo clique em **`Abrir SyncHub.bat`**. Na primeira vez, ele instala o [uv](https://docs.astral.sh/uv/),
   baixa o Python e as bibliotecas (1 a 5 minutos) e cria o atalho **SyncHub** na Área de Trabalho.

O passo a passo completo, com atualização e problemas comuns, está em [LEIA-ME - Instalação.txt](../LEIA-ME%20-%20Instalação.txt).

## Desenvolvimento

```powershell
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
.venv\Scripts\python.exe -m synchub                      # abre o app
.venv\Scripts\python.exe -m unittest discover tests      # testes
```

### Estrutura

```
Abrir SyncHub.bat        inicia o app (na primeira vez, prepara o ambiente e cria o atalho)
LEIA-ME - Instalação.txt passo a passo para a equipe (vai dentro do .zip)
requirements.txt         customtkinter (tela) e pillow (imagens)
config/
  rotas.json             rotas de integração de pedidos de cada canal
  consultas.json         valores fixos das consultas (ex.: netshoes_client_id), sem tokens de seller
assets/                  ícone do app e logos dos canais (logos/<canal>.png)
docs/
  manual.md              manual de uso e referência dos canais
  img/                   imagens deste README
ferramentas/             gera o .zip para a equipe (não vai no pacote)
synchub/
  __main__.py            ponto de entrada (python -m synchub)
  caminhos.py            onde ficam config/, assets/ e docs/
  core/                  regras, sem tela (testáveis)
    rotas.py             formato e validação do rotas.json, montagem das URLs
    pedidos.py           leitura dos pedidos colados em qualquer formato
    integracao.py        chamada às rotas e tradução das respostas em mensagens
    consultas.py         catálogo de consultas de API, execução e resumo para o N2
    preferencias.py      preferências do usuário (tema), em %APPDATA%\SyncHub
  ui/                    interface (CustomTkinter)
    app.py               janela principal e coluna de funções
    pagina_consultas.py  tela "Consultas"
    menu_canais.py       lista suspensa de canais
    tema.py              cores (claro/escuro), fontes, ícones e textos por canal
    imagens.py           ícone do app, logos, cabeçalho e ícones gerados
tests/                   testes das regras (core)
```

### Manutenção

| O que mudar | Onde |
|---|---|
| Rota de integração nova ou alterada | `config/rotas.json` (formato na seção 6 do [manual](docs/manual.md)). Vale na próxima sincronização, sem reiniciar. |
| Nova consulta de API | Um item em `CONSULTAS` (`synchub/core/consultas.py`): canal, nome, URL com `{campos}`, campos e autenticação. |
| Logo de canal | PNG em `assets/logos/` e o mapeamento em `LOGO_POR_CANAL` (`synchub/ui/tema.py`). |
| Nova função na coluna da esquerda | `montar_pagina_<nome>` em `synchub/ui/app.py`, registrada em `montar_conteudo` e incluída em `montar_trilho`. |

> [!WARNING]
> Nunca coloque tokens, senhas ou chaves de seller no código, em `config/` ou em commits.

### Distribuir uma nova versão

Dê duplo clique em `ferramentas\Gerar pacote para a equipe.bat`. Ele gera `SyncHub-AAAAMMDD.zip` ao lado da pasta do
projeto, sem `.venv`, sem caches e sem `ferramentas/`. Envie o `.zip` para a equipe; para atualizar, cada pessoa extrai
o novo pacote por cima da mesma pasta.

## Autores

- **Luiz Henrique Kuhn Fogaça**
- **Carlos Eduardo Gomes De Almeida**

Suporte Plugg.to
