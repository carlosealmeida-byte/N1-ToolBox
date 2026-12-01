"""Página "Consultas": chamadas prontas às APIs dos canais (estilo Postman), com resumo para o N2.

Credenciais: digitadas na hora, com máscara; nunca vão para disco. Com "Manter o token até fechar o app",
ficam só na memória desta execução, separadas por canal.
"""

import json
import queue
import threading
import webbrowser
from urllib.request import Request, urlopen

import customtkinter as ctk

from tkinter import messagebox

from ..core.consultas import (
    CANAIS_CONSULTA,
    consultas_do_canal,
    descrever_alteracao,
    executar,
    filtrar_consultas,
    ler_config_consultas,
    montar_requisicao,
)
from .imagens import gerar_icone_canal
from .tema import (
    COR_ALERTA,
    COR_BORDA,
    COR_BORDA_FORTE,
    COR_CARTAO,
    COR_ERRO,
    COR_FAIXA,
    COR_PAINEL,
    COR_PAINEL_BORDA,
    COR_PILULA_BORDA,
    COR_PILULA_HOVER,
    COR_PLACEHOLDER,
    COR_SUCESSO,
    COR_TEXTO,
    COR_TEXTO_FRACO,
    COR_TEXTO_MEDIO,
    COR_VERDE,
    COR_VERDE_CLARO,
    COR_VERDE_ESCURO,
    FONTE,
    FONTE_ICONE,
    ICONE,
)

COR_ERRO_HOVER = ("#b91c1c", "#b91c1c")
COR_AVISO_FUNDO = ("#fff7e6", "#2b2414")
COR_AVISO_TEXTO = ("#8a5300", "#f5c36b")
NOME_CURTO_CONSULTA = {"Magazine Luiza": "Magalu"}
MAX_MINIATURAS = 8


