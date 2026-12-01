"""Imagens geradas com o Pillow: ícone do app, logos dos canais, cabeçalho e ícones auxiliares."""

import math
import os
import re

from ..caminhos import PASTA_LOGOS
from .tema import COR_CARTAO, COR_TEXTO, COR_VERDE, COR_VERDE_ESCURO, LOGO_POR_CANAL, SELO_CANAL


def _cor_por_nome(nome):
    paleta = ["#2563eb", "#7c3aed", "#db2777", "#ea580c", "#0d9488", "#4f46e5"]
    return paleta[sum(map(ord, nome)) % len(paleta)]


def _iniciais(nome):
    partes = [p for p in re.split(r"[\s()]+", nome) if p]
    return (partes[0][0] + (partes[1][0] if len(partes) > 1 else "")).upper() if partes else "?"


def _carregar_logo(caminho):
    """Abre o logo, recorta o espaço vazio em volta e centraliza num quadrado com margem."""
    from PIL import Image, ImageChops
    img = Image.open(caminho).convert("RGBA")
    canto = img.getpixel((1, 1))
    if canto[3] < 20:  # fundo transparente (ícone de app): recorta pelo contorno, sem margem extra
        caixa = img.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
        fundo, margem = (255, 255, 255, 255), 0.0
    else:  # fundo sólido: recorta pela diferença em relação à cor do canto
        diferenca = ImageChops.difference(img.convert("RGB"), Image.new("RGB", img.size, canto[:3])).convert("L")
        caixa = diferenca.point(lambda v: 255 if v > 40 else 0).getbbox()
        fundo, margem = canto, 0.16
    if caixa:
        img = img.crop(caixa)
    lado = int(max(img.size) * (1 + 2 * margem))
    quadro = Image.new("RGBA", (lado, lado), fundo)
    quadro.alpha_composite(img, ((lado - img.width) // 2, (lado - img.height) // 2))
    return quadro


def gerar_icone_canal(canal, lado=96):
    """Ícone quadrado de cantos arredondados: logo do arquivo ou selo com as iniciais."""
    from PIL import Image, ImageChops, ImageDraw, ImageFont
    img = None
    slug = LOGO_POR_CANAL.get(canal)
    caminho = os.path.join(PASTA_LOGOS, f"{slug}.png") if slug else None
    if caminho and os.path.exists(caminho):
        try:
            img = _carregar_logo(caminho).resize((lado, lado), Image.Resampling.LANCZOS)
        except Exception:
            img = None
    if img is None:
        cor_fundo, cor_texto, sigla = SELO_CANAL.get(canal, (_cor_por_nome(canal), "#ffffff", _iniciais(canal)))
        img = Image.new("RGBA", (lado, lado), cor_fundo)
        try:
            fonte = ImageFont.truetype("segoeuib.ttf", int(lado * (0.40 if len(sigla) > 1 else 0.52)))
        except OSError:
            fonte = ImageFont.load_default()
        ImageDraw.Draw(img).text((lado / 2, lado / 2), sigla, fill=cor_texto, font=fonte, anchor="mm")
    mascara = Image.new("L", (lado, lado), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, lado - 1, lado - 1), radius=int(lado * 0.24), fill=255)
    img.putalpha(ImageChops.multiply(img.getchannel("A"), mascara))
    return img


def gerar_glifo(glifo, cor, lado=64):
    """Desenha um ícone da fonte do Windows numa imagem (para usar dentro de botões)."""
    try:
        from PIL import Image, ImageDraw, ImageFont
        fonte = ImageFont.truetype("segmdl2.ttf", int(lado * 0.78))
    except Exception:
        return None
    img = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    ImageDraw.Draw(img).text((lado / 2, lado / 2), glifo, font=fonte, fill=cor, anchor="mm")
    return img


def _hex_rgb(cor):
    cor = cor.lstrip("#")
    return tuple(int(cor[i:i + 2], 16) for i in (0, 2, 4))


def _degrade_vertical(largura, altura, cor_topo, cor_base):
    from PIL import Image
    a, b = _hex_rgb(cor_topo), _hex_rgb(cor_base)
    faixa = Image.new("RGB", (1, altura))
    for y in range(altura):
        t = y / max(1, altura - 1)
        faixa.putpixel((0, y), tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return faixa.resize((largura, altura))


def gerar_selo_glifo(glifo, lado=64, cor_topo="#3cc761", cor_base="#15803d", grosso=False):
    """Glifo pintado com degradê verde (logo do SyncHub)."""
    from PIL import Image, ImageDraw, ImageFont
    mascara = Image.new("L", (lado, lado), 0)
    fonte = ImageFont.truetype("segmdl2.ttf", int(lado * 0.86))
    ImageDraw.Draw(mascara).text((lado / 2, lado / 2), glifo, font=fonte, fill=255, anchor="mm",
                                 stroke_width=max(1, lado // 26) if grosso else 0, stroke_fill=255)
    img = _degrade_vertical(lado, lado, cor_topo, cor_base).convert("RGBA")
    img.putalpha(mascara)
    return img


def gerar_icone_parar(lado=64, cor="#ffffff"):
    """Quadrado cheio de cantos arredondados (botão Interromper). O glifo de "stop" do Windows é vazado e
    fino demais: em 14-16 px some sobre o fundo vermelho."""
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    m = lado * 0.14
    ImageDraw.Draw(img).rounded_rectangle((m, m, lado - m, lado - m), radius=lado * 0.16, fill=cor)
    return img


def gerar_circulo(glifo, cor="#22a447", lado=64, cor_glifo="#ffffff", proporcao=0.5):
    """Círculo colorido com um ícone branco no meio (ícones do painel lateral)."""
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((0, 0, lado - 1, lado - 1), fill=cor)
    fonte = ImageFont.truetype("segmdl2.ttf", int(lado * proporcao))
    d.text((lado / 2, lado / 2), glifo, font=fonte, fill=cor_glifo, anchor="mm")
    return img


TITULO_CABECALHO = "SyncHub"
SUBTITULO_CABECALHO = "Pedidos, integrações e consultas dos marketplaces em um só lugar"
# Medidas do cabeçalho (em pontos da tela, antes da escala do Windows): margem, logo e espaço até o título.
CABECALHO_MARGEM, CABECALHO_LOGO, CABECALHO_ESPACO = 26, 58, 18


def largura_textos_cabecalho():
    """Quanto o logo + título + subtítulo ocupam a partir da borda esquerda do cabeçalho."""
    from PIL import ImageFont
    titulo = ImageFont.truetype("segoeuib.ttf", 26).getlength(TITULO_CABECALHO)
    subtitulo = ImageFont.truetype("segoeui.ttf", 13).getlength(SUBTITULO_CABECALHO)
    return CABECALHO_MARGEM + CABECALHO_LOGO + CABECALHO_ESPACO + max(titulo, subtitulo)


def gerar_cabecalho(largura, altura, escala=2, raio=16, escuro=False):
    """Faixa do topo: degradê verde suave, logo e título, com os cantos de cima arredondados."""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
    w, h = largura * escala, altura * escala
    inicio, fim = (_hex_rgb("#173a25"), _hex_rgb(COR_CARTAO[1])) if escuro else (_hex_rgb("#d9f1e0"),
                                                                             _hex_rgb("#ffffff"))
    linha = Image.new("RGB", (w, 1))
    for x in range(w):
        # O degradê termina na metade da largura: dali para a direita (onde fica o seletor de modo) o fundo já é
        # a cor do cartão, e os cantos do seletor nunca contrastam com o fundo, em qualquer largura de janela.
        t = min(1.0, x / (w * 0.5))
        t = t * t * (3 - 2 * t)
        linha.putpixel((x, 0), tuple(round(inicio[i] + (fim[i] - inicio[i]) * t) for i in range(3)))
    img = linha.resize((w, h)).convert("RGBA")

    # Manchas de luz desfocadas para dar profundidade.
    luz = Image.new("RGBA", (w, h), (255, 255, 255, 0))
    d = ImageDraw.Draw(luz)
    d.ellipse((int(w * 0.18), int(-h * 1.1), int(w * 0.55), int(h * 0.9)), fill=(255, 255, 255, 14 if escuro else 150))
    d.ellipse((int(-w * 0.08), int(h * 0.35), int(w * 0.22), int(h * 1.8)), fill=(34, 164, 71, 70) if escuro else (190, 232, 203, 140))
    img.alpha_composite(luz.filter(ImageFilter.GaussianBlur(28 * escala)))

    # Logo: ícone do app (hub de conexões) com sombra suave.
    lado = CABECALHO_LOGO * escala
    x0, y0 = CABECALHO_MARGEM * escala, (h - lado) // 2
    sombra = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(sombra).rounded_rectangle((x0, y0 + 4 * escala, x0 + lado, y0 + lado + 4 * escala),
                                             radius=16 * escala, fill=(21, 128, 61, 70))
    img.alpha_composite(sombra.filter(ImageFilter.GaussianBlur(6 * escala)))
    img.alpha_composite(gerar_icone_app(lado), (x0, y0))

    d = ImageDraw.Draw(img)
    tx = x0 + lado + CABECALHO_ESPACO * escala
    # "Sync" na cor do texto e "Hub" no verde da marca (mesmo verde dos botões; no claro, o tom mais escuro
    # da paleta, para manter contraste sobre o fundo verde-claro do cabeçalho).
    fonte_titulo = ImageFont.truetype("segoeuib.ttf", 26 * escala)
    parte1, parte2 = TITULO_CABECALHO[:4], TITULO_CABECALHO[4:]  # "Sync" + "Hub"
    d.text((tx, h // 2 + 2 * escala), parte1, font=fonte_titulo, fill=COR_TEXTO[1 if escuro else 0], anchor="ls")
    d.text((tx + fonte_titulo.getlength(parte1), h // 2 + 2 * escala), parte2, font=fonte_titulo,
           fill=COR_VERDE[1] if escuro else COR_VERDE_ESCURO[0], anchor="ls")
    d.text((tx, h // 2 + 10 * escala), SUBTITULO_CABECALHO,
           font=ImageFont.truetype("segoeui.ttf", 13 * escala), fill="#9ca3af" if escuro else "#4b5563", anchor="lt")

    mascara = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, w - 1, h + raio * escala), radius=raio * escala, fill=255)
    img.putalpha(ImageChops.multiply(img.getchannel("A"), mascara))
    return img


def gerar_icone_app(lado=256, cor_topo="#34c76a", cor_base="#128a4c"):
    """Ícone do SyncHub: quadrado arredondado em degradê verde com um hub (nó central ligado a 4 nós),
    representando a Plugg.to conectada aos marketplaces."""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter
    s = 4  # desenha 4x maior e reduz no fim: bordas suaves em qualquer tamanho
    L = lado * s
    a, b = _hex_rgb(cor_topo), _hex_rgb(cor_base)
    # Degradê diagonal (claro no canto de cima à esquerda).
    passo = Image.linear_gradient("L").resize((L, L))
    diagonal = Image.linear_gradient("L").rotate(90).resize((L, L))
    t = Image.blend(passo, Image.eval(diagonal, lambda v: 255 - v), 0.35)
    fundo = Image.composite(Image.new("RGB", (L, L), b), Image.new("RGB", (L, L), a), t)
    mascara = Image.new("L", (L, L), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, L - 1, L - 1), radius=int(L * 0.27), fill=255)
    img = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    img.paste(fundo, (0, 0), mascara)
    brilho = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    ImageDraw.Draw(brilho).ellipse((-L * 0.3, -L * 0.8, L * 1.3, L * 0.4), fill=(255, 255, 255, 40))
    brilho = brilho.filter(ImageFilter.GaussianBlur(L * 0.06))
    brilho.putalpha(ImageChops.multiply(brilho.getchannel("A"), mascara))
    img.alpha_composite(brilho)

    c = L / 2
    anel = Image.new("RGBA", (L, L), (0, 0, 0, 0))
    raio = L * 0.235
    ImageDraw.Draw(anel).ellipse((c - raio, c - raio, c + raio, c + raio), outline=(255, 255, 255, 85),
                                 width=int(L * 0.018))
    img.alpha_composite(anel)
    d = ImageDraw.Draw(img)
    for angulo in (45, 135, 225, 315):
        x = c + L * 0.29 * math.cos(math.radians(angulo))
        y = c + L * 0.29 * math.sin(math.radians(angulo))
        d.line((c, c, x, y), fill="white", width=int(L * 0.046))
        r = L * 0.066
        d.ellipse((x - r, y - r, x + r, y + r), fill="white")
    r = L * 0.13
    d.ellipse((c - r, c - r, c + r, c + r), fill="white")
    r = L * 0.055
    d.ellipse((c - r, c - r, c + r, c + r), fill=cor_base)
    return img.resize((lado, lado), Image.Resampling.LANCZOS)
