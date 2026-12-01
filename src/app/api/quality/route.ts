import { z } from 'zod';
import { ok, handleRouteError, validateBody } from '@/lib/api-helpers';
import { getQualityStatus, runAllQualityChecks, runQualityChecks } from '@/lib/quality';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  pipeline: z.enum(['dimensoes', 'vendas', 'financeiro']).optional(),
});

// GET /api/quality — estado atual das regras de qualidade (mais recente por regra).
export async function GET() {
  try {
    return ok(await getQualityStatus());
  } catch (error) {
    return handleRouteError(error);
  }
}

// POST /api/quality — revalida um pipeline (ou todos) e retorna os relatórios.
export async function POST(req: Request) {
  try {
    const { pipeline } = await validateBody(req, bodySchema);
    const relatorios = pipeline ? [await runQualityChecks(pipeline)] : await runAllQualityChecks();
    const scoreGeral = relatorios.length
      ? Math.round(relatorios.reduce((s, r) => s + r.score, 0) / relatorios.length)
      : 0;
    return ok({ relatorios, scoreGeral });
  } catch (error) {
    return handleRouteError(error);
  }
}
