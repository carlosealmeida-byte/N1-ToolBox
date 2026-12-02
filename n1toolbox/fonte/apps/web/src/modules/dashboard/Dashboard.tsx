import type { ReactNode } from "react";
import { LuArrowUpRight, LuClock } from "react-icons/lu";
import { Letters } from "../../components/ui";
import { ALL_ROUTES, MODULES, TOOLS, type RouteId } from "../../app/routes";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function today() {
  return new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

/** Miniatura ilustrativa de cada módulo (exemplos fixos, não são dados reais). */
const PREVIEWS: Partial<Record<RouteId, ReactNode>> = {
  orders: (
    <>
      <div className="pv-line"><b>2000001234567890</b><span className="pv-ok">integrado</span></div>
      <div className="pv-line"><b>2000001234567891</b><span className="pv-ok">integrado</span></div>
      <div className="pv-line"><b>2000001234567892</b><span className="pv-wait">na fila…</span></div>
    </>
  ),
  queries: (
    <div className="pv-code">{"{\n  "}<span className="k">"status"</span>{": "}<span className="s">"paid"</span>{",\n  "}<span className="k">"channel"</span>{": "}<span className="s">"Shopee"</span>{",\n  "}<span className="k">"total"</span>{": "}<span className="n">189.90</span>{"\n}"}</div>
  ),
  analysis: (
    <div className="pv-case">
      <span>Case 00482117 · Pedido não integrado</span>
      <strong>3 casos parecidos · 1 bug no Jira</strong>
      <div className="pv-bar"><i /></div>
    </div>
  ),
  n2: (
    <>
      <div className="pv-check"><i className="on">✓</i>O que está acontecendo</div>
      <div className="pv-check"><i className="on">✓</i>O que já foi analisado</div>
      <div className="pv-check"><i />Evidência anexada</div>
    </>
  ),
  knowledge: (
    <>
      <div className="pv-search">nota fiscal rejeitada</div>
      <div className="pv-hit">Como reenviar a <mark>nota fiscal</mark> ao canal</div>
    </>
  ),
  diagnostics: (
    <div className="pv-bars">{[38, 52, 30, 61, 45, 70, 48, 57, 40, 88].map((h, i) => <i key={i} style={{ height: `${h}%`, "--h": `${h}%` } as React.CSSProperties} />)}</div>
  ),
  investigations: (
    <>
      <div className="pv-ev"><span className="pv-tag">Salesforce</span>Descrição do chamado</div>
      <div className="pv-ev"><span className="pv-tag">API</span>Pedido sem nota no canal</div>
      <div className="pv-ev"><span className="pv-tag">Jira</span>Bug parecido em aberto</div>
    </>
  ),
  status: (
    <>
      <div className="pv-status"><i className="ok" />API Plugg.to<span>Operacional</span></div>
      <div className="pv-status"><i className="ok" />Integração de pedidos<span>Operacional</span></div>
      <div className="pv-status"><i className="warn" />Mercado Livre<span>Instável</span></div>
    </>
  ),
  tools: (
    <>
      <div className="pv-row"><span className="pv-chip on">Pedidos</span><span className="pv-chip">Templates</span><span className="pv-chip">Planilhas</span></div>
      <div className="pv-line"><b>123, 456, 789</b><span className="pv-ok">copiado</span></div>
    </>
  ),
};

export function Dashboard({ go, name, recent }: { go: (r: RouteId) => void; name: string; recent: RouteId[] }) {
  const first = name.trim().split(/\s+/)[0];
  const modules = MODULES.filter((m) => m.id !== "dashboard" && m.id !== "settings" && m.tag !== "Planejado");
  const planned = MODULES.filter((m) => m.tag === "Planejado");
  // atalhos: as 3 últimas telas abertas; sem histórico ainda, as ferramentas rápidas
  const vistos = recent.map((id) => ALL_ROUTES.find((r) => r.id === id)).filter((r): r is (typeof ALL_ROUTES)[number] => !!r);
  const atalhos = vistos.length ? vistos : TOOLS;

  return (
    <>
      <div className="dash-head">
        <div>
          <div className="dash-meta">{today()}</div>
          <h1 aria-label={`${greeting()}${first ? `, ${first}` : ""}.`}>
            <span aria-hidden="true"><Letters text={greeting() + (first ? ", " : "")} />{first && <em><Letters text={first} start={greeting().length + 2} /></em>}<Letters text="." start={greeting().length + (first ? first.length + 2 : 0)} /></span>
          </h1>
          <div className="recent">
            <span className="recent-label">{vistos.length ? "Abertos por último" : "Atalhos"}</span>
            {atalhos.map((t) => (
              <button key={t.id} className="recent-item" onClick={() => go(t.id)}><t.icon />{t.label}</button>
            ))}
          </div>
        </div>
      </div>

      <nav className="mods" aria-label="Módulos">
        {modules.map((m) => (
          <button key={m.id} className="mod spot" onClick={() => go(m.id)}>
            <div className="pv" aria-hidden="true">{PREVIEWS[m.id]}</div>
            <div className="mod-body">
              <div className="icon-tile"><m.icon /></div>
              <div>
                <h3>{m.label}</h3>
                <p>{m.description}</p>
              </div>
              <LuArrowUpRight className="chev" />
            </div>
          </button>
        ))}
      </nav>

      {planned.map((m) => (
        <button key={m.id} className="soon" onClick={() => go(m.id)}>
          <LuClock />
          <span><strong>{m.label}</strong> · em construção. {m.description}</span>
        </button>
      ))}
    </>
  );
}
