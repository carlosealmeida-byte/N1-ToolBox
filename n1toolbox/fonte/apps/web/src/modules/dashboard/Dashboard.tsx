import { LuChevronRight, LuZap } from "react-icons/lu";
import { MODULES, TOOLS, type RouteId } from "../../app/routes";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function Dashboard({ go, name }: { go: (r: RouteId) => void; name: string }) {
  const first = name.trim().split(/\s+/)[0];
  const modules = MODULES.filter((m) => m.id !== "dashboard" && m.id !== "settings");

  return (
    <>
      <div className="hero-art" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="hero">
        <h1>{greeting()}{first ? `, ${first}` : ""}!</h1>
        <p>Sua central de ferramentas para o suporte <b>N1</b>.</p>
      </div>

      <div className="grid-2" style={{ position: "relative" }}>
        {modules.map((m) => (
          <button key={m.id} className={`card module-card tone-${m.tone ?? "accent"}`} onClick={() => go(m.id)}>
            <div className={`icon-tile tone-${m.tone ?? "accent"}`}><m.icon /></div>
            <div style={{ position: "relative", zIndex: 1 }}>
              <h3>{m.label}</h3>
              <p>{m.description}</p>
              {m.tag && <span className={`tag ${m.tag === "Planejado" ? "neutral" : `tone-${m.tone}`}`} style={{ marginTop: 12 }}>{m.tag}</span>}
            </div>
            <LuChevronRight className="chev" />
          </button>
        ))}
      </div>

      <div className="section-title"><LuZap /> Acesso rápido</div>
      <div className="card quick">
        {TOOLS.map((t) => (
          <button key={t.id} onClick={() => go(t.id)}>
            <div className={`icon-tile tone-${t.tone ?? "accent"}`}><t.icon /></div>
            <div>
              <strong>{t.label}</strong>
              <span>{t.description}</span>
            </div>
            <LuChevronRight className="chev" />
          </button>
        ))}
      </div>
    </>
  );
}
