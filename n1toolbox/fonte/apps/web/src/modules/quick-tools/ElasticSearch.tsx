/**
 * Busca no Elastic: o analista escreve o que procura em português ("pedido 123 com erro de estoque ontem à tarde"),
 * a tela mostra o que entendeu, monta a consulta KQL (para o Kibana) e, com a Conexão feita, busca pelo motor,
 * somente leitura. Tudo por regras (packages/core/elastic-busca.ts), sem IA.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LuChevronDown, LuChevronRight, LuCircleCheck, LuExternalLink, LuLoader, LuPlug, LuSearch, LuX } from "react-icons/lu";
import { BotaoCopiar, Notice, PageHeader, Vazio } from "../../components/ui";
import { useSetting } from "../../data/storage";
import {
  apagarConfigElastic, buscarNoElastic, lerConfigElastic, salvarConfigElastic, testarConfigElastic,
  type AutenticacaoElastic, type ConfigElastic, type ModoElastic, type ResultadoElastic,
} from "../../data/elastic";
import {
  APPS_PLUGG, CAMPOS_PADRAO, PRESET_PLUGG, comApp, comoEvidencia, formatarDataHora, interpretacaoVazia, interpretar, montarConsulta, montarKql, resumoDocumento, urlDiscover,
  type CamposElastic, type Documento, type Interpretacao,
} from "../../../../../packages/core/elastic-busca";

const EXEMPLOS = [
  "seller 9997 https://www.bling.com.br/Api/v3/produtos/4228 últimos 7 dias",
  "seller 9997 PUT com erro hoje",
  "pedido 2000012345678 ontem à tarde",
  "\"Item not found\" mercado livre esta semana",
];

/** Campos da conexão salva. Conexões ao Kibana da Plugg.to salvas antes do campo de canal passam a usar "app". */
function camposDe(cfg: ConfigElastic | null): CamposElastic {
  if (!cfg?.configurado) return PRESET_PLUGG.campos;
  const c = { ...CAMPOS_PADRAO, ...cfg.campos };
  if (!c.canal && cfg.url === PRESET_PLUGG.url) c.canal = PRESET_PLUGG.campos.canal;
  return c;
}

const TOM_NIVEL = (n: string) => (/err|fatal|crit/i.test(n) ? "red" : /warn|avis/i.test(n) ? "amber" : "neutral");

function dataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${formatarDataHora(d)}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function Entendi({ i }: { i: Interpretacao }) {
  const linhas: [string, ReactNode][] = [];
  linhas.push(["Período", <><code>{i.periodo.rotulo}</code><span className="muted small els-de-ate">{formatarDataHora(i.periodo.de)} a {formatarDataHora(i.periodo.ate)}</span></>]);
  if (i.canais.length) linhas.push(["Canal (app)", i.canais.map((c) => <code key={c.nome}>{c.valor ?? `contém “${c.nome}”`}</code>)]);
  if (i.urls.length) linhas.push(["URL", i.urls.map((v) => <code key={v}>{v}</code>)]);
  if (i.metodos.length) linhas.push(["Método", i.metodos.map((v) => <code key={v}>{v}</code>)]);
  if (i.pedidos.length) linhas.push(["Pedido", i.pedidos.map((v) => <code key={v}>{v}</code>)]);
  if (i.sellers.length) linhas.push(["Seller", i.sellers.map((v) => <code key={v}>{v}</code>)]);
  if (i.skus.length) linhas.push(["SKU", i.skus.map((v) => <code key={v}>{v}</code>)]);
  if (i.ids.length) linhas.push(["Número", i.ids.map((v) => <code key={v}>{v}</code>)]);
  if (i.frases.length) linhas.push(["Texto exato", i.frases.map((v) => <code key={v}>"{v}"</code>)]);
  if (i.termos.length) linhas.push(["Palavras", i.termos.map((t) => (
    <code key={t.palavra} title={t.variantes.length ? `Também procura: ${t.variantes.join(", ")}` : undefined}>
      {t.palavra}{t.variantes.length ? <span className="muted"> / {t.variantes.join(" / ")}</span> : null}
    </code>
  ))]);
  if (i.nivel) linhas.push(["Nível", <span className={`estado ${i.nivel === "erro" ? "red" : "amber"}`}>{i.nivel === "erro" ? "Só erros" : "Só avisos"}</span>]);
  if (i.ignoradas.length) linhas.push(["Não procurei", <span className="muted small">{i.ignoradas.join(", ")} (descrevem o pedido, mas não aparecem no log)</span>]);
  if (i.excluir.length) linhas.push(["Fora", i.excluir.map((v) => <code key={v} className="els-fora">{v}</code>)]);
  return (
    <dl className="dec-dl">
      {linhas.map(([rot, v]) => <div key={rot} style={{ display: "contents" }}><dt>{rot}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

function LinhaDoc({ doc, campos, kql, i }: { doc: Documento; campos: CamposElastic; kql: string; i: Interpretacao }) {
  const [aberto, setAberto] = useState(false);
  const r = resumoDocumento(doc, campos);
  return (
    <div className={`els-doc ${aberto ? "on" : ""}`}>
      <button className="els-doc-cab" onClick={() => setAberto(!aberto)} aria-expanded={aberto}>
        {aberto ? <LuChevronDown /> : <LuChevronRight />}
        <span className="mono els-hora">{r.tempo ? dataHora(r.tempo) : "—"}</span>
        <span>{r.nivel ? <span className={`estado ${TOM_NIVEL(r.nivel)}`}>{r.nivel}</span> : null}</span>
        <span className="mono els-txt">{r.texto}</span>
      </button>
      {aberto && (
        <div className="els-doc-corpo">
          <div className="row" style={{ gap: 8 }}>
            <span className="muted small">Índice <span className="mono">{doc.indice}</span> · id <span className="mono">{doc.id}</span></span>
            <div className="spacer" />
            <BotaoCopiar texto={() => JSON.stringify(doc.fonte, null, 2)} rotulo="Copiar JSON" aviso="JSON copiado" />
            <BotaoCopiar texto={() => comoEvidencia(doc, kql, i.periodo)} rotulo="Copiar como evidência" aviso="Evidência copiada (com índice, consulta e horário)" />
          </div>
          <pre className="els-json">{JSON.stringify(doc.fonte, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}

function Conexao({ cfg, kibana, setKibana, onSalvo }: { cfg: ConfigElastic; kibana: string; setKibana: (v: string) => void; onSalvo: (c: ConfigElastic) => void }) {
  // Sem conexão salva, o formulário já vem com o Kibana da Plugg.to (login por usuário e senha, na VPN).
  const [url, setUrl] = useState(cfg.url ?? (kibana || PRESET_PLUGG.url));
  const [modo, setModo] = useState<ModoElastic>(cfg.modo ?? "kibana");
  const [indices, setIndices] = useState(cfg.indices ?? "logs-*");
  const [dataView, setDataView] = useState(cfg.dataView ?? (cfg.configurado ? "" : PRESET_PLUGG.dataView));
  const [aut, setAut] = useState<AutenticacaoElastic>(cfg.autenticacao ?? "basico");
  const [usuario, setUsuario] = useState(cfg.usuario ?? "");
  const [segredo, setSegredo] = useState("");
  const c0 = camposDe(cfg);
  const [campos, setCampos] = useState({ tempo: c0.tempo, mensagem: c0.mensagem, pedido: c0.pedido.join(", "), seller: c0.seller.join(", "), sku: c0.sku.join(", "),
    nivel: c0.nivel, url: c0.url, metodo: c0.metodo, sucesso: c0.sucesso, canal: c0.canal });
  const [msg, setMsg] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [sugestoes, setSugestoes] = useState<{ nome: string; tipo: string }[]>(cfg.teste?.campos ?? []);

  const rodar = async (f: () => Promise<ConfigElastic>, ok: (c: ConfigElastic) => string) => {
    setOcupado(true); setMsg(null);
    try {
      const c = await f();
      if (c.teste?.campos?.length) setSugestoes(c.teste.campos);
      setSegredo("");
      setMsg({ tom: "ok", texto: ok(c) });
      onSalvo(c);
    } catch (e) { setMsg({ tom: "erro", texto: (e as Error).message }); }
    setOcupado(false);
  };
  const qtd = (c: ConfigElastic) => (c.teste?.documentos != null ? `${c.teste.documentos.toLocaleString("pt-BR")} documentos no índice` : "");
  const salvar = () => {
    if (modo === "kibana" && url.trim()) setKibana(url.trim());
    void rodar(() => salvarConfigElastic({
      url, modo, indices, autenticacao: aut, usuario, dataView, campos,
      ...(aut === "apikey" ? { apiKey: segredo } : aut === "basico" ? { senha: segredo } : {}),
    }), (c) => `Conectado${qtd(c) ? `: ${qtd(c)}` : ""}. As buscas já usam esta conexão.`);
  };
  const mesmoEndereco = !!cfg.url && cfg.url === url.trim().replace(/\/app\/.*$/, "").replace(/\/+$/, "");
  const precisaSegredo = aut !== "nenhuma" && !(cfg.temCredencial && mesmoEndereco);
  const campo = (k: keyof typeof campos, rot: string, dica: string) => (
    <label className="els-campo" key={k}>
      <span className="label">{rot}</span>
      <input className="input mono" list="els-campos" value={campos[k]} placeholder={dica} onChange={(e) => setCampos({ ...campos, [k]: e.target.value })} />
    </label>
  );

  return (
    <section className="db-sec els-conexao" aria-labelledby="els-con">
      <header className="db-sec-head"><h2 id="els-con">Conexão</h2>
        {cfg.configurado && <span className="badge green"><LuCircleCheck /> Conectado{cfg.usuario ? ` como ${cfg.usuario}` : ""}</span>}
      </header>
      <div className="els-grade">
        <label className="els-campo els-larga">
          <span className="label">Endereço do Kibana</span>
          <input className="input mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://logs.internal.plugg.to" />
        </label>
        {aut === "basico" && (
          <label className="els-campo">
            <span className="label">Usuário</span>
            <input className="input" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoComplete="off" placeholder="o mesmo do navegador" />
          </label>
        )}
        {aut !== "nenhuma" && (
          <label className="els-campo">
            <span className="label">{aut === "apikey" ? "API key" : "Senha"}</span>
            <input className="input mono" type="password" autoComplete="off" value={segredo} onChange={(e) => setSegredo(e.target.value)}
              placeholder={precisaSegredo ? (aut === "apikey" ? "valor “encoded” da API key" : "") : "guardada neste computador (deixe em branco para manter)"} />
          </label>
        )}
      </div>

      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={ocupado || !url.trim() || !indices.trim() || (precisaSegredo && !segredo.trim()) || (aut === "basico" && !usuario.trim())} onClick={salvar}>
          {ocupado ? <LuLoader className="spin" /> : null} Salvar e testar
        </button>
        {cfg.configurado && <button className="btn" disabled={ocupado} onClick={() => void rodar(testarConfigElastic, (c) => `Conexão funcionando${qtd(c) ? `: ${qtd(c)}` : ""}.`)}>Testar</button>}
        <div className="spacer" />
        {cfg.configurado && <button className="btn ghost sm" disabled={ocupado} onClick={() => void rodar(apagarConfigElastic, () => "Conexão e senha apagadas deste computador.")}>Apagar conexão</button>}
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        Conecte a <strong>OpenVPN</strong> antes e use o mesmo usuário e senha do Kibana no navegador. A senha fica só neste computador, protegida pelo Windows.
        A busca só lê: no máximo 31 dias e 200 resultados por vez.
      </p>
      {msg && <Notice tone={msg.tom === "ok" ? undefined : "amber"}>{msg.texto}</Notice>}

      <details className="els-mais">
        <summary className="small">Avançado (não precisa mexer)</summary>
        <p className="muted small">Já vem pronto para o Kibana da Plugg.to. Só mude se os logs mudarem de lugar.</p>
        <div className="els-grade">
          <label className="els-campo">
            <span className="label">Índices</span>
            <input className="input mono" value={indices} onChange={(e) => setIndices(e.target.value)} placeholder="logs-*" />
          </label>
          <div className="els-campo els-dupla">
            <span className="label">Forma de login</span>
            <div className="seg" style={{ marginLeft: 0 }}>
              <button className={aut === "basico" ? "on" : ""} onClick={() => setAut("basico")}>Usuário e senha</button>
              <button className={aut === "apikey" ? "on" : ""} onClick={() => setAut("apikey")}>API key</button>
              <button className={aut === "nenhuma" ? "on" : ""} onClick={() => setAut("nenhuma")}>Sem login</button>
            </div>
          </div>
          <div className="els-campo">
            <span className="label">Endereço aponta para</span>
            <div className="seg" style={{ marginLeft: 0 }}>
              <button className={modo === "kibana" ? "on" : ""} onClick={() => setModo("kibana")}>Kibana</button>
              <button className={modo === "elasticsearch" ? "on" : ""} onClick={() => setModo("elasticsearch")} title="Só se te passarem o endereço direto do banco de logs">Banco direto</button>
            </div>
          </div>
          {modo === "kibana" && (
            <label className="els-campo">
              <span className="label">Data view do Discover</span>
              <input className="input mono" value={dataView} onChange={(e) => setDataView(e.target.value)} placeholder="id que aparece na URL do Discover" />
            </label>
          )}
          {campo("tempo", "Campo de data e hora", "@timestamp")}
          {campo("mensagem", "Campo da mensagem", "message")}
          {campo("seller", "Campo do seller", "ex.: user_id")}
          {campo("pedido", "Campo do pedido", "ex.: order_id")}
          {campo("sku", "Campo do SKU", "ex.: sku")}
          {campo("canal", "Campo do canal", "ex.: app")}
          {campo("url", "Campo da URL", "ex.: url")}
          {campo("metodo", "Campo do método", "ex.: method")}
          {campo("sucesso", "Campo de sucesso", "ex.: success")}
          {campo("nivel", "Campo do nível", "ex.: log.level")}
        </div>
        <datalist id="els-campos">{sugestoes.map((s) => <option key={s.nome} value={s.nome}>{s.tipo}</option>)}</datalist>
      </details>
    </section>
  );
}

export function ElasticSearch({ onBack }: { onBack?: () => void }) {
  const [texto, setTexto] = useState("");
  const [buscado, setBuscado] = useState<{ texto: string; quando: Date; app: string } | null>(null);
  const [cfg, setCfg] = useState<ConfigElastic | null>(null);
  const [motorOk, setMotorOk] = useState(true);
  const [verConexao, setVerConexao] = useState(false);
  const [kibana, setKibana] = useSetting("elastic.kibana", "");
  const [tamanho, setTamanho] = useSetting("elastic.tamanho", 50);
  const [recentes, setRecentes] = useSetting<string[]>("elastic.recentes", []);
  const [indice, setIndice] = useState("");
  const [app, setApp] = useSetting("elastic.app", "");
  const [res, setRes] = useState<ResultadoElastic | null>(null);
  const [erro, setErro] = useState("");
  const [buscando, setBuscando] = useState(false);
  const entrada = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    lerConfigElastic()
      .then((c) => { setCfg(c); if (!c.configurado) setVerConexao(true); })
      .catch(() => { setMotorOk(false); setCfg({ configurado: false, campos: CAMPOS_PADRAO }); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const campos = camposDe(cfg);
  // O texto é interpretado enquanto o analista escreve; a busca usa o texto e o horário do clique.
  const previa = useMemo(() => (texto.trim() ? comApp(interpretar(texto), app) : null), [texto, app]);
  const atual = useMemo(() => (buscado ? comApp(interpretar(buscado.texto, buscado.quando), buscado.app) : null), [buscado]);
  const mostrada = previa ?? atual;
  const kql = mostrada ? montarKql(mostrada, campos) : "";
  const kqlBuscado = atual ? montarKql(atual, campos) : "";
  const enderecoKibana = kibana || (cfg?.modo === "kibana" ? cfg.url ?? "" : cfg?.configurado ? "" : PRESET_PLUGG.url);
  const dataView = cfg?.configurado ? cfg.dataView ?? "" : PRESET_PLUGG.dataView;
  const indices = (cfg?.indices ?? "").split(",").filter(Boolean);
  const mudou = !!buscado && texto.trim() !== "" && (texto.trim() !== buscado.texto || app !== buscado.app);

  const buscar = async (t = texto) => {
    const limpo = t.trim();
    if (!limpo) return;
    const quando = new Date();
    setBuscado({ texto: limpo, quando, app });
    setRecentes([limpo, ...recentes.filter((r) => r !== limpo)].slice(0, 6));
    setRes(null); setErro("");
    if (!cfg?.configurado) return;
    setBuscando(true);
    try { setRes(await buscarNoElastic(montarConsulta(comApp(interpretar(limpo, quando), app), campos, tamanho), indice)); }
    catch (e) { setErro((e as Error).message); }
    setBuscando(false);
  };

  const sel = { width: "auto", height: 30, padding: "0 8px", fontSize: 12.5 } as const;
  return (
    <>
      <PageHeader title="Busca no Elastic" onBack={onBack}
        subtitle="Escreva o que procura do seu jeito. O app entende pedido, seller, SKU, período e erro, monta a consulta e busca só para ler."
        actions={<button className={`btn sm ${verConexao ? "primary" : ""}`} onClick={() => setVerConexao(!verConexao)}>
          <LuPlug /> Conexão{" "}
          {cfg?.configurado ? <span className="estado green">ligada</span> : <span className="estado neutral">não feita</span>}
        </button>} />

      {!motorOk && <Notice tone="amber">O motor do N1 Toolbox não respondeu. A consulta é montada mesmo assim; para buscar daqui, abra o app pelo atalho.</Notice>}
      {verConexao && cfg && <Conexao cfg={cfg} kibana={kibana} setKibana={setKibana} onSalvo={(c) => { setCfg(c); if (c.configurado) setVerConexao(false); }} />}

      <div className="els-busca">
        <label className="els-app" title="Canal (campo app do Kibana). Deixe vazio para todos.">
          <span className="els-app-rot">app</span>
          <input className="input mono" list="els-apps" value={app} onChange={(e) => setApp(e.target.value.trim())} placeholder="todos" aria-label="App (canal)" />
          <datalist id="els-apps">{APPS_PLUGG.map((a) => <option key={a} value={a} />)}</datalist>
          {app && <button className="icon-btn els-app-x" title="Todos os apps" aria-label="Todos os apps" onClick={() => setApp("")}><LuX /></button>}
        </label>
        <div className="els-caixa">
          <LuSearch className="els-lupa" aria-hidden />
          <textarea ref={entrada} className="textarea els-entrada" rows={2} autoFocus spellCheck={false} value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void buscar(); } }}
            placeholder="Ex.: seller 9997 PUT com erro na https://www.bling.com.br/Api/v3/produtos/4228 nos últimos 7 dias" aria-label="O que você procura" />
          {texto && <button className="icon-btn els-limpar" title="Limpar" aria-label="Limpar" onClick={() => { setTexto(""); entrada.current?.focus(); }}><LuX /></button>}
        </div>
        <button className="btn primary" disabled={!texto.trim() || buscando} onClick={() => void buscar()}>
          {buscando ? <LuLoader className="spin" /> : <LuSearch />} {cfg?.configurado ? "Buscar" : "Montar busca"}
        </button>
      </div>
      <div className="chips els-exemplos">
        <span className="muted small">{recentes.length ? "Recentes:" : "Exemplos:"}</span>
        {(recentes.length ? recentes : EXEMPLOS).map((e) => (
          <button key={e} className="chip" onClick={() => { setTexto(e); void buscar(e); }}>{e}</button>
        ))}
        {recentes.length > 0 && <button className="link-btn small" onClick={() => setRecentes([])}>limpar</button>}
      </div>

      {mostrada && (
        <div className="dec els-meio">
          <section className="db-sec">
            <header className="db-sec-head"><h2>O que entendi</h2>{mudou && <span className="muted small">aperte Enter para buscar de novo</span>}</header>
            {interpretacaoVazia(mostrada) && <p className="muted small" style={{ margin: 0 }}>Só o período. Escreva um pedido, seller, SKU, erro ou palavra do log para filtrar.</p>}
            <Entendi i={mostrada} />
            {mostrada.avisos.map((a) => <Notice key={a} tone="amber">{a}</Notice>)}
          </section>
          <section className="db-sec">
            <header className="db-sec-head"><h2>Consulta (KQL)</h2><div className="spacer" />
              {kql && <BotaoCopiar texto={kql} aviso="Consulta copiada. Cole na barra de busca do Discover." />}
              {enderecoKibana && <a className="btn sm" href={urlDiscover(enderecoKibana, kql, mostrada.periodo, dataView)} target="_blank" rel="noopener noreferrer"><LuExternalLink /> Abrir no Kibana</a>}
            </header>
            <pre className="els-kql">{kql || <span className="muted">(sem filtro de texto: tudo no período)</span>}</pre>
            {!enderecoKibana && <p className="muted small" style={{ margin: 0 }}>Guarde o endereço do Kibana em <button className="link-btn" onClick={() => setVerConexao(true)}>Conexão</button> para abrir a busca pronta no Discover.</p>}
          </section>
        </div>
      )}

      {buscado && (
        <section className="db-sec els-resultados" aria-labelledby="els-res">
          <header className="db-sec-head">
            <h2 id="els-res">Resultados</h2>
            {res && <span className="muted small">{res.maisQue ? "mais de " : ""}{res.total.toLocaleString("pt-BR")} {res.total === 1 ? "documento" : "documentos"}{res.total > res.documentos.length ? `, mostrando os ${res.documentos.length} mais recentes` : ""} · {res.tempoMs ?? "?"} ms · <span className="mono">{res.indice}</span></span>}
            <div className="spacer" />
            {cfg?.configurado && indices.length > 1 && (
              <select className="select" style={sel} value={indice} onChange={(e) => setIndice(e.target.value)} aria-label="Índice">
                <option value="">Todos os índices</option>
                {indices.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            )}
            {cfg?.configurado && (
              <select className="select" style={sel} value={tamanho} onChange={(e) => setTamanho(Number(e.target.value))} aria-label="Quantos resultados">
                {[50, 100, 200].map((n) => <option key={n} value={n}>{n} resultados</option>)}
              </select>
            )}
          </header>
          {!cfg?.configurado ? (
            <Vazio icon={<LuPlug />} titulo="Conexão com o Elastic ainda não feita"
              acao={<button className="btn sm" onClick={() => setVerConexao(true)}>Fazer a conexão</button>}>
              A consulta acima já está pronta para copiar{enderecoKibana ? " ou abrir no Kibana" : ""}. Com a conexão feita, os resultados aparecem aqui.
            </Vazio>
          ) : buscando ? (
            <p className="tabela-vazia"><LuLoader className="spin" /> Buscando no Elastic…</p>
          ) : erro ? (
            <Notice tone="amber">{erro}</Notice>
          ) : res && res.documentos.length === 0 ? (
            <p className="tabela-vazia">Nada encontrado ({atual?.periodo.rotulo.toLowerCase()}). Tente um período maior ou menos palavras.</p>
          ) : res && atual ? (
            <>
              {res.parcial && <Notice tone="amber">O Elastic demorou e devolveu só parte do resultado. Diminua o período para ver tudo.</Notice>}
              <div className="els-lista">
                {res.documentos.map((d) => <LinhaDoc key={`${d.indice}/${d.id}`} doc={d} campos={campos} kql={kqlBuscado} i={atual} />)}
              </div>
            </>
          ) : null}
        </section>
      )}
    </>
  );
}
