import { ok, handleRouteError } from '@/lib/api-helpers';
import { extractClientes } from '@/lib/erp/client';
import { maskDocumento } from '@/lib/lgpd/catalog';

export const dynamic = 'force-dynamic';

// GET /api/erp/v1/clientes — SA1. O CNPJ é mascarado nesta consulta pública
// (minimização: quem precisa do dado completo consulta o OLTP com autorização).
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = Number(url.searchParams.get('page') ?? 1) || 1;
    const pageSize = Math.min(100, Number(url.searchParams.get('pageSize') ?? 50) || 50);
    const res = await extractClientes({ page, pageSize });
    return ok({
      data: res.data.map((c) => ({
        A1_COD: c.codigo,
        A1_NOME: c.nome,
        A1_CGC: c.anonimizado ? 'ANONIMIZADO' : maskDocumento(c.documento),
        A1_GRPSEG: c.segmento,
        A1_MUN: c.cidade,
        A1_UF: c.uf,
        A3_NOME: c.vendedor,
        M0_NOME: c.unidade,
      })),
      meta: res.meta,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
