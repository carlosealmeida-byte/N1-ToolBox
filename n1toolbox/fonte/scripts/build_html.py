"""Gera o N1 Toolbox como um único arquivo HTML (JS e CSS embutidos).

Uso: python scripts/build_html.py SAIDA.html [OUTRA_SAIDA.html ...]
Requer o Bun (bun build). Para desenvolvimento use `npm run dev` (Vite).
"""
import os, re, subprocess, sys, tempfile

raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(["bun", "build", "apps/web/src/main.tsx", "--outdir", tmp, "--minify",
                    "--define", 'process.env.NODE_ENV="production"'], cwd=raiz, check=True)
    css = open(os.path.join(tmp, "main.css"), encoding="utf-8").read()
    js = open(os.path.join(tmp, "main.js"), encoding="utf-8").read().replace("</script", "<\\/script")
tema = open(os.path.join(raiz, "apps/web/src/data/theme.ts"), encoding="utf-8").read()
default = re.search(r'DEFAULT_ACCENT = "(#[0-9a-fA-F]{6})"', tema).group(1)
prepaint = re.search(r"PREPAINT_SCRIPT = `(.*)`;", tema).group(1).replace("${DEFAULT_ACCENT}", default)
# Fontes do Console: Inter na interface, Space Grotesk nos títulos, JetBrains Mono em dados técnicos. Sem internet, cai para Segoe UI/Consolas.
FONTES = ('<link rel="preconnect" href="https://fonts.googleapis.com"/>'
          '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>'
          '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600'
          '&family=Space+Grotesk:wght@500;600&family=JetBrains+Mono:wght@400;500&display=swap"/>')
html = ('<!DOCTYPE html>\n<html lang="pt-BR"><head><meta charset="UTF-8"/>'
        '<meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>N1 Toolbox</title>'
        f'{FONTES}'
        f'<script>{prepaint}</script><style>{css}</style></head>'
        f'<body><div id="root"></div><script type="module">{js}</script></body></html>')
for destino in sys.argv[1:]:
    with open(destino, "w", encoding="utf-8") as f:
        f.write(html)
    print("gerado:", destino, f"({len(html) // 1024} KB)")
