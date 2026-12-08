/**
 * Monograma N1 desenhado em SVG (os mesmos traços de assets/icone.svg e da abertura), para ficar nítido em
 * qualquer tamanho e acompanhar o tema. O traço do "1" leva o violeta: é o único ponto de cor da marca.
 */
export function MarcaN1({ className = "marca-n1" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 256 256" aria-hidden="true">
      <rect className="mn-fundo" width="256" height="256" rx="58" />
      <path className="mn-n" d="M44 72h32l40 66V72h32v112h-32L76 118v66H44z" />
      <path className="mn-1" d="M182 72h30v112h-30V106l-16 6V86z" />
    </svg>
  );
}
