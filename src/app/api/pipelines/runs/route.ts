import { db } from '@/lib/db';
import { ok, handleRouteError } from '@/lib/api-helpers';
import { ensurePipelines } from '@/lib/etl';

export const dynamic = 'force-dynamic';

// GET /api/pipelines/runs?nome=vendas&limit=20 — histórico de execuções.
export async function GET(req: Request) {
  try {
    await ensurePipelines();
    const url = new URL(req.url);
    const nome = url.searchParams.get('nome');
    const limit = Math.min(100, Number(url.searchParams.get('limit') ?? 20) || 20);

    const pipeline = nome ? await db.pipeline.findUnique({ where: { nome } }) : null;
    const runs = await db.pipelineRun.findMany({
      where: pipeline ? { pipelineId: pipeline.id } : undefined,
      orderBy: { inicio: 'desc' },
      take: limit,
      include: { pipeline: true, etapas: true },
    });

    return ok({
      runs: runs.map((r) => ({
        id: r.id,
        pipeline: r.pipeline.nome,
        status: r.status,
        inicio: r.inicio.toISOString(),
        fim: r.fim ? r.fim.toISOString() : null,
        duracaoMs: r.duracaoMs,
        linhasExtraidas: r.linhasExtraidas,
        linhasCarregadas: r.linhasCarregadas,
        erro: r.erro,
        etapas: r.etapas.length,
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
