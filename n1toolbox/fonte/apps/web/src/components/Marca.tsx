/**
 * Marca do N1 Toolbox (proposta B, escolhida em dez/2026): "N1" de console com o cursor verde do logo
 * antigo embaixo. Nos 26 px da interface vai a versão sem os colchetes (a mesma de assets/icone-pequeno.svg),
 * que continua legível. O verde é só da marca; o destaque da interface também é verde-água (dez/2026).
 * Em SVG para ficar nítida em qualquer tela e acompanhar o tema.
 */
export function MarcaN1({ className = "marca-n1" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 256 256" aria-hidden="true">
      <rect className="mn-fundo" width="256" height="256" rx="58" />
      <path className="mn-n" d="M36 52h36l44 74V52h32v124h-34L68 102v74H36zM164 82l30-30h28v124h-32V100l-16 12z" />
      <rect className="mn-1" x="36" y="192" width="186" height="22" />
    </svg>
  );
}
