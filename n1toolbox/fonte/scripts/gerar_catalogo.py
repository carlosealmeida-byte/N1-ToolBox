"""Gera apps/web/src/data/consultas-catalogo.ts com o catálogo de Consultas de API do SyncHub
(synchub/core/consultas.py), para as abas aparecerem mesmo antes de o motor responder.
Valores padrão de configuração local (config/consultas.json) NÃO são copiados.

Uso: python scripts/gerar_catalogo.py CAMINHO_DO_REPOSITORIO
"""
import json, os, sys

sys.path.insert(0, os.path.abspath(sys.argv[1]))
from synchub import ponte  # noqa: E402

cat = ponte.catalogo_consultas()
for c in cat["consultas"]:
    for f in c["campos"]:
        f["padrao"] = ""
destino = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "apps/web/src/data/consultas-catalogo.ts")
with open(destino, "w", encoding="utf-8") as f:
    f.write("// Gerado por scripts/gerar_catalogo.py a partir de synchub/core/consultas.py. Não edite à mão.\n")
    f.write('import type { Consulta } from "./synchub";\n\n')
    f.write("export const CATALOGO_PADRAO: { canais: string[]; consultas: Consulta[] } = ")
    f.write(json.dumps(cat, ensure_ascii=False, indent=1))
    f.write(";\n")
print("gerado:", destino, len(cat["consultas"]), "consultas")
