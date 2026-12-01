"""Gera apps/web/src/data/channel-logos.ts com os ícones dos canais, usando o código do próprio SyncHub
(synchub/ui/imagens.py: gerar_icone_canal), para o visual ser idêntico.

Uso: python scripts/gerar_logos.py CAMINHO_DO_SYNCHUB
"""
import base64, io, os, sys

raiz_synchub = os.path.abspath(sys.argv[1])
sys.path.insert(0, raiz_synchub)
from PIL import ImageFont  # noqa: E402
from synchub.ui import imagens  # noqa: E402
from synchub.ui.tema import LOGO_POR_CANAL  # noqa: E402
from synchub.core.rotas import ROTAS_PADRAO  # noqa: E402
from synchub.core.consultas import CANAIS_CONSULTA  # noqa: E402

# Fora do Windows não há Segoe UI: usa uma fonte negrito equivalente para os selos de iniciais.
_truetype = ImageFont.truetype
def _fonte(nome, tamanho, *a, **k):
    try:
        return _truetype(nome, tamanho, *a, **k)
    except OSError:
        for alt in ("segoeuib.ttf", "DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
            try:
                return _truetype(alt, tamanho, *a, **k)
            except OSError:
                pass
        raise
ImageFont.truetype = _fonte

canais = list(dict.fromkeys(list(ROTAS_PADRAO) + list(CANAIS_CONSULTA) + list(LOGO_POR_CANAL)))
linhas = []
for canal in canais:
    img = imagens.gerar_icone_canal(canal, lado=80)
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    linhas.append(f'  {canal!r}: "data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}",')

app = imagens.gerar_icone_app(128)
buf = io.BytesIO(); app.save(buf, "PNG", optimize=True)
icone_app = f"data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}"

destino = os.path.join(os.path.dirname(__file__), "..", "apps", "web", "src", "data", "channel-logos.ts")
with open(destino, "w", encoding="utf-8") as f:
    f.write("// Gerado por scripts/gerar_logos.py a partir do SyncHub. Não editar à mão.\n")
    f.write("export const CHANNEL_LOGOS: Record<string, string> = {\n" + "\n".join(linhas).replace("'", '"') + "\n};\n")
    f.write(f'export const SYNCHUB_ICON = "{icone_app}";\n')
print(len(canais), "ícones:", ", ".join(canais))
