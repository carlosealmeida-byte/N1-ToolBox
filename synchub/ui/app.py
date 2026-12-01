"""Janela principal do SyncHub."""

import ctypes
import os
import queue
import sys
import threading
import time
import tkinter as tk
import webbrowser
from tkinter import messagebox

import customtkinter as ctk

from ..caminhos import CAMINHO_ICONE, CAMINHO_MANUAL
from ..core.integracao import (
    CHAMADAS_SIMULTANEAS,
    MENSAGEM_POR_CODIGO,
    TIMEOUT_PEDIDO,
    TIMEOUT_SELLER,
    chamar_rota,
)
from ..core.pedidos import MAX_PEDIDOS, extrair_pedidos
from ..core.preferencias import ler_preferencias, salvar_preferencia
from ..core.rotas import (
    CAMPOS_ID,
    MODO_PEDIDO,
    MODO_TODOS,
    NOMES_MODO,
    ROTAS_PADRAO,
    carregar_rotas,
    ids_da_rota,
    montar_url,
    normalizar_rotas,
    rota_por_seller,
)
from .imagens import (
    gerar_cabecalho,
    gerar_circulo,
    gerar_glifo,
    gerar_icone_app,
    gerar_icone_canal,
    gerar_icone_parar,
    gerar_selo_glifo,
    largura_textos_cabecalho,
)
from .menu_canais import MenuCanais
from .pagina_consultas import PaginaConsultas
from .tema import (
    ALTURA_CABECALHO,
    COR_ALERTA,
    COR_ANDAMENTO,
    COR_BORDA,
    COR_BORDA_FORTE,
    COR_BOTAO_PARAR,
    COR_BOTAO_PARAR_HOVER,
    COR_CARTAO,
    COR_ERRO,
    COR_FAIXA,
    COR_FUNDO,
    COR_MODO_FUNDO,
    COR_MODO_HOVER,
    COR_PAINEL,
    COR_PAINEL_BORDA,
    COR_PILULA_BORDA,
    COR_PILULA_HOVER,
    COR_PLACEHOLDER,
    COR_SUCESSO,
    COR_TEXTO,
    COR_TEXTO_DESATIVADO_VERDE,
    COR_TEXTO_FRACO,
    COR_TEXTO_MEDIO,
    COR_VERDE,
    COR_VERDE_CLARO,
    COR_VERDE_ESCURO,
    DICA_CANAL,
    ESPACO_TRILHO,
    FONTE,
    FONTE_ICONE,
    ICONE,
    LARGURA_CARTAO,
    LARGURA_JANELA,
    LARGURA_TRILHO,
    MARGEM,
    MAX_ABAS,
    NOME_CURTO,
)

ctk.set_appearance_mode("light")
ctk.set_default_color_theme("green")


