import { Component, type ErrorInfo, type ReactNode } from "react";
import { LuTriangleAlert, LuRotateCcw, LuHouse, LuCopy } from "react-icons/lu";

/**
 * Isola cada tela: se um módulo quebra (ex.: o motor devolveu algo num formato que a tela não esperava), só ele
 * mostra o erro e o resto do app (menu, outras telas, Command Palette) continua funcionando. Antes, um erro numa
 * tela deixava a janela inteira preta.
 */
export class FalhaModulo extends Component<{ nome: string; inicio: () => void; children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  componentDidCatch(erro: Error, info: ErrorInfo) { console.error(`[N1] ${this.props.nome}:`, erro, info.componentStack); }

  render() {
    const { erro } = this.state;
    if (!erro) return this.props.children;
    const detalhe = `${this.props.nome}: ${erro.name}: ${erro.message}`;
    return (
      <div className="falha-modulo" role="alert">
        <LuTriangleAlert className="falha-icone" />
        <div className="falha-corpo">
          <h2>{this.props.nome} parou de responder</h2>
          <p>Esta tela encontrou um erro e foi pausada. As outras telas, os casos salvos e as configurações não foram afetados.</p>
          <p className="small muted">Se acontecer de novo, confira em Conexões se o motor está atualizado (feche e abra o app pelo atalho) e envie o detalhe abaixo para quem mantém o N1 Toolbox.</p>
          <code className="falha-detalhe mono">{detalhe}</code>
          <div className="row">
            <button className="btn sm primary" onClick={() => this.setState({ erro: null })}><LuRotateCcw /> Tentar de novo</button>
            <button className="btn sm" onClick={() => { void navigator.clipboard?.writeText(detalhe).catch(() => {}); }}><LuCopy /> Copiar detalhe</button>
            <button className="btn sm ghost" onClick={() => { this.setState({ erro: null }); this.props.inicio(); }}><LuHouse /> Ir para o Início</button>
          </div>
        </div>
      </div>
    );
  }
}
