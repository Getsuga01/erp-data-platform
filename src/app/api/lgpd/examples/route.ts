import { db } from '@/lib/db';
import { ok, handleRouteError } from '@/lib/api-helpers';

export const dynamic = 'force-dynamic';

// GET /api/lgpd/examples — documentos de teste para exercitar o fluxo do
// titular na demonstração (dados 100% fictícios gerados pelo seed).
export async function GET() {
  try {
    const clientes = await db.erpCliente.findMany({
      where: { anonimizado: false },
      orderBy: { codigo: 'asc' },
      take: 4,
      select: { nome: true, documento: true, segmento: true },
    });
    return ok({ exemplos: clientes });
  } catch (error) {
    return handleRouteError(error);
  }
}
