import { useEffect, useMemo, useState } from "react";
import { LuCircleCheck, LuCircleX, LuCopy, LuDownload, LuImage, LuLink, LuPlus, LuRotateCcw, LuTrash2, LuTriangleAlert, LuWandSparkles } from "react-icons/lu";
import { Notice, PageHeader, useCopy, useToast } from "../../components/ui";
import { uid, useCollection, useSetting } from "../../data/storage";
import { casoCapturado, EVENTO_CASO } from "../../data/extension";
import { separarTextoN2 } from "../../../../../packages/core/n2-texto";

type TipoEvidencia = "print" | "kibana" | "banco" | "seller" | "link" | "outro";
const TIPOS: Record<TipoEvidencia, string> = {
  print: "Print / imagem", kibana: "Link do Kibana", banco: "Consulta de banco", seller: "Evidência enviada pelo seller", link: "Outro link", outro: "Outra evidência",
};
interface Evidencia { id: string; tipo: TipoEvidencia; valor: string; imagem?: string; nome?: string }

interface Rascunho {
  chamado: string; seller: string; canal: string; pedidos: string;
  acontecendo: string; esperado: string; analisado: string; evidencias: Evidencia[];
}
const VAZIO: Rascunho = { chamado: "", seller: "", canal: "", pedidos: "", acontecendo: "", esperado: "", analisado: "", evidencias: [] };

type Nivel = "obrigatoria" | "recomendada" | "condicional";
interface Regra { id: string; nivel: Nivel; titulo: string; ok: boolean; orientacao: string }

const MIN = { acontecendo: 40, esperado: 25, analisado: 40 };
const CANAIS = ["Mercado Livre", "Shopee", "Amazon", "Magazine Luiza", "Netshoes", "Dafiti", "TikTok Shop", "Shein", "Carrefour", "Casas Bahia", "Americanas (B2W)", "Beleza na Web", "Mobly", "Madeira Madeira", "Leroy Merlin", "My Marketplace", "ERP / Plataforma", "Logística", "Faturador / NF", "Painel Plugg.to", "Outro"];

export const MOTIVOS_DEVOLUCAO = ["Falta de evidências", "Ausência de pedido/SKU de exemplo", "Falta de testes básicos", "Descrição incompleta", "Informações insuficientes para reprodução", "Encaminhamento para equipe incorreta", "Outro"];
interface Devolucao { id: string; chamado: string; motivo: string; detalhe: string; data: string }

