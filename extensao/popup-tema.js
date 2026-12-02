// Tema do popup: claro por padrão; o botão no topo alterna para o escuro e a escolha fica salva.
(function () {
  const raiz = document.documentElement;
  let tema = "claro";
  try { tema = localStorage.getItem("n1-popup-tema") || "claro"; } catch (e) {}
  raiz.dataset.tema = tema;
  document.addEventListener("DOMContentLoaded", () => {
    const botao = document.getElementById("tema");
    if (!botao) return;
    const rotulo = () => (botao.title = raiz.dataset.tema === "escuro" ? "Usar tema claro" : "Usar tema escuro");
    rotulo();
    botao.onclick = () => {
      raiz.dataset.tema = raiz.dataset.tema === "escuro" ? "claro" : "escuro";
      try { localStorage.setItem("n1-popup-tema", raiz.dataset.tema); } catch (e) {}
      rotulo();
    };
  });
})();
