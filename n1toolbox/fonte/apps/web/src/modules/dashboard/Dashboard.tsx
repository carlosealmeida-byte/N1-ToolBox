import { LuArrowRight, LuArrowUpRight } from "react-icons/lu";
import { MODULES, TOOLS, type RouteId } from "../../app/routes";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function today() {
  return new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

export function Dashboard({ go, name }: { go: (r: RouteId) => void; name: string }) {
  const first = name.trim().split(/\s+/)[0];
  const modules = MODULES.filter((m) => m.id !== "dashboard" && m.id !== "settings");

  return (
    <>
      <div className="hero">
        <div className="eyebrow"><span>{today()}</span><i /><span>Suporte N1</span></div>
        <h1>{greeting()}{first ? <>, <em>{first}</em></> : null}.</h1>
        <p>Tudo o que o atendimento N1 usa no dia a dia, em um só lugar. Escolha por onde começar.</p>
      </div>

      <nav className="index" aria-label="Módulos">
        {modules.map((m) => (
          <button key={m.id} className={`index-row ${m.tag === "Planejado" ? "planned" : ""}`} onClick={() => go(m.id)}>
            <span className="index-n"><m.icon /></span>
            <span className="index-title">{m.label}{m.tag && <span className="tag neutral">{m.tag}</span>}</span>
            <span className="index-desc">{m.description}</span>
            <span className="index-go" aria-hidden="true"><LuArrowRight /></span>
          </button>
        ))}
      </nav>

      <div className="section-title">Acesso rápido</div>
      <div className="quick">
        {TOOLS.map((t) => (
          <button key={t.id} onClick={() => go(t.id)}>
            <div className="icon-tile"><t.icon /></div>
            <div>
              <strong>{t.label}</strong>
              <span>{t.description}</span>
            </div>
            <LuArrowUpRight className="chev" />
          </button>
        ))}
      </div>
    </>
  );
}
