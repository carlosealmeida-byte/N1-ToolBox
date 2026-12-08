import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/bancada.css";
import "./styles/console.css";

createRoot(document.getElementById("root")!).render(<App />);