class PaginaConsultas(ctk.CTkFrame):
    def __init__(self, pai, app):
        super().__init__(pai, fg_color=COR_CARTAO, corner_radius=18, border_width=1, border_color=COR_BORDA)
        self.app = app
        self.config_consultas = ler_config_consultas()
        self.tokens_sessao = {}       # (canal, chave) -> valor; só em memória
        self.canal = CANAIS_CONSULTA[0]
        self.consulta = None
        self.entradas = {}
        self.fila = queue.Queue()
        self.ocupado = False
        self.miniaturas = []          # mantém as imagens vivas
        self.miniaturas_pendentes = 0
        self.json_atual = ""
        self.resumo_atual = ""

        self.grid_columnconfigure(0, weight=1)
        self.grid_rowconfigure(2, weight=1)
        topo = ctk.CTkFrame(self, fg_color="transparent")
        topo.grid(row=0, column=0, sticky="ew", padx=28, pady=(16, 0))
        ctk.CTkLabel(topo, text="Consultas de API", font=(FONTE, 20, "bold"), text_color=COR_TEXTO,
                     height=28).pack(anchor="w")
        ctk.CTkLabel(topo, text="Consulte pedidos, produtos e imagens direto nas APIs dos canais e da Plugg.to, "
                                "sem precisar do Postman.", font=(FONTE, 12), text_color=COR_TEXTO_FRACO,
                     height=18).pack(anchor="w")

        self.faixa = ctk.CTkFrame(self, fg_color=COR_FAIXA, corner_radius=24, border_width=1, border_color=COR_BORDA)
        self.faixa.grid(row=1, column=0, sticky="ew", padx=24, pady=(12, 0))
        self.abas = {}
        for coluna, canal in enumerate(CANAIS_CONSULTA):
            self.faixa.grid_columnconfigure(coluna, weight=1)
            nome = NOME_CURTO_CONSULTA.get(canal, canal)
            aba = ctk.CTkButton(self.faixa, text=nome, image=self.app.icone_canal(canal), compound="left",
                                width=app.largura_pilula(nome), height=36, corner_radius=18, border_width=1,
                                font=(FONTE, 12), command=lambda c=canal: self.escolher_canal(c))
            aba.grid(row=0, column=coluna, padx=(6 if coluna == 0 else 2, 6 if coluna == len(CANAIS_CONSULTA) - 1 else 2),
                     pady=6)
            app.mao(aba)
            self.abas[canal] = aba

        corpo = ctk.CTkFrame(self, fg_color="transparent")
        corpo.grid(row=2, column=0, sticky="nsew", padx=24, pady=(12, 16))
        corpo.grid_columnconfigure(0, weight=2, uniform="colunas")
        corpo.grid_columnconfigure(2, weight=3, uniform="colunas")
        corpo.grid_rowconfigure(0, weight=1)
        self.corpo = corpo
        esquerda = ctk.CTkFrame(corpo, fg_color="transparent")
        esquerda.grid(row=0, column=0, sticky="nsew", padx=(4, 20))
        self.montar_formulario(esquerda)
        ctk.CTkFrame(corpo, fg_color=COR_BORDA, width=1, corner_radius=0).grid(row=0, column=1, sticky="ns")
        direita = ctk.CTkFrame(corpo, fg_color=COR_PAINEL, corner_radius=16, border_width=1,
                               border_color=COR_PAINEL_BORDA)
        direita.grid(row=0, column=2, sticky="nsew", padx=(20, 0))
        self.montar_resultado(direita)
        self.escolher_canal(self.canal)

    # ---------- Formulário ----------

    def montar_formulario(self, pai):
        pai.grid_columnconfigure(0, weight=1)
        pai.grid_rowconfigure(1, weight=1)
        cabeca = ctk.CTkFrame(pai, fg_color="transparent")
        cabeca.grid(row=0, column=0, sticky="ew")
        cabeca.grid_columnconfigure(1, weight=1)
        ctk.CTkLabel(cabeca, text="Consulta", font=(FONTE, 13, "bold"), text_color=COR_TEXTO, height=20,
                     anchor="w").grid(row=0, column=0, sticky="w", padx=(0, 12))
        self.busca = ctk.CTkEntry(cabeca, height=28, corner_radius=14, font=(FONTE, 11), fg_color=COR_CARTAO,
                                  border_width=1, border_color=COR_BORDA_FORTE, text_color=COR_TEXTO,
                                  placeholder_text="Buscar consulta (ex.: campanha, etiqueta, estoque)",
                                  placeholder_text_color=COR_PLACEHOLDER)
        self.busca.grid(row=0, column=1, sticky="ew")
        self.busca.bind("<KeyRelease>", lambda e: self.desenhar_lista())
        self.lista = ctk.CTkScrollableFrame(pai, height=96, fg_color=COR_FAIXA, corner_radius=10, border_width=1,
                                            border_color=COR_BORDA)
        self.lista.grid(row=1, column=0, sticky="nsew", pady=(6, 8))
        self.lista.grid_columnconfigure(0, weight=1)
        self.botoes_consulta = {}

        self.descricao = ctk.CTkLabel(pai, text="", font=(FONTE, 11), text_color=COR_TEXTO_FRACO, anchor="w",
                                      justify="left", wraplength=360)
        self.descricao.grid(row=2, column=0, sticky="ew")
        self.aviso = ctk.CTkFrame(pai, fg_color=COR_AVISO_FUNDO, corner_radius=10)
        ctk.CTkLabel(self.aviso, text=ICONE["info"], font=(FONTE_ICONE, 13), text_color=COR_AVISO_TEXTO,
                     width=16).pack(side="left", padx=(12, 8), pady=8, anchor="n")
        self.texto_aviso = ctk.CTkLabel(self.aviso, text="", font=(FONTE, 11), text_color=COR_AVISO_TEXTO,
                                        justify="left", anchor="w", wraplength=320)
        self.texto_aviso.pack(side="left", fill="x", expand=True, padx=(0, 12), pady=8)

        self.campos = ctk.CTkFrame(pai, fg_color="transparent")
        self.campos.grid(row=4, column=0, sticky="ew", pady=(8, 0))
        self.campos.grid_columnconfigure(1, weight=1)
        self.manter = ctk.CTkCheckBox(pai, text="Manter o token até fechar o app (não é salvo em disco)",
                                      font=(FONTE, 11), text_color=COR_TEXTO_MEDIO, checkbox_width=18,
                                      checkbox_height=18, fg_color=COR_VERDE, hover_color=COR_VERDE_ESCURO,
                                      command=self.ao_mudar_manter)
        self.manter.grid(row=5, column=0, sticky="w", pady=(6, 0))

        acoes = ctk.CTkFrame(pai, fg_color="transparent")
        acoes.grid(row=6, column=0, sticky="ew", pady=(10, 0))
        acoes.grid_columnconfigure(0, weight=1)
        self.botao_consultar = ctk.CTkButton(
            acoes, text="Consultar", height=40, corner_radius=10, font=(FONTE, 14, "bold"), fg_color=COR_VERDE,
            hover_color=COR_VERDE_ESCURO, text_color="white",
            image=self.app.imagem_glifo(ICONE["consultas"], "white"), compound="left", command=self.consultar)
        self.botao_consultar.grid(row=0, column=0, sticky="ew")
        limpar = ctk.CTkButton(acoes, text="Limpar", width=110, height=40, corner_radius=10, font=(FONTE, 13),
                               fg_color=COR_CARTAO, hover_color=COR_FAIXA, border_width=1, border_color=COR_BORDA_FORTE,
                               text_color=COR_TEXTO, image=self.app.imagem_glifo(ICONE["lixeira"], COR_TEXTO),
                               compound="left", command=self.limpar)
        limpar.grid(row=0, column=1, padx=(10, 0))
        self.app.mao(self.botao_consultar, limpar)

    def escolher_canal(self, canal):
        if self.ocupado:
            return
        self.guardar_tokens()
        self.canal = canal
        for nome, aba in self.abas.items():
            sel = nome == canal
            aba.configure(fg_color=COR_VERDE_CLARO if sel else COR_FAIXA,
                          hover_color=COR_VERDE_CLARO if sel else COR_PILULA_HOVER,
                          border_color=COR_PILULA_BORDA if sel else COR_FAIXA,
                          text_color=COR_VERDE_ESCURO if sel else COR_TEXTO)
        self.busca.delete(0, "end")
        self.consulta = None
        self.desenhar_lista()
        self.escolher_consulta(consultas_do_canal(canal)[0])

    def desenhar_lista(self):
        """Lista de consultas do canal, filtrada pela busca (nome ou descrição)."""
        for filho in self.lista.winfo_children():
            filho.destroy()
        self.botoes_consulta = {}
        visiveis = filtrar_consultas(consultas_do_canal(self.canal), self.busca.get())
        if not visiveis:
            ctk.CTkLabel(self.lista, text="Nenhuma consulta encontrada.", font=(FONTE, 11),
                         text_color=COR_TEXTO_FRACO).grid(row=0, column=0, sticky="w", padx=10, pady=6)
        for linha, consulta in enumerate(visiveis):
            selecionada = self.consulta is not None and consulta.id == self.consulta.id
            botao = ctk.CTkButton(self.lista, text=consulta.nome, anchor="w", height=30, corner_radius=8,
                                  font=(FONTE, 12, "bold") if selecionada else (FONTE, 12),
                                  fg_color=COR_VERDE_CLARO if selecionada else "transparent",
                                  hover_color=COR_PILULA_HOVER,
                                  text_color=COR_VERDE_ESCURO if selecionada else COR_TEXTO,
                                  command=lambda c=consulta: self.escolher_consulta(c))
            botao.grid(row=linha, column=0, sticky="ew", padx=4, pady=1)
            self.app.mao(botao)
            self.botoes_consulta[consulta.id] = botao
        self.lista._parent_canvas.yview_moveto(0)

    def escolher_consulta(self, consulta):
        if self.ocupado:
            return
        self.guardar_tokens()
        anterior = {k: e.get() for k, e in self.entradas.items()}
        self.consulta = consulta
        for cid, botao in self.botoes_consulta.items():
            sel = cid == consulta.id
            botao.configure(fg_color=COR_VERDE_CLARO if sel else "transparent",
                            text_color=COR_VERDE_ESCURO if sel else COR_TEXTO,
                            font=(FONTE, 12, "bold") if sel else (FONTE, 12))
        self.descricao.configure(text=consulta.descricao)
        self.estilizar_botao_principal()
        if consulta.aviso:
            self.texto_aviso.configure(text=consulta.aviso)
            self.aviso.grid(row=3, column=0, sticky="ew", pady=(8, 0))
        else:
            self.aviso.grid_remove()

        for filho in self.campos.winfo_children():
            filho.destroy()
        self.entradas = {}
        for linha, campo in enumerate(consulta.campos):
            ctk.CTkLabel(self.campos, text=campo.rotulo, font=(FONTE, 12), text_color=COR_TEXTO, anchor="w",
                         width=118).grid(row=linha, column=0, sticky="w", pady=3)
            entrada = ctk.CTkEntry(self.campos, height=32, corner_radius=8, font=(FONTE, 12), fg_color=COR_CARTAO,
                                   border_width=1, border_color=COR_BORDA_FORTE, text_color=COR_TEXTO,
                                   placeholder_text=campo.dica, placeholder_text_color=COR_PLACEHOLDER,
                                   show="•" if campo.segredo else "")
            entrada.grid(row=linha, column=1, sticky="ew", pady=3)
            entrada.bind("<Return>", lambda e: self.consultar())
            valor = (anterior.get(campo.chave) if not campo.segredo else None) \
                or self.tokens_sessao.get((consulta.canal, campo.chave)) \
                or (self.config_consultas.get(campo.padrao_config) if campo.padrao_config else "")
            if campo.segredo and not valor:
                valor = anterior.get(campo.chave) if self.manter.get() else ""
            if valor:
                entrada.insert(0, valor)
            if campo.segredo:
                olho = ctk.CTkButton(self.campos, text=ICONE["olho"], width=32, height=32, corner_radius=8,
                                     font=(FONTE_ICONE, 13), fg_color=COR_CARTAO, hover_color=COR_FAIXA,
                                     border_width=1, border_color=COR_BORDA_FORTE, text_color=COR_TEXTO_FRACO,
                                     command=lambda e=entrada: e.configure(show="" if e.cget("show") else "•"))
                olho.grid(row=linha, column=2, padx=(6, 0), pady=3)
                self.app.mao(olho)
            self.entradas[campo.chave] = entrada

    def estilizar_botao_principal(self):
        """Consultas que alteram dados ficam com o botão vermelho e outro texto, para não haver engano."""
        if self.consulta and self.consulta.altera_dados:
            self.botao_consultar.configure(text="Enviar alteração", fg_color=COR_ERRO, hover_color=COR_ERRO_HOVER,
                                           state="normal")
        else:
            self.botao_consultar.configure(text="Consultar", fg_color=COR_VERDE, hover_color=COR_VERDE_ESCURO,
                                           state="normal")

    def ao_mudar_manter(self):
        if not self.manter.get():
            self.tokens_sessao.clear()
        else:
            self.guardar_tokens()

    def guardar_tokens(self):
        """Com "manter" marcado, guarda os campos secretos na memória (por canal) ao trocar de consulta."""
        if not self.consulta or not self.manter.get():
            return
        for campo in self.consulta.campos:
            if campo.segredo and campo.chave in self.entradas:
                valor = self.entradas[campo.chave].get().strip()
                if valor:
                    self.tokens_sessao[(self.consulta.canal, campo.chave)] = valor

    def limpar(self):
        if self.ocupado:
            return
        for entrada in self.entradas.values():
            entrada.delete(0, "end")
        self.tokens_sessao.clear()
        self.mostrar_vazio()

    # ---------- Resultado ----------

    def montar_resultado(self, pai):
        pai.grid_columnconfigure(0, weight=1)
        pai.grid_rowconfigure(2, weight=1)
        topo = ctk.CTkFrame(pai, fg_color="transparent")
        topo.grid(row=0, column=0, sticky="ew", padx=16, pady=(14, 4))
        ctk.CTkLabel(topo, text="Resultado", font=(FONTE, 16, "bold"), text_color=COR_TEXTO, height=24).pack(side="left")
        self.selo = ctk.CTkLabel(topo, text="", font=(FONTE, 11, "bold"), height=22, corner_radius=11,
                                 text_color="white", fg_color=COR_PAINEL)
        self.selo.pack(side="left", padx=(10, 0))
        self.vista = ctk.CTkSegmentedButton(topo, values=["Resumo", "JSON"], command=self.trocar_vista,
                                            font=(FONTE, 11, "bold"), height=26, selected_color=COR_VERDE,
                                            selected_hover_color=COR_VERDE_ESCURO)
        self.vista.set("Resumo")
        self.vista.pack(side="right")
        self.mensagem = ctk.CTkLabel(pai, text="", font=(FONTE, 11), text_color=COR_TEXTO_FRACO, anchor="w",
                                     justify="left", wraplength=520)
        self.mensagem.grid(row=1, column=0, sticky="ew", padx=16)

        self.texto = ctk.CTkTextbox(pai, height=150, corner_radius=10, font=("Consolas", 11), fg_color=COR_CARTAO,
                                    border_width=1, border_color=COR_PAINEL_BORDA, text_color=COR_TEXTO, wrap="word")
        self.texto.grid(row=2, column=0, sticky="nsew", padx=16, pady=(6, 0))
        self.galeria = ctk.CTkFrame(pai, fg_color="transparent", height=10)
        self.galeria.grid(row=3, column=0, sticky="ew", padx=16, pady=(6, 0))

        base = ctk.CTkFrame(pai, fg_color="transparent")
        base.grid(row=4, column=0, sticky="ew", padx=16, pady=(8, 14))
        estilo = dict(height=30, corner_radius=8, font=(FONTE, 11), fg_color=COR_CARTAO, hover_color=COR_FAIXA,
                      border_width=1, border_color=COR_BORDA_FORTE, text_color=COR_TEXTO,
                      text_color_disabled=COR_PLACEHOLDER, compound="left",
                      image=self.app.imagem_glifo(ICONE["copiar"], COR_TEXTO, 14))
        self.copiar_resumo = ctk.CTkButton(base, text="Copiar resumo", width=130, state="disabled",
                                           command=lambda: self.copiar(self.resumo_atual, "Resumo"), **estilo)
        self.copiar_resumo.pack(side="left")
        self.copiar_json = ctk.CTkButton(base, text="Copiar JSON", width=120, state="disabled",
                                         command=lambda: self.copiar(self.json_atual, "JSON"), **estilo)
        self.copiar_json.pack(side="left", padx=(8, 0))
        self.app.mao(self.copiar_resumo, self.copiar_json)
        self.mostrar_vazio()

    def escrever(self, texto):
        self.texto.configure(state="normal")
        self.texto.delete("1.0", "end")
        self.texto.insert("1.0", texto)
        self.texto.configure(state="disabled")

    def mostrar_vazio(self):
        self.json_atual = self.resumo_atual = ""
        self.selo.configure(text="", fg_color=COR_PAINEL)
        self.mensagem.configure(text="Escolha a consulta, preencha os campos e clique em Consultar.",
                                text_color=COR_TEXTO_FRACO)
        self.escrever("O resumo traz os campos mais úteis para o atendimento. "
                      "A resposta completa fica na aba JSON.")
        self.copiar_resumo.configure(state="disabled")
        self.copiar_json.configure(state="disabled")
        self.limpar_galeria()

    def trocar_vista(self, _valor=None):
        self.escrever(self.json_atual if self.vista.get() == "JSON" else self.resumo_atual or "Sem resumo.")

    def copiar(self, texto, nome):
        if texto:
            self.app.clipboard_clear()
            self.app.clipboard_append(texto)
            self.mensagem.configure(text=f"{nome} copiado para a área de transferência.", text_color=COR_SUCESSO)

    # ---------- Execução ----------

    def consultar(self):
        if self.ocupado or not self.consulta:
            return
        valores = {k: e.get() for k, e in self.entradas.items()}
        try:
            montar_requisicao(self.consulta, valores)  # confere os campos antes de chamar a API
        except ValueError as erro:
            self.selo.configure(text="", fg_color=COR_PAINEL)
            self.mensagem.configure(text=str(erro), text_color=COR_ALERTA)
            return
        if self.consulta.altera_dados and not messagebox.askyesno(
                "Confirmar alteração", descrever_alteracao(self.consulta, valores), icon="warning", default="no",
                parent=self.app):
            self.mensagem.configure(text="Alteração cancelada. Nada foi enviado.", text_color=COR_TEXTO_FRACO)
            return
        self.guardar_tokens()
        self.ocupado = True
        self.botao_consultar.configure(text="Consultando...", state="disabled")
        self.selo.configure(text="  ...  ", fg_color=COR_PLACEHOLDER)
        self.mensagem.configure(text=f"Consultando {self.consulta.canal}: {self.consulta.nome}...",
                                text_color=COR_TEXTO_FRACO)
        self.limpar_galeria()
        consulta = self.consulta

        def trabalhar():
            try:
                self.fila.put(("resultado", executar(consulta, valores)))
            except ValueError as erro:
                self.fila.put(("erro", str(erro)))
            except Exception as erro:
                self.fila.put(("erro", f"Falha inesperada: {erro}"))

        threading.Thread(target=trabalhar, daemon=True).start()
        self.after(100, self.receber)

    def receber(self):
        try:
            tipo, valor = self.fila.get_nowait()
        except queue.Empty:
            if self.winfo_exists() and (self.ocupado or self.miniaturas_pendentes):
                self.after(100, self.receber)
            return
        if tipo == "miniatura":
            self.miniaturas_pendentes -= 1
            self.adicionar_miniatura(*valor)
            if self.miniaturas_pendentes:
                self.after(100, self.receber)
            return
        self.ocupado = False
        self.estilizar_botao_principal()
        if tipo == "erro":
            self.selo.configure(text="", fg_color=COR_PAINEL)
            self.mensagem.configure(text=valor, text_color=COR_ALERTA)
            return
        r = valor
        cor = COR_SUCESSO if r.ok else COR_ERRO
        self.selo.configure(text=f"  {r.codigo or 'sem resposta'}  ", fg_color=cor)
        tempo = f"{r.segundos:.1f}".replace(".", ",")
        self.mensagem.configure(text=f"{r.mensagem}  ({tempo} s)", text_color=cor)
        self.json_atual = (json.dumps(r.dados, ensure_ascii=False, indent=2)[:300_000] if r.dados is not None
                           else r.texto)
        linhas = [f"{rotulo}: {valor}" for rotulo, valor in r.resumo]
        if r.imagens:
            linhas.append(f"Imagens encontradas: {len(r.imagens)}")
            linhas += [f"  {url}" for url in r.imagens]
        self.resumo_atual = "\n".join(linhas) if linhas else ("" if r.ok else r.mensagem)
        self.trocar_vista()
        self.copiar_resumo.configure(state="normal" if self.resumo_atual else "disabled")
        self.copiar_json.configure(state="normal" if self.json_atual else "disabled")
        if r.imagens:
            self.carregar_miniaturas(r.imagens[:MAX_MINIATURAS])
        if r.arquivo:
            self.app.abrir_arquivo(r.arquivo)  # ex.: etiqueta em PDF abre no leitor padrão

    # ---------- Miniaturas das imagens ----------

    def limpar_galeria(self):
        for filho in self.galeria.winfo_children():
            filho.destroy()
        self.miniaturas = []

    def carregar_miniaturas(self, urls):
        self.miniaturas_pendentes = len(urls)
        self.after(100, self.receber)

        def baixar():
            from io import BytesIO
            from PIL import Image
            for url in urls:
                try:
                    with urlopen(Request(url, headers={"User-Agent": "SyncHub"}), timeout=8) as resposta:
                        img = Image.open(BytesIO(resposta.read(4_000_000))).convert("RGBA")
                    img.thumbnail((128, 128))
                    self.fila.put(("miniatura", (url, img)))
                except Exception:
                    self.fila.put(("miniatura", (url, None)))

        threading.Thread(target=baixar, daemon=True).start()

    def adicionar_miniatura(self, url, img):
        if img is None:
            img = gerar_icone_canal("?", 64)
        imagem = ctk.CTkImage(light_image=img, size=(64, 64 * img.height // max(1, img.width)))
        self.miniaturas.append(imagem)
        botao = ctk.CTkButton(self.galeria, text="", image=imagem, width=70, height=70, corner_radius=8,
                              fg_color=COR_CARTAO, hover_color=COR_VERDE_CLARO, border_width=1,
                              border_color=COR_PAINEL_BORDA, command=lambda: webbrowser.open_new_tab(url))
        botao.pack(side="left", padx=(0, 6))
        self.app.mao(botao)
