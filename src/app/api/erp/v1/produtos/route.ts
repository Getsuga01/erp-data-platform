import { ok, handleRouteError } from '@/lib/api-helpers';
import { extractProdutos } from '@/lib/erp/client';

export const dynamic = 'force-dynamic';

// GET /api/erp/v1/produtos — SB1.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = Number(url.searchParams.get('page') ?? 1) || 1;
    const pageSize = Math.min(200, Number(url.searchParams.get('pageSize') ?? 100) || 100);
    const res = await extractProdutos({ page, pageSize });
    return ok({
      data: res.data.map((p) => ({
        B1_COD: p.codigo,
        B1_DESC: p.descricao,
        B1_GRUPO: p.categoria,
        B1_UM: p.unidadeMedida,
        B1_CUSTD: p.custoUnit,
        DA1_PRCVEN: p.precoUnit,
        B1_ATIVO: p.ativo ? '1' : '0',
      })),
      meta: res.meta,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