function avaliar(r: Rascunho): Regra[] {
  const texto = `${r.acontecendo}\n${r.analisado}`.toLowerCase();
  const falaPedido = /pedido|order|venda|etiqueta|nota fiscal|nf-?e/.test(texto);
  const falaProduto = /produto|sku|an[uú]ncio|estoque|pre[cç]o|cat[aá]logo|publica/.test(texto);
  const temKibana = r.evidencias.some((e) => e.tipo === "kibana") || /kibana/.test(r.analisado.toLowerCase());
  return [
    { id: "acontecendo", nivel: "obrigatoria", titulo: "O que está acontecendo?", ok: r.acontecendo.trim().length >= MIN.acontecendo,
      orientacao: `Deixe claro o problema relatado pelo seller/cliente (mínimo ${MIN.acontecendo} caracteres): o que acontece, onde e desde quando.` },
    { id: "esperado", nivel: "obrigatoria", titulo: "O que era esperado acontecer?", ok: r.esperado.trim().length >= MIN.esperado,
      orientacao: "Descreva o funcionamento normal do HUB para esse cenário." },
    { id: "analisado", nivel: "obrigatoria", titulo: "O que já foi analisado?", ok: r.analisado.trim().length >= MIN.analisado,
      orientacao: "Liste o que o N1 verificou e o resultado de cada verificação. Seja sucinto e claro." },
    { id: "evidencia", nivel: "obrigatoria", titulo: "Evidência anexada", ok: r.evidencias.some((e) => e.valor.trim() || e.imagem),
      orientacao: "Obrigatório: inclua ao menos uma evidência — print, link do Kibana, consulta de banco ou evidência do seller." },
    { id: "pedido", nivel: "condicional", titulo: "Pedido de exemplo (o caso envolve pedido)", ok: !falaPedido || /\d{5,}|[A-Z]{2,}\d/.test(r.pedidos),
      orientacao: "O caso fala de pedido: informe ao menos um número de pedido de exemplo." },
    { id: "sku", nivel: "condicional", titulo: "SKU/anúncio de exemplo (o caso envolve produto)", ok: !falaProduto || r.pedidos.trim().length >= 3,
      orientacao: "O caso fala de produto/anúncio/estoque/preço: informe ao menos um SKU ou ID de anúncio." },
    { id: "seller", nivel: "recomendada", titulo: "ID do seller", ok: /\d{2,}/.test(r.seller), orientacao: "Informe o ID Plugg do seller (se não tiver, busque pelo CNPJ)." },
    { id: "canal", nivel: "recomendada", titulo: "Canal / marketplace", ok: !!r.canal, orientacao: "Indique o canal ou integração envolvida." },
    { id: "chamado", nivel: "recomendada", titulo: "Número do chamado", ok: r.chamado.trim().length > 0, orientacao: "Informe o número do caso no Salesforce." },
    { id: "kibana", nivel: "recomendada", titulo: "Log (Kibana) quando houver", ok: temKibana, orientacao: "Se o problema passa por integração, o link do Kibana acelera muito o N2." },
  ];
}

export function textoN2(r: Rascunho): string {
  const ev = r.evidencias.filter((e) => e.valor.trim() || e.imagem).map((e) =>
    `- ${TIPOS[e.tipo]}: ${e.imagem ? `${e.nome || "imagem"} (anexada ao caso)` : ""}${e.imagem && e.valor ? " — " : ""}${e.valor.trim()}`);
  const ident = [r.chamado && `Chamado: ${r.chamado}`, r.seller && `ID do seller: ${r.seller}`, r.canal && `Canal: ${r.canal}`, r.pedidos && `Pedido(s)/SKU: ${r.pedidos}`].filter(Boolean);
  return [
    ...(ident.length ? [ident.join(" | "), ""] : []),
    "O que está acontecendo?", r.acontecendo.trim(), "",
    "O que era esperado acontecer?", r.esperado.trim(), "",
    "O que já foi analisado?", r.analisado.trim(), "",
    "Evidências:", ...ev,
  ].join("\n");
}

