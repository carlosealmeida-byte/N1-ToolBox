import { MODULES, type RouteId } from "../app/routes";
import { Notice, PageHeader } from "../components/ui";

const PLANS: Partial<Record<RouteId, { phase: string; items: string[] }>> = {
  analysis: {
    phase: "Fase 5 — depende da Base de Conhecimento (Fase 4) e, para dados ao vivo, da extensão (Fase 6) ou das APIs (Fase 7).",
    items: [
      "Resumo do problema atual a partir do chamado aberto",
      "Chamados semelhantes e bugs relacionados, com origem, link e relevância",
      "Separação clara entre informação confirmada e sugestão da IA",
      "Sugestão de investigação e rascunho de resposta — nunca enviados automaticamente",
      "Registro do conhecimento na base após revisão do analista",
    ],
  },
  n2: {
    phase: "Fase 3 — próxima etapa de desenvolvimento.",
    items: [
      "Checklist com regras obrigatórias, recomendadas e condicionais (por marketplace/tipo)",
      "Requisitos atendidos, pendentes e orientações de correção",
      "Sugestão de descrição para encaminhamento ao N2",
      "Cadastro de motivos reais de devolução para aprimorar as regras",
      "Regras editáveis pela interface, sem alterar código",
    ],
  },
  knowledge: {
    phase: "Fase 4.",
    items: [
      "Importação de XLSX, CSV e PDF com mapeamento de campos e prévia",
      "Detecção de duplicados e registros incompletos, com dados originais preservados",
      "Histórico de importações e retomada de importações interrompidas",
      "Artigos com fluxo de revisão: aguardando revisão, aprovado, rejeitado",
      "Versionamento e vínculo com chamados e bugs de origem",
    ],
  },
  diagnostics: {
    phase: "Planejado após a Base de Conhecimento — as recorrências usam dados reais importados.",
    items: [
      "Procedimentos: pedido não integrado, produto não publicado, estoque, NF, autenticação, integração, anúncios",
      "Sintomas, verificações, passos, dados e evidências necessários, quando encaminhar ao N2",
      "Recorrências por marketplace, categoria e bug — somente com dados reais",
    ],
  },
};

export function ComingSoon({ id }: { id: RouteId }) {
  const mod = MODULES.find((m) => m.id === id);
  const plan = PLANS[id];
  return (
    <>
      <PageHeader title={mod?.label ?? "Módulo"} subtitle={mod?.description} />
      <div className="card stack">
        <Notice>Este módulo ainda está em construção. Nada aqui é simulado: a tela será liberada quando a funcionalidade estiver pronta.</Notice>
        {plan && (
          <div>
            <h2>O que vai ter</h2>
            <p className="card-sub">{plan.phase}</p>
            <ul className="roadmap">{plan.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )}
      </div>
    </>
  );
}
