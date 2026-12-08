import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Em desenvolvimento, /api e /kb-img vão para o motor local (python -m synchub.ponte --sem-janela),
// então a interface do Vite mostra os mesmos estados do app instalado.
const MOTOR = "http://127.0.0.1:47615";
// O motor só aceita Host e Origin dele mesmo: o proxy reescreve os dois.
const motor = {
  target: MOTOR, changeOrigin: true,
  configure: (proxy: { on: (ev: "proxyReq", cb: (req: { setHeader: (k: string, v: string) => void; getHeader: (k: string) => unknown }) => void) => void }) =>
    proxy.on("proxyReq", (req) => { if (req.getHeader("origin")) req.setHeader("origin", MOTOR); }),
};
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: ["../.."] }, proxy: { "/api": motor, "/kb-img": motor } },
});
