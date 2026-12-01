// Gerado por scripts/gerar_modelos.py a partir dos modelos oficiais (.xlsx). Não editar à mão.
import type { SheetModel } from "../../../../packages/core/sheet-validator";

export const OFFICIAL_SHEET_MODELS: SheetModel[] = [
  {
    "id": "oficial-produtos",
    "name": "Produtos",
    "version": 1,
    "caseSensitiveHeaders": false,
    "headerMatch": "key",
    "official": true,
    "description": "Cadastro e atualização de produtos e variações.",
    "columns": [
      {
        "header": "sku (*)",
        "required": true,
        "allowEmpty": false,
        "type": "text"
      },
      {
        "header": "sku_parent",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "name (*)",
        "required": true,
        "allowEmpty": false,
        "type": "text"
      },
      {
        "header": "quantity (*)",
        "required": true,
        "allowEmpty": false,
        "type": "text"
      },
      {
        "header": "price (*)",
        "required": true,
        "allowEmpty": false,
        "type": "text"
      },
      {
        "header": "special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "description",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "brand",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "warranty_time",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "warranty_message",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "length",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "width",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "height",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "weight",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "ean",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "isbn",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "ncm",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "nbm",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_1",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_2",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_3",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_4",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_5",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_6",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_7",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_8",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_9",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "link_image_10",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_1",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_1",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_2",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_2",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_3",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_3",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_4",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_4",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_5",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_5",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_6",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_6",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_7",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_7",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_8",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_8",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_9",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_9",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_10",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_10",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_11",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_11",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_12",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_12",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_13",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_13",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_14",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_14",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_15",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_15",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_16",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_16",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_17",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_17",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_18",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_18",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_19",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_19",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_20",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_20",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_21",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_21",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_22",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_22",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_23",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_23",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_24",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_24",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_25",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_25",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_26",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_26",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_27",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_27",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_28",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_28",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_29",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_29",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_name_30",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "attribute_value_30",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "full_category_tree_1 (ie: base > cat > subcat > subsubcat)",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "full_category_tree_2 (ie: base > cat > subcat > subsubcat)",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "full_category_tree_3 (ie: base > cat > subcat > subsubcat)",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "handling_time",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "manufacture_time",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "model",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "cest",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "location",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "ean_not_mandatory",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "cost",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "origin",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "marketplaces_available",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      }
    ]
  },
  {
    "id": "oficial-produtos-agrupados",
    "name": "Produtos agrupados",
    "version": 1,
    "caseSensitiveHeaders": false,
    "headerMatch": "key",
    "official": true,
    "description": "Produtos compostos por outros SKUs agrupados.",
    "columns": [
      {
        "header": "sku",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "name",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "description",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "brand",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "weight",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "height",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "width",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "length",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_0_grouped",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "name_0_grouped",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_1_grouped",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "name_1_grouped",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_2_grouped",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "name_2_grouped",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      }
    ]
  },
  {
    "id": "oficial-kits",
    "name": "Kits",
    "version": 1,
    "caseSensitiveHeaders": false,
    "headerMatch": "key",
    "official": true,
    "description": "Kits montados a partir de SKUs e quantidades.",
    "columns": [
      {
        "header": "sku",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "name",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "description",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "package_uk_attribute",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_0_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "quantity_0_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_1_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "quantity_1_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_2_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "quantity_2_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_3_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "quantity_3_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "sku_4_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "quantity_4_kit",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      }
    ]
  },
  {
    "id": "oficial-tabela-estoque",
    "name": "Tabela de estoque",
    "version": 1,
    "caseSensitiveHeaders": false,
    "headerMatch": "key",
    "official": true,
    "description": "Estoques por local (código, tipo, prioridade, quantidade, preço, prazo).",
    "columns": [
      {
        "header": "sku",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_code",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_type",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_priority",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_quantity",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_0_handling_time",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_code",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_type",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_priority",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_quantity",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "stock_1_handling_time",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      }
    ]
  },
  {
    "id": "oficial-tabela-precos",
    "name": "Tabela de preços",
    "version": 1,
    "caseSensitiveHeaders": false,
    "headerMatch": "key",
    "official": true,
    "description": "Preço, preço promocional e tabelas de preço por código.",
    "columns": [
      {
        "header": "sku",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_0_code",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_0_action ( decrease, increase ou  overwrite)",
        "required": false,
        "allowEmpty": true,
        "type": "enum",
        "enumValues": [
          "decrease",
          "increase",
          "overwrite"
        ]
      },
      {
        "header": "pricetable_0_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_0_special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_0_percentage",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_1_code",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_1_action  ( decrease, increase ou  overwrite)",
        "required": false,
        "allowEmpty": true,
        "type": "enum",
        "enumValues": [
          "decrease",
          "increase",
          "overwrite"
        ]
      },
      {
        "header": "pricetable_1_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_1_special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_1_percentage",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_2_code",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_2_action",
        "required": false,
        "allowEmpty": true,
        "type": "enum",
        "enumValues": [
          "decrease",
          "increase",
          "overwrite"
        ]
      },
      {
        "header": "pricetable_2_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_2_special_price",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      },
      {
        "header": "pricetable_2_percentage",
        "required": false,
        "allowEmpty": true,
        "type": "text"
      }
    ]
  }
];
