import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { sincronizarPreferencias } from "./data/preferencias";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/bancada.css";
import "./styles/console.css";
import "./styles/recorrencias.css";

// As preferências guardadas pelo motor voltam antes da primeira tela (no máximo 1,5 s sem motor).
void sincronizarPreferencias().finally(() => createRoot(document.getElementById("root")!).render(<App />));
