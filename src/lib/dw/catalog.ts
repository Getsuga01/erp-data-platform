// ─────────────────────────────────────────────────────────────────────────────
// Catálogo semântico do data warehouse — colunas com descrição de negócio.
// Usado por: (1) tela Warehouse, (2) prompt do Copiloto (text-to-SQL),
// (3) MCP server (tool `schema`). Manter este catálogo atualizado é parte
// do trabalho de governança de dados.
// ─────────────────────────────────────────────────────────────────────────────

export interface ColunaInfo { nome: string; tipo: string; descricao: string }
export interface TabelaInfo {
  tabela: string;
  tipo: 'fato' | 'dimensão';
  descricao: string;
  origemErp: string;
  colunas: ColunaInfo[];
  sample?: Array<Record<string, unknown>>;
}

export const DW_CATALOGO: TabelaInfo[] = [
  {
    tabela: 'fat_vendas',
    tipo: 'fato',
    descricao: 'Vendas faturadas, uma linha por pedido × produto, com receita, custo e margem.',
    origemErp: 'SC5/SC6 (pedidos de venda) + SB1 (custo)',
    colunas: [
      { nome: 'pedidoNumero', tipo: 'TEXT', descricao: 'Número do pedido no ERP (C5_NUM)' },
      { nome: 'quantidade', tipo: 'REAL', descricao: 'Quantidade vendida do produto' },
      { nome: 'valorLiquido', tipo: 'REAL', descricao: 'Receita líquida em R$ (após desconto)' },
      { nome: 'custo', tipo: 'REAL', descricao: 'Custo da mercadoria em R$' },
      { nome: 'margem', tipo: 'REAL', descricao: 'Margem em R$ (valorLiquido − custo)' },
      { nome: 'tempoId', tipo: 'TEXT', descricao: 'FK → dim_tempo (data de emissão do pedido)' },
      { nome: 'clienteId', tipo: 'TEXT', descricao: 'FK → dim_cliente' },
      { nome: 'produtoId', tipo: 'TEXT', descricao: 'FK → dim_produto' },
      { nome: 'unidadeId', tipo: 'TEXT', descricao: 'FK → dim_unidade' },
    ],
  },
  {
    tabela: 'fat_financeiro',
    tipo: 'fato',
    descricao: 'Títulos financeiros (contas a receber e a pagar) com aging e status consolidado.',
    origemErp: 'SE1 (a receber) / SE2 (a pagar)',
    colunas: [
      { nome: 'titulo', tipo: 'TEXT', descricao: 'Número do título (ex.: 100123/1)' },
      { nome: 'tipo', tipo: 'TEXT', descricao: "'receber' ou 'pagar'" },
      { nome: 'emissao', tipo: 'DATETIME', descricao: 'Data de emissão' },
      { nome: 'vencimento', tipo: 'DATETIME', descricao: 'Data de vencimento' },
      { nome: 'valor', tipo: 'REAL', descricao: 'Valor original em R$' },
      { nome: 'valorPago', tipo: 'REAL', descricao: 'Valor liquidado em R$' },
      { nome: 'status', tipo: 'TEXT', descricao: "'aberto', 'pago' ou 'atrasado' (recalculado na carga)" },
      { nome: 'diasAtraso', tipo: 'INTEGER', descricao: 'Dias de atraso (0 se em dia)' },
      { nome: 'pedidoNumero', tipo: 'TEXT', descricao: 'Pedido de origem (se houver)' },
      { nome: 'tempoId', tipo: 'TEXT', descricao: 'FK → dim_tempo (data de vencimento)' },
      { nome: 'clienteId', tipo: 'TEXT', descricao: 'FK → dim_cliente (títulos a receber)' },
      { nome: 'unidadeId', tipo: 'TEXT', descricao: 'FK → dim_unidade' },
    ],
  },
  {
    tabela: 'dim_cliente',
    tipo: 'dimensão',
    descricao: 'Clientes (razão social, segmento, região, vendedor responsável).',
    origemErp: 'SA1 + SA3 (vendedor)',
    colunas: [
      { nome: 'codigo', tipo: 'TEXT', descricao: 'Código+loja no ERP (A1_COD/A1_LOJA)' },
      { nome: 'nome', tipo: 'TEXT', descricao: 'Razão social (A1_NOME); anonimizada quando LGPD aplicado' },
      { nome: 'segmento', tipo: 'TEXT', descricao: 'Segmento de mercado (ex.: Alimentos, Metalurgia)' },
      { nome: 'cidade', tipo: 'TEXT', descricao: 'Município (A1_MUN)' },
      { nome: 'uf', tipo: 'TEXT', descricao: 'UF' },
      { nome: 'vendedor', tipo: 'TEXT', descricao: 'Vendedor responsável (A3_NOME)' },
      { nome: 'unidade', tipo: 'TEXT', descricao: 'Filial que atende o cliente' },
    ],
  },
  {
    tabela: 'dim_produto',
    tipo: 'dimensão',
    descricao: 'Produtos de embalagem (caixas, filmes, fitas, pallets...).',
    origemErp: 'SB1',
    colunas: [
      { nome: 'codigo', tipo: 'TEXT', descricao: 'Código do produto (B1_COD)' },
      { nome: 'descricao', tipo: 'TEXT', descricao: 'Descrição comercial (B1_DESC)' },
      { nome: 'categoria', tipo: 'TEXT', descricao: 'Categoria/grupo (B1_GRUPO): Papelão Ondulado, Insumos, Flexíveis, Paletização, Identificação' },
      { nome: 'unidadeMedida', tipo: 'TEXT', descricao: 'UN, RL, MT, M2, ML, JG, KIT' },
      { nome: 'precoUnit', tipo: 'REAL', descricao: 'Preço de tabela em R$' },
      { nome: 'custoUnit', tipo: 'REAL', descricao: 'Custo padrão unitário em R$' },
    ],
  },
  {
    tabela: 'dim_unidade',
    tipo: 'dimensão',
    descricao: 'Filiais/unidades de negócio.',
    origemErp: 'SM0 (filiais)',
    colunas: [
      { nome: 'codigo', tipo: 'TEXT', descricao: 'Código da filial (ex.: 01)' },
      { nome: 'nome', tipo: 'TEXT', descricao: 'Nome da unidade' },
      { nome: 'cidade', tipo: 'TEXT', descricao: 'Cidade' },
      { nome: 'uf', tipo: 'TEXT', descricao: 'UF' },
    ],
  },
  {
    tabela: 'dim_tempo',
    tipo: 'dimensão',
    descricao: 'Calendário materializado (uma linha por dia) — evita funções de data no GROUP BY.',
    origemErp: 'gerada pelo pipeline',
    colunas: [
      { nome: 'data', tipo: 'DATETIME', descricao: 'Data (meio-dia para evitar TZ)' },
      { nome: 'ano', tipo: 'INTEGER', descricao: 'Ano' },
      { nome: 'mes', tipo: 'INTEGER', descricao: 'Mês (1–12)' },
      { nome: 'dia', tipo: 'INTEGER', descricao: 'Dia do mês' },
      { nome: 'mesAno', tipo: 'TEXT', descricao: "Chave 'YYYY-MM' (ex.: '2026-03')" },
      { nome: 'trimestre', tipo: 'INTEGER', descricao: 'Trimestre (1–4)' },
      { nome: 'nomeMes', tipo: 'TEXT', descricao: 'Nome do mês em português' },
    ],
  },
];

// Prompt compacto do modelo para o Copiloto (text-to-SQL).
export function buildSqlPromptSchema(): string {
  const linhas: string[] = [];
  for (const t of DW_CATALOGO) {
    const cols = t.colunas.map((c) => `${c.nome}(${c.tipo})`).join(', ');
    linhas.push(`- ${t.tabela}: ${t.descricao} Colunas: ${cols}`);
  }
  return linhas.join('\n');
}
