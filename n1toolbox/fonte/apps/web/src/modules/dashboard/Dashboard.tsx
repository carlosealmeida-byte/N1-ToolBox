import { LuArrowRight, LuArrowUpRight } from "react-icons/lu";
import { MODULES, TOOLS, type RouteId } from "../../app/routes";
import { CHANNEL_LOGOS } from "../../data/channel-logos";
import { Kinetic } from "../../components/ui";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function today() {
  return new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

/** Cartões largos: os mais usados em cima, e o fecho da grade embaixo. */
const WIDE = new Set<RouteId>(["orders", "queries", "tools", "diagnostics"]);

/** Canais para o letreiro (sem duplicar Amazon FBA). */
const CANAIS = Object.entries(CHANNEL_LOGOS).filter(([n]) => !n.startsWith("Amazon FBA"));

export function Dashboard({ go, name }: { go: (r: RouteId) => void; name: string }) {
  const first = name.trim().split(/\s+/)[0];
  const modules = MODULES.filter((m) => m.id !== "dashboard" && m.id !== "settings");
  const saud = greeting();

  return (
    <>
      <section className="bento">
        <div className="hero-card spot">
          <div className="mesh" aria-hidden="true"><i /><i /><i /></div>
          <div className="hero-meta"><span>{today()}</span><i /><span>Suporte N1 · Plugg.to</span></div>
          <h1 className="kin">
            <Kinetic text={`${saud}${first ? "," : "."}`} />
            {first && <>{" "}<span><span style={{ ["--i" as string]: saud.split(" ").length }}><em>{first}</em>.</span></span></>}
          </h1>
          <p>Pedidos, consultas, chamados e N2 num lugar só. Escolha por onde começar.</p>
          <div className="hero-actions">
            <button className="btn big light" onClick={() => go("orders")}>Integrar pedidos <LuArrowRight className="go" /></button>
            <button className="btn big glass" onClick={() => go("queries")}>Consultar API</button>
          </div>
        </div>

        <div className="side">
          <div className="side-head"><h2>Atalhos</h2><span>Ferramentas rápidas</span></div>
          {TOOLS.map((t) => (
            <button key={t.id} className="tool spot" onClick={() => go(t.id)}>
              <div className="icon-tile"><t.icon /></div>
              <div>
                <strong>{t.label}</strong>
                <span>{t.description}</span>
              </div>
              <LuArrowUpRight className="chev" />
            </button>
          ))}
        </div>
      </section>

      <div className="marquee" aria-label="Canais integrados">
        <div className="marquee-track">
          {[...CANAIS, ...CANAIS].map(([nome, logo], i) => (
            <span key={i} className="marquee-item" aria-hidden={i >= CANAIS.length}>
              <img src={logo} alt="" />{nome}
            </span>
          ))}
        </div>
      </div>

      <div className="section-head">
        <h2>Módulos do <em>toolbox</em></h2>
        <span>{modules.length} módulos</span>
      </div>
      <nav className="mods" aria-label="Módulos">
        {modules.map((m) => (
          <button key={m.id} className={`mod spot ${WIDE.has(m.id) ? "wide" : ""} ${m.tag === "Planejado" ? "planned" : ""}`} onClick={() => go(m.id)}>
            <div className="mod-top">
              <div className="icon-tile"><m.icon /></div>
              <span className="mod-go" aria-hidden="true"><LuArrowUpRight /></span>
            </div>
            <div className="mod-body">
              <h3>{m.label}{m.tag && <span className="tag neutral">{m.tag}</span>}</h3>
              <p>{m.description}</p>
            </div>
          </button>
        ))}
      </nav>
    </>
  );
}
