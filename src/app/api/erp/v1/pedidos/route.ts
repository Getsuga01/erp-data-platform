import { ok, handleRouteError } from '@/lib/api-helpers';
import { extractPedidos } from '@/lib/erp/client';

export const dynamic = 'force-dynamic';

// GET /api/erp/v1/pedidos — contrato REST "estilo TOTVS": campos com prefixo
// da tabela de origem (C5_/C6_/A1_), paginação por ?page&pageSize e filtro
// incremental ?since (updatedAt). É este formato que o pipeline de vendas
// consome — e o mesmo contrato que seria exposto por um WSRESTFUL no Protheus.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = Number(url.searchParams.get('page') ?? 1) || 1;
    const pageSize = Math.min(50, Number(url.searchParams.get('pageSize') ?? 10) || 10);
    const since = url.searchParams.get('since');

    const res = await extractPedidos({
      page,
      pageSize,
      since: since ? new Date(since) : null,
    });

    return ok({
      data: res.data.map((p) => ({
        C5_NUM: p.numero,
        C5_STATUS: p.status,
        C5_EMISSAO: p.emissao.slice(0, 10),
        C5_CONDPAG: p.condicao,
        C5_UPDATED: p.atualizadoEm,
        A1_COD: p.cliente.codigo,
        A1_NOME: p.cliente.nome,
        A1_GRPSEG: p.cliente.segmento,
        A1_UF: p.cliente.uf,
        M0_FILIAL: p.unidade.codigo,
        M0_NOME: p.unidade.nome,
        C5_TOTAL: p.valorTotal,
        C6_ITENS: p.itens.map((i) => ({
          B1_COD: i.produto.codigo,
          B1_DESC: i.produto.descricao,
          C6_QTDVEN: i.quantidade,
          C6_PRCVEN: i.precoUnit,
          C6_DESCONT: Math.round(i.desconto * 10000) / 100,
          C6_VALOR: i.valorTotal,
        })),
      })),
      meta: res.meta,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
