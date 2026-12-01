"""O catálogo embutido na interface (consultas-catalogo.ts) precisa acompanhar o core/consultas.py."""
import json, os, re, unittest

from synchub import ponte

ARQ = os.path.join(os.path.dirname(__file__), "..", "n1toolbox", "fonte", "apps", "web", "src", "data", "consultas-catalogo.ts")


class TestCatalogoInterface(unittest.TestCase):
    def test_catalogo_embutido_igual_ao_motor(self):
        texto = open(ARQ, encoding="utf-8").read()
        embutido = json.loads(re.search(r"= (\{.*\});\s*$", texto, re.S).group(1))
        motor = ponte.catalogo_consultas()
        for c in motor["consultas"]:
            for f in c["campos"]:
                f["padrao"] = ""
        self.assertEqual(embutido, motor, "Rode: python n1toolbox/fonte/scripts/gerar_catalogo.py .")

    def test_sem_valores_padrao_locais(self):
        texto = open(ARQ, encoding="utf-8").read()
        embutido = json.loads(re.search(r"= (\{.*\});\s*$", texto, re.S).group(1))
        self.assertTrue(all(f["padrao"] == "" for c in embutido["consultas"] for f in c["campos"]))


if __name__ == "__main__":
    unittest.main()
