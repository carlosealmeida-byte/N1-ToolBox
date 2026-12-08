/**
 * Marca do N1 Toolbox (proposta C, escolhida em dez/2026): caixa de ferramentas com a alça recortada e um
 * ponto de status violeta, o único ponto de cor da marca. Nos 26 px da interface vai a versão sem o "N1"
 * vazado (a mesma de assets/icone-pequeno.svg), que continua legível; o nome fica escrito ao lado.
 * Em SVG para ficar nítida em qualquer tela e acompanhar o tema.
 */
export function MarcaN1({ className = "marca-n1" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 256 256" aria-hidden="true">
      <rect className="mn-fundo" width="256" height="256" rx="58" />
      <path className="mn-n" fillRule="evenodd" d="M92 44h72a14 14 0 0 1 14 14v26h30a14 14 0 0 1 14 14v100a14 14 0 0 1-14 14H48a14 14 0 0 1-14-14V98a14 14 0 0 1 14-14h30V58a14 14 0 0 1 14-14zm10 22v18h52V66z" />
      <circle className="mn-1" cx="186" cy="178" r="18" />
    </svg>
  );
}
