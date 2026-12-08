import { LuArrowRight, LuStar } from "react-icons/lu";
import { alternarFixado, useFixados } from "../../data/favoritos";
import { ALL_ROUTES, type RouteId } from "../../app/routes";
import { PageHeader } from "../../components/ui";
import { HUB } from "../../../../../packages/core/experiencia";

/**
 * Ferramentas e módulos: o índice de tudo o que o N1 Toolbox faz, por assunto. No modo Simplificado é por
 * aqui que se chega ao que não está no menu; no Avançado é o mesmo mapa, aberto pela Command Palette.
 * Lista densa (ícone, nome, para que serve), sem cards: índices assim (Intercom, Linear, no Mobbin)
 * escaneiam melhor que grades de cartões.
 */
export function QuickTools({ go }: { go: (r: RouteId) => void }) {
  const fixados = useFixados();
  return (
    <>
      <PageHeader title="Ferramentas e módulos" subtitle="Tudo o que o N1 Toolbox faz, por assunto. Fixe com a estrela o que você usa mais: aparece no menu e no Início do modo Simplificado. Ctrl+K abre qualquer item pelo nome." />
      <div className="hub-indice">
        {HUB.map((g, n) => (
          <section key={g.titulo} className="hub-grupo" aria-labelledby={`hub-${n}`}>
            <header>
              <span className="hub-n mono">{String(n + 1).padStart(2, "0")}</span>
              <h2 id={`hub-${n}`}>{g.titulo}</h2>
              <p>{g.descricao}</p>
            </header>
            <ul>
              {g.ids.map((id) => ALL_ROUTES.find((r) => r.id === id)).filter((r): r is (typeof ALL_ROUTES)[number] => !!r).map((r) => (
                <li key={r.id} className="hub-item">
                  <button onClick={() => go(r.id)}>
                    <r.icon className="hub-ic" />
                    <span className="hub-txt"><b>{r.label}</b><small>{r.description}</small></span>
                    <LuArrowRight className="hub-seta" />
                  </button>
                  <button className={`fixar ${fixados.includes(r.id) ? "on" : ""}`} aria-pressed={fixados.includes(r.id)} onClick={() => alternarFixado(r.id)}
                    title={fixados.includes(r.id) ? `Desafixar ${r.label}` : `Fixar ${r.label} no menu e no Início`} aria-label={fixados.includes(r.id) ? `Desafixar ${r.label}` : `Fixar ${r.label}`}><LuStar /></button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
