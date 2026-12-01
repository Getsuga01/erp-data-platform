import { ok, handleRouteError } from '@/lib/api-helpers';
import {
  getKpis, getReceita12m, getReceitaPorUnidade, getTopClientes,
  getTopProdutos, getAgingRecebiveis, getProximosVencimentos, getPipelinesHealth,
} from '@/lib/dw/queries';

export const dynamic = 'force-dynamic';

// Camada semântica do dashboard — todas as métricas vêm do DW (nunca do OLTP).
export async function GET() {
  try {
    const [kpis, receita12m, unidades, topClientes, topProdutos, aging, vencimentos, pipelines] =
      await Promise.all([
        getKpis(),
        getReceita12m(),
        getReceitaPorUnidade(),
        getTopClientes(6),
        getTopProdutos(6),
        getAgingRecebiveis(),
        getProximosVencimentos(30),
        getPipelinesHealth(),
      ]);
    return ok({ kpis, receita12m, unidades, topClientes, topProdutos, aging, vencimentos, pipelines });
  } catch (error) {
    return handleRouteError(error);
  }
}
