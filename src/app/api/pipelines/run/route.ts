import { z } from 'zod';
import { ok, fail, handleRouteError, validateBody } from '@/lib/api-helpers';
import { runPipeline } from '@/lib/etl';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const bodySchema = z.object({ nome: z.string().trim().min(1) });

// POST /api/pipelines/run — dispara a execução de um pipeline ponta a ponta.
export async function POST(req: Request) {
  try {
    const { nome } = await validateBody(req, bodySchema);
    const result = await runPipeline(nome);
    if (result.status === 'falha') {
      return fail(`Pipeline "${nome}" falhou: ${result.erro ?? 'erro desconhecido'}`, 500);
    }
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}
