# Extensão N1 Toolbox (Chrome / Edge)

Leva o chamado do Salesforce para o aplicativo N1 Toolbox. A extensão **não abre abas nem janelas**:
ela conversa com o aplicativo pelo motor local (`127.0.0.1:47615`).
- reconhece o chamado (Case) aberto no Salesforce Lightning, lendo apenas o que está visível
  (inclusive a **Unidade de Negócio**: só chamados PLUGG.TO podem ser analisados);
- "Analisar no N1 Toolbox" / "Preparar para N2": manda o chamado e traz a janela do app para a frente;
- atende as buscas no Jira que o app pede, com a sua sessão do navegador;
- Motor de Investigação (0.8+): lê do caso descrição, prioridade, conta, datas e campos relevantes (sem campos
  pessoais) e, do Jira, status com a categoria, prioridade, responsável, labels, componentes, datas, links com o
  tipo e as mudanças de status (API REST v2 documentada);
- formata pedidos rapidamente (mesma regra do programa).

Não lê cookies nem senhas. O ID da extensão é fixo (campo `key` do manifest) e o motor só aceita esse ID.

## Instalar
1. Abra `chrome://extensions` (no Edge: `edge://extensions`).
2. Ative o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `extensao` do N1 Toolbox (app instalado: `%LOCALAPPDATA%\Programs\N1 Toolbox\extensao`).
4. Fixe o ícone N1 na barra (ícone de quebra-cabeça → alfinete).

Para atualizar: substitua a pasta e clique em **Recarregar** no cartão da extensão.
