/**
 * Erros e payloads: o decodificador de erros e o comparador de payloads numa ferramenta só, com duas abas.
 * As duas ficam montadas ao trocar de aba, então o erro colado e os dois JSON continuam lá na volta.
 */
import { useState } from "react";
import { LuBug, LuGitCompare } from "react-icons/lu";
import { PageHeader } from "../../components/ui";
import type { RouteId } from "../../app/routes";
import { ErrorDecoder } from "./ErrorDecoder";
import { PayloadCompare } from "./PayloadCompare";

/** sessionStorage: aba pedida por quem abriu a tela (ex.: o endereço antigo #/tools/compare). */
const ABA_ERROS = "n1toolbox:erros.aba";

export type Aba = "decodificar" | "comparar";

const ABAS: { id: Aba; nome: string; icon: typeof LuBug; sub: string }[] = [
  { id: "decodificar", nome: "Decodificar erro", icon: LuBug,
    sub: "Cole o retorno da API, a linha de log ou a mensagem da tela. O app separa o que o erro diz do que conferir. Ele não aponta a causa." },
  { id: "comparar", nome: "Comparar payloads", icon: LuGitCompare,
    sub: "Cole dois JSON e veja o que muda campo a campo. Roda só no navegador: nada é enviado nem salvo." },
];

/** Pede a aba ao abrir a tela. Vale por alguns segundos: a tela pode montar de novo logo depois (saída da abertura). */
export function pedirAbaErros(aba: Aba) {
  try { window.sessionStorage.setItem(ABA_ERROS, JSON.stringify({ aba, em: Date.now() })); } catch { /* sem sessionStorage */ }
}

function abaInicial(): Aba {
  try {
    const p = JSON.parse(window.sessionStorage.getItem(ABA_ERROS) || "null") as { aba?: Aba; em?: number } | null;
    if (p?.aba === "comparar" && Date.now() - (p.em ?? 0) < 5000) return "comparar";
  } catch { /* sem sessionStorage ou valor inválido */ }
  return "decodificar";
}

export function ErrosEPayloads({ go }: { go: (r: RouteId) => void }) {
  const [aba, setAba] = useState<Aba>(abaInicial);
  const atual = ABAS.find((a) => a.id === aba)!;
  return (
    <>
      <PageHeader title="Erros e payloads" subtitle={atual.sub}
        actions={
          <div className="seg" role="tablist" aria-label="Ferramenta">
            {ABAS.map((a) => (
              <button key={a.id} role="tab" id={`erros-tab-${a.id}`} aria-selected={aba === a.id} aria-controls={`erros-${a.id}`} className={aba === a.id ? "on" : ""} onClick={() => setAba(a.id)}>
                <a.icon style={{ verticalAlign: "-2px", marginRight: 6 }} />{a.nome}
              </button>
            ))}
          </div>
        } />
      <div id="erros-decodificar" role="tabpanel" aria-labelledby="erros-tab-decodificar" hidden={aba !== "decodificar"}>
        <ErrorDecoder go={go} embutido onComparar={() => { setAba("comparar"); window.scrollTo(0, 0); }} />
      </div>
      <div id="erros-comparar" role="tabpanel" aria-labelledby="erros-tab-comparar" hidden={aba !== "comparar"}>
        <PayloadCompare embutido />
      </div>
    </>
  );
}
