import { db } from '@/lib/db';
import { ok, handleRouteError } from '@/lib/api-helpers';

export const dynamic = 'force-dynamic';

// GET /api/lgpd/auditoria — trilha dos direitos do titular exercidos.
export async function GET() {
  try {
    const eventos = await db.lgpdEvento.findMany({ orderBy: { createdAt: 'desc' }, take: 50 });
    return ok({
      eventos: eventos.map((e) => ({
        id: e.id,
        acao: e.acao,
        titular: e.titular,
        detalhe: e.detalhe,
        quando: e.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
