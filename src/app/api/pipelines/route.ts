import { db } from '@/lib/db';
import { ok, handleRouteError } from '@/lib/api-helpers';
import { ensurePipelines } from '@/lib/etl';

export const dynamic = 'force-dynamic';

// GET /api/pipelines — definição dos pipelines + últimas execuções de cada.
export async function GET() {
  try {
    await ensurePipelines();
    const pipelines = await db.pipeline.findMany({
      orderBy: { nome: 'asc' },
      include: {
        runs: { orderBy: { inicio: 'desc' }, take: 10, include: { etapas: true } },
      },
    });
    return ok({
      pipelines: pipelines.map((p) => ({
        id: p.id,
        nome: p.nome,
        descricao: p.descricao,
        fonte: p.fonte,
        alvo: p.alvo,
        estrategia: p.estrategia,
        watermark: p.watermark ? p.watermark.toISOString() : null,
        ativo: p.ativo,
        runs: p.runs.map((r) => ({
          id: r.id,
          status: r.status,
          inicio: r.inicio.toISOString(),
          fim: r.fim ? r.fim.toISOString() : null,
          duracaoMs: r.duracaoMs,
          linhasExtraidas: r.linhasExtraidas,
          linhasCarregadas: r.linhasCarregadas,
          watermarkAntes: r.watermarkAntes ? r.watermarkAntes.toISOString() : null,
          watermarkDepois: r.watermarkDepois ? r.watermarkDepois.toISOString() : null,
          erro: r.erro,
          etapas: r.etapas
            .slice()
            .sort((a, b) => a.inicio.getTime() - b.inicio.getTime())
            .map((e) => ({
              etapa: e.etapa,
              status: e.status,
              duracaoMs: e.duracaoMs,
              mensagem: e.mensagem,
              contagem: e.contagem,
            })),
        })),
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
