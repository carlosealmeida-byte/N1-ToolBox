"""N1 Toolbox como aplicativo de verdade: janela própria (WebView2 do Windows), sem navegador e sem .bat.

O motor (synchub.ponte) roda dentro do próprio aplicativo e fecha junto com a janela.
Uso: N1 Toolbox.exe   (ou, em desenvolvimento: python -m synchub.app)
"""

import json
import os
import sys
import threading
import urllib.request

from .ponte import HOST, PORTA, criar_servidor

TITULO = "N1 Toolbox"


def pasta_dados():
    """Onde a janela guarda os dados locais (localStorage): fica no perfil do usuário e sobrevive às atualizações."""
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox", "janela")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def ja_aberto():
    """Se outro N1 Toolbox já está aberto, pede para ele vir para a frente e devolve True."""
    try:
        with urllib.request.urlopen(f"http://{HOST}:{PORTA}/api/status", timeout=1.5) as r:
            if json.load(r).get("app") != "synchub":
                return False
        pedido = urllib.request.Request(f"http://{HOST}:{PORTA}/api/janela/abrir", data=b'{"rota": ""}',
                                        headers={"Content-Type": "application/json"}, method="POST")
        urllib.request.urlopen(pedido, timeout=1.5).close()
        return True
    except Exception:
        return False


def trazer_para_frente():
    """Traz a janela do app para a frente sem travar nada.

    Não usa os métodos da janela do pywebview: eles esperam a thread da interface responder e, chamados
    pela ponte (outra thread), deixavam o app "Não está respondendo". As chamadas do Windows abaixo são
    assíncronas: só pedem ao sistema para mostrar a janela e voltam na hora.
    """
    if not sys.platform.startswith("win"):
        return
    try:
        import ctypes
        user32 = ctypes.windll.user32
        hwnd = user32.FindWindowW(None, TITULO)
        if not hwnd:
            return
        if user32.IsIconic(hwnd):
            user32.ShowWindowAsync(hwnd, 9)  # SW_RESTORE
        if not user32.SetForegroundWindow(hwnd):
            user32.FlashWindow(hwnd, True)  # o Windows pode recusar o foco: pisca na barra de tarefas
    except Exception:
        pass


def usar_certificados_do_windows():
    """HTTPS do motor (GitHub, Plugg.to, Jira) passa a validar certificados como o Windows valida.

    O Python empacotado lê só parte das raízes do Windows; sem isto, redes com proxy/antivírus que
    inspecionam HTTPS (ou raízes que o Windows baixa sob demanda) davam "não foi possível consultar".
    """
    try:
        import truststore
        truststore.inject_into_ssl()
    except Exception:
        pass  # sem o pacote (rodando do código-fonte): segue com os certificados do Python


def main():
    if ja_aberto():
        return
    import webview  # pywebview: só é necessário no aplicativo

    usar_certificados_do_windows()
    # Versão nova não é mais instalada às escondidas antes da janela abrir: a tela pergunta ao abrir
    # ("Versão X disponível, atualizar agora?") e o analista escolhe a hora.

    servidor = criar_servidor()
    threading.Thread(target=servidor.serve_forever, daemon=True).start()

    janela = webview.create_window(TITULO, f"http://{HOST}:{PORTA}/", width=1320, height=880, min_size=(980, 640))

    servidor.canal.ao_abrir = trazer_para_frente
    try:
        webview.start(private_mode=False, storage_path=pasta_dados())
    finally:
        servidor.shutdown()
        servidor.server_close()


if __name__ == "__main__":
    sys.exit(main())
