import { ok, handleRouteError } from '@/lib/api-helpers';
import { wipeAllData, seedErpData } from '@/lib/data/seed';
import { ensurePipelines, runAllPipelines } from '@/lib/etl';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// POST /api/seed — recria a base de demonstração:
//   1. limpa OLTP + DW + pipelines + auditoria;
//   2. gera 24 meses de operação fictícia no ERP;
//   3. executa os pipelines de carga (ETL real, com runs auditadas).
export async function POST() {
  try {
    await wipeAllData();
    const stats = await seedErpData();
    await ensurePipelines();
    const runs = await runAllPipelines();

    const [fatVendas, fatFin] = await Promise.all([db.fatVendas.count(), db.fatFinanceiro.count()]);

    return ok({
      oltp: stats,
      warehouse: { fat_vendas: fatVendas, fat_financeiro: fatFin },
      pipelines: runs.map((r) => ({
        pipeline: r.pipeline,
        status: r.status,
        linhasExtraidas: r.linhasExtraidas,
        linhasCarregadas: r.linhasCarregadas,
        duracaoMs: r.duracaoMs,
        etapas: r.etapas.map((e) => `${e.etapa}: ${e.contagem} · ${e.duracaoMs}ms`),
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
