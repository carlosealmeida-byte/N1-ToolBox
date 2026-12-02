import { useCallback, useEffect, useState } from "react";
import { LuActivity, LuCircleAlert, LuCircleCheck, LuCircleDashed, LuCircleX, LuLoader, LuRefreshCw } from "react-icons/lu";
import { BASE_MOTOR } from "../../data/synchub";
import { useBaseConhecimento, type EstadoBase } from "../../data/base-conhecimento";

/**
 * Central de Saúde das integrações: estado real de cada conexão, vindo do motor (/api/saude) e de
 * verificações feitas aqui na janela (comunicação com o motor e espaço do armazenamento local).
 */
type Estado = "ok" | "atencao" | "erro" | "inativo";
interface Item {
  chave: string; nome: string; estado: Estado; resumo: string; ultimaComunicacao: string | null;
  erroRecente: string; erroEm: string | null; permissoes: string; orientacao: string;
}

const LIMITE_LOCAL = 5 * 1024 * 1024; // o armazenamento da janela (localStorage) costuma ter ~5 MB

function armazenamentoLocal(base: Pick<EstadoBase, "onde" | "aviso"> & { artigos: number }): Item {
  let bytes = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) ?? "";
      if (!k.startsWith("n1toolbox:")) continue;
      const v = window.localStorage.getItem(k) ?? "";
      bytes += (k.length + v.length) * 2; // UTF-16
    }
  } catch { /* leitura bloqueada: segue com o que tiver */ }
  const uso = bytes / LIMITE_LOCAL;
  const mb = (bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const ondeBase = base.onde === "motor" ? "guardados pelo motor (kb.json)" : base.onde === "local" ? "nesta janela (motor indisponível)" : "carregando";
  const estado: Estado = base.onde === "local" || uso > 0.85 ? (uso > 0.85 ? "erro" : "atencao") : uso > 0.6 ? "atencao" : "ok";
  return {
    chave: "local", nome: "Base de Conhecimento e dados locais", estado,
    resumo: `${base.artigos} artigos ${ondeBase} · preferências da janela: ${mb} MB de cerca de 5 MB (${Math.round(uso * 100)}%).`, ultimaComunicacao: new Date().toISOString(),
    erroRecente: base.aviso, erroEm: null, permissoes: "Fica só neste computador. Nada vai para o repositório nem para fora.",
    orientacao: base.onde === "local" ? "Feche e abra o N1 Toolbox pelo atalho: com o motor de volta, a base é enviada para ele sozinha."
      : uso > 0.6 ? "O armazenamento da janela está perto do limite. Feche e abra o app para liberar espaço." : "",
  };
}

const ICONE: Record<Estado, typeof LuCircleCheck> = { ok: LuCircleCheck, atencao: LuCircleAlert, erro: LuCircleX, inativo: LuCircleDashed };
const ROTULO: Record<Estado, { texto: string; tom: string }> = {
  ok: { texto: "Funcionando", tom: "green" }, atencao: { texto: "Atenção", tom: "amber" }, erro: { texto: "Com erro", tom: "red" }, inativo: { texto: "Inativo", tom: "" },
};
const quando = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export function SaudeIntegracoes() {
  const [itensVerificados, setItens] = useState<Item[] | null>(null);
  const base = useBaseConhecimento();
  const itens = itensVerificados && [...itensVerificados, armazenamentoLocal({ artigos: base.items.length, onde: base.onde, aviso: base.aviso })];
  const [verificadoEm, setVerificadoEm] = useState("");
  const [carregando, setCarregando] = useState(false);

  const verificar = useCallback(async (forcar = false) => {
    setCarregando(true);
    const inicio = performance.now();
    let doMotor: Item[] = [];
    let ponte: Item;
    try {
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 20_000);
      const r = await fetch(`${BASE_MOTOR}/api/saude${forcar ? "?forcar=1" : ""}`, { cache: "no-store", signal: ctrl.signal }).finally(() => window.clearTimeout(t));
      if (!r.ok) throw new Error(`O motor respondeu ${r.status}.`);
      const d = (await r.json()) as { verificadoEm: string; itens: Item[] };
      doMotor = d.itens;
      setVerificadoEm(d.verificadoEm);
      const ms = Math.round(performance.now() - inicio);
      ponte = { chave: "ponte", nome: "Comunicação entre a janela e o motor", estado: "ok", resumo: `Resposta em ${ms} ms.`, ultimaComunicacao: new Date().toISOString(),
        erroRecente: "", erroEm: null, permissoes: "", orientacao: "" };
    } catch (e) {
      const msg = (e as Error).name === "AbortError" ? "O motor não respondeu em 20 s." : (e as Error).message;
      ponte = { chave: "ponte", nome: "Comunicação entre a janela e o motor", estado: "erro", resumo: "A janela não conseguiu falar com o motor.",
        ultimaComunicacao: null, erroRecente: msg, erroEm: new Date().toISOString(), permissoes: "",
        orientacao: "Feche o N1 Toolbox e abra de novo pelo atalho. Se continuar, reinstale pela última versão." };
      setVerificadoEm(new Date().toISOString());
    }
    const [motor, ...resto] = doMotor;
    setItens([...(motor ? [motor] : []), ponte, ...resto]);
    setCarregando(false);
  }, []);

  useEffect(() => { void verificar(); }, [verificar]);

  const problemas = (itens ?? []).filter((i) => i.estado === "erro" || i.estado === "atencao").length;
  return (
    <div className="card">
      <div className="row">
        <LuActivity /><h2>Saúde das integrações</h2>
        {itens && <span className={`badge ${problemas ? "amber" : "green"}`}>{problemas ? `${problemas} ${problemas === 1 ? "ponto de atenção" : "pontos de atenção"}` : "Tudo certo"}</span>}
        <div className="spacer" />
        <button className="btn ghost sm" disabled={carregando} onClick={() => void verificar(true)}>{carregando ? <LuLoader className="spin" /> : <LuRefreshCw />} Verificar agora</button>
      </div>
      <p className="card-sub">Estado real de cada conexão, verificado agora ou no último uso. {verificadoEm && `Última verificação: ${quando(verificadoEm)}.`}</p>
      <div className="status-list" style={{ marginTop: 8 }}>
        {!itens && <p className="muted small" style={{ padding: "12px 0" }}><LuLoader className="spin" /> Verificando…</p>}
        {itens?.map((i) => {
          const Icone = ICONE[i.estado];
          return (
            <div key={i.chave} className="status-line saude-linha">
              <Icone className={i.estado === "ok" ? "ok" : i.estado === "erro" ? "bad" : i.estado === "atencao" ? "warn" : "muted"} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500 }}>{i.nome}</div>
                <div className="muted small">{i.resumo}{i.ultimaComunicacao && i.chave !== "ponte" && i.chave !== "local" ? ` Última comunicação: ${quando(i.ultimaComunicacao)}.` : ""}</div>
                {i.erroRecente && <div className="small bad" style={{ marginTop: 3 }}>Erro mais recente{i.erroEm ? ` (${quando(i.erroEm)})` : ""}: {i.erroRecente}</div>}
                {i.orientacao && <div className="small" style={{ marginTop: 3 }}><strong style={{ fontWeight: 600 }}>Como corrigir:</strong> {i.orientacao}</div>}
                {i.permissoes && <div className="muted small" style={{ marginTop: 3 }}>Permissões: {i.permissoes}</div>}
              </div>
              <span className={`badge ${ROTULO[i.estado].tom}`}>{ROTULO[i.estado].texto}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
