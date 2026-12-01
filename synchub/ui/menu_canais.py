"""Lista suspensa de canais: janela própria com cantos arredondados, logo de cada canal e destaque do escolhido.

Substitui o menu padrão do Windows (tk.Menu), que não permite cantos arredondados nem cores por item.
"""

import ctypes
import time
import tkinter as tk

import customtkinter as ctk

from .tema import (
    COR_BORDA_FORTE,
    COR_CARTAO,
    COR_PILULA_HOVER,
    COR_PLACEHOLDER,
    COR_TEXTO,
    COR_VERDE_CLARO,
    COR_VERDE_ESCURO,
    FONTE,
    FONTE_ICONE,
    ICONE,
)

LARGURA_MINIMA = 250
ESPACO_ANCORA = 6  # distância entre o campo e a lista


class MenuCanais(tk.Toplevel):
    def __init__(self, app, ancora, canais, atual, ao_escolher):
        super().__init__(app)
        self.withdraw()
        self.overrideredirect(True)  # sem barra de título: só a lista
        self.app = app
        self.ancora = ancora
        self.ao_escolher = ao_escolher
        self.fechado_em = None
        cor = app.cor_atual
        self.configure(bg=cor(COR_CARTAO))
        self.attributes("-topmost", True)

        corpo = ctk.CTkFrame(self, fg_color=COR_CARTAO, corner_radius=0)
        corpo.pack(fill="both", expand=True, padx=6, pady=(4, 6))
        ctk.CTkLabel(corpo, text="CANAIS", font=(FONTE, 9, "bold"), text_color=COR_PLACEHOLDER, height=20,
                     anchor="w").pack(fill="x", padx=10, pady=(2, 0))
        for canal in canais:
            self.item(corpo, canal, canal == atual)

        self.posicionar()
        self.arredondar()
        self.bind("<Escape>", lambda event: self.fechar())
        self.bind("<FocusOut>", lambda event: self.after(60, self.fechar_se_perdeu_foco))
        self.attributes("-alpha", 0.0)
        self.deiconify()
        self.focus_force()
        self.surgir(0)

    def item(self, pai, canal, selecionado):
        botao = ctk.CTkButton(
            pai, text=f"  {canal}", image=self.app.icone_canal(canal, 22), compound="left", anchor="w",
            height=34, corner_radius=8, font=(FONTE, 12, "bold") if selecionado else (FONTE, 12),
            fg_color=COR_VERDE_CLARO if selecionado else "transparent",
            hover_color=COR_VERDE_CLARO if selecionado else COR_PILULA_HOVER,
            text_color=COR_VERDE_ESCURO if selecionado else COR_TEXTO,
            command=lambda: self.escolher(canal))
        botao.pack(fill="x", pady=1)
        botao.configure(cursor="hand2")
        if selecionado:  # marca de "selecionado" à direita
            marca = ctk.CTkLabel(botao, text=ICONE["check"], font=(FONTE_ICONE, 12), width=16, height=16,
                                 text_color=COR_VERDE_ESCURO, fg_color=COR_VERDE_CLARO)
            marca.place(relx=1.0, rely=0.5, x=-12, anchor="e")
            marca.bind("<Button-1>", lambda event: self.escolher(canal))

    def posicionar(self):
        """Abre logo abaixo do campo, com a mesma largura; se não couber embaixo, abre acima."""
        self.update_idletasks()
        e = self.app.escala()
        largura = max(self.ancora.winfo_width(), round(LARGURA_MINIMA * e))
        altura = self.winfo_reqheight()
        x = self.ancora.winfo_rootx()
        y = self.ancora.winfo_rooty() + self.ancora.winfo_height() + round(ESPACO_ANCORA * e)
        area = self.app.area_util()
        if area and y + altura > area[3]:
            y = self.ancora.winfo_rooty() - altura - round(ESPACO_ANCORA * e)
        self.geometry(f"{largura}x{altura}+{x}+{y}")

    def arredondar(self):
        """Windows 11: cantos arredondados e borda fina na cor do tema (no Windows 10 fica com cantos retos)."""
        try:
            self.update_idletasks()
            hwnd = ctypes.windll.user32.GetParent(self.winfo_id()) or self.winfo_id()
            dwm = ctypes.windll.dwmapi
            canto = ctypes.c_int(2)  # DWMWCP_ROUND
            dwm.DwmSetWindowAttribute(hwnd, 33, ctypes.byref(canto), ctypes.sizeof(canto))
            r, g, b = (int(self.app.cor_atual(COR_BORDA_FORTE)[i:i + 2], 16) for i in (1, 3, 5))
            borda = ctypes.c_uint(r | (g << 8) | (b << 16))  # COLORREF = 0x00BBGGRR
            dwm.DwmSetWindowAttribute(hwnd, 34, ctypes.byref(borda), ctypes.sizeof(borda))
        except Exception:
            pass

    def surgir(self, passo):
        """Aparece com um fade rápido (4 etapas, ~60 ms)."""
        if not self.winfo_exists():
            return
        self.attributes("-alpha", min(1.0, (passo + 1) / 4))
        if passo < 3:
            self.after(15, self.surgir, passo + 1)

    def escolher(self, canal):
        self.fechar()
        self.ao_escolher(canal)

    def fechar_se_perdeu_foco(self):
        if not self.winfo_exists():
            return
        foco = self.focus_get()
        if foco is None or not str(foco).startswith(str(self)):
            self.fechar()

    def fechar(self):
        if self.fechado_em is None:
            self.fechado_em = time.monotonic()
            self.destroy()

    def recem_fechado(self, ancora):
        """True se a lista desta âncora acabou de fechar (clique no próprio campo para fechar a lista)."""
        return ancora is self.ancora and self.fechado_em is not None and time.monotonic() - self.fechado_em < 0.25
