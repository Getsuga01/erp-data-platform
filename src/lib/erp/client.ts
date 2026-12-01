import { db } from '@/lib/db';

// ─────────────────────────────────────────────────────────────────────────────
// Cliente de extração do ERP. É a ÚNICA porta de leitura da base operacional
// usada pelos pipelines — as mesmas funções alimentam a API REST
// (/api/erp/v1/...), garantindo que o ETL consome exatamente o contrato que
// seria exposto pelo Protheus (ex.: REST SC5/SC6, SE1/SE2 com filtro de
// updatedAt e paginação).
// ─────────────────────────────────────────────────────────────────────────────

export interface PedidoExtractDTO {
  numero: string;
  status: string;
  emissao: string; // ISO
  condicao: string;
  atualizadoEm: string; // ISO
  valorTotal: number;
  cliente: { codigo: string; nome: string; segmento: string; uf: string };
  unidade: { codigo: string; nome: string; uf: string };
  itens: Array<{
    produto: { codigo: string; descricao: string; categoria: string; custoUnit: number; unidadeMedida: string };
    quantidade: number;
    precoUnit: number;
    desconto: number;
    valorTotal: number;
  }>;
}

export interface TituloExtractDTO {
  numero: string;
  tipo: string;
  descricao: string;
  status: string;
  emissao: string;
  vencimento: string;
  valor: number;
  valorPago: number;
  baixa: string | null;
  atualizadoEm: string;
  cliente: { codigo: string; nome: string; segmento: string } | null;
  pedidoNumero: string | null;
  unidade: { codigo: string; nome: string };
}

export interface PageResult<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; hasNext: boolean };
}

// Pedidos atualizados após `since` (CDC-like por watermark). Em produção, o
// equivalente seria GET /rest/pedidos?updatedAt=>since&page=1 no Protheus.
export async function extractPedidos(
  opts: { since?: Date | null; page?: number; pageSize?: number } = {},
): Promise<PageResult<PedidoExtractDTO>> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(500, opts.pageSize ?? 500);
  const where = opts.since ? { atualizadoEm: { gt: opts.since } } : {};

  const total = await db.erpPedido.count({ where });
  const pedidos = await db.erpPedido.findMany({
    where,
    orderBy: { atualizadoEm: 'asc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      cliente: { include: { vendedor: { include: { unidade: true } } } },
      unidade: true,
      itens: { include: { produto: true } },
    },
  });

  const data: PedidoExtractDTO[] = pedidos.map((p) => ({
    numero: p.numero,
    status: p.status,
    emissao: p.emissao.toISOString(),
    condicao: p.condicaoPagamento,
    atualizadoEm: p.atualizadoEm.toISOString(),
    valorTotal: p.itens.reduce((s, i) => s + i.valorTotal, 0),
    cliente: { codigo: p.cliente.codigo, nome: p.cliente.nome, segmento: p.cliente.segmento, uf: p.cliente.uf },
    unidade: { codigo: p.unidade.codigo, nome: p.unidade.nome, uf: p.unidade.uf },
    itens: p.itens.map((i) => ({
      produto: {
        codigo: i.produto.codigo,
        descricao: i.produto.descricao,
        categoria: i.produto.categoria,
        custoUnit: i.produto.custoUnit,
        unidadeMedida: i.produto.unidadeMedida,
      },
      quantidade: i.quantidade,
      precoUnit: i.precoUnit,
      desconto: i.desconto,
      valorTotal: i.valorTotal,
    })),
  }));

  return {
    data,
    meta: { page, pageSize, total, hasNext: page * pageSize < total },
  };
}

export async function extractTitulos(
  opts: { since?: Date | null; page?: number; pageSize?: number; tipo?: string } = {},
): Promise<PageResult<TituloExtractDTO>> {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(500, opts.pageSize ?? 500);
  const where: Record<string, unknown> = {};
  if (opts.since) (where as { atualizadoEm?: { gt: Date } }).atualizadoEm = { gt: opts.since };
  if (opts.tipo) (where as { tipo?: string }).tipo = opts.tipo;

  const total = await db.erpTitulo.count({ where });
  const titulos = await db.erpTitulo.findMany({
    where,
    orderBy: { atualizadoEm: 'asc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: { cliente: true, unidade: true, pedido: true },
  });

  const data: TituloExtractDTO[] = titulos.map((t) => ({
    numero: t.numero,
    tipo: t.tipo,
    descricao: t.descricao,
    status: t.status,
    emissao: t.emissao.toISOString(),
    vencimento: t.vencimento.toISOString(),
    valor: t.valor,
    valorPago: t.valorPago,
    baixa: t.baixa ? t.baixa.toISOString() : null,
    atualizadoEm: t.atualizadoEm.toISOString(),
    cliente: t.cliente
      ? { codigo: t.cliente.codigo, nome: t.cliente.nome, segmento: t.cliente.segmento }
      : null,
    pedidoNumero: t.pedido ? t.pedido.numero : null,
    unidade: { codigo: t.unidade.codigo, nome: t.unidade.nome },
  }));

  return { data, meta: { page, pageSize, total, hasNext: page * pageSize < total } };
}

export async function extractClientes(opts: { page?: number; pageSize?: number } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(500, opts.pageSize ?? 100);
  const total = await db.erpCliente.count();
  const clientes = await db.erpCliente.findMany({
    orderBy: { codigo: 'asc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: { vendedor: { include: { unidade: true } } },
  });
  return {
    data: clientes.map((c) => ({
      codigo: c.codigo,
      nome: c.nome,
      documento: c.documento,
      segmento: c.segmento,
      cidade: c.cidade,
      uf: c.uf,
      anonimizado: c.anonimizado,
      vendedor: c.vendedor.nome,
      unidade: c.vendedor.unidade.nome,
    })),
    meta: { page, pageSize, total, hasNext: page * pageSize < total },
  };
}

export async function extractProdutos(opts: { page?: number; pageSize?: number } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = Math.min(500, opts.pageSize ?? 200);
  const total = await db.erpProduto.count();
  const produtos = await db.erpProduto.findMany({
    orderBy: { codigo: 'asc' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return {
    data: produtos.map((p) => ({
      codigo: p.codigo,
      descricao: p.descricao,
      categoria: p.categoria,
      unidadeMedida: p.unidadeMedida,
      precoUnit: p.precoUnit,
      custoUnit: p.custoUnit,
      ativo: p.ativo,
    })),
    meta: { page, pageSize, total, hasNext: page * pageSize < total },
  };
}
