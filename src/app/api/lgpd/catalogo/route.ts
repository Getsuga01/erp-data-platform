import { ok, handleRouteError } from '@/lib/api-helpers';
import { INVENTARIO_LGPD } from '@/lib/lgpd/catalog';

export const dynamic = 'force-dynamic';

// GET /api/lgpd/catalogo — inventário de dados pessoais (art. 38, V).
export async function GET() {
  try {
    const pessoais = INVENTARIO_LGPD.filter((i) => i.classificacao === 'pessoal').length;
    return ok({
      inventario: INVENTARIO_LGPD,
      resumo: {
        itens: INVENTARIO_LGPD.length,
        dadosPessoais: pessoais,
        dadosSensiveis: INVENTARIO_LGPD.filter((i) => i.classificacao === 'sensível').length,
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