export function N2Validation() {
  // O rascunho pode vir parcial (ex.: "Preparar para N2" da Análise): sempre completa com os campos vazios.
  const [bruto, setBruto] = useSetting<Partial<Rascunho>>("n2.rascunho", VAZIO);
  const r: Rascunho = useMemo(() => ({ ...VAZIO, ...bruto, evidencias: Array.isArray(bruto.evidencias) ? bruto.evidencias : [] }), [bruto]);
  const setR = (v: Rascunho | ((a: Rascunho) => Rascunho)) =>
    setBruto((atual) => (typeof v === "function" ? v({ ...VAZIO, ...atual, evidencias: Array.isArray(atual.evidencias) ? atual.evidencias : [] }) : v));
  const devol = useCollection<Devolucao>("n2.devolucoes", () => []);
  const [aba, setAba] = useState<"validar" | "devolucoes">("validar");
  const [aviso, setAviso] = useState<string | null>(null);
  const copy = useCopy();
  const toast = useToast();
  const regras = useMemo(() => avaliar(r), [r]);
  const pendObrig = regras.filter((x) => (x.nivel === "obrigatoria" || x.nivel === "condicional") && !x.ok);
  const pendRec = regras.filter((x) => x.nivel === "recomendada" && !x.ok);
  const pronto = pendObrig.length === 0;
  const set = (p: Partial<Rascunho>) => setR({ ...r, ...p });
  const [livre, setLivre] = useState("");

  // Texto livre -> os 3 campos do modelo (+ pedidos, seller, canal e links quando aparecem no texto).
  const separar = () => {
    const c = separarTextoN2(livre);
    const existentes = new Set(r.evidencias.map((e) => e.valor.trim()));
    set({
      acontecendo: c.acontecendo || r.acontecendo, esperado: c.esperado || r.esperado, analisado: c.analisado || r.analisado,
      pedidos: r.pedidos || c.pedidos, seller: r.seller || c.seller, canal: r.canal || c.canal,
      evidencias: [...r.evidencias, ...c.links.filter((l) => !existentes.has(l.valor)).map((l) => ({ id: uid(), tipo: l.tipo, valor: l.valor }))],
    });
    const vazios = [!c.acontecendo && "acontecendo", !c.esperado && "esperado", !c.analisado && "analisado"].filter(Boolean);
    toast(vazios.length ? `Campos preenchidos. Confira: não achei "${vazios.join('", "')}" no texto.` : "Campos preenchidos. Revise antes de enviar.");
  };

  // Chamado enviado pela extensão ("Preparar para N2"): preenche o que estiver vazio.
  useEffect(() => {
    const carregar = () => casoCapturado().then((c) => {
      if (!c) return;
      setR((atual) => atual.chamado && atual.chamado !== c.numero ? atual : {
        ...atual,
        chamado: atual.chamado || c.numero,
        acontecendo: atual.acontecendo || [c.assunto, c.descricao].filter(Boolean).join("\n\n"),
      });
      setAviso(`Chamado ${c.numero || c.id} recebido do Salesforce pela extensão.`);
    }).catch(() => {});
    void carregar();
    window.addEventListener(EVENTO_CASO, carregar);
    return () => window.removeEventListener(EVENTO_CASO, carregar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addEvidencia = (e: Partial<Evidencia>) => set({ evidencias: [...r.evidencias, { id: uid(), tipo: "link", valor: "", ...e }] });
  const updEvidencia = (id: string, p: Partial<Evidencia>) => set({ evidencias: r.evidencias.map((e) => (e.id === id ? { ...e, ...p } : e)) });

  const colarImagem = (ev: React.ClipboardEvent) => {
    const item = [...ev.clipboardData.items].find((i) => i.type.startsWith("image/"));
    if (!item) return;
    ev.preventDefault();
    const f = item.getAsFile();
    if (f) lerImagem(f);
  };
  const lerImagem = (f: File) => {
    if (f.size > 4_000_000) { toast("Imagem muito grande (máx. 4 MB)"); return; }
    const fr = new FileReader();
    fr.onload = () => addEvidencia({ tipo: "print", imagem: String(fr.result), nome: f.name && f.name !== "image.png" ? f.name : `print-${new Date().toLocaleTimeString("pt-BR").replace(/:/g, "")}.png`, valor: "" });
    fr.readAsDataURL(f);
  };
  const baixarImagem = (e: Evidencia) => {
    const a = document.createElement("a");
    a.href = e.imagem!; a.download = e.nome || "print.png"; a.click();
  };

  return (
    <>
      <PageHeader title="Validação para N2" subtitle="Monte o encaminhamento no modelo do time e confira os requisitos antes de subir o caso."
        actions={<div className="seg" style={{ marginLeft: 0 }}>
          <button className={aba === "validar" ? "on" : ""} onClick={() => setAba("validar")}>Validar caso</button>
          <button className={aba === "devolucoes" ? "on" : ""} onClick={() => setAba("devolucoes")}>Devoluções do N2 ({devol.items.length})</button>
        </div>} />

      {aba === "devolucoes" ? <Devolucoes col={devol} /> : (
        <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)" }}>
          <div className="card stack">
            {aviso && <div className="notice accent"><LuCircleCheck /><div>{aviso}</div></div>}
            <div>
              <label className="label" htmlFor="n2-livre">Texto livre (o app separa nos campos abaixo)</label>
              <textarea id="n2-livre" className="textarea" style={{ minHeight: 90 }} value={livre} onChange={(e) => setLivre(e.target.value)}
                placeholder={"Escreva do seu jeito. Ex.: Seller 4521: notas da Shopee não integram desde ontem. Deveriam integrar em até 1 h. Verifiquei no Kibana o pedido 2000012345678 e a API retornou erro 400.\nOu use rótulos: Problema: … / Esperado: … / Análise: …"} />
              <div className="row" style={{ marginTop: 6 }}>
                <button className="btn primary sm" disabled={!livre.trim()} onClick={separar}><LuWandSparkles /> Separar nos campos</button>
                <span className="muted small">Sem IA: separa pelas palavras (deveria, verifiquei…) ou pelos rótulos.</span>
              </div>
            </div>
            <div className="grid-2">
              <div><label className="label" htmlFor="n2-ch">Número do chamado</label><input id="n2-ch" className="input" value={r.chamado} onChange={(e) => set({ chamado: e.target.value })} /></div>
              <div><label className="label" htmlFor="n2-sel">ID do seller</label><input id="n2-sel" className="input" value={r.seller} onChange={(e) => set({ seller: e.target.value })} placeholder="ID Plugg" /></div>
              <div>
                <label className="label" htmlFor="n2-can">Canal / integração</label>
                <select id="n2-can" className="select" value={r.canal} onChange={(e) => set({ canal: e.target.value })}>
                  <option value="">Selecione…</option>{CANAIS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div><label className="label" htmlFor="n2-ped">Pedido(s) / SKU de exemplo</label><input id="n2-ped" className="input" value={r.pedidos} onChange={(e) => set({ pedidos: e.target.value })} placeholder="Ex.: 2000012345678, SKU-123" /></div>
            </div>

            <Campo id="acontecendo" titulo="O que está acontecendo?" ajuda="Deixar claro o problema relatado pelo seller / cliente." min={MIN.acontecendo} valor={r.acontecendo} onChange={(v) => set({ acontecendo: v })} />
            <Campo id="esperado" titulo="O que era esperado acontecer?" ajuda="Qual o funcionamento normal do nosso HUB." min={MIN.esperado} valor={r.esperado} onChange={(v) => set({ esperado: v })} />
            <Campo id="analisado" titulo="O que já foi analisado?" ajuda="Informações analisadas: imagem, link do Kibana, consulta de banco (se houver) e evidências do seller. Seja sucinto e claro." min={MIN.analisado} valor={r.analisado} onChange={(v) => set({ analisado: v })} />

            <div onPaste={colarImagem}>
              <div className="row" style={{ marginBottom: 8 }}>
                <span className="label" style={{ margin: 0 }}>Evidências <span style={{ color: "var(--danger)" }}>*</span></span>
                <div className="spacer" />
                <button className="btn sm" onClick={() => addEvidencia({ tipo: "kibana" })}><LuLink /> Link</button>
                <label className="btn sm" style={{ cursor: "pointer" }}><LuImage /> Imagem
                  <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) lerImagem(f); e.target.value = ""; }} />
                </label>
                <button className="btn sm" onClick={() => addEvidencia({ tipo: "banco" })}><LuPlus /> Outra</button>
              </div>
              {r.evidencias.length === 0 && (
                <div className="dropzone" style={{ padding: 18 }} tabIndex={0}
                  onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f?.type.startsWith("image/")) lerImagem(f); }}>
                  Cole um print aqui (Ctrl+V), arraste uma imagem ou adicione um link do Kibana.
                </div>
              )}
              <div className="stack" style={{ gap: 8 }}>
                {r.evidencias.map((e) => (
                  <div key={e.id} className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start", border: "1px solid var(--border)", borderRadius: 10, padding: 8 }}>
                    {e.imagem && <img src={e.imagem} alt="" style={{ width: 64, height: 48, objectFit: "cover", borderRadius: 6, border: "1px solid var(--border)" }} />}
                    <select className="select" style={{ width: 190, flex: "none" }} value={e.tipo} onChange={(ev) => updEvidencia(e.id, { tipo: ev.target.value as TipoEvidencia })}>
                      {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <textarea className="textarea" style={{ minHeight: 40, padding: "8px 10px" }} rows={e.tipo === "banco" ? 3 : 1} value={e.valor}
                      placeholder={e.imagem ? "Descrição do print (opcional)" : e.tipo === "kibana" ? "https://… (link do Kibana)" : e.tipo === "banco" ? "Consulta e resultado (sem senhas)" : "Link ou descrição"}
                      onChange={(ev) => updEvidencia(e.id, { valor: ev.target.value })} />
                    {e.imagem && <button className="btn ghost sm" title="Baixar a imagem para anexar no caso" onClick={() => baixarImagem(e)}><LuDownload /></button>}
                    <button className="btn ghost sm" title="Remover" onClick={() => set({ evidencias: r.evidencias.filter((x) => x.id !== e.id) })}><LuTrash2 /></button>
                  </div>
                ))}
              </div>
              {r.evidencias.some((e) => e.imagem) && <p className="muted small" style={{ marginTop: 6 }}>Imagens não vão no texto: anexe-as ao caso no Salesforce (use o botão de baixar, se precisar).</p>}
            </div>

            <div className="row">
              <button className="btn ghost" onClick={() => { setR(VAZIO); setAviso(null); }}><LuRotateCcw /> Limpar caso</button>
            </div>
          </div>

          <div className="stack" style={{ position: "sticky", top: 96 }}>
            <div className="card stack" style={{ gap: 10 }}>
              <div className="row">
                <h2 style={{ fontSize: 17 }}>Checklist</h2><div className="spacer" />
                {pronto ? <span className="badge green"><LuCircleCheck /> Pronto para N2</span> : <span className="badge red">{pendObrig.length} {pendObrig.length === 1 ? "pendência" : "pendências"}</span>}
              </div>
              <div className="status-list">
                {regras.map((x) => (
                  <div key={x.id} className="status-line" style={{ alignItems: "flex-start" }}>
                    {x.ok ? <LuCircleCheck className="ok" /> : x.nivel === "recomendada" ? <LuTriangleAlert className="warn" /> : <LuCircleX className="bad" />}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 500 }}>{x.titulo}</div>
                      {!x.ok && <div className="muted small">{x.orientacao}</div>}
                    </div>
                    <span className={`tag ${x.nivel === "obrigatoria" ? "tone-teal" : x.nivel === "condicional" ? "tone-purple" : "neutral"}`} style={{ fontSize: 11, padding: "1px 8px" }}>
                      {x.nivel === "obrigatoria" ? "Obrigatória" : x.nivel === "condicional" ? "Condicional" : "Recomendada"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card stack" style={{ gap: 10 }}>
              <div className="row"><h2 style={{ fontSize: 17 }}>Texto para o caso</h2></div>
              {pronto ? (
                <>
                  <pre className="codebox" style={{ minHeight: 160, maxHeight: 320 }}>{textoN2(r)}</pre>
                  {pendRec.length > 0 && <p className="small" style={{ color: "var(--warn)" }}>{pendRec.length} recomendação(ões) em aberto — não bloqueiam, mas ajudam o N2.</p>}
                  <button className="btn primary big" onClick={() => copy(textoN2(r), "Texto copiado — cole no caso e anexe as evidências")}><LuCopy /> Copiar para o Salesforce</button>
                  <p className="muted small">O N1 Toolbox não encaminha o caso sozinho: cole o texto, anexe as evidências e altere o proprietário para a fila do N2.</p>
                </>
              ) : (
                <Notice tone="amber">O caso precisa de correção antes de subir para o N2. Resolva as pendências marcadas em vermelho.</Notice>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Campo({ id, titulo, ajuda, min, valor, onChange }: { id: string; titulo: string; ajuda: string; min: number; valor: string; onChange: (v: string) => void }) {
  const n = valor.trim().length;
  return (
    <div>
      <div className="row" style={{ marginBottom: 4 }}>
        <label className="label q-label" htmlFor={`n2-${id}`} style={{ margin: 0 }}>{titulo} <span style={{ color: "var(--danger)" }}>*</span></label>
        <div className="spacer" />
        <span className="small" style={{ color: n >= min ? "var(--success)" : "var(--muted)" }}>{n}/{min}</span>
      </div>
      <p className="muted small" style={{ marginBottom: 6 }}>{ajuda}</p>
      <textarea id={`n2-${id}`} className="textarea" style={{ minHeight: 90 }} value={valor} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Devolucoes({ col }: { col: ReturnType<typeof useCollection<Devolucao>> }) {
  const [d, setD] = useState({ chamado: "", motivo: MOTIVOS_DEVOLUCAO[0], detalhe: "" });
  const contagem = MOTIVOS_DEVOLUCAO.map((m) => ({ m, n: col.items.filter((x) => x.motivo === m).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...contagem.map((x) => x.n));
  return (
    <div className="grid-2" style={{ alignItems: "start" }}>
      <div className="card stack">
        <h2>Registrar devolução do N2</h2>
        <p className="card-sub">Os motivos reais de devolução mostram onde o checklist precisa melhorar.</p>
        <div><label className="label" htmlFor="dv-ch">Chamado</label><input id="dv-ch" className="input" value={d.chamado} onChange={(e) => setD({ ...d, chamado: e.target.value })} /></div>
        <div><span className="label">Motivo</span><div className="chips">{MOTIVOS_DEVOLUCAO.map((m) => <button key={m} className={`chip ${d.motivo === m ? "active" : ""}`} onClick={() => setD({ ...d, motivo: m })}>{m}</button>)}</div></div>
        <div><label className="label" htmlFor="dv-det">Detalhe (o que o N2 pediu)</label><textarea id="dv-det" className="textarea" style={{ minHeight: 80 }} value={d.detalhe} onChange={(e) => setD({ ...d, detalhe: e.target.value })} /></div>
        <div className="row"><div className="spacer" /><button className="btn primary" disabled={!d.chamado.trim()} onClick={() => { col.upsert({ id: uid(), ...d, data: new Date().toISOString() }); setD({ chamado: "", motivo: d.motivo, detalhe: "" }); }}>Registrar</button></div>
      </div>
      <div className="card stack">
        <h2>Motivos mais frequentes</h2>
        {contagem.length === 0 ? <p className="muted">Nenhuma devolução registrada ainda.</p> : contagem.map((x) => (
          <div key={x.m}>
            <div className="row small"><span>{x.m}</span><div className="spacer" /><strong>{x.n}</strong></div>
            <div style={{ height: 8, borderRadius: 4, background: "var(--surface-2)", marginTop: 4 }}><div style={{ width: `${(x.n / max) * 100}%`, height: "100%", borderRadius: 4, background: "var(--accent)" }} /></div>
          </div>
        ))}
        {col.items.length > 0 && (
          <div className="qlist" style={{ maxHeight: 260 }}>
            {col.items.map((x) => (
              <div key={x.id} className="small" style={{ padding: "6px 10px", borderBottom: "1px solid var(--border)" }}>
                <strong>{x.chamado}</strong> · {x.motivo} <span className="muted">· {new Date(x.data).toLocaleDateString("pt-BR")}</span>
                {x.detalhe && <div className="muted">{x.detalhe}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
