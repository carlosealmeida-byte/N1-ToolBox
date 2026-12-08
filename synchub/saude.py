"""Central de Saúde das integrações: o estado REAL de cada conexão do N1 Toolbox, para Configurações.

Nada é simulado. Cada item vem de uma verificação feita agora (ou da última vez que o próprio app usou a
integração): motor, extensão do navegador, Jira (token pessoal ou sessão do navegador), Salesforce
(chamado aberto, casos parecidos e base de casos) e a página de status da Plugg.to.
Estados: "ok", "atencao", "erro", "inativo" (não configurado / ainda não usado).
"""

import threading
import time
from datetime import datetime, timezone

from . import elastic, jira_direto

TESTE_JIRA_VALIDADE = 60  # segundos: o teste do token do Jira não roda a cada clique
_teste_jira = {"em": 0.0, "resultado": None}
_trava_jira = threading.Lock()


def _iso(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat() if t else None


def item(chave, nome, estado, resumo, *, ultima=None, erro="", erro_em=None, permissoes="", orientacao=""):
    return {"chave": chave, "nome": nome, "estado": estado, "resumo": resumo, "ultimaComunicacao": _iso(ultima),
            "erroRecente": erro, "erroEm": _iso(erro_em), "permissoes": permissoes, "orientacao": orientacao}


def _uso(canal, *acoes):
    """Última vez que o app usou uma destas ações pela extensão (sucesso e erro mais recentes)."""
    registros = [canal.ultimos[a] for a in acoes if a in canal.ultimos]
    sucesso = max((r.get("sucessoEm") or 0 for r in registros), default=0)
    com_erro = max(registros, key=lambda r: r.get("erroEm") or 0, default={})
    erro_em = com_erro.get("erroEm") or 0
    erro = com_erro.get("erro", "") if erro_em and erro_em > sucesso else ""
    return sucesso, erro, erro_em


def testar_jira(forcar=False, testar=jira_direto.testar):
    with _trava_jira:
        agora = time.time()
        if not forcar and _teste_jira["resultado"] and agora - _teste_jira["em"] < TESTE_JIRA_VALIDADE:
            return _teste_jira["resultado"], _teste_jira["em"]
        try:
            resultado = {"ok": True, "usuario": testar().get("usuario", "")}
        except Exception as erro:  # sem rede, token vencido, Jira fora
            resultado = {"ok": False, "erro": str(erro)[:300] or "Falha ao falar com o Jira."}
        _teste_jira.update(em=agora, resultado=resultado)
        return resultado, agora


def verificar(servidor, base_casos, versao_app, forcar=False, tem_token=jira_direto.tem_token, testar=jira_direto.testar):
    canal = servidor.canal
    itens = []
    agora = time.time()

    itens.append(item("motor", "Motor local (ponte 127.0.0.1)", "ok",
                      f"Respondendo nesta verificação. Versão do app: {versao_app}.", ultima=agora,
                      permissoes="Só escuta neste computador. Recusa páginas de outros sites.",
                      orientacao=""))

    st = canal.status()
    ultimo_contato = (agora - (time.monotonic() - canal.ultimo_contato)) if canal.ultimo_contato else None
    if not st["conectada"]:
        itens.append(item("extensao", "Extensão do navegador", "erro" if canal.ultimo_contato else "inativo",
                          "Não falou com o app no último minuto." if canal.ultimo_contato else "Ainda não se conectou desde que o app abriu.",
                          ultima=ultimo_contato, permissoes="Lê o chamado aberto no Salesforce quando você clica; busca no Jira com a sua sessão.",
                          orientacao="Abra o Chrome/Edge. Se continuar, em Configurações > Extensão clique em Instalar extensão e depois em Recarregar (↻)."))
    elif st["desatualizada"]:
        itens.append(item("extensao", "Extensão do navegador", "atencao", f"Conectada, mas desatualizada ({st['versao']}; o app traz a {st['esperada']}).",
                          ultima=ultimo_contato, permissoes="Lê o chamado aberto no Salesforce quando você clica; busca no Jira com a sua sessão.",
                          orientacao="Na página de extensões do navegador, clique em Recarregar (↻) no N1 Toolbox."))
    else:
        itens.append(item("extensao", "Extensão do navegador", "ok", f"Conectada (versão {st['versao'] or '?'}).", ultima=ultimo_contato,
                          permissoes="Lê o chamado aberto no Salesforce quando você clica; busca no Jira com a sua sessão."))

    # Jira: o token pessoal é testado de verdade; sem token, vale o último uso pela extensão.
    sucesso, erro, erro_em = _uso(canal, "jiraSearch", "jiraIssue")
    if tem_token():
        r, em = testar_jira(forcar, testar)
        if r["ok"]:
            itens.append(item("jira", "Jira (jira.linx.com.br · PLUGG)", "ok", f"Token pessoal aceito pelo Jira{' · ' + r['usuario'] if r.get('usuario') else ''}.",
                              ultima=em, permissoes="Somente leitura: buscar e abrir issues, com as permissões do seu usuário."))
        else:
            itens.append(item("jira", "Jira (jira.linx.com.br · PLUGG)", "erro", "O Jira recusou ou não respondeu ao teste do token.", erro=r["erro"], erro_em=em,
                              permissoes="Somente leitura.", orientacao="Se o token venceu, gere outro no Jira (Perfil > Tokens de acesso pessoal) e salve em Configurações > Jira."))
    elif not st["conectada"]:
        itens.append(item("jira", "Jira (jira.linx.com.br · PLUGG)", "inativo", "Sem token pessoal e sem a extensão conectada.", erro=erro, erro_em=erro_em or None,
                          orientacao="Conecte a extensão (pela sua sessão no navegador) ou salve um token pessoal em Configurações > Jira."))
    elif erro:
        itens.append(item("jira", "Jira (jira.linx.com.br · PLUGG)", "erro", "A última busca pela extensão falhou.", ultima=sucesso or None, erro=erro, erro_em=erro_em,
                          permissoes="Somente leitura, pela sua sessão no navegador.", orientacao=("O Jira limitou as consultas por excesso de buscas seguidas (429). Espere um minuto e tente de novo; o app já espera e repete sozinho."
                                      if "429" in (erro or "") else "Abra o jira.linx.com.br no navegador (logado) e tente de novo.")))
    else:
        itens.append(item("jira", "Jira (jira.linx.com.br · PLUGG)", "ok" if sucesso else "inativo",
                          "Última busca pela extensão deu certo." if sucesso else "Pela sua sessão no navegador. Ainda não usado desde que o app abriu.",
                          ultima=sucesso or None, permissoes="Somente leitura, pela sua sessão no navegador."))

    # Salesforce: chamado aberto (extensão), casos parecidos e base de casos (relatório).
    sucesso, erro, erro_em = _uso(canal, "sfBuscar", "sfCaso", "sfIdCaso", "sfRelatorio")
    base = base_casos()
    total, atualizada = len(base.get("casos") or []), base.get("atualizadoEm")
    detalhes = [f"Base de casos: {total} casos" + (f", atualizada em {atualizada[:10]}" if atualizada else "") if total else "Base de casos não configurada"]
    if canal.caso:
        detalhes.append(f"chamado recebido nesta sessão: {canal.caso.get('numero') or canal.caso.get('id') or '?'}")
    estado_sf = "erro" if erro else ("ok" if (sucesso or total or canal.caso) else "inativo")
    if estado_sf == "ok" and total and atualizada:
        try:
            idade = agora - datetime.fromisoformat(atualizada.replace("Z", "+00:00")).timestamp()
            if idade > 3 * 86400:
                estado_sf = "atencao"
                detalhes.append("a base tem mais de 3 dias")
        except ValueError:
            pass
    itens.append(item("salesforce", "Salesforce (sessão do navegador)", estado_sf, "; ".join(detalhes) + ".", ultima=sucesso or None,
                      erro=erro, erro_em=erro_em or None, permissoes="Somente leitura do que a sua sessão já vê. Nenhuma API oficial liberada ainda.",
                      orientacao="Abra o Salesforce no navegador (logado) e use Configurações > Base de casos > Atualizar base."
                      if estado_sf != "ok" else ""))

    sp = servidor.status_plugg.estado()
    if sp["atual"]:
        itens.append(item("status", "Página de status da Plugg.to", "ok", "Última consulta deu certo.", ultima=_ts(sp["sucessoEm"]),
                          permissoes="Página pública, só leitura."))
    elif sp["tentativaEm"]:
        itens.append(item("status", "Página de status da Plugg.to", "erro", "Não foi possível atualizar o status.", ultima=_ts(sp["sucessoEm"]),
                          erro=sp["erro"], erro_em=_ts(sp["tentativaEm"]), permissoes="Página pública, só leitura.",
                          orientacao="Confira a internet. O app tenta de novo sozinho."))
    else:
        itens.append(item("status", "Página de status da Plugg.to", "inativo", "Ainda não consultada nesta sessão (abra a aba Status da Plugg.to).",
                          permissoes="Página pública, só leitura."))

    itens.append(item_elastic())

    itens.append(item("ia", "IA", "inativo", "Não usada. A análise e a resposta ao seller são feitas por regras, e nenhum dado de chamado sai do computador."))
    return {"verificadoEm": _iso(agora), "itens": itens}


def item_elastic(config=None, est=None):
    config = config if config is not None else elastic.ler_config()
    est = est if est is not None else elastic.estado()
    nome = "Elastic (busca de logs)"
    permissoes = "Somente leitura: busca nos índices listados na Conexão, no máximo 31 dias e 200 resultados por vez."
    if not config:
        return item("elastic", nome, "inativo", "Não configurado.", permissoes=permissoes,
                    orientacao="Em Ferramentas > Busca no Elastic, abra Conexão e preencha o endereço, o login e o índice.")
    resumo = f"{'Kibana' if config.get('modo') == 'kibana' else 'Elasticsearch'} · {config.get('indices', '')}"
    if est["erro"] and est["erroEm"] > est["sucessoEm"]:
        return item("elastic", nome, "erro", resumo + ". A última busca falhou.", ultima=est["sucessoEm"] or None, erro=est["erro"],
                    erro_em=est["erroEm"], permissoes=permissoes, orientacao="Abra Busca no Elastic > Conexão e clique em Testar.")
    return item("elastic", nome, "ok" if est["sucessoEm"] else "inativo",
                resumo + (". Última busca deu certo." if est["sucessoEm"] else ". Ainda não usado desde que o app abriu."),
                ultima=est["sucessoEm"] or None, permissoes=permissoes)


def _ts(iso):
    if not iso:
        return None
    try:
        return datetime.fromisoformat(iso).timestamp()
    except ValueError:
        return None

