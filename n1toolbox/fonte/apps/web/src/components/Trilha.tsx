/**
 * Trilha do caso: cinco segmentos que respondem às cinco perguntas da investigação
 * (o que aconteceu, o que já foi verificado, qual é a evidência, o que falta, qual a próxima ação).
 * Compacta na lista de casos; com rótulos no espaço da investigação.
 */
import type { Trilha as TrilhaCaso } from "../../../../packages/core/trilha";

const NOME_NIVEL = { feito: "respondido", parcial: "em parte", vazio: "sem resposta" } as const;

export function Trilha({ trilha, compacta }: { trilha: TrilhaCaso; compacta?: boolean }) {
  const resumo = trilha.passos.map((p) => `${p.rotulo}: ${p.detalhe}`).join("\n");
  const aria = `Trilha do caso: ${trilha.concluidos} de ${trilha.passos.length} respondidas. `
    + trilha.passos.map((p) => `${p.rotulo}, ${NOME_NIVEL[p.nivel]}`).join("; ");
  if (compacta) {
    return (
      <span className="trilha" title={resumo} role="img" aria-label={aria}>
        {trilha.passos.map((p) => <i key={p.id} data-nivel={p.nivel} />)}
      </span>
    );
  }
  return (
    <ol className="trilha-completa" aria-label={aria}>
      {trilha.passos.map((p) => (
        <li key={p.id} data-nivel={p.nivel} title={p.detalhe}>
          <i aria-hidden="true" />
          <span className="trilha-rot">{p.rotulo}</span>
          <small>{p.detalhe}</small>
        </li>
      ))}
    </ol>
  );
}
