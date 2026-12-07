# Design system "Bancada"

Direção aprovada em dez/2026 (proposta: canvas "N1 ToolBox — Proposta de redesign"). O N1 ToolBox é uma
bancada de trabalho para o suporte: tudo gira em volta do caso aberto e cada tela responde "o que eu faço agora?".

## Onde fica

- `apps/web/src/styles/bancada.css`: tokens e peças comuns. Carregado depois de `app.css` (ver `main.tsx`), vence as camadas antigas.
- `apps/web/src/styles/app.css`: camadas antigas (Visual 2, 3 e 5). Cada tela refeita leva o CSS morto dela embora.
- `apps/web/src/data/theme.ts`: cor de destaque padrão (`#8b7cf6`) e migrações de tema.

## Tokens (escuro)

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#0e0f12` | fundo |
| `--surface` | `#131418` | painéis, tabelas |
| `--surface-2` / `--raised` | `#1a1b20` | hover, botão secundário |
| `--border` / `--border-soft` / `--border-strong` | `#24262c` / `#1c1e23` / `#30333a` | separação |
| `--text` / `--text-2` / `--muted` | `#e6e7ea` / `#b4b7be` / `#8a8e97` | texto (todos passam de 4,5:1 no fundo) |
| `--accent` | `#8b7cf6` | seleção, foco, ação primária da tela |
| `--success` / `--warn` / `--danger` / `--info` | `#3fb97a` / `#e5a33b` / `#ef5d5d` / `#5b9cf5` | estados |

O tema claro tem os mesmos nomes com valores próprios; o botão primário usa `--accent-strong` para passar de 4,5:1 com texto branco.

## Regras

- Violeta só em: item ativo do menu (trilho de 2 px), foco de teclado, um botão primário por tela, linha selecionada. Nunca em título.
- Títulos de tela 20 px/600, seção 15 px/600, corpo 14 px, rótulo 12 px/500 em frase normal.
- Inter na interface. JetBrains Mono só em IDs, pedidos, SKUs, endpoints, códigos HTTP, payloads e logs (classe `.mono`).
- Card só para objeto (um caso, um incidente). Seções se separam por linha e espaço. Nunca card dentro de card.
- Sem sombra, gradiente ou brilho, exceto palette e menus flutuantes (`--shadow-pop`).
- Raio 6 px em controles, 10 px em painéis. Controles com 32 px de altura; ação principal 36 px.
- Hipótese nunca parece fato: borda tracejada e o texto "não comprovada".
- Estado vazio é uma linha com a ação que resolve; falta de dados para análise é dita ("dados insuficientes").

## Navegação

Menu por atividade, definido em `app/routes.ts` (`GRUPOS` e `MENU`):

| Grupo | Itens |
|---|---|
| Operações | Dashboard, Análise de chamados, Validação para N2 |
| Plugg.to | Integração de pedidos, Consultas de API, Status da plataforma |
| Ferramentas | Validador de planilhas, Formatador de pedidos, Templates de mensagens |
| Diagnóstico | Recorrências, Base de conhecimento |
| Sistema | Conexões, Configurações (atualizações ficam em Configurações) |

- Conexões aparecem em um lugar só: o sinal na barra superior (`n/5 conexões`) e a página `#/connections`. O rodapé do menu e o cartão de saúde em Configurações saíram.
- A barra superior mostra `Grupo / Tela`. O relógio decorativo saiu.
- As ferramentas ficam direto no menu; a página "Ferramentas Rápidas" (`#/tools`) continua abrindo por endereço antigo, mas não aparece no menu.
- Ainda virão: Investigações unificadas (etapa D), Central de pedidos, Comparador e Decodificador de erros (fase 4).

## Histórico

- Etapa A: tokens, tipografia, rótulos, botões, campos, estados, títulos neutros. Nenhuma tela mudou de estrutura.
- Etapa B: menu por atividade, página Conexões, sinal de conexões na barra superior, ferramentas no menu.
