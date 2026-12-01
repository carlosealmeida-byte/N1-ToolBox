"""Gera apps/web/src/data/official-sheet-models.ts a partir dos modelos oficiais (.xlsx) da Plugg.to.

Regras aplicadas SOMENTE a partir do que está nos arquivos:
- Cabeçalho = texto exato da linha 1.
- "(*)" no cabeçalho = coluna obrigatória e célula obrigatória.
- Valores listados no próprio cabeçalho, como "( decrease, increase ou overwrite)", viram lista permitida.
Nenhum tipo de dado é presumido: as demais colunas aceitam qualquer texto até o responsável definir.

Uso: python scripts/gerar_modelos.py PASTA_COM_OS_XLSX
"""
import json, os, re, sys, unicodedata
import openpyxl

MODELOS = [  # (trecho do nome do arquivo, id, nome, descrição)
    ("planilha_de_produtos.xlsx", "produtos", "Produtos", "Cadastro e atualização de produtos e variações."),
    ("produtos_agrupados", "produtos-agrupados", "Produtos agrupados", "Produtos compostos por outros SKUs agrupados."),
    ("planilha_de_kits", "kits", "Kits", "Kits montados a partir de SKUs e quantidades."),
    ("tabela_de_estoque", "tabela-estoque", "Tabela de estoque", "Estoques por local (código, tipo, prioridade, quantidade, preço, prazo)."),
    ("tabela_de_precos", "tabela-precos", "Tabela de preços", "Preço, preço promocional e tabelas de preço por código."),
]

def lista_do_cabecalho(h):
    m = re.search(r"\(\s*([a-z_]+(?:\s*,\s*[a-z_]+)*\s+ou\s+[a-z_]+)\s*\)", h)
    if not m:
        return None
    return [v.strip() for v in re.split(r",|\bou\b", m.group(1)) if v.strip()]

pasta = sys.argv[1]
arquivos = os.listdir(pasta)
saida = []
for trecho, mid, nome, desc in MODELOS:
    arq = next(f for f in arquivos if trecho in unicodedata.normalize("NFC", f))
    ws = openpyxl.load_workbook(os.path.join(pasta, arq), read_only=True).worksheets[0]
    cabecalhos = [str(c).strip() for c in next(ws.iter_rows(max_row=1, values_only=True)) if c is not None and str(c).strip()]
    listas = {}
    for h in cabecalhos:
        vals = lista_do_cabecalho(h)
        if vals:
            base = re.sub(r"_\d+_", "_N_", re.sub(r"\(.*", "", h).strip())
            listas[base] = vals
    colunas = []
    for h in cabecalhos:
        obrig = "(*)" in h
        base = re.sub(r"_\d+_", "_N_", re.sub(r"\(.*", "", h).strip())
        col = {"header": h, "required": obrig, "allowEmpty": not obrig, "type": "text"}
        if base in listas:  # mesma coluna repetida (ex.: pricetable_2_action) usa a lista declarada nas outras
            col.update(type="enum", enumValues=listas[base])
        colunas.append(col)
    saida.append({"id": f"oficial-{mid}", "name": nome, "version": 1, "caseSensitiveHeaders": False, "headerMatch": "key",
                  "official": True, "description": desc, "columns": colunas})
    print(f"{nome}: {len(colunas)} colunas, obrigatórias: {[c['header'] for c in colunas if c['required']]}, listas: {listas}")

destino = os.path.join(os.path.dirname(__file__), "..", "apps", "web", "src", "data", "official-sheet-models.ts")
with open(destino, "w", encoding="utf-8") as f:
    f.write("// Gerado por scripts/gerar_modelos.py a partir dos modelos oficiais (.xlsx). Não editar à mão.\n")
    f.write('import type { SheetModel } from "../../../../packages/core/sheet-validator";\n\n')
    f.write("export const OFFICIAL_SHEET_MODELS: SheetModel[] = " + json.dumps(saida, ensure_ascii=False, indent=2) + ";\n")
