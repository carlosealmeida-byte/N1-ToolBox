# Gera dist/N1 Toolbox/ (pasta do app). Rodar a partir da raiz do repositório:
#   pyinstaller --noconfirm instalador/n1toolbox.spec
import os

raiz = os.path.abspath(".")

a = Analysis(
    [os.path.join(raiz, "instalador", "entrada.py")],
    pathex=[raiz],
    datas=[
        (os.path.join(raiz, "n1toolbox", "index.html"), "n1toolbox"),
        (os.path.join(raiz, "config"), "config"),
        (os.path.join(raiz, "extensao"), "extensao"),
        (os.path.join(raiz, "assets", "icone.ico"), "assets"),
    ],
    hiddenimports=["webview.platforms.edgechromium", "webview.platforms.winforms", "truststore"],
    excludes=["customtkinter", "tkinter", "PIL"],
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name="N1 Toolbox",
    icon=os.path.join(raiz, "assets", "icone.ico"),
    console=False,
    contents_directory=".",
)
coll = COLLECT(exe, a.binaries, a.datas, name="N1 Toolbox")
