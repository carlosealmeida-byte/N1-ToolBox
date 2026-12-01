import { LuChevronRight } from "react-icons/lu";
import { TOOLS, type RouteId } from "../../app/routes";
import { PageHeader } from "../../components/ui";

export function QuickTools({ go }: { go: (r: RouteId) => void }) {
  return (
    <>
      <PageHeader title="Ferramentas Rápidas" subtitle="Utilitários para as tarefas repetitivas do dia a dia." />
      <div className="stack">
        {TOOLS.map((t) => (
          <button key={t.id} className="card module-card" onClick={() => go(t.id)}>
            <div className="icon-tile"><t.icon /></div>
            <div>
              <h3>{t.label}</h3>
              <p>{t.description}</p>
            </div>
            <LuChevronRight className="chev" />
          </button>
        ))}
      </div>
    </>
  );
}
