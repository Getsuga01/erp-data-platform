import { ok, handleRouteError } from '@/lib/api-helpers';
import { extractTitulos } from '@/lib/erp/client';

export const dynamic = 'force-dynamic';

// GET /api/erp/v1/titulos?tipo=receber|pagar&since=ISO — SE1/SE2.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = Number(url.searchParams.get('page') ?? 1) || 1;
    const pageSize = Math.min(100, Number(url.searchParams.get('pageSize') ?? 20) || 20);
    const tipo = url.searchParams.get('tipo') ?? undefined;
    const since = url.searchParams.get('since');

    const res = await extractTitulos({
      page,
      pageSize,
      tipo: tipo === 'receber' || tipo === 'pagar' ? tipo : undefined,
      since: since ? new Date(since) : null,
    });

    return ok({
      data: res.data.map((t) => ({
        E1_NUM: t.numero,
        E1_TIPO: t.tipo === 'receber' ? 'NF' : 'PA',
        E1_HIST: t.descricao,
        E1_EMISSAO: t.emissao.slice(0, 10),
        E1_VENCTO: t.vencimento.slice(0, 10),
        E1_VALOR: t.valor,
        E1_VALLIQ: t.valorPago,
        E1_BAIXA: t.baixa ? t.baixa.slice(0, 10) : null,
        E1_STATUS: t.status,
        E1_UPDATED: t.atualizadoEm,
        A1_NOME: t.cliente?.nome ?? null,
        E1_PEDIDO: t.pedidoNumero,
        M0_NOME: t.unidade.nome,
      })),
      meta: res.meta,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
