# SyncHub — Manual de Uso e Referência de Canais

| | |
|---|---|
| **Versão do documento** | 27/11/2026 |
| **Aplicação** | SyncHub (central de ferramentas do suporte para os marketplaces integrados à Plugg.to; anteriormente chamada OrderSync) |
| **Público** | Equipes de atendimento e suporte (N1/N2) e responsáveis pela manutenção da ferramenta |

---

## 1. Objetivo

O SyncHub reúne, em uma única aplicação, ferramentas de apoio ao suporte para os marketplaces integrados à Plugg.to. A primeira função disponível, **Pedidos**, aciona as rotas de importação de pedidos dos aplicativos de canal da Plugg.to (`<canal>.plugg.to`) e permite:

- integrar um ou mais pedidos específicos de um seller;
- solicitar a importação de todos os pedidos de um seller, nos canais que oferecem esse recurso.

As chamadas são feitas diretamente pela aplicação, sem abertura de abas no navegador. O resultado de cada pedido é exibido na própria tela.

---

## 2. Requisitos e instalação

| Item | Requisito |
|---|---|
| Sistema operacional | Windows 10 ou 11 |
| Gerenciador de ambiente | [uv](https://docs.astral.sh/uv/) instalado |
| Rede | Acesso aos endereços `https://*.plugg.to` |

**Arquivos da aplicação**

| Arquivo | Função |
|---|---|
| `Abrir SyncHub.bat` | Inicializa a aplicação |
| `config\rotas.json` | Cadastro das rotas de cada canal (mantido pelo responsável pela aplicação) |
| `assets\logos\` | Logos dos canais, no formato `<canal>.png` (por exemplo, `shopee.png`, `mercadolivre.png`). Canal sem arquivo é exibido com um selo com as iniciais. |
| `assets\icone.ico` | Ícone da aplicação |
| `docs\manual.md` | Este manual |
| `synchub\` | Código da aplicação: `core\` (regras: rotas, pedidos, integração) e `ui\` (interface) |
| `tests\` | Testes automáticos das regras |
| `requirements.txt` | Bibliotecas necessárias |
| `.venv\` | Ambiente Python da aplicação (criado automaticamente) |

**Primeira execução**

1. Execute `Abrir SyncHub.bat` com um duplo clique.
2. Na primeira execução, o ambiente é preparado automaticamente, e as bibliotecas `customtkinter` (interface) e `pillow` (logos) são instaladas.
3. Nas execuções seguintes, a aplicação abre diretamente, sem janela de terminal.

> Não utilize o comando `python` diretamente no terminal: em algumas estações ele aponta para o atalho da Microsoft Store. Caso seja necessário executar pelo terminal, utilize `.venv\Scripts\python.exe -m synchub` na pasta da aplicação.

---

## 3. Procedimento de uso

A tela é composta por: a **coluna de funções** à esquerda (Pedidos e Manual, com espaço reservado para funções futuras); o **cabeçalho**, com a escolha do modo à direita; a **faixa de canais**, com o logo de cada marketplace (canais excedentes ficam em **Outros canais**); o formulário, em dois passos; e o painel da direita, que exibe **Sobre o SyncHub** e **Dicas** (incluindo uma orientação específica do canal selecionado) e passa a exibir o **Resultado** ao iniciar uma sincronização. A janela pode ser maximizada; nesse caso, a caixa de pedidos e o quadro de resultado se ampliam.

### 3.1 Integração de pedidos específicos

1. **Modo:** no cabeçalho, selecione **Pedidos específicos**.
2. **Canal:** clique no marketplace na faixa de canais ou selecione-o no campo **Canal**. São exibidos somente os canais que permitem a integração de pedidos específicos.
3. **Identificação do seller:** preencha o campo exibido pela aplicação, que varia conforme o canal (ver seção 5):
   - **ID Plugg:** identificador do seller na Plugg.to;
   - **ID da loja:** identificador da loja no canal, disponível nas configurações da integração no painel.
4. **Pedidos:** cole os números dos pedidos. A aplicação aceita qualquer formato (um por linha, separados por espaço, vírgula ou ponto e vírgula, ou copiados de uma planilha). Ao colar, a lista é organizada automaticamente, com um pedido por linha e sem duplicidades.
5. Clique em **Sincronizar pedidos** ou pressione `Ctrl+Enter`.
6. Acompanhe o retorno de cada pedido no quadro **Resultado**, exibido no painel da direita. O botão **Dicas** retorna às orientações; **Ver último resultado** reabre o quadro.

### 3.2 Importação de todos os pedidos do seller

1. **Modo:** no cabeçalho, selecione **Todos os pedidos do seller**.
2. **Canal:** clique no marketplace na faixa de canais ou selecione-o no campo **Canal**. São exibidos somente os canais que oferecem esse recurso.
3. Preencha o identificador do seller.
4. Clique em **Importar todos os pedidos**. Nesse modo, o passo de pedidos é substituído por um aviso, pois não é necessário informar números de pedido.

### 3.3 Recursos auxiliares

| Recurso | Descrição |
|---|---|
| **Interromper** | Durante a execução, o botão principal passa a interromper o processamento. Os pedidos já enviados são concluídos e os pedidos em fila são cancelados. |
| **Copiar com erro** | Copia para a área de transferência somente os pedidos que retornaram erro, para nova tentativa. |
| **Duplo clique no resultado** | Abre a rota do pedido no navegador, para consulta da resposta completa. |
| **Limpar campos** | Esvazia os pedidos, os identificadores e o quadro de resultado. |
| **Manual** (coluna de funções) | Abre este documento. |
| **Escuro / Claro** (coluna de funções) | Alterna entre o tema claro e o escuro. A escolha é mantida nas próximas aberturas (gravada em `%APPDATA%\SyncHub\preferencias.json`). |

O arquivo `rotas.json` não é editável pela tela: sua manutenção é feita pelo responsável pela aplicação, que distribui a versão atualizada à equipe (ver seção 6).

**Limites operacionais:** até 500 pedidos por execução, com 4 chamadas simultâneas. O tempo limite de resposta é de 60 segundos por pedido e de 180 segundos para a importação de todos os pedidos do seller.

### 3.4 Consultas de API

A função **Consultas** (coluna de funções) substitui o uso do Postman nas consultas mais comuns do suporte. As consultas são **somente leitura**, com uma exceção identificada por **[altera dados]**: a atualização de estoque do anúncio no Mercado Livre. Nesse caso o botão passa a ser **Enviar alteração** (vermelho) e a aplicação exibe exatamente o que será enviado (método, endereço e corpo), pedindo confirmação; ao recusar, nada é enviado. Em contas multiorigem, o Mercado Livre ignora essa alteração; o estoque deve ser consultado por local (estoque por user product).

1. Selecione o canal na faixa superior e a consulta na lista. A descrição da consulta é exibida logo abaixo. O campo **Buscar consulta** filtra a lista pelo nome ou pela descrição (por exemplo, "campanha", "etiqueta" ou "estoque"). No Mercado Livre, as consultas estão agrupadas por assunto: anúncio, pedido e envio, conta do seller e categoria.
2. Preencha os campos solicitados. As credenciais (token, access token, client ID) são as do seller, obtidas no banco ou no painel.
3. Clique em **Consultar** (ou pressione Enter em qualquer campo).
4. O painel **Resultado** apresenta o código HTTP, a explicação da resposta, o **Resumo** com os campos mais relevantes para o atendimento e as miniaturas das imagens encontradas (clique para abrir). A resposta integral fica na aba **JSON**. Os botões **Copiar resumo** e **Copiar JSON** levam o conteúdo para a área de transferência, para anexar ao chamado.

**Credenciais:** os campos de token são mascarados (o botão com o ícone de olho exibe o conteúdo) e **nunca são gravados em disco**. Com a opção **Manter o token até fechar o app**, o token permanece somente na memória, por canal, até o encerramento da aplicação. O *client ID* da aplicação Plugg.to na Netshoes pode ser pré-configurado pelo responsável em `config\consultas.json` (chave `netshoes_client_id`).

**Mercado Livre:** a API aceita chamadas somente a partir da rede da Plugg.to. O ideal é manter a **VPN ativa**; sem ela, a resposta costuma ser 403 ("PolicyAgent"). As consultas de categoria e atributos da categoria são públicas e funcionam sem token.

**Consultas disponíveis**

| Canal | Consultas |
|---|---|
| Plugg.to | Pedido; produto por SKU; histórico de alterações; simular frete; produtos alterados por aplicação; etiqueta do pedido; nome da aplicação (client ID) |
| Mercado Livre | Anúncio; ver se o anúncio está em campanha; pedido; pack; conta do seller; dono do token (users/me); infrações; custos do envio; atributos obrigatórios da categoria; erros de imagem; envio; histórico do envio; dados fiscais do envio; frete grátis do anúncio; modos de envio para a categoria; envio aceito pela categoria; lojas e locais de estoque; estoque por user product (multiorigem); etiqueta do envio (PDF, aberta automaticamente); categoria; atributos da categoria; **atualizar estoque do anúncio (altera dados)** |
| Magazine Luiza | SKU (com imagens); pedidos recentes |
| Netshoes | Pedido; produto (com imagens) |
| Dafiti | Pedido por ID; pedido pelo número; produtos (busca); status de qualidade do produto |
| Amazon | Pedido; itens do pedido; anúncio por SKU (imagem, ofertas e pendências). Requer o access token LWA do seller (validade de 1 hora) e, no anúncio, o Seller ID |

**Validação das rotas (30/11/2026):** todas as rotas foram testadas sem credenciais reais. Onde o servidor diferencia rota inexistente (404) de rota protegida (401/403), a existência foi confirmada por comparação com uma rota de controle inexistente (Plugg.to e Mercado Livre). Magazine Luiza, Netshoes, Dafiti e Amazon exigem autenticação antes de avaliar a rota; nesses casos foram mantidas as rotas da collection da equipe (Magalu, Netshoes, Dafiti) e as rotas oficiais vigentes da Selling Partner API (Amazon).

**Não incluídos:**
- **Rotas descontinuadas ou substituídas:** `in.integracommerce.com.br` (a Magalu migrou para `api.magalu.com`). No Mercado Livre, conforme validação e documentação oficial (developers.mercadolivre.com.br): `items/shipping_options/free` (404) foi substituída por `users/{id}/shipping_options/free?item_id=`; `stores/{id}` (404) por `users/{id}/stores/search?tags=stock_location`; `shipment_labels?savePdf=Y` por `shipment_labels?response_type=pdf`; `users/{id}/shipping_modes` é consultada por POST, como na collection; `?access_token=` na URL foi substituído pelo cabeçalho `Authorization: Bearer`. A consulta `pickups/{id}` não consta na documentação atual (retornou 503) e não foi incluída.
- **Mobly:** a simulação de frete (`mobly.plugg.to/mobly/shipping/calculate`) retornou erro 500 também para seller ativo.
- **Shopee e TikTok Shop:** as APIs exigem assinatura de cada chamada com a chave secreta do aplicativo Plugg.to, que não pode ser distribuída na aplicação.
- **Demais operações de escrita** (faturamento, inserir external, atualizar produto etc.): não disponibilizadas; cada uma pode ser incluída com o mesmo mecanismo de confirmação usado na atualização de estoque.

---

## 4. Interpretação dos resultados

| Indicação | Significado | Ação recomendada |
|---|---|---|
| ✓ verde, código 200, com mensagem | O canal aceitou a solicitação e retornou confirmação. | Nenhuma. |
| ✓ verde, "N pedidos processados pelo canal (…)" | O canal processou os pedidos listados, com a distribuição por status. | Nenhuma. |
| ✓ verde, "Nenhum pedido encontrado para o seller no canal" | A consulta foi realizada e não há pedidos a importar. | Nenhuma. |
| ✓ verde, "Importação executada pelo canal em N s…" | Modo "todos os pedidos": o canal executou a importação, mas não informa quantos pedidos foram importados (Shopee, Magazine Luiza). | Confirmar os pedidos no painel. |
| ✓ verde, "Solicitação aceita pelo canal (sem mensagem de retorno)" | O canal aceitou a solicitação, mas não retornou confirmação. | Confirmar a entrada do pedido no painel. |
| ✕ "Falha informada pelo canal: …" | O aplicativo do canal respondeu com uma falha em texto, mesmo com código 200. | Encaminhar o detalhe à equipe responsável pela integração. |
| ✕ vermelho, com mensagem do canal | O canal recusou a solicitação e informou o motivo. | Corrigir conforme a mensagem (por exemplo, credencial ou identificador incorreto). |
| ✕ "Erro interno no aplicativo do canal (500)" | O aplicativo do canal falhou ao processar a solicitação. | Verificar o identificador do seller e o número do pedido. |
| ✕ "Rota ou pedido não localizado (404)" | A rota cadastrada não existe ou o pedido não foi localizado. | Revisar a rota no `rotas.json`. |
| ✕ "Aplicativo do canal indisponível ou sem resposta (502)" | O servidor do canal não respondeu. | Tentar novamente mais tarde ou acionar a equipe responsável. |
| ✕ "Tempo limite de N s excedido" | O tempo limite foi excedido. O canal pode continuar processando a solicitação. | Confirmar no painel antes de reenviar. |
| ✕ "Falha de conexão com o canal" | Falha de rede ou de resolução de endereço. | Verificar a conexão e o acesso a `*.plugg.to`. |

> **Importante:** o código 200 indica que a solicitação foi aceita pelo canal, e não necessariamente que o pedido foi importado. Os canais TikTok Shop, Shopee, Magazine Luiza e Mobly retornam sucesso inclusive para sellers inexistentes. Nesses canais, recomenda-se confirmar a importação no painel.

---

## 5. Canais suportados

| Canal | Aplicativo | Pedidos específicos | Todos os pedidos | Identificador | Observações |
|---|---|:---:|:---:|---|---|
| Shopee | shopee.plugg.to | Sim | Sim | ID Plugg | Retorna 200 sem mensagem. |
| Magazine Luiza | magalu.plugg.to | Sim | Sim | ID Plugg | Retorna 200 sem mensagem. |
| Mercado Livre | mercadolivre.plugg.to | Sim | Não | ID da loja | Retorna mensagens de erro detalhadas. |
| Amazon | amazonv2.plugg.to | Sim | Não | ID Plugg | — |
| Amazon FBA | amazonv2.plugg.to | Sim | Não | ID Plugg | Utiliza o **shipping ID** no lugar do número do pedido. |
| Netshoes | netshoes.plugg.to | Sim | Não | ID Plugg | Ver nota 1. |
| TikTok Shop | tiktok.plugg.to | Sim | Não | ID Plugg | Confirma sucesso mesmo para seller inexistente. |
| Dafiti | dafitiv2.plugg.to | Não | Sim | ID Plugg | Informa a quantidade e o status dos pedidos processados. Ver nota 2. |
| Mobly | mobly.plugg.to | Não | Sim | ID Plugg | Ver nota 3. |

**Notas**

1. **Netshoes:** a documentação interna prevê o `external_user` do seller no segmento intermediário da rota. A versão original da ferramenta utilizava o valor fixo `0000000000000000`, mantido nesta versão. Caso algum pedido não seja importado, substitua os zeros pelo `external_user` do seller.
2. **Dafiti:** a rota utilizada é `https://dafitiv2.plugg.to/dafiti/cron/getorder/{user_id}/0`, validada em 27/11/2026 com o seller 7924 (45 pedidos processados). A resposta lista os pedidos processados (`OrderNumber` e `Status`), e a aplicação apresenta o total e a distribuição por status. Quando não há pedidos, a resposta contém apenas `Pagina:0` e a aplicação informa "Nenhum pedido encontrado para o seller no canal".
   - A rota da documentação interna, `/dafiti/cron/getuserorders/{user_id}`, não deve ser utilizada: no `dafiticron.plugg.to` o servidor não responde (502) e no `dafitiv2.plugg.to` retorna erro interno (500) mesmo para seller com pedidos.
   - O segundo parâmetro da rota `getorder` não corresponde ao número do pedido. Com o valor `1`, a resposta veio vazia para o mesmo seller. Não há rota de pedido específico identificada para a Dafiti.
3. **Mobly:** em 27/11/2026, com o seller 7858, o aplicativo retornou código 200 com o texto `Failed: Could not resolve host: sellercenter-api.mobly.com.br`. O aplicativo da Plugg.to não está conseguindo acessar a API da Mobly; a ocorrência deve ser encaminhada à equipe responsável pela integração. O SyncHub apresenta esse retorno como erro ("Falha informada pelo canal").
4. **Identificador:** a definição de ID Plugg ou ID da loja segue a documentação interna e as informações da equipe. Não é possível confirmá-la externamente, pois, com identificadores fictícios, todas as rotas falham da mesma forma. Se um canal não importar pedidos com o ID Plugg, altere `{user_id}` para `{store_id}` na rota correspondente.

**Canais removidos**

- **Shein:** retirada do `rotas.json` em 27/11/2026. Nenhuma rota direta da Shein pode ser usada pelo SyncHub no momento:
  - A rota de importação `https://shein.plugg.to/jobs/fetch-shein-orders/{user_id}` (e a versão com `{order_id}`) retorna **erro 500** para sellers ativos (testado com 7858 e 10314), com resposta idêntica à de um seller inexistente. Essa é a correção pendente na equipe responsável; uma vez resolvida, a Shein pode voltar ao `rotas.json` com essas rotas e passará a funcionar para todos os sellers, como os demais canais.
  - A importação pela tela do painel (`POST /orders/import`) depende da **sessão autenticada de um seller específico** (a conta selecionada no painel). Não aceita o id do seller como parâmetro, de modo que não atende a vários sellers e foi descartada.
  - **Identificador confirmado:** ID Plugg (o endereço de notificação do seller usa o mesmo id). O erro 500 não decorre do identificador e deve ser investigado nos registros (logs) do aplicativo da Shein.
  - **API oficial da Shein** (SHEIN Open Platform: `order-list`, `order-detail`): exige conta aprovada e assinatura em cada requisição, o que impede o uso direto pelo SyncHub.
- **MadeiraMadeira:** a rota `/debug/orders/{user_id}` retornou erro interno (500) para o seller 7858, que possui a integração ativa, e responde sem identificador. Trata-se de uma rota de diagnóstico, não de importação.

### 5.1 Canais sem rota identificada

| Canal | Aplicativo | Situação |
|---|---|---|
| MadeiraMadeira | madeiramadeira.plugg.to | Aplicativo ativo; a única rota identificada é de diagnóstico (ver nota acima). |
| Renner | renner.plugg.to | Aplicativo ativo. Existe a rota `/order/{id}/{id}`, que aceita somente o método PUT (provável envio de atualização do pedido ao marketplace, e não importação). Não foi acionada; requer confirmação interna. |
| B2W V2, Olist, Wish | b2wv2, olist e wish.plugg.to | Endereços existentes (404 na raiz); nenhuma rota identificada nos padrões avaliados. |
| Carrefour | carrefour.plugg.to | Aplicativo ativo; rota de importação não identificada. |
| iFood | ifood.plugg.to | Aplicativo ativo; rota de importação não identificada. |
| KaBuM! | kabum.plugg.to | Aplicativo ativo; rota de importação não identificada. |
| Leroy Merlin | leroymerlin.plugg.to | Aplicativo ativo; rota de importação não identificada. |
| Rappi | rappi.plugg.to (aplicativo "rappiv2") | Aplicativo ativo; rota de importação não identificada. |
| Riachuelo | riachuelo.plugg.to | Aplicativo ativo; rota de importação não identificada. |

Esses canais não constam no `rotas.json`. O procedimento de inclusão está descrito na seção 7.

---

## 6. Configuração de rotas (`config\rotas.json`)

Cada canal pode ter até duas rotas:

| Chave | Finalidade | Regra |
|---|---|---|
| `pedido` | Integração de pedidos específicos | Deve conter `{order_id}` |
| `todos` | Importação de todos os pedidos do seller | Não deve conter `{order_id}` |

**Variáveis disponíveis**

| Variável | Campo exibido na aplicação |
|---|---|
| `{user_id}` | ID Plugg |
| `{store_id}` | ID da loja |
| `{order_id}` | Número de cada pedido informado |

Toda rota deve conter `{user_id}` ou `{store_id}`. A aplicação exibe somente os campos exigidos pela rota selecionada.

**Exemplo**

```json
{
  "Shopee": {
    "pedido": "https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}/{order_id}",
    "todos": "https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}"
  },
  "Mercado Livre": {
    "pedido": "https://mercadolivre.plugg.to/mercadolivre/getOneOrder/{store_id}/{order_id}"
  }
}
```

O arquivo é validado a cada execução. Em caso de inconsistência, a aplicação informa o canal e a regra violada.

> **Compatibilidade:** o formato anterior (`"Canal": "url"` e `"Canal (todos os pedidos)": "url"`) continua aceito e é convertido automaticamente.

---

## 7. Procedimento para inclusão de novos canais

1. **Identificar a rota de importação** do aplicativo do canal. As rotas não são publicadas externamente (ver Anexo B). Fontes internas recomendadas:
   - histórico do espaço "Plugg - Atendimento N1 - N2" no Google Chat (termos de busca: `<canal>.plugg.to`, `getOneOrder`, `/jobs/`);
   - responsável pela versão original do SyncHub;
   - documentação interna da TOTVS.
2. **Validar a rota** com um pedido real, preferencialmente de um seller de teste.
3. **Cadastrar o canal** no `rotas.json`, conforme a seção 6. Informe somente os modos disponíveis; o canal será exibido apenas na lista dos modos cadastrados.
4. **Atualizar este documento**, incluindo o canal na seção 5.

---

## Anexo A — Validação técnica das rotas (27/11/2026)

**Metodologia:** cada rota foi chamada com um identificador fictício (`999999999`) e comparada com uma rota sabidamente inexistente, que retorna 404 em todos os aplicativos.

- Rota existente: retorna 200 ou 500 (o código 500 decorre do seller fictício).
- Rota inexistente: retorna 404.
- Variações com segmentos adicionais ou nomes alterados retornam 404, o que confirma que as rotas identificadas são específicas, e não genéricas.

**Resultados**

| Verificação | Resultado |
|---|---|
| Rotas cadastradas | Todas respondem. O servidor `dafiticron` (502, inacessível externamente) foi substituído pelo `dafitiv2`, com a rota `getorder/{user_id}/0`. |
| Rotas de todos os pedidos existentes | Shein, Shopee, Magazine Luiza, Mobly, MadeiraMadeira e Dafiti. |
| Dafiti | Aplicativos avaliados: `dafiti` e `dafiticron` (502) e `dafitiv2` (ativo). No `dafitiv2`, com o seller real 7924: `getuserorders/{user_id}` retorna 500; `getorder/{user_id}/0` processa e lista os pedidos (45 pedidos em 10 s); `getorder/{user_id}/1` retorna vazio. O padrão `getorder` não existe na Mobly. |
| Rotas de todos os pedidos inexistentes | Netshoes, Amazon, Amazon FBA e Mercado Livre. Variações testadas: `getOrders`, `getAllOrders`, `getUserOrders`, `importOrders`, `import-orders`, `import-all-orders` e `/jobs/fetch-<canal>-orders`. |
| Canais pendentes | Testados os padrões `/jobs/check-<canal>-orders`, `/jobs/fetch-<canal>-orders`, `/debug/orders`, `/<canal>/getOneOrder`, `/admin/orders/import-one-order` e `/<canal>/cron/getuserorders`. Foram identificados Mobly e MadeiraMadeira; os demais retornaram 404. |
| TikTok Shop | 614 combinações avaliadas. Rota única identificada: `/tiktok/order/{user_id}/{order_id}`. |
| Seller real 7858 (todos os pedidos) | Shopee: 200 vazio (2,9 s). Magazine Luiza: 200 vazio (0,3 s). Mobly: 200 com `Failed: Could not resolve host`. Shein e MadeiraMadeira: 500. |
| Seller real 7858 (pedido inexistente) | Respostas idênticas às de um seller fictício em todos os canais de pedido específico; o teste não permite distinguir seller reconhecido de não reconhecido. |

**Rotas constantes da documentação interna (26/11/2026)**

```
Amazon (pedido)        https://amazonv2.plugg.to/admin/orders/import-one-order/{external_user_id}/{order_id}
Amazon FBA (pedido)    https://amazonv2.plugg.to/admin/orders/fba-import-one-order/{external_user_id}/{shipping_id}
Shopee                 https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}/{id_pedido}
Shein                  https://shein.plugg.to/jobs/fetch-shein-orders/{external_user_id}/{order_id?}
Netshoes               https://netshoes.plugg.to/netshoes/getOneOrder/{user_id}/{external_user}/{order_id}
Dafiti (todos)         https://dafiticron.plugg.to/dafiti/cron/getuserorders/{user_id}
```

Na aplicação, `external_user_id` e `user_id` correspondem ao mesmo campo (**ID Plugg**), conforme o comportamento da versão original.

**API pública da Dafiti:** a Dafiti utiliza a plataforma Seller Center, documentada publicamente pelo grupo Falabella ([GetOrder](https://developers.falabella.com/v600.0.0/reference/getorder), [GetOrder 2.0](https://developers.falabella.com/v600.0.0/reference/getorderv2), [GetOrders](https://developers.falabella.com/v600.0.0/reference/getorders) e [fluxo de pedidos](https://developers.falabella.com/v600.0.0/reference/flow-order)). Essa API exige a chave de API do seller e uma assinatura SHA256 em cada requisição, razão pela qual não é chamada diretamente pelo SyncHub. A importação é realizada pelo aplicativo da Plugg.to, cujas rotas `getorder` e `getuserorders` correspondem às ações `GetOrder` e `GetOrders` dessa API. Não foi localizada documentação publicada no domínio da própria Dafiti.

---

## Anexo B — Levantamento de canais e fontes consultadas (07/11/2026)

**Fontes de canais:** página de integrações da Plugg.to (`plugg.to/integracoes`, 73 canais) e central de ajuda (`ajuda.plugg.to` › Marketplace, 83 canais).

**Critério de existência de aplicativo:** acesso à raiz `https://<nome>.plugg.to/`. Aplicativos ativos respondem com a mensagem "App ... is working".

**Aplicativos não localizados pelo nome usual:** Americanas/B2W (`americanas`, `b2w`, `skyhub`, `americanasv2`), Casas Bahia/Via (`casasbahia`, `via`, `viavarejo`, `viavarejov2`), Centauro, Decathlon, Zattini e Web Continental. O Olist retornou erro inconclusivo. Esses canais provavelmente operam com outro nome de aplicativo ou por meio de um conector comum (por exemplo, Mirakl ou VTEX), o que deve ser confirmado internamente.

**Canais da central de ajuda não avaliados:** 99 Compras, Adega Online, Akin Shop, Babadotop, Balaroti, Banco Inter/Intershop, Beleza na Web, Brinquedo Livre, Buscapé/Zoom, C&A, Camicado, Casa e Vídeo, Cassol, CJ Fashion, Clube de Compras VIP, Consulta Remédios, Digital Offer, Drogaria Pacheco, Drogaria São Paulo, Drogasil/Raia (RD), Facily, Farfetch, Farmácia APP, Fast Shop, Gifthy, Giuliana Flores, Grupo Icomm, Lar & Lazer, Livelo, LL Loyalty, Lojas Colombo, Loungerie, Mais Correios, Mateus On, Memed, Metashop, Next Shop, Nivele, Novo Mundo, Off Premium, Oscar Calçados, Panvel, Petlove, Posthaus, Privalia, Quero Quero, Renner, Ri Happy, Shop2gether, Shophub, Sicoob, Trocafone, Try APP, Vinklo, Vivo, We Happy, Wine Trader, Wish e ZZ Mall.

**Pesquisa pública das rotas pendentes**

| Fonte | Resultado |
|---|---|
| Wayback Machine, Common Crawl, urlscan | Acesso automatizado bloqueado. |
| Registros de certificados SSL | Os aplicativos utilizam certificado curinga (`*.plugg.to`) e não são listados individualmente. |
| GitHub `plugg-to` (21 repositórios públicos) | Apenas SDKs da API pública (`api.plugg.to`); nenhuma rota de aplicativo de canal. |
| Mecanismos de busca de código (grep.app) e buscadores gerais | Nenhuma ocorrência. |
| API pública (developers.plugg.to) | Não há endpoint de importação de pedidos do marketplace. |
| Scripts públicos do painel (painel.plugg.to) | O painel não aciona os aplicativos de canal; a tela "Importação" refere-se a planilhas de produtos. |
| Central de ajuda | Documenta apenas o reenvio de pedidos ao ERP, e não a importação a partir do marketplace. |
| Documentação de API dos aplicativos (`/docs`, `/api-docs`, `/swagger`, `/swagger.json`, `/openapi.json`, `/api/documentation`) | Não publicada, inclusive nos aplicativos com rota conhecida. |
| Postman e SwaggerHub públicos | Nenhum conteúdo da Plugg.to. |

**Conclusão:** as rotas de importação de pedidos existem apenas internamente em cada aplicativo e não são publicadas. A identificação de novas rotas depende de fontes internas (seção 7).
