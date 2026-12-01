"""Identidade visual: cores (par claro/escuro), fontes, ícones, medidas e textos por canal."""


# Paleta e medidas da tela num lugar só, para manter o visual consistente.
# Cada cor é um par (tema claro, tema escuro); o CustomTkinter usa a do tema ativo.
COR_FUNDO = ("#edf2ee", "#0e1411")
COR_CARTAO = ("#ffffff", "#161e1a")
COR_BORDA = ("#e3e9e5", "#25302a")
COR_BORDA_FORTE = ("#cfd8d2", "#34423a")
COR_VERDE = ("#22a447", "#22a447")
COR_VERDE_ESCURO = ("#1b8a3b", "#5fd889")
COR_VERDE_CLARO = ("#e3f4e8", "#173822")
COR_PAINEL = ("#f3faf5", "#121c16")
COR_PAINEL_BORDA = ("#d3ebda", "#21402b")
COR_FAIXA = ("#f7faf8", "#1b241f")
COR_TEXTO = ("#1f2937", "#e5e7eb")
COR_TEXTO_MEDIO = ("#374151", "#cbd5d0")
COR_TEXTO_FRACO = ("#6b7280", "#9ca3af")
COR_PLACEHOLDER = ("#9ca3af", "#6b7280")
COR_SUCESSO = ("#15803d", "#4ade80")
COR_ALERTA = ("#b45309", "#fbbf24")
COR_ERRO = ("#dc2626", "#f87171")
COR_ANDAMENTO = ("#2563eb", "#60a5fa")
COR_BRANCO = ("#ffffff", "#ffffff")
COR_MODO_FUNDO = ("#eef3f0", "#202b25")
COR_MODO_HOVER = ("#dfe9e2", "#2a3831")
COR_PILULA_BORDA = ("#bfe3c9", "#2f5a3d")
COR_PILULA_HOVER = ("#eaf1ec", "#243029")
COR_BOTAO_PARAR = ("#dc2626", "#dc2626")
COR_BOTAO_PARAR_HOVER = ("#b91c1c", "#b91c1c")
COR_TEXTO_DESATIVADO_VERDE = ("#d1fadf", "#d1fadf")
FONTE = "Segoe UI"
FONTE_ICONE = "Segoe MDL2 Assets"   # ícones nativos do Windows 10/11
ICONE = {
    "sync": "", "manual": "", "lixeira": "", "info": "", "check": "",
    "copiar": "", "parar": "", "lampada": "", "seta": "", "grade": "",
    "voltar": "", "check_cheio": "", "pedidos": "\ue7b8", "lua": "\ue708", "sol": "\ue706",
    "consultas": "\ue721", "olho": "\ue7b3",
}
LARGURA_JANELA = 1180
MARGEM = 16            # espaço entre a borda da janela e os cartões
LARGURA_TRILHO = 84    # coluna de funções à esquerda
ESPACO_TRILHO = 14
LARGURA_CARTAO = LARGURA_JANELA - 2 * MARGEM - LARGURA_TRILHO - ESPACO_TRILHO
ALTURA_CABECALHO = 96
MAX_ABAS = 6           # canais visíveis na faixa; os demais vão para "Outros canais"
LOGO_POR_CANAL = {
    "Magazine Luiza": "magalu", "Mobly": "mobly", "Shopee": "shopee", "TikTok Shop": "tiktok",
    "Amazon": "amazon", "Amazon FBA (shipping ID)": "amazon", "Dafiti": "dafiti",
    "Mercado Livre": "mercadolivre", "Netshoes": "netshoes",
}
SELO_CANAL = {  # canal: (cor de fundo, cor do texto, sigla) — usado só se o PNG não existir
    "Mercado Livre": ("#FFE600", "#2D3277", "ML"),
    "Netshoes": ("#7C1CFF", "#FFFFFF", "N"),
}
NOME_CURTO = {"Amazon FBA (shipping ID)": "Amazon FBA", "Magazine Luiza": "Magalu"}
DICA_CANAL = {
    "Mercado Livre": "O Mercado Livre usa o ID da loja, disponível nas configurações da integração no painel.",
    "TikTok Shop": "O TikTok Shop confirma sucesso mesmo para seller inexistente. Confira o pedido no painel.",
    "Amazon FBA (shipping ID)": "A Amazon FBA usa o shipping ID no lugar do número do pedido.",
    "Netshoes": "Se o pedido não for importado, pode ser necessário o external user do seller (ver manual).",
    "Shopee": "No modo de todos os pedidos, a Shopee não informa quantos pedidos foram importados.",
    "Magazine Luiza": "No modo de todos os pedidos, a Magalu não informa quantos pedidos foram importados.",
    "Dafiti": "A Dafiti informa a quantidade e o status dos pedidos processados.",
    "Mobly": "A Mobly tem apresentado falha de acesso à API do marketplace (ver manual).",
}
