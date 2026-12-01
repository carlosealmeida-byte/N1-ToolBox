// Gerado por scripts/gerar_catalogo.py a partir de synchub/core/consultas.py. Não edite à mão.
import type { Consulta } from "./synchub";

export const CATALOGO_PADRAO: { canais: string[]; consultas: Consulta[] } = {
 "canais": [
  "Plugg.to",
  "Mercado Livre",
  "Magazine Luiza",
  "Netshoes",
  "Dafiti",
  "Amazon"
 ],
 "consultas": [
  {
   "id": "plugg_pedido",
   "canal": "Plugg.to",
   "nome": "Pedido",
   "descricao": "Status, itens, envio, nota fiscal e valores do pedido na Plugg.to.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token da API Plugg.to do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "ID do pedido",
     "dica": "ID Plugg do pedido",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "plugg_sku",
   "canal": "Plugg.to",
   "nome": "Produto por SKU",
   "descricao": "Nome, estoque, preço, fotos e variações do produto na Plugg.to.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token da API Plugg.to do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "sku",
     "rotulo": "SKU",
     "dica": "SKU do produto ou da variação",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "plugg_historico",
   "canal": "Plugg.to",
   "nome": "Histórico de alterações",
   "descricao": "Registro de alterações feitas no pedido ou produto (logs da Plugg.to).",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token da API Plugg.to do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "registro",
     "rotulo": "ID do registro",
     "dica": "ID Plugg do pedido ou produto",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "plugg_frete",
   "canal": "Plugg.to",
   "nome": "Simular frete",
   "descricao": "Cotação de frete da Plugg.to para um SKU e CEP (apenas consulta).",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token da API Plugg.to do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "cep",
     "rotulo": "CEP",
     "dica": "Somente números",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "sku",
     "rotulo": "SKU",
     "dica": "SKU do produto",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "quantidade",
     "rotulo": "Quantidade",
     "dica": "Ex.: 1",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "plugg_alterados_por",
   "canal": "Plugg.to",
   "nome": "Produtos alterados por aplicação",
   "descricao": "Produtos modificados por uma aplicação (client_id) específica.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token da API Plugg.to do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "client_id",
     "rotulo": "Client ID",
     "dica": "client_id da aplicação",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "plugg_etiqueta",
   "canal": "Plugg.to",
   "nome": "Etiqueta do pedido",
   "descricao": "Etiqueta de envio disponível para o pedido na Plugg.to.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token da API Plugg.to do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "ID do pedido",
     "dica": "ID Plugg do pedido",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "plugg_aplicacao",
   "canal": "Plugg.to",
   "nome": "Nome da aplicação",
   "descricao": "Mostra a qual aplicação pertence um client_id da Plugg.to.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "client_id",
     "rotulo": "Client ID",
     "dica": "client_id da aplicação",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_anuncio",
   "canal": "Mercado Livre",
   "nome": "Anúncio",
   "descricao": "Título, status, preço, estoque, fotos e variações do anúncio.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "anuncio",
     "rotulo": "ID do anúncio",
     "dica": "Ex.: MLB1234567890",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_campanhas",
   "canal": "Mercado Livre",
   "nome": "Ver se o anúncio está em campanha",
   "descricao": "Mostra se o anúncio participa de campanhas/promoções, com tipo, status, preço e período.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "anuncio",
     "rotulo": "ID do anúncio",
     "dica": "Ex.: MLB1234567890",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_frete_gratis",
   "canal": "Mercado Livre",
   "nome": "Frete grátis do anúncio",
   "descricao": "Opções e custo de frete grátis do anúncio para o seller.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "usuario",
     "rotulo": "ID do usuário",
     "dica": "ID do seller no ML",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "anuncio",
     "rotulo": "ID do anúncio",
     "dica": "MLB...",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_erros_imagem",
   "canal": "Mercado Livre",
   "nome": "Erros de imagem",
   "descricao": "Motivo de recusa de uma imagem enviada ao Mercado Livre.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "imagem",
     "rotulo": "ID da imagem",
     "dica": "Ex.: 12345-MLB678_012021",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_estoque_user_product",
   "canal": "Mercado Livre",
   "nome": "Estoque por user product (multiorigem)",
   "descricao": "Estoque por local para contas multiorigem (user_product_id começa com MLBU).",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "user_product",
     "rotulo": "User product ID",
     "dica": "Ex.: MLBU1234567890",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_atualizar_estoque",
   "canal": "Mercado Livre",
   "nome": "Atualizar estoque do anúncio  [altera dados]",
   "descricao": "ALTERA o estoque (available_quantity) do anúncio. Pede confirmação antes de enviar. Em contas multiorigem o ML ignora esta alteração: use o estoque por local.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "PUT",
   "alteraDados": true,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "anuncio",
     "rotulo": "ID do anúncio",
     "dica": "Ex.: MLB1234567890",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "quantidade",
     "rotulo": "Novo estoque",
     "dica": "Número inteiro (0 pausa o anúncio)",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": true,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_pedido",
   "canal": "Mercado Livre",
   "nome": "Pedido",
   "descricao": "Status, itens, pagamento e envio do pedido no Mercado Livre.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "ID do pedido",
     "dica": "Número do pedido no ML",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_pack",
   "canal": "Mercado Livre",
   "nome": "Pack (carrinho)",
   "descricao": "Pedidos que compõem um pack (compra com vários itens).",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pack",
     "rotulo": "ID do pack",
     "dica": "pack_id do pedido",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_envio",
   "canal": "Mercado Livre",
   "nome": "Envio (shipment)",
   "descricao": "Status, modo de envio, rastreio e prazos do envio.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "envio",
     "rotulo": "ID do envio",
     "dica": "shipment_id",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_envio_historico",
   "canal": "Mercado Livre",
   "nome": "Histórico do envio",
   "descricao": "Linha do tempo de status do envio.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "envio",
     "rotulo": "ID do envio",
     "dica": "shipment_id",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_custos_envio",
   "canal": "Mercado Livre",
   "nome": "Custos do envio",
   "descricao": "Quanto o comprador e o seller pagaram pelo frete de um envio.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "envio",
     "rotulo": "ID do envio",
     "dica": "shipment_id do pedido",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_envio_fiscal",
   "canal": "Mercado Livre",
   "nome": "Dados fiscais do envio",
   "descricao": "Dados de nota fiscal vinculados ao envio.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "envio",
     "rotulo": "ID do envio",
     "dica": "shipment_id",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_etiqueta",
   "canal": "Mercado Livre",
   "nome": "Etiqueta do envio (PDF)",
   "descricao": "Baixa a etiqueta do envio em PDF e abre no leitor (envio precisa estar ready_to_ship).",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "pdf",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "envio",
     "rotulo": "ID do envio",
     "dica": "shipment_id (somente números)",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_usuario",
   "canal": "Mercado Livre",
   "nome": "Conta do seller",
   "descricao": "Apelido, situação da conta e reputação do seller.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "usuario",
     "rotulo": "ID do usuário",
     "dica": "ID do seller no ML",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_eu",
   "canal": "Mercado Livre",
   "nome": "Dono do token (users/me)",
   "descricao": "Mostra a qual conta do Mercado Livre o token pertence.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_infracoes",
   "canal": "Mercado Livre",
   "nome": "Infrações (moderação)",
   "descricao": "Infrações e moderações aplicadas aos anúncios do seller.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "usuario",
     "rotulo": "ID do usuário",
     "dica": "ID do seller no ML",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_lojas",
   "canal": "Mercado Livre",
   "nome": "Lojas e locais de estoque",
   "descricao": "Lojas / locais de estoque cadastrados pelo seller (substitui a consulta antiga stores/{id}).",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "usuario",
     "rotulo": "ID do usuário",
     "dica": "ID do seller no ML",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_modos_envio",
   "canal": "Mercado Livre",
   "nome": "Modos de envio para a categoria",
   "descricao": "Modos de envio (me1, me2, custom...) que o seller pode usar na categoria. Apenas consulta.",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "POST",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "usuario",
     "rotulo": "ID do usuário",
     "dica": "ID do seller no ML",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "categoria",
     "rotulo": "ID da categoria",
     "dica": "Ex.: MLB5095",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_categoria",
   "canal": "Mercado Livre",
   "nome": "Categoria",
   "descricao": "Nome e caminho completo de uma categoria (consulta pública).",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Opcional: esta consulta é pública",
     "segredo": true,
     "obrigatorio": false,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "categoria",
     "rotulo": "ID da categoria",
     "dica": "Ex.: MLB5095",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_categoria_atributos",
   "canal": "Mercado Livre",
   "nome": "Atributos da categoria",
   "descricao": "Todos os atributos da categoria, indicando os obrigatórios (consulta pública).",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Opcional: esta consulta é pública",
     "segredo": true,
     "obrigatorio": false,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "categoria",
     "rotulo": "ID da categoria",
     "dica": "Ex.: MLB5095",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_atributos",
   "canal": "Mercado Livre",
   "nome": "Atributos obrigatórios da categoria",
   "descricao": "Ficha técnica exigida pela categoria (ajuda em erros de cadastro).",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "categoria",
     "rotulo": "ID da categoria",
     "dica": "Ex.: MLB5095",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "meli_preferencias_envio_categoria",
   "canal": "Mercado Livre",
   "nome": "Envio aceito pela categoria",
   "descricao": "Modos de envio que a categoria aceita (shipping_preferences).",
   "aviso": "A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; sem ela, a resposta costuma ser 403 (\"PolicyAgent\").",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "categoria",
     "rotulo": "ID da categoria",
     "dica": "Ex.: MLB5095",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "magalu_sku",
   "canal": "Magazine Luiza",
   "nome": "SKU (com imagens)",
   "descricao": "Cadastro do SKU na Magalu: título, situação e imagens publicadas.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "sku",
     "rotulo": "SKU",
     "dica": "SKU do seller na Magalu",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "magalu_pedidos",
   "canal": "Magazine Luiza",
   "nome": "Pedidos recentes",
   "descricao": "Lista dos pedidos mais recentes do seller na Magalu.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "netshoes_pedido",
   "canal": "Netshoes",
   "nome": "Pedido",
   "descricao": "Status, itens e entregas do pedido na Netshoes.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "client_id",
     "rotulo": "Client ID",
     "dica": "client_id da aplicação Plugg.to",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "Número do pedido",
     "dica": "Pedido na Netshoes",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "netshoes_produto",
   "canal": "Netshoes",
   "nome": "Produto (com imagens)",
   "descricao": "Cadastro do produto na Netshoes, incluindo as imagens.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "client_id",
     "rotulo": "Client ID",
     "dica": "client_id da aplicação Plugg.to",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "token",
     "rotulo": "Access token",
     "dica": "access_token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "sku",
     "rotulo": "SKU",
     "dica": "SKU do produto na Netshoes",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "dafiti_pedido",
   "canal": "Dafiti",
   "nome": "Pedido por ID",
   "descricao": "Dados do pedido na Dafiti pelo ID interno do Seller Center.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "ID do pedido",
     "dica": "ID no Seller Center",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "dafiti_pedido_numero",
   "canal": "Dafiti",
   "nome": "Pedido pelo número",
   "descricao": "Busca o pedido pelo número exibido ao seller/comprador.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "numero",
     "rotulo": "Número do pedido",
     "dica": "OrderNumber",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "dafiti_produtos",
   "canal": "Dafiti",
   "nome": "Produtos (busca)",
   "descricao": "Busca produtos por SKU ou palavra-chave, com imagens.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "busca",
     "rotulo": "SKU ou palavra-chave",
     "dica": "",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "dafiti_qualidade",
   "canal": "Dafiti",
   "nome": "Status de qualidade do produto",
   "descricao": "Situação de aprovação (quality control) de um product set.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Token de acesso",
     "dica": "Token do seller (não fica salvo)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "product_set",
     "rotulo": "ID do product set",
     "dica": "",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "amazon_pedido",
   "canal": "Amazon",
   "nome": "Pedido",
   "descricao": "Status, datas, canal de envio (FBA/FBM) e valor do pedido na Amazon.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token (LWA)",
     "dica": "Token LWA do seller, começa com Atza| (vale 1 hora)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "Número do pedido",
     "dica": "Ex.: 702-1234567-1234567",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "amazon_itens",
   "canal": "Amazon",
   "nome": "Itens do pedido",
   "descricao": "SKU, ASIN, quantidade e preço de cada item do pedido.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token (LWA)",
     "dica": "Token LWA do seller, começa com Atza| (vale 1 hora)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "pedido",
     "rotulo": "Número do pedido",
     "dica": "Ex.: 702-1234567-1234567",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  },
  {
   "id": "amazon_listing",
   "canal": "Amazon",
   "nome": "Anúncio por SKU (com imagem e pendências)",
   "descricao": "Situação do anúncio, imagem principal, ofertas e pendências (issues) do SKU.",
   "aviso": "",
   "metodo": "GET",
   "alteraDados": false,
   "arquivo": "",
   "campos": [
    {
     "chave": "token",
     "rotulo": "Access token (LWA)",
     "dica": "Token LWA do seller, começa com Atza| (vale 1 hora)",
     "segredo": true,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "seller",
     "rotulo": "Seller ID",
     "dica": "Merchant token do seller (ex.: A1B2C3...)",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    },
    {
     "chave": "sku",
     "rotulo": "SKU",
     "dica": "SKU do seller",
     "segredo": false,
     "obrigatorio": true,
     "inteiro": false,
     "padrao": ""
    }
   ]
  }
 ]
};
