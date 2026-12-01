import { db } from '@/lib/db';
import { ok, handleRouteError } from '@/lib/api-helpers';
import { DW_CATALOGO } from '@/lib/dw/catalog';

export const dynamic = 'force-dynamic';

// GET /api/dw/schema — catálogo do warehouse + volume atual de cada tabela.
export async function GET() {
  try {
    const [vendas, financeiro, clientes, produtos, unidades, tempo] = await Promise.all([
      db.fatVendas.count(),
      db.fatFinanceiro.count(),
      db.dimCliente.count(),
      db.dimProduto.count(),
      db.dimUnidade.count(),
      db.dimTempo.count(),
    ]);
    const volumes: Record<string, number> = {
      fat_vendas: vendas,
      fat_financeiro: financeiro,
      dim_cliente: clientes,
      dim_produto: produtos,
      dim_unidade: unidades,
      dim_tempo: tempo,
    };
    return ok({ tabelas: DW_CATALOGO, volumes });
  } catch (error) {
    return handleRouteError(error);
  }
}
