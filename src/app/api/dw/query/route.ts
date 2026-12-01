import { z } from 'zod';
import { ok, fail, handleRouteError, validateBody } from '@/lib/api-helpers';
import { runWarehouseQuery } from '@/lib/dw/queries';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ sql: z.string().trim().min(1, 'Informe o SQL') });

// POST /api/dw/query — console de SQL sobre o warehouse.
// Guard-rails: apenas SELECT/WITH, statement único, limite de 500 linhas.
export async function POST(req: Request) {
  try {
    const { sql } = await validateBody(req, bodySchema);
    try {
      const result = await runWarehouseQuery(sql);
      return ok(result);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return fail(msg, 400);
    }
  } catch (error) {
    return handleRouteError(error);
  }
}
