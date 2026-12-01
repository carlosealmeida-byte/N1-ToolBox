"""Ponto de entrada: python -m synchub"""

import ctypes
import sys


def main():
    if sys.platform.startswith("win"):
        try:  # a barra de tarefas mostra o ícone do SyncHub, e não o do Python
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Plugg.SyncHub")
        except Exception:
            pass
    from .ui.app import SyncHubApp
    SyncHubApp().mainloop()


if __name__ == "__main__":
    main()