class SyncHubApp(ctk.CTk):
    def __init__(self):
        ctk.set_appearance_mode(ler_preferencias().get("tema", "light"))
        super().__init__()
        # O CustomTkinter já exibe a janela aqui (ao pintar a barra de título). Ela fica invisível até a
        # interface estar inteira e desenhada, para não aparecer preta nem se montando aos pedaços.
        self.attributes("-alpha", 0.0)

        self.title("SyncHub")
        try:
            self.iconbitmap(CAMINHO_ICONE)  # ícone da janela e da barra de tarefas
        except Exception:
            pass
        self.configure(fg_color=COR_FUNDO)

        try:
            self.rotas = carregar_rotas()
        except Exception as erro:
            messagebox.showerror("rotas.json", "Não foi possível ler o arquivo rotas.json. "
                                               f"As rotas padrão serão utilizadas.\n\n{erro}")
            self.rotas = normalizar_rotas(ROTAS_PADRAO)
        self.modo = MODO_PEDIDO
        self.rodando = False
        self.cancelar = threading.Event()
        self.fila_resultados = queue.Queue()
        self.mostrando_placeholder = False
        self.modo_todos = False
        self.urls_resultado = []
        self.resultados = []
        self.icones_canal = {}
        self._menu_canais = None
        self.tiles = {}
        self.canais_desenhados = None
        self.canais_extras = []
        # Último estado desenhado de cada parte: só redesenha o que mudou (redesenho = piscada).
        self._estado_canais = None
        self._estado_modos = None
        self._campos_visiveis = None
        self._layout_todos = None
        self.pagina_atual = None
        self.itens_menu = {}
        self.imagens = {}  # mantém as imagens vivas (o Tk descarta imagem sem referência)

        self.area = ctk.CTkFrame(self, fg_color="transparent")
        self.area.pack(fill="both", expand=True, padx=MARGEM, pady=MARGEM)
        self.area.grid_columnconfigure(1, weight=1)
        self.area.grid_rowconfigure(0, weight=1)
        self.montar_trilho()
        self.montar_conteudo()

        self.mostrar_rota()
        self.preparar_janela_nativa()
        self.update()  # desenha tudo ainda invisível (e evita que o mainloop esconda/mostre a janela de novo)
        self.fixar_larguras()  # só depois do 1º desenho os textos dos botões existem e podem ser medidos
        self.ajustar_janela()  # tamanho mínimo e inicial calculados com as medidas finais
        self.update()
        self.redesenhar_cabecalho()  # degradê já na largura final, antes de a janela aparecer
        self.update()
        self.after(60, lambda: self.attributes("-alpha", 1.0))

    # ---------- Peças reutilizáveis ----------

    def imagem_glifo(self, glifo, cor, tamanho=16):
        claro, escuro = cor if isinstance(cor, tuple) else (cor, cor)
        chave = ("glifo", glifo, claro, escuro, tamanho)
        if chave not in self.imagens:
            img_claro, img_escuro = gerar_glifo(glifo, claro), gerar_glifo(glifo, escuro)
            self.imagens[chave] = (ctk.CTkImage(light_image=img_claro, dark_image=img_escuro, size=(tamanho, tamanho))
                                   if img_claro else None)
        return self.imagens[chave]

    def imagem(self, chave, gerar, tamanho):
        """Guarda e reaproveita imagens geradas com o Pillow (None se algo falhar)."""
        if chave not in self.imagens:
            try:
                img = gerar()  # uma imagem, ou o par (tema claro, tema escuro)
                claro, escuro = img if isinstance(img, tuple) else (img, img)
                self.imagens[chave] = ctk.CTkImage(light_image=claro, dark_image=escuro, size=tamanho)
            except Exception:
                self.imagens[chave] = None
        return self.imagens[chave]

    def icone_canal(self, canal, tamanho=20):
        return self.imagem(("canal", canal, tamanho), lambda: gerar_icone_canal(canal), (tamanho, tamanho))

    @staticmethod
    def passo(pai, numero, titulo, subtitulo):
        f = ctk.CTkFrame(pai, fg_color="transparent")
        ctk.CTkLabel(f, text=str(numero), width=26, height=26, corner_radius=13, fg_color=COR_VERDE,
                     text_color="white", font=(FONTE, 12, "bold")).grid(row=0, column=0, rowspan=2, sticky="n",
                                                                         padx=(0, 12), pady=(1, 0))
        ctk.CTkLabel(f, text=titulo, font=(FONTE, 15, "bold"), text_color=COR_TEXTO, height=22,
                     anchor="w").grid(row=0, column=1, sticky="w")
        ctk.CTkLabel(f, text=subtitulo, font=(FONTE, 12), text_color=COR_TEXTO_FRACO, height=18,
                     anchor="w").grid(row=1, column=1, sticky="w")
        return f

    @staticmethod
    def realcar_foco(widget):
        """Borda fica verde no campo em que a pessoa está digitando."""
        widget.bind("<FocusIn>", lambda event: widget.configure(border_color=COR_VERDE), add="+")
        widget.bind("<FocusOut>", lambda event: widget.configure(border_color=COR_BORDA_FORTE), add="+")

    @staticmethod
    def mao(*widgets):
        for widget in widgets:
            try:
                widget.configure(cursor="hand2")
            except Exception:
                pass

    # ---------- Coluna de funções (cada função nova do app entra como um item aqui) ----------

    def montar_trilho(self):
        trilho = ctk.CTkFrame(self.area, fg_color=COR_CARTAO, corner_radius=18, border_width=1,
                              border_color=COR_BORDA, width=LARGURA_TRILHO)
        trilho.grid(row=0, column=0, sticky="ns", padx=(0, ESPACO_TRILHO))
        trilho.pack_propagate(False)

        # Rodapé primeiro: no pack, quem é empilhado antes tem prioridade de espaço; assim "Plugg.to" e o botão
        # de tema ficam sempre visíveis no fim da coluna, mesmo com a janela baixa.
        ctk.CTkLabel(trilho, text="Plugg.to", font=(FONTE, 9), text_color=COR_PLACEHOLDER,
                     height=14).pack(side="bottom", pady=(4, 14))
        self.item_menu(trilho, "tema", ICONE["lua"], "Escuro", self.alternar_tema, lado="bottom")

        ctk.CTkLabel(trilho, text="", image=self.imagem("marca", lambda: gerar_icone_app(96),
                                                        (36, 36))).pack(pady=(16, 2))
        ctk.CTkLabel(trilho, text="FUNÇÕES", font=(FONTE, 9, "bold"), text_color=COR_PLACEHOLDER,
                     height=14).pack(pady=(8, 6))
        # (chave, ícone, texto, ação). Sem ação = abre a página de mesma chave em self.paginas.
        # Para uma função nova: criar montar_pagina_<nome>(pai), registrar em montar_conteudo e incluir aqui.
        itens = [
            ("sincronizar", ICONE["pedidos"], "Pedidos", None),
            ("consultas", ICONE["consultas"], "Consultas", None),
            ("manual", ICONE["manual"], "Manual", self.abrir_manual),
        ]
        for chave, icone, texto, acao in itens:
            self.item_menu(trilho, chave, icone, texto, acao)
        self.atualizar_botao_tema()

    def item_menu(self, pai, chave, icone, texto, acao, lado="top"):
        item = ctk.CTkFrame(pai, fg_color="transparent", corner_radius=12, width=64, height=58)
        item.pack(side=lado, pady=3)
        item.pack_propagate(False)
        rotulo_icone = ctk.CTkLabel(item, text=icone, font=(FONTE_ICONE, 18), height=22, text_color=COR_TEXTO_FRACO)
        rotulo_icone.pack(pady=(9, 2))
        rotulo_texto = ctk.CTkLabel(item, text=texto, font=(FONTE, 10), height=14, text_color=COR_TEXTO_FRACO)
        rotulo_texto.pack()

        def clicar(_evento=None):
            if acao:
                acao()
            else:
                self.mostrar_pagina(chave)

        def entrar(_evento=None):
            if self.pagina_atual != chave:
                item.configure(fg_color=COR_FAIXA)

        def sair(_evento=None):
            if self.pagina_atual != chave:
                item.configure(fg_color="transparent")

        for widget in (item, rotulo_icone, rotulo_texto):
            widget.bind("<Button-1>", clicar)
            widget.bind("<Enter>", entrar)
            widget.bind("<Leave>", sair)
        self.mao(item, rotulo_icone, rotulo_texto)
        self.itens_menu[chave] = (item, rotulo_icone, rotulo_texto)

    # ---------- Tema claro / escuro ----------

    def cor_atual(self, cor):
        """Cor do tema ativo, para os poucos lugares do Tk puro que não aceitam o par (claro, escuro)."""
        if not isinstance(cor, tuple):
            return cor
        return cor[1] if ctk.get_appearance_mode() == "Dark" else cor[0]

    def alternar_tema(self):
        novo = "light" if ctk.get_appearance_mode() == "Dark" else "dark"
        # O CustomTkinter recolore os componentes um a um; sem proteção, por alguns quadros a tela mistura
        # blocos claros e escuros. Uma "foto" da janela fica por cima enquanto tudo é redesenhado por baixo.
        foto = self.congelar_tela()
        ctk.set_appearance_mode(novo)
        salvar_preferencia("tema", novo)
        self.pintar_fundo_nativo()
        self.aplicar_cores_resultado()
        self.atualizar_botao_tema()
        if foto:
            # Parte do redesenho do CustomTkinter fica agendada; a foto só sai quando ele termina.
            self.update()
            self.after(120, lambda: self.descongelar_tela(foto))

    def descongelar_tela(self, foto):
        # As áreas que estavam cobertas só são repintadas quando ficam visíveis: a foto sai e a repintura
        # é feita na mesma hora, antes de o Windows mostrar o próximo quadro.
        self.update()
        foto.destroy()
        self.update_idletasks()
        self.update()

    def congelar_tela(self):
        """Cobre a área interna da janela com uma imagem dela mesma. Devolve o widget (ou None se falhar)."""
        try:
            from PIL import ImageGrab, ImageTk
            self.update_idletasks()
            x, y = self.winfo_rootx(), self.winfo_rooty()
            img = ImageGrab.grab((x, y, x + self.winfo_width(), y + self.winfo_height()))
            foto = ImageTk.PhotoImage(img)
            capa = tk.Label(self, image=foto, bd=0, highlightthickness=0)
            capa.image = foto
            capa.place(x=0, y=0)
            capa.lift()
            capa.update_idletasks()
            return capa
        except Exception:
            return None

    def _windows_set_titlebar_color(self, color_mode):
        """Cor da barra de título do Windows (clara/escura).

        O CustomTkinter, para trocar essa cor, esconde e mostra a janela de novo (ela "abre e fecha").
        Na abertura isso fica invisível (janela transparente até estar pronta); com a janela já aberta,
        a cor é trocada direto no Windows, sem esconder nada."""
        if not sys.platform.startswith("win"):
            return
        if not getattr(self, "_window_exists", False):
            try:
                self.attributes("-alpha", 0.0)
            except Exception:
                pass
            super()._windows_set_titlebar_color(color_mode)
            return
        try:
            hwnd = ctypes.windll.user32.GetParent(self.winfo_id())
            valor = ctypes.c_int(1 if color_mode.lower() == "dark" else 0)
            for atributo in (20, 19):  # DWMWA_USE_IMMERSIVE_DARK_MODE (atual e anterior ao Windows 10 20H1)
                if ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, atributo, ctypes.byref(valor),
                                                              ctypes.sizeof(valor)) == 0:
                    break
            # Pede ao Windows para redesenhar só a moldura (barra de título), sem mover nem esconder a janela.
            ctypes.windll.user32.SetWindowPos(hwnd, 0, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0010 | 0x0020)
        except Exception:
            pass

    def hwnd(self):
        """Identificador da janela no Windows (a moldura que contém a área do Tk)."""
        return ctypes.windll.user32.GetParent(self.winfo_id()) or self.winfo_id()

    def preparar_janela_nativa(self):
        """Ajustes do Windows para maximizar/restaurar/redimensionar sem fantasmas nem áreas pretas."""
        if not sys.platform.startswith("win"):
            return
        try:
            # Sem a animação de maximizar/restaurar do Windows: é ela que mostra o layout antigo e o novo
            # sobrepostos e semitransparentes durante a transição.
            desligar = ctypes.c_int(1)
            ctypes.windll.dwmapi.DwmSetWindowAttribute(self.hwnd(), 3, ctypes.byref(desligar),  # TRANSITIONS_FORCEDISABLED
                                                       ctypes.sizeof(desligar))
        except Exception:
            pass
        self.pintar_fundo_nativo()

    def pintar_fundo_nativo(self):
        """Fundo da janela nativa na cor do tema: área que o Windows mostra antes de o app redesenhar
        (ao crescer a janela) aparece na cor do fundo, e não preta."""
        if not sys.platform.startswith("win"):
            return
        try:
            from ctypes import wintypes
            user32, gdi32 = ctypes.windll.user32, ctypes.windll.gdi32
            user32.SetClassLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
            user32.SetClassLongPtrW.restype = ctypes.c_size_t
            gdi32.CreateSolidBrush.restype = ctypes.c_void_p
            gdi32.DeleteObject.argtypes = [ctypes.c_void_p]
            cor = self.cor_atual(COR_FUNDO)
            r, g, b = (int(cor[i:i + 2], 16) for i in (1, 3, 5))
            pincel = gdi32.CreateSolidBrush(r | (g << 8) | (b << 16))
            for janela in (self.hwnd(), self.winfo_id()):
                user32.SetClassLongPtrW(janela, -10, pincel)  # GCLP_HBRBACKGROUND
            if getattr(self, "_pincel_fundo", None):
                gdi32.DeleteObject(self._pincel_fundo)
            self._pincel_fundo = pincel
        except Exception:
            pass

    def atualizar_botao_tema(self):
        _, rotulo_icone, rotulo_texto = self.itens_menu["tema"]
        escuro = ctk.get_appearance_mode() == "Dark"
        rotulo_icone.configure(text=ICONE["sol"] if escuro else ICONE["lua"])
        rotulo_texto.configure(text="Claro" if escuro else "Escuro")

    def aplicar_cores_resultado(self):
        c = self.cor_atual
        for tag, cor in (("ok", COR_SUCESSO), ("erro", COR_ERRO), ("fila", COR_PLACEHOLDER),
                         ("andamento", COR_ANDAMENTO), ("info", COR_TEXTO_FRACO)):
            self.text_resultado.tag_config(tag, foreground=c(cor))

    def mostrar_pagina(self, chave):
        if chave not in self.paginas:
            return
        self.pagina_atual = chave
        self.paginas[chave].tkraise()
        for nome, (item, rotulo_icone, rotulo_texto) in self.itens_menu.items():
            ativo = nome == chave
            item.configure(fg_color=COR_VERDE_CLARO if ativo else "transparent")
            rotulo_icone.configure(text_color=COR_VERDE if ativo else COR_TEXTO_FRACO)
            rotulo_texto.configure(text_color=COR_VERDE_ESCURO if ativo else COR_TEXTO_FRACO,
                                   font=(FONTE, 10, "bold") if ativo else (FONTE, 10))

    # ---------- Conteúdo (páginas) ----------

    def montar_conteudo(self):
        conteudo = ctk.CTkFrame(self.area, fg_color="transparent")
        conteudo.grid(row=0, column=1, sticky="nsew")
        conteudo.grid_rowconfigure(0, weight=1)
        conteudo.grid_columnconfigure(0, weight=1)
        # Cada página é um cartão; o item de mesmo nome na coluna de funções a exibe.
        self.paginas = {"sincronizar": self.montar_pagina_sincronizar(conteudo),
                        "consultas": PaginaConsultas(conteudo, self)}
        for pagina in self.paginas.values():
            pagina.grid(row=0, column=0, sticky="nsew")
        self.mostrar_pagina("sincronizar")

    def montar_pagina_sincronizar(self, pai):
        cartao = ctk.CTkFrame(pai, fg_color=COR_CARTAO, corner_radius=18, border_width=1, border_color=COR_BORDA)
        cartao.grid_columnconfigure(0, weight=1)
        cartao.grid_rowconfigure(2, weight=1)

        # Cabeçalho em degradê, com a escolha do modo à direita.
        # A largura do cabeçalho vem do cartão (grid), nunca da imagem: a imagem fica "por baixo" (place) e é
        # recortada pelo próprio cabeçalho; assim o seletor de modo, preso à borda direita, nunca sai da área.
        largura_cabecalho = LARGURA_CARTAO - 4
        cabecalho = ctk.CTkFrame(cartao, height=ALTURA_CABECALHO, corner_radius=16, fg_color=COR_CARTAO,
                                 bg_color=COR_CARTAO)
        cabecalho.grid(row=0, column=0, sticky="ew", padx=2, pady=(2, 0))
        self.fundo_cabecalho = ctk.CTkLabel(cabecalho, text="", image=self.imagem_cabecalho(largura_cabecalho))
        self.fundo_cabecalho.place(x=0, y=0)
        self.cabecalho = cabecalho
        self.largura_cabecalho = largura_cabecalho
        # Ao mudar a largura (maximizar, restaurar, arrastar a borda) o degradê é refeito na largura nova.
        self._redesenho = None
        cabecalho.bind("<Configure>", self.agendar_cabecalho, add="+")
        modos = ctk.CTkFrame(cabecalho, fg_color=COR_MODO_FUNDO, corner_radius=20, bg_color=COR_CARTAO)
        modos.place(relx=1.0, rely=0.5, x=-24, anchor="e")
        self.seletor_modo = modos
        self.botoes_modo = {}
        for coluna, modo in enumerate((MODO_PEDIDO, MODO_TODOS)):
            botao = ctk.CTkButton(modos, text=NOMES_MODO[modo], height=32, corner_radius=16, border_width=0,
                                  font=(FONTE, 12, "bold"), command=lambda m=modo: self.escolher_modo(m))
            # 8 px nas pontas: com 4 px, o canto quadrado do botão passava da curva da moldura (raio 20) e
            # aparecia como "restos" escuros/claros nas extremidades do seletor.
            botao.grid(row=0, column=coluna, padx=(8, 2) if coluna == 0 else (2, 8), pady=4)
            self.botoes_modo[modo] = botao
        self.mao(*self.botoes_modo.values())

        # Faixa de canais (pílulas com o logo).
        self.faixa_canais = ctk.CTkFrame(cartao, fg_color=COR_FAIXA, corner_radius=24, border_width=1,
                                         border_color=COR_BORDA)
        self.faixa_canais.grid(row=1, column=0, sticky="ew", padx=24, pady=(14, 0))
        self.canal_var = ctk.StringVar(value="")
        self.botao_outros = ctk.CTkButton(
            self.faixa_canais, text="Outros canais", width=20, height=36, corner_radius=18, font=(FONTE, 12),
            image=self.imagem_glifo(ICONE["grade"], COR_TEXTO_FRACO, 14), compound="left",
            command=lambda: self.abrir_menu_canais(self.botao_outros, self.canais_extras))
        self.mao(self.botao_outros)

        corpo = self.corpo_pedidos = ctk.CTkFrame(cartao, fg_color="transparent")
        corpo.grid(row=2, column=0, sticky="nsew", padx=24, pady=(18, 22))
        corpo.grid_columnconfigure(0, weight=3, uniform="colunas")
        corpo.grid_columnconfigure(2, weight=2, uniform="colunas")
        corpo.grid_rowconfigure(0, weight=1)

        esquerda = ctk.CTkFrame(corpo, fg_color="transparent")
        esquerda.grid(row=0, column=0, sticky="nsew", padx=(4, 24))
        self.montar_formulario(esquerda)
        ctk.CTkFrame(corpo, fg_color=COR_BORDA, width=1, corner_radius=0).grid(row=0, column=1, sticky="ns")
        direita = ctk.CTkFrame(corpo, fg_color=COR_PAINEL, corner_radius=16, border_width=1,
                               border_color=COR_PAINEL_BORDA)
        direita.grid(row=0, column=2, sticky="nsew", padx=(24, 0))
        direita.grid_columnconfigure(0, weight=1)
        direita.grid_rowconfigure(0, weight=1)
        self.montar_painel_sobre(direita)
        self.montar_painel_resultado(direita)
        self.mostrar_painel("sobre")
        return cartao

    def agendar_cabecalho(self, _evento=None):
        if self._redesenho:
            self.after_cancel(self._redesenho)
        # Espera o tamanho assentar (arrastar a borda gera dezenas de eventos) antes de refazer a imagem.
        self._redesenho = self.after(120, self.redesenhar_cabecalho)

    def imagem_cabecalho(self, largura):
        """Degradê do cabeçalho na largura pedida (versões clara e escura). Guarda só a última largura usada."""
        for chave in [k for k in self.imagens if isinstance(k, tuple) and k[0] == "cabecalho" and k[1] != largura]:
            del self.imagens[chave]
        return self.imagem(("cabecalho", largura), lambda: (gerar_cabecalho(largura, ALTURA_CABECALHO),
                                                            gerar_cabecalho(largura, ALTURA_CABECALHO, escuro=True)),
                           (largura, ALTURA_CABECALHO))

    def redesenhar_cabecalho(self):
        self._redesenho = None
        largura = round(self.cabecalho.winfo_width() / self.escala())
        if largura < 200 or abs(largura - self.largura_cabecalho) < 2:
            return
        self.largura_cabecalho = largura
        imagem = self.imagem_cabecalho(largura)
        if imagem:
            self.fundo_cabecalho.configure(image=imagem)

    def montar_formulario(self, pai):
        pai.grid_columnconfigure(0, weight=1)
        pai.grid_rowconfigure(3, weight=1)  # em tela cheia, a caixa de pedidos cresce

        # Passo 1: identificação (só aparecem os campos que a rota do canal pede) + canal.
        self.passo(pai, 1, "Identificação da conta", "Informe os dados da conta do seller.").grid(
            row=0, column=0, sticky="w")
        ids = ctk.CTkFrame(pai, fg_color="transparent")
        ids.grid(row=1, column=0, sticky="ew", pady=(10, 14), padx=(38, 0))
        ids.grid_columnconfigure(1, weight=1)
        dicas = {"{user_id}": "Digite o ID Plugg do seller",
                 "{store_id}": "Disponível nas configurações da integração no painel"}
        self.id_entries = {}
        self.id_linhas = {}
        for linha, (campo, nome) in enumerate(CAMPOS_ID.items()):
            rotulo = ctk.CTkLabel(ids, text=nome, width=92, anchor="w", font=(FONTE, 13), text_color=COR_TEXTO)
            entrada = ctk.CTkEntry(ids, height=38, corner_radius=8, font=(FONTE, 13), fg_color=COR_CARTAO,
                                   border_width=1, border_color=COR_BORDA_FORTE, text_color=COR_TEXTO,
                                   placeholder_text=dicas[campo], placeholder_text_color=COR_PLACEHOLDER)
            self.realcar_foco(entrada)
            entrada.bind("<Return>", lambda event: self.sincronizar())
            self.id_entries[campo] = entrada
            self.id_linhas[campo] = [(rotulo, {"row": linha, "column": 0, "sticky": "w", "pady": 4}),
                                     (entrada, {"row": linha, "column": 1, "sticky": "ew", "pady": 4})]
            rotulo.grid(row=0, column=0, sticky="w", pady=4)
            entrada.grid(row=0, column=1, sticky="ew", pady=4)

        ctk.CTkLabel(ids, text="Canal", width=92, anchor="w", font=(FONTE, 13), text_color=COR_TEXTO).grid(
            row=2, column=0, sticky="w", pady=4)
        self.botao_canal = ctk.CTkButton(
            ids, text="", height=38, corner_radius=8, font=(FONTE, 13), anchor="w", compound="left",
            fg_color=COR_CARTAO, hover_color=COR_CARTAO, border_width=1, border_color=COR_BORDA_FORTE,
            text_color=COR_TEXTO, text_color_disabled=COR_TEXTO_FRACO,
            command=lambda: self.abrir_menu_canais(self.botao_canal, self.canais_do_modo()))
        self.botao_canal.grid(row=2, column=1, sticky="ew", pady=4)
        seta = ctk.CTkLabel(self.botao_canal, text=ICONE["seta"], font=(FONTE_ICONE, 11), width=16, height=16,
                            text_color=COR_TEXTO_FRACO, fg_color=COR_CARTAO)
        seta.place(relx=1.0, rely=0.5, x=-14, anchor="e")
        seta.bind("<Button-1>", lambda event: self.botao_canal.invoke())
        for widget in (self.botao_canal, seta):
            widget.bind("<Enter>", lambda event: self.rodando or self.botao_canal.configure(border_color=COR_VERDE),
                        add="+")
            widget.bind("<Leave>", lambda event: self.botao_canal.configure(border_color=COR_BORDA_FORTE), add="+")
        self.mao(self.botao_canal, seta)
        self.label_rota = ctk.CTkLabel(ids, text="", font=("Consolas", 10), text_color=COR_PLACEHOLDER,
                                       anchor="w", height=14)
        self.label_rota.grid(row=3, column=0, columnspan=2, sticky="ew", pady=(2, 0))

        # Passo 2: pedidos (no modo "todos os pedidos" vira um aviso).
        self.passo2_pedidos = self.passo(pai, 2, "Pedidos para sincronização",
                                         "Informe os números dos pedidos que deseja sincronizar.")
        self.passo2_pedidos.grid(row=2, column=0, sticky="w")
        self.passo2_todos = self.passo(pai, 2, "Importação completa", "Todos os pedidos do seller serão importados.")
        self.bloco_pedidos = ctk.CTkFrame(pai, fg_color="transparent")
        self.bloco_pedidos.grid(row=3, column=0, sticky="nsew", pady=(10, 0), padx=(38, 0))
        self.bloco_pedidos.grid_columnconfigure(0, weight=1)
        self.bloco_pedidos.grid_rowconfigure(0, weight=1)
        self.text_pedidos = ctk.CTkTextbox(self.bloco_pedidos, height=76, corner_radius=8, font=("Consolas", 12),
                                           fg_color=COR_CARTAO, border_width=1, border_color=COR_BORDA_FORTE,
                                           text_color=COR_TEXTO, wrap="word")
        self.text_pedidos.grid(row=0, column=0, sticky="nsew")
        self.realcar_foco(self.text_pedidos)
        self.placeholder = ("Exemplo: 2000001234567890 2000001234567891\n"
                            "Aceita linhas, espaços, vírgulas ou dados copiados de planilhas.")
        self.restore_placeholder()
        self.text_pedidos.bind("<FocusIn>", self.clear_placeholder, add="+")
        self.text_pedidos.bind("<FocusOut>", self.ao_sair_da_caixa, add="+")
        self.text_pedidos.bind("<<Paste>>", lambda event: self.after(10, self.formatar_pedidos))
        self.text_pedidos.bind("<KeyRelease>", lambda event: self.atualizar_contagem())
        self.text_pedidos.bind("<Control-Return>", lambda event: (self.sincronizar(), "break")[1])
        rodape = ctk.CTkFrame(self.bloco_pedidos, fg_color="transparent")
        rodape.grid(row=1, column=0, sticky="ew", pady=(8, 0))
        ctk.CTkLabel(rodape, text=ICONE["info"], font=(FONTE_ICONE, 12), text_color=COR_TEXTO_FRACO,
                     width=14, height=16).pack(side="left")
        ctk.CTkLabel(rodape, text=f"Limite de {MAX_PEDIDOS} pedidos por operação.", font=(FONTE, 12),
                     text_color=COR_TEXTO_FRACO, height=16).pack(side="left", padx=(6, 0))
        self.label_contagem = ctk.CTkLabel(rodape, text="", font=(FONTE, 12, "bold"), text_color=COR_VERDE,
                                           height=16)
        self.label_contagem.pack(side="right")

        self.aviso_todos = ctk.CTkFrame(pai, fg_color=COR_VERDE_CLARO, corner_radius=10)
        ctk.CTkLabel(self.aviso_todos, text=ICONE["info"], font=(FONTE_ICONE, 15), text_color=COR_VERDE,
                     width=18).pack(side="left", padx=(14, 10), pady=14)
        ctk.CTkLabel(self.aviso_todos, text="Este modo importa todos os pedidos do seller de uma vez. "
                                            "Não é necessário informar números de pedido.",
                     font=(FONTE, 12), text_color=COR_VERDE_ESCURO, justify="left", anchor="w",
                     wraplength=440).pack(side="left", fill="x", expand=True, padx=(0, 14), pady=14)

        # Ações
        acoes = ctk.CTkFrame(pai, fg_color="transparent")
        acoes.grid(row=5, column=0, sticky="ew", pady=(18, 0))
        acoes.grid_columnconfigure(0, weight=1)
        self.botao_sincronizar = ctk.CTkButton(
            acoes, text="Sincronizar pedidos", height=44, corner_radius=10, font=(FONTE, 14, "bold"),
            fg_color=COR_VERDE, hover_color=COR_VERDE_ESCURO, text_color="white",
            image=self.imagem_glifo(ICONE["sync"], "white"), compound="left", command=self.clique_botao_principal)
        self.botao_sincronizar.grid(row=0, column=0, sticky="ew")
        self.botao_limpar = ctk.CTkButton(
            acoes, text="Limpar campos", width=170, height=44, corner_radius=10, font=(FONTE, 13),
            fg_color=COR_CARTAO, hover_color=COR_FAIXA, border_width=1, border_color=COR_BORDA_FORTE,
            text_color=COR_TEXTO, image=self.imagem_glifo(ICONE["lixeira"], COR_TEXTO), compound="left",
            command=self.limpar_campos)
        self.botao_limpar.grid(row=0, column=1, padx=(14, 0))
        self.mao(self.botao_sincronizar, self.botao_limpar)

    # ---------- Painel da direita: "Sobre e dicas" ou "Resultado" ----------

    def titulo_painel(self, pai, imagem, texto):
        topo = ctk.CTkFrame(pai, fg_color="transparent")
        ctk.CTkLabel(topo, text="", image=imagem, width=34).pack(side="left")
        ctk.CTkLabel(topo, text=texto, font=(FONTE, 16, "bold"), text_color=COR_TEXTO, height=24).pack(
            side="left", padx=(12, 0))
        return topo

    def montar_painel_sobre(self, pai):
        painel = ctk.CTkFrame(pai, fg_color="transparent")
        self.painel_sobre = painel
        corpo = ctk.CTkFrame(painel, fg_color="transparent")
        corpo.pack(fill="both", expand=True, padx=16, pady=14)

        icone_info = self.imagem("circulo_info", lambda: gerar_circulo(ICONE["info"], lado=96, proporcao=0.62),
                                 (34, 34))
        self.titulo_painel(corpo, icone_info, "Sobre o SyncHub").pack(anchor="w")
        ctk.CTkLabel(corpo, text="O SyncHub reúne as ferramentas do suporte para os marketplaces integrados à "
                                 "Plugg.to. Nesta tela, você sincroniza pedidos sem precisar abrir o aplicativo "
                                 "de cada canal.",
                     font=(FONTE, 12), text_color=COR_TEXTO_MEDIO, justify="left", anchor="w", wraplength=268).pack(
            anchor="w", padx=(46, 0), pady=(4, 0))

        ctk.CTkFrame(corpo, fg_color=COR_PAINEL_BORDA, height=1, corner_radius=0).pack(fill="x", pady=16)

        icone_dica = self.imagem("lampada", lambda: gerar_selo_glifo(ICONE["lampada"], 96), (26, 26))
        topo = ctk.CTkFrame(corpo, fg_color="transparent")
        topo.pack(anchor="w", pady=(0, 8))
        ctk.CTkLabel(topo, text="", image=icone_dica, width=34).pack(side="left")
        ctk.CTkLabel(topo, text="Dicas", font=(FONTE, 16, "bold"), text_color=COR_TEXTO, height=24).pack(
            side="left", padx=(12, 0))
        for texto in ("Informe o identificador correto do seller: o app mostra o campo que cada canal exige.",
                      "Cole os pedidos em qualquer formato: linhas, vírgulas ou planilha.",
                      f"Respeite o limite de {MAX_PEDIDOS} pedidos por operação."):
            self.linha_dica(corpo, texto)
        self.dica_canal = self.linha_dica(corpo, "")

        self.botao_ver_resultado = ctk.CTkButton(
            corpo, text="Ver último resultado", height=30, corner_radius=8, font=(FONTE, 12, "bold"),
            fg_color="transparent", hover_color=COR_VERDE_CLARO, text_color=COR_VERDE_ESCURO,
            command=lambda: self.mostrar_painel("resultado"))
        self.mao(self.botao_ver_resultado)

    def linha_dica(self, pai, texto):
        linha = ctk.CTkFrame(pai, fg_color="transparent")
        linha.pack(fill="x", pady=4)
        icone = self.imagem("check_circulo", lambda: gerar_circulo(ICONE["check"], lado=64, proporcao=0.5), (18, 18))
        ctk.CTkLabel(linha, text="", image=icone, width=34, height=18).pack(side="left", anchor="n", pady=(1, 0))
        rotulo = ctk.CTkLabel(linha, text=texto, font=(FONTE, 12), text_color=COR_TEXTO_MEDIO, anchor="w",
                              justify="left", wraplength=262)
        rotulo.pack(side="left", fill="x", expand=True, padx=(12, 0))
        return linha, rotulo

    def montar_painel_resultado(self, pai):
        painel = ctk.CTkFrame(pai, fg_color="transparent")
        self.painel_resultado = painel
        corpo = ctk.CTkFrame(painel, fg_color="transparent")
        corpo.pack(fill="both", expand=True, padx=14, pady=12)
        corpo.grid_columnconfigure(0, weight=1)
        corpo.grid_rowconfigure(1, weight=1)

        topo = ctk.CTkFrame(corpo, fg_color="transparent")
        topo.grid(row=0, column=0, sticky="ew", pady=(0, 10))
        icone = self.imagem("circulo_sync", lambda: gerar_circulo(ICONE["sync"], lado=96, proporcao=0.5), (34, 34))
        self.titulo_painel(topo, icone, "Resultado").pack(side="left")
        voltar = self.botao_dicas = ctk.CTkButton(topo, text="Dicas", width=70, height=28, corner_radius=8, font=(FONTE, 11, "bold"),
                               fg_color="transparent", hover_color=COR_VERDE_CLARO, text_color=COR_VERDE_ESCURO,
                               image=self.imagem_glifo(ICONE["lampada"], COR_VERDE_ESCURO, 13), compound="left",
                               command=lambda: self.mostrar_painel("sobre"))
        voltar.pack(side="right")
        self.mao(voltar)
        self.label_resumo = ctk.CTkLabel(topo, text="", font=(FONTE, 12, "bold"), text_color=COR_TEXTO_FRACO,
                                         height=20)
        self.label_resumo.pack(side="right", padx=(0, 8))

        self.text_resultado = ctk.CTkTextbox(corpo, height=160, corner_radius=10, font=("Consolas", 11),
                                             fg_color=COR_CARTAO, border_width=1, border_color=COR_PAINEL_BORDA,
                                             text_color=COR_TEXTO_FRACO, wrap="word")
        self.text_resultado.grid(row=1, column=0, sticky="nsew")
        self.aplicar_cores_resultado()
        self.text_resultado.bind("<Double-Button-1>", self.abrir_resultado_no_navegador)
        self.mostrar_introducao_resultado()

        base = ctk.CTkFrame(corpo, fg_color="transparent")
        base.grid(row=2, column=0, sticky="ew", pady=(10, 0))
        base.grid_columnconfigure(0, weight=1)
        self.status = ctk.CTkLabel(base, text="Atalho: Ctrl+Enter inicia a sincronização.", font=(FONTE, 11),
                                   text_color=COR_TEXTO_FRACO, anchor="w", justify="left", wraplength=230)
        self.status.grid(row=0, column=0, sticky="w")
        self.botao_copiar_erros = ctk.CTkButton(
            base, text="Copiar com erro", width=128, height=30, corner_radius=8, font=(FONTE, 11),
            fg_color=COR_CARTAO, hover_color=COR_FAIXA, border_width=1, border_color=COR_BORDA_FORTE,
            text_color=COR_TEXTO, text_color_disabled=COR_PLACEHOLDER,
            image=self.imagem_glifo(ICONE["copiar"], COR_TEXTO, 14), compound="left",
            command=self.copiar_erros, state="disabled")
        self.botao_copiar_erros.grid(row=0, column=1, padx=(8, 0))

    def mostrar_painel(self, qual):
        if qual == "resultado":
            self.painel_sobre.grid_remove()
            self.painel_resultado.grid(row=0, column=0, sticky="nsew", padx=6, pady=6)
        else:
            self.painel_resultado.grid_remove()
            self.painel_sobre.grid(row=0, column=0, sticky="nsew", padx=6, pady=6)
            if self.resultados:
                self.botao_ver_resultado.pack(anchor="w", pady=(10, 0))
            else:
                self.botao_ver_resultado.pack_forget()

    # ---------- Janela ----------

    def tamanho_minimo(self):
        """Menor janela (em pontos) em que nada fica cortado nem sobreposto, medida a partir do conteúdo real:
        cabeçalho (título + seletor de modo), faixa de abas e corpo (formulário + painel)."""
        self.update_idletasks()
        e = self.escala()
        cabecalho = largura_textos_cabecalho() + 32 + self.seletor_modo.winfo_reqwidth() / e + 24
        abas = self.faixa_canais.winfo_reqwidth() / e + 2 * 24
        corpo = self.corpo_pedidos.winfo_reqwidth() / e + 2 * 24
        cartao = max(cabecalho, abas, corpo) + 4
        largura = round(cartao + 2 * MARGEM + LARGURA_TRILHO + ESPACO_TRILHO)
        altura = round(self.area.winfo_reqheight() / e) + 2 * MARGEM
        return largura, altura

    def ajustar_janela(self):
        """Tamanho mínimo coerente com o layout; janela inicial centralizada, sem passar da área útil da tela."""
        # No Windows com zoom (ex.: 150%), o tamanho passado ao geometry() é multiplicado pela escala,
        # mas a posição é em pixels reais. Por isso a conta usa a área útil real da tela (sem a barra de tarefas).
        e = self.escala()
        minima_largura, altura = self.tamanho_minimo()
        largura = max(LARGURA_JANELA, minima_largura)
        area = self.area_util()
        if not area:
            self.minsize(minima_largura, altura)
            self.geometry(f"{largura}x{altura}")
            return
        esq, topo, dir_, base = area
        barra_titulo = round(32 * e)
        altura = min(altura, round((base - topo - barra_titulo) / e))
        largura = min(largura, round((dir_ - esq) / e))
        # Maximizar, restaurar e arrastar a borda são livres, mas nunca abaixo do mínimo (nada é cortado).
        self.minsize(min(minima_largura, largura), altura)
        x = esq + max(0, (dir_ - esq - round(largura * e)) // 2)
        y = topo + max(0, (base - topo - round(altura * e) - barra_titulo) // 2)
        self.geometry(f"{largura}x{altura}+{x}+{y}")

    @staticmethod
    def area_util():
        try:
            import ctypes
            from ctypes import wintypes
            r = wintypes.RECT()
            ctypes.windll.user32.SystemParametersInfoW(0x30, 0, ctypes.byref(r), 0)  # SPI_GETWORKAREA
            return r.left, r.top, r.right, r.bottom
        except Exception:
            return None

    def escala(self):
        try:
            return ctk.ScalingTracker.get_window_scaling(self)
        except Exception:
            return 1.0

    def mostrar_status(self, texto, cor=COR_TEXTO_FRACO):
        self.status.configure(text=texto, text_color=cor)

    # ---------- Caixa de pedidos ----------

    def clear_placeholder(self, event=None):
        if self.mostrando_placeholder and not self.modo_todos:
            self.text_pedidos.delete("1.0", "end")
            self.text_pedidos.configure(text_color=COR_TEXTO)
            self.mostrando_placeholder = False

    def restore_placeholder(self, event=None):
        if not self.mostrando_placeholder and self.text_pedidos.get("1.0", "end-1c").strip() == "":
            self.text_pedidos.delete("1.0", "end")
            self.text_pedidos.insert("1.0", self.placeholder)
            self.text_pedidos.configure(text_color=COR_PLACEHOLDER)
            self.mostrando_placeholder = True

    def ao_sair_da_caixa(self, event=None):
        self.formatar_pedidos()
        self.restore_placeholder()

    def limpar_pedidos(self):
        self.mostrando_placeholder = False
        self.text_pedidos.delete("1.0", "end")
        self.restore_placeholder()
        self.atualizar_contagem()

    def ler_pedidos(self):
        if self.mostrando_placeholder:
            return []
        return extrair_pedidos(self.text_pedidos.get("1.0", "end-1c"))

    def formatar_pedidos(self):
        """Reescreve a caixa com um pedido por linha, sem repetidos."""
        texto = self.text_pedidos.get("1.0", "end-1c").strip()
        if self.mostrando_placeholder or not texto:
            self.atualizar_contagem()
            return
        formatado = "\n".join(extrair_pedidos(texto))
        if formatado != self.text_pedidos.get("1.0", "end-1c"):
            self.text_pedidos.delete("1.0", "end")
            self.text_pedidos.insert("1.0", formatado)
        self.atualizar_contagem()

    def atualizar_contagem(self):
        if self.modo_todos:
            return
        total = len(self.ler_pedidos())
        if total == 0:
            self.label_contagem.configure(text="")
        elif total > MAX_PEDIDOS:
            self.label_contagem.configure(text=f"{total} pedidos (limite: {MAX_PEDIDOS})", text_color=COR_ALERTA)
        else:
            self.label_contagem.configure(text=f"{total} pedido{'s' if total > 1 else ''}", text_color=COR_VERDE)

    def limpar_campos(self):
        if self.rodando:
            return
        self.limpar_pedidos()
        for entrada in self.id_entries.values():
            entrada.delete(0, "end")
        self.resultados = []
        self.urls_resultado = []
        self.mostrar_introducao_resultado()
        self.label_resumo.configure(text="")
        self.botao_copiar_erros.configure(state="disabled")
        self.mostrar_status("Atalho: Ctrl+Enter inicia a sincronização.")
        self.mostrar_painel("sobre")
        self.focus()

    # ---------- Canal e modo ----------

    def canais_do_modo(self, modo=None):
        modo = modo or self.modo
        return [canal for canal, modos in self.rotas.items() if modo in modos]

    def escolher_modo(self, modo):
        if self.rodando or modo == self.modo:
            return
        self.modo = modo
        self.mostrar_rota()

    def escolher_canal(self, canal):
        if self.rodando:
            return
        self.canal_var.set(canal)
        self.mostrar_rota()

    def abrir_menu_canais(self, widget, canais):
        """Lista suspensa de canais (cantos arredondados, logo e destaque do canal escolhido)."""
        if self.rodando or not canais:
            return
        menu = self._menu_canais
        if menu is not None and (menu.fechado_em is None or menu.recem_fechado(widget)):
            mesmo_campo = menu.ancora is widget
            menu.fechar()
            if mesmo_campo:
                return  # clique no campo com a lista aberta: só fecha
        self._menu_canais = MenuCanais(self, widget, canais, self.canal_var.get(), self.escolher_canal)

    @staticmethod
    def largura_pilula(texto):
        """Largura fixa para a pílula: trocar de canal nunca muda o tamanho nem empurra as vizinhas."""
        try:
            from tkinter import font as tkfont
            medida = tkfont.Font(family=FONTE, size=-12).measure(texto)
        except Exception:
            medida = 8 * len(texto)
        return medida + 76  # ícone, espaço entre ícone e texto e cantos arredondados

    def desenhar_canais(self, canais):
        """Monta as pílulas de canal (logo + nome). Só refaz quando a lista muda (troca de modo)."""
        if canais == self.canais_desenhados:
            return
        for tile in self.tiles.values():
            tile.destroy()
        self.botao_outros.grid_forget()
        self.tiles = {}
        visiveis = canais if len(canais) <= MAX_ABAS + 1 else canais[:MAX_ABAS]
        self.canais_extras = canais[len(visiveis):]
        # Uma coluna por aba, todas com o mesmo peso: o espaço que sobra (janela maior ou maximizada) é dividido
        # igualmente entre elas, e as abas ficam distribuídas na faixa inteira. A aba em si não muda de tamanho.
        colunas = len(visiveis) + (1 if self.canais_extras else 0)
        for coluna in range(max(colunas, self.faixa_canais.grid_size()[0])):
            self.faixa_canais.grid_columnconfigure(coluna, weight=1 if coluna < colunas else 0)
        for indice, canal in enumerate(visiveis):
            nome = NOME_CURTO.get(canal, canal)
            tile = ctk.CTkButton(
                self.faixa_canais, text=nome, image=self.icone_canal(canal), compound="left",
                width=self.largura_pilula(nome), height=36, corner_radius=18, border_width=1, font=(FONTE, 12),
                fg_color=COR_FAIXA, hover_color=COR_PILULA_HOVER, border_color=COR_FAIXA, text_color=COR_TEXTO,
                text_color_disabled=COR_PLACEHOLDER, command=lambda c=canal: self.escolher_canal(c))
            tile.grid(row=0, column=indice, padx=(6 if indice == 0 else 2, 6 if indice == colunas - 1 else 2), pady=6)
            self.mao(tile)
            self.tiles[canal] = tile
        if self.canais_extras:
            nomes = ["Outros canais"] + [NOME_CURTO.get(c, c) for c in self.canais_extras]
            self.botao_outros.configure(width=max(self.largura_pilula(n) for n in nomes))
            self.botao_outros.grid(row=0, column=colunas - 1, padx=(2, 6), pady=6)
        if self.canais_desenhados is not None:  # na abertura, o __init__ já ajusta tudo de uma vez
            self.fixar_larguras(list(self.tiles.values()) + [self.botao_outros])
        self.canais_desenhados = list(canais)
        self._estado_canais = None

    def estilizar_pilula(self, botao, selecionada, estado):
        # Importante: não trocar a fonte aqui. Ao mudar a fonte, o CustomTkinter retira e recoloca o desenho
        # do botão e, por um instante, aparece o fundo branco padrão do Windows (o "flash" nas abas).
        if selecionada:
            botao.configure(fg_color=COR_VERDE_CLARO, hover_color=COR_VERDE_CLARO, border_color=COR_PILULA_BORDA,
                            text_color=COR_VERDE_ESCURO, state=estado, text_color_disabled=COR_VERDE_ESCURO)
        else:
            botao.configure(fg_color=COR_FAIXA, hover_color=COR_PILULA_HOVER, border_color=COR_FAIXA,
                            text_color=COR_TEXTO, state=estado, text_color_disabled=COR_PLACEHOLDER)

    def atualizar_canais(self):
        """Na troca de canal, só a pílula que saiu e a que entrou são redesenhadas."""
        atual = self.canal_var.get()
        estado = "disabled" if self.rodando else "normal"
        novo = (atual, estado)
        anterior = self._estado_canais
        if novo == anterior:
            return
        self._estado_canais = novo
        tudo = anterior is None or anterior[1] != estado
        for canal, tile in self.tiles.items():
            if tudo or canal in (atual, anterior[0]):
                self.estilizar_pilula(tile, canal == atual, estado)

        if tudo or atual in self.canais_extras or (anterior and anterior[0] in self.canais_extras):
            if atual in self.canais_extras:  # canal escolhido em "Outros canais": a pílula mostra qual é
                self.botao_outros.configure(text=NOME_CURTO.get(atual, atual), image=self.icone_canal(atual))
                self.estilizar_pilula(self.botao_outros, True, estado)
            else:
                self.botao_outros.configure(text="Outros canais",
                                            image=self.imagem_glifo(ICONE["grade"], COR_TEXTO_FRACO, 14))
                self.estilizar_pilula(self.botao_outros, False, estado)

        if anterior is None or anterior[0] != atual:
            self.botao_canal.configure(text=f"  {atual}" if atual else "  Selecione o canal",
                                       image=self.icone_canal(atual, 22) if atual else None)
        if anterior is None or anterior[1] != estado:
            self.botao_canal.configure(state=estado)

    def atualizar_botoes_modo(self):
        novo = (self.modo, self.rodando)
        if novo == self._estado_modos:
            return
        self._estado_modos = novo
        estado = "disabled" if self.rodando else "normal"
        for modo, botao in self.botoes_modo.items():
            if modo == self.modo:
                botao.configure(fg_color=COR_VERDE, hover_color=COR_VERDE, text_color="white",
                                text_color_disabled=COR_TEXTO_DESATIVADO_VERDE, state=estado)
            else:
                botao.configure(fg_color=COR_MODO_FUNDO, hover_color=COR_MODO_HOVER, text_color=COR_TEXTO_FRACO,
                                text_color_disabled=COR_PLACEHOLDER, state=estado)

    def fixar_larguras(self, botoes=None):
        """Dá a cada botão a largura que o conteúdo (ícone + texto + margens) realmente ocupa.

        Se a largura pedida for menor que o conteúdo, o botão fica maior que o pedido e, a cada redesenho,
        o CustomTkinter desenha por um instante na largura pedida e depois corrige: é isso que fazia as abas
        "piscarem", cortarem a última aba e cortarem o texto do seletor de modo."""
        if botoes is None:
            botoes = (list(self.tiles.values()) + [self.botao_outros] + list(self.botoes_modo.values())
                      + [self.botao_limpar, self.botao_copiar_erros, self.botao_ver_resultado, self.botao_dicas])
        self.update_idletasks()
        e = self.escala()
        for botao in botoes:
            try:
                if botao.winfo_manager():
                    necessaria = -(-botao.winfo_reqwidth() // 1) / e
                    if necessaria > botao.cget("width") + 0.5:
                        botao.configure(width=int(necessaria) + 2)
            except Exception:
                pass

    @staticmethod
    def trocar_texto(widget, texto):
        """Só reconfigura se o texto mudou (reconfigurar redesenha o widget)."""
        if widget.cget("text") != texto:
            widget.configure(text=texto)

    def mostrar_rota(self, canal=None):
        if not self.canais_do_modo():  # rotas.json sem nenhum canal neste modo
            self.modo = MODO_TODOS if self.modo == MODO_PEDIDO else MODO_PEDIDO
        canais = self.canais_do_modo()
        if self.canal_var.get() not in canais:
            self.canal_var.set(canais[0] if canais else "")
        self.desenhar_canais(canais)
        self.atualizar_canais()
        self.atualizar_botoes_modo()

        canal = self.canal_var.get()
        url = self.rotas.get(canal, {}).get(self.modo, "")
        campos = tuple(ids_da_rota(url) or ["{user_id}"])
        if campos != self._campos_visiveis:  # só mexe nos campos de ID quando o canal pede outro campo
            self._campos_visiveis = campos
            if len(campos) == 1:
                # Caso normal: os campos ficam um sobre o outro, já desenhados; só o exigido vem para a frente.
                for campo, linha in self.id_linhas.items():
                    for widget, posicao in linha:
                        if int(widget.grid_info().get("row", 0)) != 0:
                            widget.grid(**dict(posicao, row=0))
                for widget, _ in self.id_linhas[campos[0]]:
                    widget.lift()
                for campo, entrada in self.id_entries.items():  # o Tab não deve cair no campo escondido
                    entrada._entry.configure(takefocus=1 if campo == campos[0] else 0)
            else:  # rota que exige os dois identificadores: um em cada linha
                for campo, linha in self.id_linhas.items():
                    for widget, posicao in linha:
                        widget.grid(**posicao)
        self.trocar_texto(self.label_rota, ("Rota: " + url.replace("https://", "")) if url else "")

        self.modo_todos = bool(url) and rota_por_seller(url)
        if self.modo_todos != self._layout_todos:
            self._layout_todos = self.modo_todos
            if self.modo_todos:
                self.passo2_pedidos.grid_remove()
                self.bloco_pedidos.grid_remove()
                self.passo2_todos.grid(row=2, column=0, sticky="w")
                self.aviso_todos.grid(row=3, column=0, sticky="new", pady=(10, 0), padx=(38, 0))
            else:
                self.passo2_todos.grid_remove()
                self.aviso_todos.grid_remove()
                self.passo2_pedidos.grid()
                self.bloco_pedidos.grid()
        if not self.rodando:
            self.trocar_texto(self.botao_sincronizar,
                              "Importar todos os pedidos" if self.modo_todos else "Sincronizar pedidos")
        if not self.modo_todos:
            self.atualizar_contagem()

        linha_dica, rotulo_dica = self.dica_canal
        dica = DICA_CANAL.get(canal, "")
        self.trocar_texto(rotulo_dica, dica)
        if dica and not linha_dica.winfo_manager():
            if self.botao_ver_resultado.winfo_manager():
                linha_dica.pack(fill="x", pady=4, before=self.botao_ver_resultado)
            else:
                linha_dica.pack(fill="x", pady=4)
        elif not dica and linha_dica.winfo_manager():
            linha_dica.pack_forget()

    # ---------- Itens da coluna de funções ----------

    def abrir_arquivo(self, caminho):
        try:
            os.startfile(caminho)
        except AttributeError:
            webbrowser.open(caminho)

    def abrir_manual(self):
        caminho = CAMINHO_MANUAL
        if os.path.exists(caminho):
            self.abrir_arquivo(caminho)
        else:
            messagebox.showwarning("Manual", "O manual (docs\\manual.md) não foi encontrado na pasta da aplicação.")

    # ---------- Sincronização ----------

    def clique_botao_principal(self):
        if self.rodando:
            self.parar()
        else:
            self.sincronizar()

    def sincronizar(self):
        if self.rodando:
            return

        try:
            self.rotas = carregar_rotas()
        except Exception as erro:
            messagebox.showerror("rotas.json", f"Não foi possível ler o arquivo rotas.json.\n\n{erro}")
            return
        canal = self.canal_var.get()
        modo = self.modo
        self.mostrar_rota()  # atualiza os canais caso o rotas.json tenha mudado
        if self.canal_var.get() != canal or self.modo != modo:
            messagebox.showwarning("Canal", f'O canal "{canal}" não possui rota para o modo '
                                            f'"{NOMES_MODO[modo]}" no arquivo rotas.json. '
                                            'Verifique o canal selecionado.')
            return
        url_base = self.rotas[canal][self.modo]
        ids = {}
        for campo in ids_da_rota(url_base):
            valor = self.id_entries[campo].get().strip()
            if not valor:
                nome = CAMPOS_ID[campo]
                dica = (" Esse identificador está disponível nas configurações da integração no painel."
                        if campo == "{store_id}" else "")
                messagebox.showwarning(nome, f"O canal {canal} exige o {nome}. Preencha o campo {nome}.{dica}")
                self.id_entries[campo].focus_set()
                return
            ids[campo] = valor

        if rota_por_seller(url_base):
            url = montar_url(url_base, ids)
            self.iniciar([("Todos os pedidos", lambda t, u=url: chamar_rota(u, t), url)], TIMEOUT_SELLER)
            return

        self.formatar_pedidos()
        pedidos = self.ler_pedidos()
        if not pedidos:
            messagebox.showwarning("Pedidos", "Informe ao menos um número de pedido.")
            self.text_pedidos.focus_set()
            return
        if len(pedidos) > MAX_PEDIDOS:
            continuar = messagebox.askokcancel(
                "Pedidos", f"Foram informados {len(pedidos)} pedidos. Somente os {MAX_PEDIDOS} primeiros serão "
                           "integrados. Deseja continuar?")
            if not continuar:
                return
            pedidos = pedidos[:MAX_PEDIDOS]

        itens = [(pedido, lambda t, u=montar_url(url_base, ids, pedido): chamar_rota(u, t),
                  montar_url(url_base, ids, pedido)) for pedido in pedidos]
        self.iniciar(itens, TIMEOUT_PEDIDO)

    def travar_controles(self):
        """Durante a sincronização, canal, modo e limpeza ficam bloqueados."""
        self.atualizar_canais()
        self.atualizar_botoes_modo()
        self.botao_limpar.configure(state="disabled" if self.rodando else "normal")

    # ---------- Execução: chama as rotas em segundo plano e mostra o resultado de cada uma ----------

    def iniciar(self, itens, timeout):
        # itens: lista de (rótulo, chamador, url_navegador). chamador(timeout) -> (codigo, ok, mensagem).
        self.rodando = True
        self.cancelar.clear()
        self.fila_resultados = queue.Queue()
        self.urls_resultado = [url for _, _, url in itens]
        self.resultados = [{"pedido": rotulo, "estado": "fila"} for rotulo, _, _ in itens]
        self.largura_pedido = max(8, min(24, max(len(r) for r, _, _ in itens)))
        # Mensagem longa quebra de linha alinhada embaixo da própria mensagem (recuo "pendurado").
        try:
            from tkinter import font as tkfont
            fonte = tkfont.Font(font=self.text_resultado._textbox.cget("font"))
            recuo = fonte.measure(f"✕ {'0' * self.largura_pedido}  000  ")
            for tag in ("ok", "erro", "fila", "andamento"):
                self.text_resultado.tag_config(tag, lmargin2=recuo)
        except Exception:
            pass
        self.escrever_resultado([(self.linha_resultado(i), "fila") for i in range(len(itens))])
        self.mostrar_painel("resultado")
        self.botao_copiar_erros.configure(state="disabled")
        self.texto_botao = self.botao_sincronizar.cget("text")
        self.botao_sincronizar.configure(text="Interromper", fg_color=COR_BOTAO_PARAR, hover_color=COR_BOTAO_PARAR_HOVER,
                                         image=self.imagem("parar", gerar_icone_parar, (14, 14)))
        self.travar_controles()
        self.atualizar_resumo()

        fila = self.fila_resultados
        cancelar = self.cancelar
        modo_todos = self.modo_todos
        tarefas = queue.Queue()
        for indice, (_, chamador, _) in enumerate(itens):
            tarefas.put((indice, chamador))

        def trabalhar():
            while True:
                try:
                    indice, chamador = tarefas.get_nowait()
                except queue.Empty:
                    return
                if cancelar.is_set():
                    fila.put((indice, "cancelado", None, "Cancelado"))
                    continue
                fila.put((indice, "andamento", None, "Em processamento..."))
                inicio = time.monotonic()
                codigo, ok, mensagem = chamador(timeout)
                duracao = f"{time.monotonic() - inicio:.1f}".replace(".", ",")
                if modo_todos and ok and mensagem == MENSAGEM_POR_CODIGO[200]:
                    # Canal que não devolve nada (ex.: Shopee, Magalu): deixa claro o que se sabe e o que não se sabe.
                    mensagem = (f"Importação executada pelo canal em {duracao} s. O canal não informa a quantidade "
                                "de pedidos importados; confira no painel")
                fila.put((indice, "ok" if ok else "erro", codigo, mensagem))

        # Threads "daemon": se a pessoa fechar o app no meio, nada fica rodando escondido.
        for _ in range(min(CHAMADAS_SIMULTANEAS, len(itens))):
            threading.Thread(target=trabalhar, daemon=True).start()
        self.after(100, self.receber_resultados)

    def parar(self):
        self.cancelar.set()
        self.botao_sincronizar.configure(text="Interrompendo...", state="disabled")
        self.mostrar_status("Os pedidos já enviados serão concluídos e os pedidos em fila serão cancelados.",
                            COR_ALERTA)

    def receber_resultados(self):
        if not self.winfo_exists():
            return
        mudou = False
        while True:
            try:
                indice, estado, codigo, mensagem = self.fila_resultados.get_nowait()
            except queue.Empty:
                break
            self.resultados[indice].update(estado=estado, codigo=codigo, mensagem=mensagem)
            self.reescrever_linha(indice)
            mudou = True
        if mudou:
            self.atualizar_resumo()

        pendentes = sum(r["estado"] in ("fila", "andamento") for r in self.resultados)
        if pendentes:
            self.after(100, self.receber_resultados)
        else:
            self.finalizar()

    def finalizar(self):
        self.rodando = False
        self.botao_sincronizar.configure(state="normal", fg_color=COR_VERDE, hover_color=COR_VERDE_ESCURO,
                                         image=self.imagem_glifo(ICONE["sync"], "white"))
        self.travar_controles()
        self.mostrar_rota()
        erros = [r for r in self.resultados if r["estado"] == "erro"]
        oks = sum(r["estado"] == "ok" for r in self.resultados)
        cancelados = sum(r["estado"] == "cancelado" for r in self.resultados)
        self.botao_copiar_erros.configure(state="normal" if erros else "disabled")
        if erros:
            self.mostrar_status(f"Concluído: {oks} com sucesso, {len(erros)} com erro"
                                + (f", {cancelados} cancelado(s)" if cancelados else "") + ".", COR_ALERTA)
        elif cancelados:
            self.mostrar_status(f"Interrompido: {oks} com sucesso, {cancelados} cancelado(s).", COR_ALERTA)
        else:
            self.mostrar_status(f"✓ Concluído: {oks} com sucesso, nenhum erro.", COR_SUCESSO)

    # ---------- Caixa de resultado ----------

    ICONES = {"fila": "·", "andamento": "…", "ok": "✓", "erro": "✕", "cancelado": "–"}

    def mostrar_introducao_resultado(self):
        self.escrever_resultado([("O retorno de cada pedido será exibido neste quadro.\n\n"
                                  "Verde: o canal aceitou. Vermelho: o canal recusou e informou o motivo.", "info")])

    def linha_resultado(self, indice):
        r = self.resultados[indice]
        codigo = str(r.get("codigo") or "").rjust(3)
        mensagem = r.get("mensagem") or ("Aguardando" if r["estado"] == "fila" else "")
        return f"{self.ICONES[r['estado']]} {r['pedido']:<{self.largura_pedido}}  {codigo}  {mensagem}"

    def escrever_resultado(self, linhas):
        caixa = self.text_resultado
        caixa.configure(state="normal")
        caixa.delete("1.0", "end")
        for numero, (texto, tag) in enumerate(linhas):
            caixa.insert("end", ("\n" if numero else "") + texto, tag)
        caixa.configure(state="disabled")

    def reescrever_linha(self, indice):
        r = self.resultados[indice]
        tag = {"ok": "ok", "erro": "erro", "andamento": "andamento"}.get(r["estado"], "fila")
        caixa = self.text_resultado
        caixa.configure(state="normal")
        caixa.delete(f"{indice + 1}.0", f"{indice + 1}.end")
        caixa.insert(f"{indice + 1}.0", self.linha_resultado(indice), tag)
        caixa.configure(state="disabled")
        if r["estado"] == "andamento":
            caixa.see(f"{indice + 1}.0")

    def atualizar_resumo(self):
        contagem = {estado: 0 for estado in self.ICONES}
        for r in self.resultados:
            contagem[r["estado"]] += 1
        partes = [f"✓ {contagem['ok']}", f"✕ {contagem['erro']}"]
        restantes = contagem["fila"] + contagem["andamento"]
        if restantes:
            partes.append(f"{restantes} pendente{'s' if restantes > 1 else ''}")
        if contagem["cancelado"]:
            partes.append(f"{contagem['cancelado']} cancelado(s)")
        cor = COR_ERRO if contagem["erro"] else (COR_SUCESSO if contagem["ok"] else COR_TEXTO_FRACO)
        self.label_resumo.configure(text="   ".join(partes), text_color=cor)
        if self.rodando:
            feitos = len(self.resultados) - restantes
            self.mostrar_status(f"Processando {feitos} de {len(self.resultados)}...", COR_ANDAMENTO)

    def copiar_erros(self):
        erros = [r["pedido"] for r in self.resultados if r["estado"] == "erro"]
        if not erros:
            return
        self.clipboard_clear()
        self.clipboard_append("\n".join(erros))
        self.mostrar_status(f"{len(erros)} pedido(s) com erro copiado(s). Cole-os no quadro de pedidos "
                            "para uma nova tentativa.", COR_ANDAMENTO)

    def abrir_resultado_no_navegador(self, event=None):
        linha = int(self.text_resultado.index(f"@{event.x},{event.y}").split(".")[0]) - 1 if event else -1
        if 0 <= linha < len(self.urls_resultado) and self.urls_resultado[linha]:
            webbrowser.open_new_tab(self.urls_resultado[linha])
        return "break"
